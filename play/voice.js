export const VOICE_FULL_DISTANCE = 3;
export const VOICE_MAX_DISTANCE = 28;
const UPDATE_INTERVAL_MS = 100;
const SDK_PATH = '../vendor/livekit-client-2.26.3/livekit-client.js';

export function voiceVolume(distance) {
  if (!Number.isFinite(distance) || distance >= VOICE_MAX_DISTANCE) return 0;
  if (distance <= VOICE_FULL_DISTANCE) return 1;
  return (VOICE_MAX_DISTANCE - distance) / (VOICE_MAX_DISTANCE - VOICE_FULL_DISTANCE);
}

function peerDistance(me, peer) {
  if (!peer || !Number.isFinite(peer.x) || !Number.isFinite(peer.z)) return Infinity;
  return Math.hypot(peer.x - me.x, peer.z - me.z);
}

function audioPublications(participant) {
  const pubs = participant?.audioTrackPublications || participant?.trackPublications;
  return pubs && typeof pubs.values === 'function' ? [...pubs.values()] : [];
}

function removeElements(elements) {
  if (!elements) return;
  const list = Array.isArray(elements) ? elements : [elements];
  for (const el of list) el?.remove?.();
}

export function createVoice(
  { me, players, requestToken, onState, notify },
  loadSDK = () => import(SDK_PATH),
) {
  let state = 'off';
  let generation = 0;
  let room = null;
  let stream = null;
  let localTrack = null;
  let context = null;
  let lastUpdate = 0;
  let nearby = new Set();
  const audioNodes = new Map();

  const setState = value => {
    state = value;
    onState?.(value);
  };

  const detachTrack = track => {
    const entry = audioNodes.get(track);
    if (!entry) return;
    audioNodes.delete(track);
    try { removeElements(track.detach?.()); } catch { /* Already detached. */ }
    removeElements(entry.el);
  };

  const cleanupAudio = () => {
    for (const track of [...audioNodes.keys()]) detachTrack(track);
  };

  const stop = () => {
    generation++;
    lastUpdate = 0;
    const oldRoom = room;
    room = null;
    const oldLocal = localTrack;
    localTrack = null;
    const oldStream = stream;
    stream = null;
    if (oldLocal) {
      try { oldLocal.stop?.(); } catch { /* Track may already be stopped. */ }
    }
    if (oldStream) {
      for (const track of oldStream.getTracks()) track.stop();
    }
    cleanupAudio();
    const oldContext = context;
    context = null;
    if (oldContext) oldContext.close?.().catch(() => {});
    if (oldRoom) {
      try { oldRoom.disconnect?.(); } catch { /* Room may already be closed. */ }
    }
    nearby.clear();
    setState('off');
  };

  const fail = key => {
    stop();
    notify?.(key);
  };

  const syncPermissionsAndSubscriptions = (activeRoom, allowed) => {
    const permissions = [...allowed].map(participantIdentity => ({
      participantIdentity,
      allowAll: true,
    }));
    activeRoom.localParticipant?.setTrackSubscriptionPermissions?.(false, permissions);
    const remotes = activeRoom.remoteParticipants;
    if (!remotes || typeof remotes.values !== 'function') return;
    for (const participant of remotes.values()) {
      const want = allowed.has(participant?.identity);
      for (const pub of audioPublications(participant)) {
        if (pub?.kind === 'audio' && pub.isDesired !== want) {
          pub.setSubscribed?.(want);
        }
      }
    }
  };

  const attachTrack = (track, publication, participant) => {
    if (!room || track?.kind !== 'audio') return;
    const id = participant?.identity;
    if (!id || !nearby.has(id)) {
      publication?.setSubscribed?.(false);
      return;
    }
    detachTrack(track);
    try {
      const el = track.attach?.();
      if (el) {
        if ('hidden' in el) el.hidden = true;
        if (typeof document !== 'undefined' && document.body && !el.isConnected) {
          document.body.append(el);
        }
      }
      const vol = voiceVolume(peerDistance(me, players instanceof Map ? players.get(id) : null));
      track.setVolume?.(vol);
      audioNodes.set(track, { id, track, el });
    } catch {
      fail('voiceBlocked');
    }
  };

  const bindEvents = (r, g) => {
    if (!r.on) return;
    const active = () => g === generation && room === r;
    const lost = () => {
      if (active()) fail('voiceLost');
    };
    for (const event of ['reconnecting', 'signalReconnecting', 'disconnected']) {
      r.on(event, lost);
    }
    r.on('trackSubscribed', (track, publication, participant) => {
      if (active()) attachTrack(track, publication, participant);
    });
    r.on('trackUnsubscribed', track => {
      if (g === generation) detachTrack(track);
    });
    r.on('trackPublished', (publication, participant) => {
      if (!active() || publication?.kind !== 'audio') return;
      const want = nearby.has(participant?.identity);
      if (publication.isDesired !== want) publication.setSubscribed?.(want);
    });
    r.on('participantDisconnected', participant => {
      if (!active()) return;
      const id = participant?.identity;
      for (const [track, entry] of [...audioNodes.entries()]) {
        if (entry.id === id) detachTrack(track);
      }
      if (nearby.delete(id)) syncPermissionsAndSubscriptions(r, nearby);
    });
    r.on('audioPlaybackChanged', () => {
      if (active() && r.canPlaybackAudio === false) fail('voiceBlocked');
    });
  };

  const sync = (force = false) => {
    if (state !== 'on' || !room) return;
    const now = Date.now();
    if (!force && now - lastUpdate < UPDATE_INTERVAL_MS) return;
    lastUpdate = now;
    if (!(players instanceof Map)) {
      fail('voiceLost');
      return;
    }
    const next = new Set();
    for (const [id, peer] of players) {
      if (id === me.id) continue;
      if (peerDistance(me, peer) <= VOICE_MAX_DISTANCE) next.add(id);
    }
    for (const [track, entry] of [...audioNodes.entries()]) {
      if (!next.has(entry.id)) {
        detachTrack(track);
      } else {
        track.setVolume?.(voiceVolume(peerDistance(me, players.get(entry.id))));
      }
    }
    const changed = next.size !== nearby.size || [...next].some(id => !nearby.has(id));
    if (force || changed) {
      nearby = next;
      syncPermissionsAndSubscriptions(room, nearby);
    }
  };

  const toggle = () => {
    if (state !== 'off') {
      stop();
      return;
    }
    const g = ++generation;
    setState('connecting');
    try {
      context = new AudioContext();
      context.resume?.().catch(() => {});
    } catch {
      fail('voiceBlocked');
      return;
    }
    (async () => {
      try {
        // Capture once before requesting a token or opening a room connection.
        const media = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false,
        });
        if (g !== generation) {
          for (const track of media.getTracks()) track.stop();
          return;
        }
        const mediaTrack = media.getAudioTracks()[0];
        if (!mediaTrack) {
          for (const track of media.getTracks()) track.stop();
          throw new Error('No microphone track');
        }
        stream = media;
        mediaTrack.addEventListener?.('ended', () => {
          if (g === generation) fail('voiceLost');
        }, { once: true });

        const sdk = await loadSDK();
        if (g !== generation) return;
        const credentials = await requestToken();
        if (g !== generation) return;

        const r = new sdk.Room({
          adaptiveStream: false,
          dynacast: false,
          webAudioMix: { audioContext: context },
        });
        room = r;
        bindEvents(r, g);
        await r.connect(credentials.url, credentials.token, { autoSubscribe: false });
        if (g !== generation) {
          r.disconnect?.();
          return;
        }
        if (r.startAudio) {
          try { await r.startAudio(); } catch (e) {
            if (g === generation && (e?.name === 'NotAllowedError' || r.canPlaybackAudio === false)) {
              fail('voiceBlocked');
              return;
            }
          }
        }
        if (g !== generation) return;
        if (r.canPlaybackAudio === false) {
          fail('voiceBlocked');
          return;
        }
        // Default deny before publishing so distant players cannot subscribe.
        r.localParticipant?.setTrackSubscriptionPermissions?.(false, []);
        const local = new sdk.LocalAudioTrack(mediaTrack, undefined, false);
        localTrack = local;
        const source = sdk.Track?.Source?.Microphone ?? 'microphone';
        await r.localParticipant.publishTrack(local, { source });
        if (g !== generation) return;
        setState('on');
        sync(true);
      } catch (err) {
        if (g !== generation) return;
        const denied = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
        fail(denied ? 'voiceDenied' : 'voiceFailed');
      }
    })();
  };

  return {
    toggle,
    stop,
    update: () => sync(false),
    get state() { return state; },
  };
}
