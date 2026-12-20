const BOATS = new Set(['kayak', 'pedal', 'row']);
const EFFECTS = {
  ball: [[0, 'sine', 192, 79, 0.13, 0.26]],
  bounce: [[0, 'sine', 157, 62, 0.11, 0.27]],
  pickup: [[0, 'sine', 535, 635, 0.11, 0.10]],
  throw: [[0, 'triangle', 275, 102, 0.14, 0.10]],
  hit: [[0, 'sine', 133, 57, 0.22, 0.31]],
  impact: [[0, 'triangle', 98, 43, 0.23, 0.27]],
  bell: [[0, 'sine', 943, 929, 0.55, 0.18], [0, 'sine', 1484, 1474, 0.22, 0.065]],
  board: [[0, 'sine', 310, 360, 0.12, 0.13], [0.065, 'triangle', 450, 505, 0.15, 0.065]],
  exit: [[0, 'triangle', 434, 392, 0.13, 0.07], [0.065, 'sine', 310, 283, 0.17, 0.12]],
  seat: [[0, 'triangle', 158, 76, 0.18, 0.075]],
  pedal: [[0, 'triangle', 223, 144, 0.055, 0.045]],
  swing: [[0, 'sine', 299, 349, 0.18, 0.045]],
  hop: [[0, 'sine', 233, 360, 0.16, 0.09]]
};

export function createAudio() {
  let context = null;
  let master = null;
  let engine = null;
  let engineFilter = null;
  let engineGain = null;
  let noise = null;
  let muted = false;
  let disposed = false;
  let cadence = 0;
  let activeKind = '';
  const voices = new Set();

  function unlock() {
    if (disposed) return;
    const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContext) return;
    try {
      if (!context) {
        context = new AudioContext();
        master = context.createGain();
        master.gain.value = muted ? 0 : 0.28;
        master.connect(context.destination);
        engine = context.createOscillator();
        engine.type = 'triangle';
        engineFilter = context.createBiquadFilter();
        engineFilter.type = 'lowpass';
        engineFilter.frequency.value = 120;
        engineGain = context.createGain();
        engineGain.gain.value = 0;
        engine.connect(engineFilter).connect(engineGain).connect(master);
        engine.start();
      }
      if (context.state !== 'running') return context.resume().catch(() => {});
    } catch {
      // Unsupported audio or a browser gesture restriction should not interrupt play.
    }
  }

  function mute() {
    muted = !muted;
    if (master && !disposed) {
      master.gain.setTargetAtTime(muted ? 0 : 0.28, context.currentTime, 0.035);
    }
    return muted;
  }

  function voice(source, start, duration, volume, filter) {
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.009);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter || gain);
    if (filter) filter.connect(gain);
    gain.connect(master);
    const disconnect = () => {
      source.onended = null;
      source.disconnect();
      gain.disconnect();
      if (filter) filter.disconnect();
      voices.delete(disconnect);
    };
    voices.add(disconnect);
    source.onended = disconnect;
    source.start(start);
    source.stop(start + duration + 0.01);
  }

  function splash(strength) {
    if (!noise) {
      noise = context.createBuffer(1, Math.ceil(context.sampleRate * 0.34), context.sampleRate);
      const channel = noise.getChannelData(0);
      for (let i = 0; i < channel.length; i++) channel[i] = 2 * Math.random() - 1;
    }
    const start = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(820, start);
    filter.frequency.exponentialRampToValueAtTime(300, start + 0.26);
    filter.Q.value = 0.58;
    voice(source, start, 0.30, 0.23 * strength, filter);
  }

  function sound(type, strength = 1) {
    if (disposed || muted || context?.state !== 'running' || voices.size >= 20) return;
    if (!Number.isFinite(strength) || strength <= 0) return;
    const amount = Math.max(0.08, Math.min(1, strength));
    if (type === 'splash' || type === 'paddle') {
      splash(amount);
      return;
    }
    const effect = Object.hasOwn(EFFECTS, type) && EFFECTS[type];
    if (!effect) return;
    for (const [delay, shape, from, to, duration, volume] of effect) {
      const start = context.currentTime + delay;
      const tone = context.createOscillator();
      tone.type = shape;
      tone.frequency.setValueAtTime(from, start);
      tone.frequency.exponentialRampToValueAtTime(to, start + duration);
      voice(tone, start, duration, volume * amount);
    }
  }

  function update(player, vehicle, dt) {
    if (disposed || context?.state !== 'running') return;
    const aboard = player?.mode === 'drive' || player?.mode === 'ride';
    const kind = aboard && vehicle ? vehicle.kind : '';
    const speed = kind ? Math.min(28, Math.abs(vehicle.v || 0)) : 0;
    const powered = kind === 'car' || kind === 'bus';
    const now = context.currentTime;
    const heavy = kind === 'bus';
    const pitch = (heavy ? 37 : 47) + speed * (heavy ? 3.2 : 4.1);
    engine.frequency.setTargetAtTime(pitch, now, 0.12);
    engineFilter.frequency.setTargetAtTime(pitch * 2.2, now, 0.14);
    engineGain.gain.setTargetAtTime(powered ? 0.055 + speed * 0.0035 : 0, now, 0.13);

    if (activeKind !== kind) {
      activeKind = kind;
      cadence = 0;
    }
    if (speed < 0.22 || (kind !== 'bike' && !BOATS.has(kind))) {
      cadence = 0;
      return;
    }
    // Quiet chains and paddle strokes accelerate as the player picks up speed.
    cadence -= dt;
    if (cadence <= 0) {
      sound(kind === 'bike' ? 'pedal' : 'paddle', Math.min(0.45, 0.10 + speed * 0.06));
      cadence = Math.max(0.22, 1.17 - speed * 0.15);
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const disconnect of voices) disconnect();
    if (engine) {
      engine.stop();
      engine.disconnect();
      engineFilter.disconnect();
      engineGain.disconnect();
    }
    if (master) master.disconnect();
    if (context && context.state !== 'closed') void context.close().catch(() => {});
    context = master = engine = engineFilter = engineGain = noise = null;
  }

  return {unlock, mute, sound, update, dispose};
}
