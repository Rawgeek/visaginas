import assert from 'node:assert/strict';
import test from 'node:test';
import { createVoice, voiceVolume } from './voice.js';

function fakeMedia() {
  const listeners = new Map();
  let stopped = 0;
  const track = {
    stop() { stopped++; },
    addEventListener(type, fn) { listeners.set(type, fn); },
  };
  return {
    get stopped() { return stopped; },
    end() { listeners.get('ended')?.(); },
    stream: { getTracks: () => [track], getAudioTracks: () => [track] },
  };
}

function makeFakeSDK() {
  let lastRoom = null;
  let createLocalCalls = 0;
  let publishedTracks = 0;
  let localStopped = 0;

  class LocalAudioTrack {
    constructor(mediaTrack) { this.mediaTrack = mediaTrack; }
    stop() { localStopped++; }
  }

  class Room {
    constructor(options) {
      this.options = options;
      this.events = new Map();
      this.remoteParticipants = new Map();
      this.disconnected = 0;
      this.permissionUpdates = [];
      this.published = [];
      this.localParticipant = {
        setTrackSubscriptionPermissions: (all, list) => {
          this.permissionUpdates.push({ all, list });
        },
        publishTrack: async (track, options) => {
          publishedTracks++;
          this.published.push({ track, options });
        },
      };
      lastRoom = this;
    }
    on(event, fn) { this.events.set(event, fn); }
    emit(event, ...args) { this.events.get(event)?.(...args); }
    async connect(url, token, options) {
      this.connectArgs = { url, token, options };
    }
    async startAudio() {}
    disconnect() { this.disconnected++; }
  }

  return {
    sdk: {
      Room,
      LocalAudioTrack,
      createLocalAudioTrack: async () => { createLocalCalls++; throw new Error('must not prompt twice'); },
    },
    get room() { return lastRoom; },
    get createLocalCalls() { return createLocalCalls; },
    get publishedTracks() { return publishedTracks; },
    get localStopped() { return localStopped; },
  };
}

function installBrowserGlobals(media) {
  const prevAudio = globalThis.AudioContext;
  const prevNav = globalThis.navigator;
  let getUserMediaCalls = 0;
  let closed = 0;
  globalThis.AudioContext = class {
    async resume() {}
    async close() { closed++; }
  };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      mediaDevices: {
        getUserMedia: async () => {
          getUserMediaCalls++;
          if (media instanceof Error) throw media;
          return media.stream;
        },
      },
    },
  });
  return {
    get getUserMediaCalls() { return getUserMediaCalls; },
    get contextClosed() { return closed; },
    restore() {
      globalThis.AudioContext = prevAudio;
      if (prevNav === undefined) delete globalThis.navigator;
      else Object.defineProperty(globalThis, 'navigator', { configurable: true, value: prevNav });
    },
  };
}

