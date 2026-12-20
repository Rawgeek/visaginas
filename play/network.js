function wirePose({ x, z, a, v, mode, vehicle = '', ball = '', action = '' }) {
  return { x, z, a, v, mode, vehicle, ball, action };
}

function wireState(id, state) {
  if (!state) return null;
  const { x, z } = state;
  if (id.startsWith('ball')) {
    const { y, vx, vy, vz, at } = state;
    return { x, z, y, vx, vy, vz, at };
  }
  const { a, v, damage, crush } = state;
  return { x, z, a, v, damage, crush: Array.from(crush ?? []) };
}

function wireEvent({ type, id, x, z, nx, nz, force, at }) {
  return { type, id, x, z, nx, nz, force, at };
}

export function connect(name, { onWelcome, onPlayer, onLeave, onObject, onEvent, onClose } = {}) {
  const endpoint = new URL('/3d-map/ws', window.location.href);
  endpoint.protocol = endpoint.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(endpoint);
  const pending = new Map();
  let request = 0;
  let ready = false;
  let closing = false;
  let worldAt = 0;
  let clientAt = null;
  let profileAt = -Infinity;
  let voiceRequest;

  function send(message, frequent = false) {
    if (!ready || socket.readyState !== WebSocket.OPEN) return false;
    if (socket.bufferedAmount > 128 * 1024) {
      if (!frequent) socket.close(4000, 'Connection stalled');
      return false;
    }
    socket.send(JSON.stringify(message));
    return true;
  }

  function finishClaim(req, ok) {
    const claim = pending.get(req);
    if (!claim) return;
    pending.delete(req);
    clearTimeout(claim.timeout);
    claim.resolve(ok);
  }

  function finishVoice(message) {
    if (!voiceRequest || message && voiceRequest.req !== message.req) return;
    clearTimeout(voiceRequest.timeout);
    const {resolve, reject} = voiceRequest;
    voiceRequest = null;
    if (message?.url && message.token) resolve({url: message.url, token: message.token});
    else reject(new Error('Voice unavailable'));
  }

  socket.addEventListener('open', () => {
    if (closing) return;
    const trimmed = Array.from(String(name).trim()).slice(0, 18).join('');
    socket.send(JSON.stringify({ type: 'join', name: trimmed }));
  });
  socket.addEventListener('message', ({ data }) => {
    if (closing) return;
    const message = JSON.parse(data);
    if (message.type === 'welcome') {
      const { id, players, objects, events, at } = message;
      worldAt = at;
      clientAt = performance.now();
      ready = true;
      onWelcome?.({ id, players, objects, events, voice: message.voice === true });
      return;
    }
    if (!ready) return;
    switch (message.type) {
      case 'voice': finishVoice(message); break;
      case 'player': onPlayer?.(message.player); break;
      case 'leave': onLeave?.(message.id); break;
      case 'object': onObject?.(message.object); break;
      case 'event': onEvent?.(message.event); break;
      case 'claim': finishClaim(message.req, message.ok); break;
    }
  });
  socket.addEventListener('close', event => {
    ready = false;
    finishVoice();
    for (const req of pending.keys()) finishClaim(req, false);
    onClose?.(event);
  });

  return {
    requestVoice() {
      finishVoice();
      request = (request % 0xffffffff) + 1;
      const req = request;
      return new Promise((resolve, reject) => {
        voiceRequest = {req, resolve, reject, timeout: setTimeout(finishVoice, 5000)};
        if (!send({type: 'voice', req})) finishVoice();
      });
    },
    pose(p) {
      send({ type: 'pose', pose: wirePose(p) }, true);
    },
    profile(name, skin) {
      const now = performance.now();
      if (now - profileAt < 650 || !send({ type: 'profile', name, skin })) return false;
      profileAt = now;
      return true;
    },
    claim(id) {
      if (pending.size >= 32) return Promise.resolve(false);
      request = (request % 0xffffffff) + 1;
      const req = request;
      if (!send({ type: 'claim', id, req })) return Promise.resolve(false);
      return new Promise(resolve => {
        const timeout = setTimeout(() => {
          // Ownership is unknown after a lost acknowledgement. Disconnect so
          // the relay releases any claim it may already have accepted.
          socket.close(4000, 'Claim timed out');
          finishClaim(req, false);
        }, 5000);
        pending.set(req, { resolve, timeout });
      });
    },
    sync(id, state) {
      send({ type: 'sync', id, state: wireState(id, state) }, true);
    },
    release(id, state) {
      send({ type: 'release', id, state: wireState(id, state) });
    },
    event(e) {
      send({ type: 'event', event: wireEvent(e) });
    },
    close() {
      closing = true;
      ready = false;
      socket.close();
    },
    elapsed() {
      return clientAt === null ? 0 : worldAt + (performance.now() - clientAt) / 1000;
    },
  };
}
