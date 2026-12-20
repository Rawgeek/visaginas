import { languagePicker, onLanguage, t } from '../locale.js';
import { gameText, jacketNames, labels, locations as placeLabels } from './game-strings.js';

const icon = path => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${path}</svg>`;
const icons = {
  microphone: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-3 0h6"/>',
  micOff: '<path d="M9 5a3 3 0 0 1 6 0v6m-6-2v3a3 3 0 0 0 4.5 2.6M5 10v2a7 7 0 0 0 11.9 5M19 13v-3m-7 9v3m-3 0h6M3 3l18 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.1"/>',
  sound: '<path d="M3 9v6h4l5 4V5L7 9H3Zm13-.5a5 5 0 0 1 0 7m2.5-9.5a8.5 8.5 0 0 1 0 12"/>',
  mute: '<path d="M3 9v6h4l5 4V5L7 9H3Zm13 1 5 5m0-5-5 5"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  exit: '<path d="M11 4H5v16h6m-1-8h11m-4-4 4 4-4 4"/>',
  time: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  players: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M16 5a3 3 0 0 1 0 6m2 3a4 4 0 0 1 3 4v2"/>',
  speed: '<path d="M4 18a9 9 0 1 1 16 0H4Zm8-3 4-5M5.5 12l2 1m4.5-7v2m4.5 5 2-1"/>',
  damage: '<path d="M12 3 2 20h20L12 3Zm0 6v5m0 3v.1"/>',
  brake: '<circle cx="12" cy="12" r="6"/><path d="M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14m-7-10v4m0 2v.1"/>',
  use: '<path d="M8 13V6a1.5 1.5 0 0 1 3 0v6-2a1.5 1.5 0 0 1 3 0v2-1a1.5 1.5 0 0 1 3 0v2-1a1.5 1.5 0 0 1 3 0v3c0 3-1 5-3 6H10l-5-6a1.5 1.5 0 0 1 2-2l1 1Z"/>',
};

const jackets = ['#e59c41', '#397ac0', '#3fa87a', '#bd475a', '#9255bd', '#e5ebe6'];

const styles = `
.vg-play {
  --ink: #f2f8f1;
  --muted: #bbcfcc;
  --accent: #ffcf89;
  --glass: #11282ced;
  --line: #d8eeea40;
  --top: max(10px, env(safe-area-inset-top));
  --bottom: max(10px, env(safe-area-inset-bottom));
  --left: max(10px, env(safe-area-inset-left));
  --right: max(10px, env(safe-area-inset-right));
  position: fixed; inset: 0; z-index: 11; pointer-events: none;
  color: var(--ink); font: 500 13px/1.4 system-ui, sans-serif;
}
.vg-play *, .vg-play *::before, .vg-play *::after { box-sizing: border-box; }
.vg-play [hidden] { display: none !important; }
.vg-play .panel, .vg-play .join {
  background: var(--glass); color: var(--ink); border: 1px solid var(--line);
  border-radius: 13px; box-shadow: 0 4px 18px #00161438;
}
.vg-play button {
  pointer-events: auto; color: inherit; font: 650 13px/1.2 system-ui, sans-serif;
  display: inline-grid; place-items: center; min-height: 44px; min-width: 44px;
  border: 1px solid transparent; border-radius: 9px; padding: 0 11px;
  background: transparent; cursor: pointer; touch-action: manipulation;
}
.vg-play button:hover { background: #f2f8f121; }
.vg-play button:focus-visible, .vg-play :is(input,select):focus-visible {
  outline: 2px solid var(--accent); outline-offset: 2px;
}
.vg-play .join {
  pointer-events: auto; margin: auto; width: min(420px, calc(100% - 2 * max(var(--left), var(--right))));
  max-height: calc(100% - 2 * max(var(--top), var(--bottom)));
  padding: clamp(17px, 5vw, 30px); overflow: auto;
  background: #132e32; background-image: linear-gradient(155deg,#214248 0%,#132e32 65%);
}
.vg-play .join::backdrop { background: #091b22a8; }
.vg-play svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.65; stroke-linecap: round; stroke-linejoin: round; }
.vg-play .join-head { display: grid; grid-template-columns: 1fr auto; gap: 8px; align-items: start; }
.vg-play .lang-picker {
  position: relative; display: inline-grid; place-items: center; width: 44px; height: 44px;
  border-radius: 9px; flex: none; pointer-events: auto;
}
.vg-play .lang-picker select {
  position: absolute; inset: 0; width: 100%; height: 100%; padding: 0;
  margin: 0; opacity: 0; cursor: pointer;
}
.vg-play .lang-picker:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
.vg-play .join summary { width: fit-content; min-height: 28px; padding: 3px; cursor: pointer; color: var(--muted); }
.vg-play .join details label { margin-top: 4px; }
.vg-play .join h2 { color: var(--accent); font-size: clamp(28px, 7vw, 38px); line-height: 1.1; letter-spacing: -.045em; font-weight: 720; }
.vg-play .join p { margin: 9px 0 0; color: var(--muted); }
.vg-play .join-fields { display: grid; gap: 12px; margin-top: 20px; }
.vg-play .join label { display: grid; gap: 5px; font-weight: 650; }
.vg-play .join :is(input, select) {
  appearance: auto; width: 100%; min-height: 44px; height: auto; margin: 0;
  padding: 8px 11px; border: 1px solid var(--line); border-radius: 8px;
  background: #0d2428; color: var(--ink); font: 500 16px/1.3 system-ui, sans-serif;
}
.vg-play .join input { cursor: text; }
.vg-play .join-footer { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; }
.vg-play button.primary { color: #172a29; background: var(--accent); padding-inline: 18px; }
.vg-play button.primary:hover { background: #ffe0ac; }
.vg-play button:disabled { opacity: .66; cursor: default; }
.vg-play .join p[role="alert"] { color: #ffd0bf; }
.vg-play .menu-content { display: grid; gap: 12px; margin-top: 12px; }
.vg-play .menu-section { display: grid; gap: 8px; align-content: start; min-width: 0; }
.vg-play .menu-section h3 { font-size: 14px; }
.vg-play .setting-row { display: flex; align-items: center; justify-content: space-between; gap: 5px; }
.vg-play .menu-section input[type="range"] { appearance: auto; min-height: 25px; padding: 0; accent-color: var(--accent); cursor: pointer; }
.vg-play .swatches { display: flex; gap: 5px; border: none; padding: 0; min-width: 0; }
.vg-play .swatches legend { margin-bottom: 5px; font-weight: 650; }
.vg-play .swatches label {
  flex: 1 1 34px; max-width: 44px; height: 38px; min-width: 20px; position: relative;
  border-radius: 8px; background: var(--swatch);
}
.vg-play .swatches input { position: absolute; inset: 0; height: 100%; opacity: 0; cursor: pointer; }
.vg-play .swatches label:has(:checked) { box-shadow: inset 0 0 0 2px #132e32, inset 0 0 0 4px white; }
.vg-play .swatches label:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
.vg-play .menu-footer { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 5px; margin-top: 12px; }
.vg-play .menu-footer > div { display: flex; gap: 5px; }
.vg-play .menu-footer [data-action="exit"] { color: #ffd0bf; }

.vg-play .status {
  position: absolute; top: calc(var(--top) + 56px); right: var(--right);
  width: min(305px, calc(100% - var(--left) - var(--right) - 102px));
  max-height: calc(100% - var(--top) - var(--bottom) - 110px);
  pointer-events: auto; overflow: auto; padding: 11px 13px;
}
.vg-play .status dl { display: grid; gap: 6px; }
.vg-play .status dl > div { display: grid; grid-template-columns: auto 1fr auto; gap: 8px; align-items: center; }
.vg-play .status dl svg { width: 17px; height: 17px; color: var(--accent); }
.vg-play .status dt { color: var(--muted); }
.vg-play .status dd { margin: 0; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
.vg-play .keys { margin-top: 9px; padding-top: 8px; border-top: 1px solid var(--line); color: var(--muted); font-size: 12px; }
.vg-play .actions { position: absolute; top: var(--top); right: var(--right); display: flex; align-items: center; padding: 2px; }
.vg-play .actions button { padding: 0; }
.vg-play .actions .lang-picker { pointer-events: auto; }
.vg-play .actions button[aria-pressed="true"], .vg-play .actions button[aria-expanded="true"] { color: var(--accent); }
.vg-play .actions [data-action="voice"][aria-pressed="true"] { background: var(--accent); color: #172a29; }
@media (max-width: 360px) {
  .vg-play .actions:has([data-action="voice"]:not([hidden])) .lang-picker { display: none; }
}
.vg-play .radar {
  position: absolute; top: var(--top); left: var(--left);
  width: clamp(100px, 19vw, 142px); padding: 2px; overflow: hidden;
}
.vg-play .radar canvas { display: block; width: 100%; height: auto; border-radius: 10px; }
.vg-play .notice {
  position: absolute; bottom: calc(var(--bottom) + 42px); left: 50%; translate: -50% 0;
  text-align: center; width: max-content; max-width: min(460px, calc(100% - var(--left) - var(--right) - 130px));
  padding: 7px 10px; overflow-wrap: anywhere;
}
.vg-play .notice:empty { visibility: hidden; }
.vg-play .stick, .vg-play .gameplay { position: absolute; bottom: calc(var(--bottom) + 35px); }
.vg-play .touch { display: none; }
.vg-play .stick {
  pointer-events: auto; touch-action: none; user-select: none;
  left: var(--left); width: 102px; height: 102px; border-radius: 50%;
  place-items: center; background: #11282cd9;
}
.vg-play .stick::before {
  content: ''; position: absolute; inset: 15px; border-radius: 50%;
  border: 1px dashed var(--line);
}
.vg-play .thumb {
  position: relative; width: 38px; height: 38px; border-radius: 50%; pointer-events: none;
  background: #ffcf89df; border: 1px solid #ffe6be; box-shadow: 0 2px 8px #091c25a0;
}
.vg-play .gameplay { right: var(--right); display: flex; gap: 7px; }
.vg-play .gameplay button { min-height: 54px; min-width: 54px; touch-action: none; user-select: none; border-color: var(--line); border-radius: 16px; }
.vg-play .gameplay [data-action="use"] { color: var(--accent); }
.vg-play .gameplay button:active, .vg-play .gameplay button.held { color: #172a29; background: var(--accent); }
@media (any-pointer: coarse) {
  #app.in-game > canvas, .vg-play .session { touch-action: none; }
  .vg-play .touch { display: grid; }
  .vg-play .notice { bottom: calc(var(--bottom) + 145px); max-width: min(420px, calc(100% - var(--left) - var(--right))); }
}
@media (max-height: 490px) {
  .vg-play .join { padding: 14px 18px; }
  .vg-play .join-fields, .vg-play .join-footer { margin-top: 12px; }
  .vg-play .menu-content { grid-template-columns: 1fr 1.1fr; gap: 12px; }
  .vg-play .radar { width: clamp(94px, 20vh, 108px); }
  .vg-play .stick { width: 84px; height: 84px; }
  .vg-play .thumb { width: 32px; height: 32px; }
}
@media (any-pointer: coarse) and (max-height: 490px) {
  .vg-play .notice { bottom: calc(var(--bottom) + 44px); max-width: calc(100% - var(--left) - var(--right) - 225px); }
}

`;

const markup = `
<dialog class="join" aria-labelledby="vg-play-title" aria-describedby="vg-play-description">
  <form>
    <div class="join-head">
      <h2 id="vg-play-title" data-text="title" tabindex="-1" autofocus></h2>
    </div>
    <p id="vg-play-description" data-text="intro"></p>
    <div class="join-fields">
      <label><span data-text="name"></span><input name="playerName" maxlength="36" autocomplete="off"></label>
      <details>
        <summary data-text="location"></summary>
        <label><select name="startLocation" data-label="location"></select></label>
      </details>
    </div>
    <p role="alert" hidden></p>
    <div class="join-footer">
      <button type="button" data-action="cancel" data-text="back"></button>
      <button class="primary" type="submit" data-text="join"></button>
    </div>
  </form>
</dialog>
<dialog class="join game-menu" aria-labelledby="vg-play-menu-title">
  <form>
    <h2 id="vg-play-menu-title" data-text="menu" tabindex="-1" autofocus></h2>
    <div class="menu-content">
      <section class="menu-section">
        <h3 data-text="settings"></h3>
        <div class="setting-row"><span data-text="soundSetting"></span><button type="button" data-action="menu-sound" aria-pressed="false">${icon(icons.sound)}</button></div>
        <div class="setting-row menu-language"></div>
        <label class="camera-zoom"><span data-text="zoom"></span><input name="zoom" type="range" min=".8" max="1.4" step=".05" value="1"></label>
        <button type="button" data-action="recover" data-text="recover"></button>
      </section>
      <section class="menu-section">
        <h3 data-text="profile"></h3>
        <label><span data-text="name"></span><input name="nick" maxlength="36" autocomplete="off"></label>
        <fieldset class="swatches">
          <legend data-text="jacket"></legend>
          ${jackets.map((paint, index) => `<label style="--swatch:${paint}"><input type="radio" name="skin" value="${index}"></label>`).join('')}
        </fieldset>
      </section>
    </div>
    <p role="alert" hidden></p>
    <div class="menu-footer">
      <button type="button" data-action="exit" data-text="exit"></button>
      <div>
        <button type="button" data-action="resume" data-text="resume"></button>
        <button class="primary" type="submit" data-text="save"></button>
      </div>
    </div>
  </form>
</dialog>
<dialog class="join voice-consent" aria-labelledby="vg-voice-title" aria-describedby="vg-voice-note">
  <h2 id="vg-voice-title" data-text="voiceTitle"></h2>
  <p id="vg-voice-note" data-text="voiceNote"></p>
  <div class="join-footer">
    <button type="button" data-action="voice-cancel" data-text="voiceCancel" autofocus></button>
    <button type="button" class="primary" data-action="voice-accept" data-text="voiceAccept"></button>
  </div>
</dialog>
<section class="session" data-label="controls" tabindex="-1" hidden>
  <div class="radar panel">
    <canvas width="244" height="244" role="img" data-label="radar"></canvas>
  </div>
  <div class="actions panel" role="group" data-label="options">
    <button type="button" data-action="info" data-label="info" aria-expanded="false" aria-controls="vg-play-status">${icon(icons.info)}</button>
    <button type="button" data-action="sound" aria-pressed="false">${icon(icons.sound)}</button>
    <button type="button" data-action="voice" data-label="voiceStart" aria-pressed="false" hidden>${icon(icons.micOff)}</button>
    <button type="button" data-action="menu" data-label="menu" aria-haspopup="dialog">${icon(icons.menu)}</button>
  </div>
  <div class="status panel" id="vg-play-status" role="region" data-label="info" hidden>
    <dl>
      <div>${icon(icons.time)}<dt data-text="time"></dt><dd class="clock">14:00</dd></div>
      <div>${icon(icons.players)}<dt data-text="players"></dt><dd class="count">1</dd></div>
      <div>${icon(icons.speed)}<dt data-text="speed"></dt><dd class="speed"></dd></div>
      <div class="condition" hidden>${icon(icons.damage)}<dt data-text="damage"></dt><dd>0%</dd></div>
    </dl>
    <p class="keys" data-text="keyboard"></p>
  </div>
  <div class="notice panel" role="status"></div>
  <div class="touch stick panel" aria-hidden="true"><span class="thumb"></span></div>
  <div class="gameplay" role="group" data-label="controls">
    <button type="button" class="touch panel" data-action="brake" hidden>${icon(icons.brake)}</button>
    <button type="button" class="panel" data-action="use" hidden>${icon(icons.use)}</button>
  </div>
</section>`;

const markerPaint = {
  car: '#97b4af85', bus: '#d5b58ab5', bike: '#a2c3a89c',
  kayak: '#a7d0e3a6', pedal: '#a7d0e3a6', row: '#a7d0e3a6', ball: '#d9c992b0',
};

function makeRadar(canvas, data) {
  const pen = canvas.getContext('2d');
  if (!pen) return () => {};

  function cache(rings, width = 0) {
    const path = new Path2D();
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const ring of rings) {
      if (!ring || ring.length < (width ? 4 : 6)) continue;
      path.moveTo(ring[0], ring[1]);
      for (let i = 0; i < ring.length; i += 2) {
        const x = ring[i], z = ring[i + 1];
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, z);
        bottom = Math.max(bottom, z);
        if (i) path.lineTo(x, z);
      }
      if (!width) path.closePath();
    }
    const margin = width ? (width + 4) / 2 : 0;
    return {path, width, left: left - margin, right: right + margin, top: top - margin, bottom: bottom + margin};
  }

  const fillLayers = [
    ['#254a40', (data.forest || []).map(p => cache([p]))],
    ['#7a7256', (data.beach || []).map(p => cache([p]))],
    ['#275d73', (data.water || []).map(w => cache([w.outer, ...(w.holes || [])]))],
    ['#415556', (data.parking || []).map(p => cache([p]))],
    ['#5e6b5e', (data.plazas || []).map(o => cache([o.p]))],
    ['#355749', (data.pitches || []).map(o => cache([o.p]))],
  ];
  const buildings = (data.buildings || []).map(b => cache([b.p, ...(b.holes || [])]));
  const paths = (data.paths || []).map(r => cache([r.p], Math.max(2.6, r.w || 0)));
  const roads = (data.roads || []).map(r => cache([r.p], Math.max(4.2, r.w || 0)));
  const reach = 128, size = canvas.width, center = size / 2, scale = center / reach;
  let nextDraw = -Infinity;
  return (player, markers, t) => {
    if (t < nextDraw && t > nextDraw - .4) return;
    nextDraw = t + .1;
    const west = player.x - reach, east = player.x + reach;
    const north = player.z - reach, south = player.z + reach;
    const visible = shape => shape.right >= west && shape.left <= east &&
      shape.bottom >= north && shape.top <= south;

    pen.fillStyle = '#1d393b';
    pen.fillRect(0, 0, size, size);
    pen.save();
    pen.translate(center, center);
    pen.scale(scale, scale);
    pen.translate(-player.x, -player.z);
    for (const [color, shapes] of fillLayers) {
      pen.fillStyle = color;
      for (const shape of shapes) if (visible(shape)) pen.fill(shape.path, 'evenodd');
    }
    pen.fillStyle = '#4d6665';
    for (const b of buildings) if (visible(b)) pen.fill(b.path, 'evenodd');

    pen.lineCap = 'round';
    pen.lineJoin = 'round';
    pen.strokeStyle = '#71887e';
    for (const p of paths) {
      if (!visible(p)) continue;
      pen.lineWidth = p.width;
      pen.stroke(p.path);
    }
    const nearbyRoads = roads.filter(visible);
    pen.strokeStyle = '#192f33';
    for (const r of nearbyRoads) {
      pen.lineWidth = r.width + 3.2;
      pen.stroke(r.path);
    }
    pen.strokeStyle = '#95aaa0';
    for (const r of nearbyRoads) {
      pen.lineWidth = r.width;
      pen.stroke(r.path);
    }
    pen.restore();

    // Reserve one subdued traffic marker per small patch. Peer markers stay distinct.
    const patches = new Set(), peers = [];
    for (const mark of markers) {
      if (mark.x < west || mark.x > east || mark.z < north || mark.z > south) continue;
      const x = (mark.x - player.x) * scale, y = (mark.z - player.z) * scale;
      if (mark.kind === 'peer') {
        peers.push([x, y]);
        continue;
      }
      const color = markerPaint[mark.kind];
      if (!color || mark.kind === 'car' && mark.id?.startsWith('park')) continue;
      const patch = `${Math.floor(mark.x / 11)},${Math.floor(mark.z / 11)}`;
      if (patches.has(patch)) continue;
      patches.add(patch);
      pen.fillStyle = color;
      pen.beginPath();
      pen.arc(center + x, center + y, mark.kind === 'bus' ? 4 : 3, 0, Math.PI * 2);
      pen.fill();
    }

    pen.save();
    pen.translate(center, center);
    pen.lineWidth = 2.5;
    pen.strokeStyle = '#132729';
    pen.fillStyle = '#9af4dd';
    for (const [x, y] of peers) {
      pen.beginPath();
      pen.moveTo(x, y - 8);
      pen.lineTo(x + 8, y);
      pen.lineTo(x, y + 8);
      pen.lineTo(x - 8, y);
      pen.closePath();
      pen.stroke();
      pen.fill();
    }

    pen.strokeStyle = '#132729';
    pen.lineWidth = 6;
    pen.beginPath();
    pen.moveTo(0, 6 - center);
    pen.lineTo(0, 19 - center);
    pen.stroke();
    pen.strokeStyle = '#e4ede4';
    pen.lineWidth = 2.5;
    pen.stroke();

    pen.rotate(Math.PI - player.a);
    pen.beginPath();
    pen.moveTo(0, -17);
    pen.lineTo(11, 12);
    pen.lineTo(0, 8);
    pen.lineTo(-11, 12);
    pen.closePath();
    pen.fillStyle = '#ffcf89';
    pen.strokeStyle = '#101f23';
    pen.lineWidth = 4;
    pen.lineJoin = 'round';
    pen.stroke();
    pen.fill();
    pen.restore();
  };
}

const handled = new Set([
  'KeyA', 'KeyD', 'KeyS', 'KeyW', 'ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp',
  'Space', 'KeyE', 'Escape', 'KeyM',
]);

function validName(name) {
  const length = Array.from(name).length;
  return length >= 1 && length <= 18 && !/[\p{C}\p{Zl}\p{Zp}]/u.test(name);
}

const nameKey = 'visaginas.playerName';
function rememberName(name) {
  try { localStorage.setItem(nameKey, name); } catch { /* Storage may be disabled. */ }
}

export function createHUD(ctx, {locations, join, exit, recover, use, mute, toggleVoice, profile, zoom}) {
  const previousFocus = document.activeElement;
  const root = document.createElement('div');
  const sheet = document.createElement('style');
  sheet.textContent = styles;
  root.className = 'vg-play';
  root.innerHTML = markup;
  root.append(sheet);
  document.body.append(root);
  const find = selector => root.querySelector(selector);
  const dialog = find('dialog'), form = dialog.querySelector('form'), session = find('.session');
  const menu = find('.game-menu'), profileForm = menu.querySelector('form');
  const menuButton = find('[data-action="menu"]'), profileAlert = menu.querySelector('[role="alert"]');
  const nick = profileForm.elements.nick, camera = profileForm.elements.zoom;
  const skins = [...menu.querySelectorAll('[name="skin"]')];
  camera.closest('label').hidden = typeof zoom !== 'function';
  const playerName = form.elements.playerName, location = form.elements.startLocation;
  try {
    const saved = localStorage.getItem(nameKey)?.trim();
    if (saved && validName(saved)) playerName.value = saved;
  } catch { /* Joining works without storage. */ }
  const alert = dialog.querySelector('[role="alert"]'), submit = dialog.querySelector('[type="submit"]');
  const info = find('[data-action="info"]'), status = find('.status');
  const mic = find('[data-action="voice"]'), consent = find('.voice-consent');
  const credit = document.querySelector('.tools .credit');
  if (credit) status.append(credit.cloneNode(true));
  if (!zoom) status.querySelector('.keys').dataset.text = 'touchHelp';
  const soundButtons = [...root.querySelectorAll('[data-action$="sound"]')], brake = find('[data-action="brake"]');
  const interact = find('[data-action="use"]');
  const clock = find('.clock'), count = find('.count'), speed = find('.speed');
  const condition = find('.condition'), damage = condition.querySelector('dd');
  const notice = find('.notice');
  const stick = find('.stick'), thumb = find('.thumb');
  const drawRadar = makeRadar(find('canvas'), ctx.DATA);
  for (const item of locations) location.add(new Option(item.name, item.id));
  find('.join-head').append(languagePicker());
  find('.actions').append(languagePicker());
  find('.menu-language').append(languagePicker());

  const input = {steer: 0, throttle: 0, brake: false};
  const listeners = new AbortController();
  const keys = new Set();
  let active = false, disposed = false;
  let stickId = null, brakeId = null, useId = null, touchX = 0, touchY = 0;
  let noticeTimer, noticeMessage = '', errorMessage = '', action = '', kmh = 0;
  let driving = false, muted = false, profileError = '';
  let voiceAccepted = false;

  function label(element, text) {
    element.setAttribute('aria-label', text);
    if (element instanceof HTMLButtonElement) element.title = text;
  }
  function localize() {
    for (const node of root.querySelectorAll('[data-text]')) {
      const key = node === submit && submit.disabled ? 'joining' : node.dataset.text;
      node.textContent = t(...labels[key]);
    }
    for (const node of root.querySelectorAll('[data-label]')) label(node, t(...labels[node.dataset.label]));
    playerName.placeholder = t(...labels.nameHint);
    for (const [index, skin] of skins.entries()) label(skin, t(...jacketNames[index]));
    profileAlert.textContent = profileError ? t(...labels[profileError]) : '';
    find('.menu-language').querySelector('select').title = t('Язык', 'Kalba');
    for (const [index, item] of locations.entries()) {
      location.options[index].textContent = placeLabels[item.id] ? t(...placeLabels[item.id]) : item.name;
    }
    for (const button of soundButtons) label(button, t(...labels[muted ? 'unmute' : 'sound']));
    label(brake, t(...labels.brake));
    label(interact, action ? gameText(action) : t(...labels.use));
    speed.textContent = `${kmh} ${t(...labels.unit)}`;
    alert.textContent = errorMessage === 'nameError' ? t(...labels.nameError) : gameText(errorMessage);
    notice.textContent = gameText(noticeMessage);
  }
  const unsubscribe = onLanguage(localize);
  localize();
  function on(target, event, handler, capture = false) {
    target.addEventListener(event, handler, {signal: listeners.signal, capture});
  }
  function syncInput() {
    const right = keys.has('KeyD') || keys.has('ArrowRight');
    const left = keys.has('KeyA') || keys.has('ArrowLeft');
    const forward = keys.has('KeyW') || keys.has('ArrowUp');
    const backward = keys.has('KeyS') || keys.has('ArrowDown');
    input.absolute = stickId !== null;
    input.steer = input.absolute ? touchX : Number(right) - Number(left);
    input.throttle = input.absolute ? touchY : Number(forward) - Number(backward);
    input.brake = driving && (keys.has('Space') || brakeId !== null);
    brake.classList.toggle('held', input.brake);
  }
  function resetStick() {
    stickId = null;
    touchX = 0;
    touchY = 0;
    thumb.style.transform = '';
    syncInput();
  }
  function resetInputs() {
    keys.clear();
    if (stickId !== null && stick.hasPointerCapture(stickId)) stick.releasePointerCapture(stickId);
    if (brakeId !== null && brake.hasPointerCapture(brakeId)) brake.releasePointerCapture(brakeId);
    if (useId !== null && interact.hasPointerCapture(useId)) interact.releasePointerCapture(useId);
    brakeId = null;
    useId = null;
    resetStick();
  }
  function moveStick(event) {
    const bounds = stick.getBoundingClientRect(), radius = bounds.width * .29;
    const dx = event.clientX - bounds.left - bounds.width / 2;
    const dy = event.clientY - bounds.top - bounds.height / 2;
    const distance = Math.hypot(dx, dy);
    const travel = Math.min(distance, radius);
    const gain = Math.max(0, (travel / radius - .11) / .89);
    touchX = gain * dx / (distance || 1);
    touchY = -gain * dy / (distance || 1);
    thumb.style.transform = `translate(${travel * dx / (distance || 1)}px, ${travel * dy / (distance || 1)}px)`;
    syncInput();
  }
  on(stick, 'pointerdown', event => {
    if (!active || stickId !== null || event.button !== 0) return;
    event.preventDefault();
    stickId = event.pointerId;
    stick.setPointerCapture(stickId);
    moveStick(event);
  });
  on(stick, 'pointermove', event => {
    if (event.pointerId === stickId) moveStick(event);
  });
  on(brake, 'pointerdown', event => {
    if (!active || !driving || brakeId !== null || event.button !== 0) return;
    event.preventDefault();
    brakeId = event.pointerId;
    brake.setPointerCapture(brakeId);
    syncInput();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    on(stick, type, event => {
      if (event.pointerId === stickId) resetStick();
    });
    on(brake, type, event => {
      if (event.pointerId !== brakeId) return;
      brakeId = null;
      syncInput();
    });
  }
  on(interact, 'pointerdown', event => {
    if (!active || useId !== null || event.button !== 0) return;
    event.preventDefault();
    useId = event.pointerId;
    interact.setPointerCapture(useId);
  });
  on(interact, 'pointerup', event => {
    if (event.pointerId !== useId) return;
    useId = null;
    if (interact.contains(document.elementFromPoint(event.clientX, event.clientY))) use();
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    on(interact, type, event => {
      if (event.pointerId === useId) useId = null;
    });
  }
  on(interact, 'click', event => {
    if (event.detail === 0) use();
  });

  function toggleSound() {
    muted = mute();
    for (const button of soundButtons) {
      button.innerHTML = icon(muted ? icons.mute : icons.sound);
      label(button, t(...labels[muted ? 'unmute' : 'sound']));
      button.setAttribute('aria-pressed', String(muted));
    }
  }
  function voiceState(state) {
    mic.dataset.label = state === 'on' ? 'voiceStop' : state === 'connecting' ? 'voiceAbort' : 'voiceStart';
    label(mic, t(...labels[mic.dataset.label]));
    mic.setAttribute('aria-pressed', String(state === 'on'));
    mic.setAttribute('aria-busy', String(state === 'connecting'));
    mic.innerHTML = icon(state === 'on' ? icons.microphone : state === 'connecting' ? icons.time : icons.micOff);
  }
  on(mic, 'click', () => {
    if (muted) return notify('voiceMuted');
    if (voiceAccepted) return toggleVoice();
    resetInputs();
    consent.showModal();
  });
  on(find('[data-action="voice-cancel"]'), 'click', () => consent.close());
  on(find('[data-action="voice-accept"]'), 'click', () => {
    consent.close();
    voiceAccepted = true;
    toggleVoice();
  });
  on(window, 'keydown', event => {
    if (!active || menu.open || consent.open || !handled.has(event.code) || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.code !== 'Escape' && event.target instanceof Element &&
        (event.target.closest('select, input') ||
         event.code === 'Space' && event.target.closest('button:not([data-action="brake"])'))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    keys.add(event.code);
    syncInput();
    if (event.repeat) return;
    if (event.code === 'Escape') showMenu();
    if (event.code === 'KeyE') use();
    if (event.code === 'KeyM') toggleSound();
  }, true);
  on(window, 'keyup', event => {
    if (!active || !keys.delete(event.code)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    syncInput();
  }, true);
  on(window, 'blur', resetInputs);
  on(document, 'visibilitychange', () => {
    if (document.hidden) resetInputs();
  });
  on(dialog, 'cancel', event => {
    event.preventDefault();
    exit();
  });
  on(find('[data-action="cancel"]'), 'click', exit);
  on(find('[data-action="exit"]'), 'click', exit);
  function showMenu() {
    if (menu.open) return;
    resetInputs();
    nick.value = ctx.me?.name || playerName.value.trim();
    skins[ctx.me?.skin ?? 0].checked = true;
    profileError = '';
    profileAlert.hidden = true;
    menu.showModal();
  }
  function closeMenu() {
    menu.close();
    menuButton.focus({preventScroll: true});
  }
  on(menu, 'cancel', event => {
    event.preventDefault();
    closeMenu();
  });
  on(menuButton, 'click', showMenu);
  on(find('[data-action="resume"]'), 'click', closeMenu);
  on(find('[data-action="recover"]'), 'click', () => {
    closeMenu();
    recover();
  });
  for (const button of soundButtons) on(button, 'click', toggleSound);
  on(camera, 'input', () => zoom?.(camera.valueAsNumber));
  on(profileForm, 'submit', event => {
    event.preventDefault();
    const name = nick.value.trim();
    if (validName(name) && profile?.(name, Number(profileForm.elements.skin.value))) {
      closeMenu();
      return;
    }
    profileError = validName(name) ? 'profileError' : 'nameError';
    profileAlert.textContent = t(...labels[profileError]);
    profileAlert.hidden = false;
    nick.focus();
  });
  on(info, 'click', () => {
    status.hidden = !status.hidden;
    info.setAttribute('aria-expanded', String(!status.hidden));
  });
  on(form, 'submit', event => {
    event.preventDefault();
    if (submit.disabled) return;
    const name = playerName.value.trim();
    if (!validName(name)) {
      errorMessage = 'nameError';
      alert.textContent = t(...labels.nameError);
      alert.hidden = false;
      playerName.focus();
      return;
    }
    alert.hidden = true;
    submit.disabled = true;
    submit.textContent = t(...labels.joining);
    join(name, location.value);
  });
  dialog.showModal();

  function setText(element, value) {
    if (element.textContent !== value) element.textContent = value;
  }
  function notify(text) {
    if (disposed) return;
    noticeMessage = text;
    notice.textContent = gameText(text);
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => {
      noticeMessage = '';
      notice.textContent = '';
    }, 3600);
  }

  return {
    input,
    resetInputs,
    rememberName,
    voiceState,
    start(hasVoice) {
      if (disposed || active) return;
      mic.hidden = !hasVoice || !navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection;
      active = true;
      dialog.close();
      session.hidden = false;
      session.focus({preventScroll: true});
    },
    error(text) {
      if (disposed) return;
      if (active) {
        notify(text);
        return;
      }
      errorMessage = text;
      alert.textContent = gameText(text);
      alert.hidden = false;
      submit.disabled = false;
      submit.textContent = t(...labels.join);
    },
    notify,
    update({player, vehicle, people, hours, prompt: nextAction = '', markers = [], t: elapsed = 0}) {
      if (!active || !player) return;
      const minutes = Math.floor(((hours % 24 + 24) % 24) * 60);
      setText(clock, `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`);
      setText(count, String(people));
      kmh = Math.round(Math.abs(vehicle?.v ?? player.v) * 3.6);
      setText(speed, `${kmh} ${t(...labels.unit)}`);
      const damaged = Number.isFinite(vehicle?.damage);
      condition.hidden = !damaged;
      if (damaged) setText(damage, `${Math.round(vehicle.damage * 100)}%`);
      if (driving !== (player.mode === 'drive')) {
        driving = player.mode === 'drive';
        brake.hidden = !driving;
        resetInputs();
      }
      if (action !== nextAction) {
        action = nextAction;
        interact.hidden = !action;
        label(interact, action ? gameText(action) : t(...labels.use));
      }
      drawRadar(player, markers, elapsed);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      active = false;
      resetInputs();
      clearTimeout(noticeTimer);
      listeners.abort();
      unsubscribe();
      if (consent.open) consent.close();
      if (menu.open) menu.close();
      if (dialog.open) dialog.close();
      root.remove();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({preventScroll: true});
    },
  };
}