async function flush() {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

test('voiceVolume is full within 3m and silent at or beyond 28m', () => {
  assert.equal(voiceVolume(0), 1);
  assert.equal(voiceVolume(3), 1);
  assert.ok(Math.abs(voiceVolume(15.5) - 0.5) < 1e-9);
  assert.equal(voiceVolume(28), 0);
  assert.equal(voiceVolume(50), 0);
  assert.equal(voiceVolume(NaN), 0);
});

test('connects once, enforces default-deny, selectively subscribes, fades by distance, and cleans up', async () => {
  const media = fakeMedia();
  const globals = installBrowserGlobals(media);
  const fake = makeFakeSDK();
  const states = [];
  const notices = [];
  const me = { id: 'me', x: 0, z: 0 };
  const players = new Map([
    ['me', me],
    ['near', { id: 'near', x: 3, z: 0 }],
    ['mid', { id: 'mid', x: 15.5, z: 0 }],
    ['far', { id: 'far', x: 40, z: 0 }],
  ]);
  let tokenCalls = 0;

  try {
    const voice = createVoice({
      me,
      players,
      requestToken: async () => { tokenCalls++; return { url: 'wss://lk.example', token: 'tok' }; },
      onState: s => states.push(s),
      notify: k => notices.push(k),
    }, async () => fake.sdk);

    const makePub = () => ({
      kind: 'audio',
      isDesired: false,
      calls: [],
      setSubscribed(v) { this.isDesired = v; this.calls.push(v); },
    });
    const makeTrack = () => ({
      kind: 'audio',
      volumes: [],
      detached: 0,
      attach() { return { hidden: false, isConnected: true, remove() {} }; },
      detach() { this.detached++; return []; },
      setVolume(v) { this.volumes.push(v); },
    });

    voice.toggle();
    await flush();

    assert.equal(globals.getUserMediaCalls, 1);
    assert.equal(fake.createLocalCalls, 0);
    assert.equal(tokenCalls, 1);
    assert.equal(fake.publishedTracks, 1);
    assert.equal(fake.room.published[0].options?.source, 'microphone');
    assert.equal(fake.room.connectArgs.options.autoSubscribe, false);
    assert.ok(fake.room.options.webAudioMix?.audioContext);
    assert.deepEqual(states, ['connecting', 'on']);

    // Default deny before publishing, then allow only near/mid.
    assert.deepEqual(fake.room.permissionUpdates[0], { all: false, list: [] });

    const nearPub = makePub(), midPub = makePub(), farPub = makePub();
    fake.room.remoteParticipants.set('near', { identity: 'near', audioTrackPublications: new Map([['t1', nearPub]]) });
    fake.room.remoteParticipants.set('mid', { identity: 'mid', audioTrackPublications: new Map([['t2', midPub]]) });
    fake.room.remoteParticipants.set('far', { identity: 'far', audioTrackPublications: new Map([['t3', farPub]]) });

    // Force immediate re-sync after populating participants.
    const realNow = Date.now;
    Date.now = () => realNow() + 200;
    try {
      players.get('mid').x = 15.6;
      // Trigger trackPublished for newly arrived participants.
      fake.room.emit('trackPublished', nearPub, { identity: 'near' });
      fake.room.emit('trackPublished', midPub, { identity: 'mid' });
      fake.room.emit('trackPublished', farPub, { identity: 'far' });
      assert.equal(nearPub.isDesired, true);
      assert.equal(midPub.isDesired, true);
      assert.equal(farPub.isDesired, false);

      const nearTrack = makeTrack(), midTrack = makeTrack(), farTrack = makeTrack();
      fake.room.emit('trackSubscribed', nearTrack, nearPub, { identity: 'near' });
      fake.room.emit('trackSubscribed', midTrack, midPub, { identity: 'mid' });
      fake.room.emit('trackSubscribed', farTrack, farPub, { identity: 'far' });

      assert.equal(nearTrack.volumes.at(-1), 1);
      assert.ok(Math.abs(midTrack.volumes.at(-1) - (28 - 15.6) / 25) < 1e-9);
      assert.equal(farTrack.volumes.length, 0);
      assert.equal(farPub.isDesired, false);

      // Move mid beyond 28m -> detached and unsubscribed, permissions updated.
      players.get('mid').x = 35;
      voice.update();
      assert.equal(midTrack.detached, 1);
      assert.equal(midPub.isDesired, false);
      assert.deepEqual(fake.room.permissionUpdates.at(-1), {
        all: false,
        list: [{ participantIdentity: 'near', allowAll: true }],
      });
    } finally {
      Date.now = realNow;
    }

    voice.stop();
    assert.equal(media.stopped, 1);
    assert.equal(fake.localStopped, 1);
    assert.equal(fake.room.disconnected, 1);
    assert.equal(globals.contextClosed, 1);
    assert.equal(voice.state, 'off');
    assert.deepEqual(notices, []);
  } finally {
    globals.restore();
  }
});

test('denied microphone does not request token or open room', async () => {
  const err = Object.assign(new Error('denied'), { name: 'NotAllowedError' });
  const globals = installBrowserGlobals(err);
  const fake = makeFakeSDK();
  let tokenCalls = 0;
  const notices = [];
  try {
    const voice = createVoice({
      me: { id: 'me', x: 0, z: 0 },
      players: new Map(),
      requestToken: async () => { tokenCalls++; return { url: 'wss://lk.example', token: 'tok' }; },
      onState: () => {},
      notify: k => notices.push(k),
    }, async () => fake.sdk);

    voice.toggle();
    await flush();
    assert.equal(globals.getUserMediaCalls, 1);
    assert.equal(tokenCalls, 0);
    assert.equal(fake.room, null);
    assert.equal(voice.state, 'off');
    assert.deepEqual(notices, ['voiceDenied']);
  } finally {
    globals.restore();
  }
});

test('disconnect and track ended both stop voice and notify voiceLost', async () => {
  const media = fakeMedia();
  const globals = installBrowserGlobals(media);
  const fake = makeFakeSDK();
  const notices = [];
  try {
    const voice = createVoice({
      me: { id: 'me', x: 0, z: 0 },
      players: new Map(),
      requestToken: async () => ({ url: 'wss://lk.example', token: 'tok' }),
      onState: () => {},
      notify: k => notices.push(k),
    }, async () => fake.sdk);

    voice.toggle();
    await flush();
    assert.equal(voice.state, 'on');
    fake.room.emit('disconnected');
    assert.equal(voice.state, 'off');
    assert.equal(media.stopped, 1);
    assert.deepEqual(notices, ['voiceLost']);
  } finally {
    globals.restore();
  }
});

test('blocked audio playback stops microphone and notifies voiceBlocked', async () => {
  const media = fakeMedia();
  const globals = installBrowserGlobals(media);
  const fake = makeFakeSDK();
  const notices = [];
  try {
    const voice = createVoice({
      me: { id: 'me', x: 0, z: 0 },
      players: new Map(),
      requestToken: async () => ({ url: 'wss://lk.example', token: 'tok' }),
      onState: () => {},
      notify: k => notices.push(k),
    }, async () => fake.sdk);

    voice.toggle();
    await flush();
    assert.equal(voice.state, 'on');
    fake.room.canPlaybackAudio = false;
    fake.room.emit('audioPlaybackChanged');
    assert.equal(voice.state, 'off');
    assert.equal(media.stopped, 1);
    assert.equal(fake.room.disconnected, 1);
    assert.deepEqual(notices, ['voiceBlocked']);
  } finally {
    globals.restore();
  }
});
