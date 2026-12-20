const GRAVITY = 9.81;
const TICK = 1 / 60;
const HOLD_INTERVAL = 1 / 8;
const MOTION_KEYS = ['x', 'y', 'z', 'vx', 'vy', 'vz'];
const COURT_RULES = {
  playground: { name: 'Playground', hit: 'Throw ball', radius: .23, color: 0xe6584b, seam: 0xf4e7a3, bounce: .6 },
  basketball: { name: 'Basketball court', hit: 'Shoot basket', radius: .19, color: 0xe98039, seam: 0x452521, bounce: .72 },
  football: { name: 'Football pitch', hit: 'Kick ball', radius: .20, color: 0xf1eee4, seam: 0x303744, bounce: .48 },
  tennis: { name: 'Tennis court', hit: 'Hit ball', radius: .14, color: 0xdafa60, seam: 0xfff4dd, bounce: .7 },
};

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function spotAt(x, z, kind, name, options = {}) {
  return { x, z, kind, name: name || COURT_RULES[kind].name, ...options };
}

function courtSpots(ctx) {
  const spots = [];
  const at = (point, u, v) => {
    const [x, z] = point(u, v);
    return { x, z };
  };
  for (const p of ctx.DATA.pitches) {
    if (p.t === 'stadium' && p.name === 'Visagino stadionas') {
      const point = (u, v) => ctx.onTrack(v, u);
      const [x, z] = point(0, 0);
      const targets = [-1, 1].map(end => {
        const goal = at(point, end * 52, 0);
        const direction = at(point, end * 53, 0);
        return { ...goal, nx: direction.x - goal.x, nz: direction.z - goal.z, half: 3.66,
          y: ctx.terrainY(goal.x, goal.z) + .18 + 2.44 };
      });
      spots.push(spotAt(x, z, 'football', p.name, { targets, home: at(point, -41, 0), range: 78 }));
      continue;
    }
    const kind = p.sp === 'soccer' ? 'football' : p.sp;
    if (p.t !== 'pitch' || !['basketball', 'football', 'tennis'].includes(kind)) continue;
    const pts = [];
    for (let i = 0; i < p.p.length; i += 2) pts.push([p.p[i], p.p[i + 1]]);
    const { c, L, W } = ctx.rectOf(pts);
    const x = (c[0][0] + c[2][0]) / 2, z = (c[0][1] + c[2][1]) / 2;
    const ux = (c[1][0] - c[0][0]) / L, uz = (c[1][1] - c[0][1]) / L;
    const point = (u, v) => [x + ux * u - uz * v, z + uz * u + ux * v];
    if (kind === 'tennis') {
      const net = { x, z, nx: ux, nz: uz, half: 6.4, y: ctx.terrainY(x, z) + 1.22 };
      spots.push(spotAt(x, z, kind, p.name, { net, home: at(point, -7.8, 0), range: 26 }));
    } else if (kind === 'basketball') {
      const paired = Math.hypot(x - 868, z + 1366) < 5;
      const street = Math.hypot(x - 890, z + 801) < 5 || Math.hypot(x - 759, z + 611) < 5;
      for (const shift of paired ? [-L / 4, L / 4] : [0]) {
        const place = paired ? (u, v) => point(shift - v, u) : point;
        const limit = Math.min(14, (paired ? W : L) / 2 - 1.05);
        const targets = (street ? [-1] : [-1, 1]).map(end => {
          const post = at(place, end * (limit + .55), 0);
          return { ...at(place, end * (limit - 1.66), 0), y: ctx.terrainY(post.x, post.z) +
            (p.s === 'sand' ? .22 : .18) + 3.05 };
        });
        const [cx, cz] = place(0, 0);
        spots.push(spotAt(cx, cz, kind, p.name || (paired ? 'Verdenės basketball court' : ''),
          { targets, home: at(place, -limit * .45, 0), range: L / 2 + 15 }));
      }
    } else {
      const large = L > 70, limit = L / 2 - (large ? 2.4 : 1.45);
      const targets = [-1, 1].map(end => {
        const goal = at(point, end * limit, 0);
        return { ...goal, nx: end * ux, nz: end * uz, half: large ? 3.66 : 1.5,
          y: ctx.terrainY(goal.x, goal.z) + .18 + (large ? 2.44 : 2) };
      });
      spots.push(spotAt(x, z, kind, p.name, { targets, home: at(point, -limit + (large ? 11 : 6), 0), range: L / 2 + 18 }));
    }
  }
  return spots;
}

function playgroundSpots(ctx) {
  const spots = [];
  for (const h of ctx.DATA.heroes) {
    if (h.k !== 'playground') continue;
    const { x, z } = h;
    const near = (u, v) => Math.hypot(x - u, z - v) < 1;
    let play = [x, z, '', 'hop', 'Jump and play'];
    if (near(-302, -1197)) play = [-295.94, -1202.6, 'Festivalio playground', 'swing', 'Ride swing'];
    if (near(950, -340)) play = [x + 1.35, z - 3.1, 'Statybininkų playground', 'swing', 'Ride swing'];
    if (near(387, -1107)) play = [x + 3.3, z + 1.25, 'Partizanų playground', 'swing', 'Ride swing'];
    if (near(311, -992)) play = [316, -969, 'Vilties playground', 'hop', 'Play hopscotch'];
    if (near(712, -479)) play = [x - 8.3, z - 1.05, 'Domino playground', 'climb', 'Climb rope pyramid'];
    if (near(378, -348)) play = [372, -349, 'Lakeside adventure playground', 'balance', 'Balance on rope course'];
    const [px, pz, name, action, label] = play;
    spots.push(spotAt(px, pz, 'playground', name, { action, label, home: { x: x + 1, z: z + 2.1 }, range: 25 }));
  }
  // These pads and equipment are modeled from the city references in index.html.
  spots.push(spotAt(248 + .9 * Math.cos(.38), -301 - .9 * Math.sin(.38), 'playground', 'Beach playground',
    { action: 'swing', label: 'Ride swing', angle: .38, home: { x: 245, z: -297 }, range: 25 }));
  spots.push(spotAt(1036, 28, 'playground', 'Jaunystės playground',
    { action: 'hop', label: 'Jump and play', home: { x: 1037, z: 30 }, range: 25 }));
  return spots;
}

export function createActivities(ctx) {
  const { THREE, group, link, me, players } = ctx;
  const spots = [...courtSpots(ctx), ...playgroundSpots(ctx)];
  const layer = new THREE.Group();
  layer.name = 'Activity balls';
  group.add(layer);
  const sphere = new THREE.SphereGeometry(1, 14, 10);
  const seamGeometry = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 28 }, (_, i) => {
    const a = 2 * Math.PI * i / 28;
    return new THREE.Vector3(1.006 * Math.cos(a), 1.006 * Math.sin(a), 0);
  }));
  const materials = Object.fromEntries(Object.entries(COURT_RULES).map(([kind, rules]) => [kind, {
    sphere: new THREE.MeshStandardMaterial({ color: rules.color, roughness: .72 }),
    seam: new THREE.LineBasicMaterial({ color: rules.seam }),
  }]));
  let pending = '', playing = false, disposed = false, nextSync = 0, generation = 0;
  const restAt = (ball, at) => ({ ...ball.spot.home, y: groundLevel(ball, ball.spot.home), vx: 0, vy: 0, vz: 0, at });
  function groundLevel(ball, point) {
    return Math.max(ctx.ground(point.x, point.z), ctx.terrainY(point.x, point.z) + .22) + ball.rules.radius;
  }
  const balls = spots.map((spot, i) => {
    if (ctx.solid(spot.home.x, spot.home.z, .2) || ctx.inWater(spot.home.x, spot.home.z)) {
      spot.home = { x: spot.x, z: spot.z };
    }
    const rules = COURT_RULES[spot.kind], material = materials[spot.kind];
    const mesh = new THREE.Mesh(sphere, material.sphere);
    mesh.scale.setScalar(rules.radius);
    for (const yaw of (spot.kind === 'tennis' ? [0] : [0, Math.PI / 2])) {
      const seam = new THREE.LineLoop(seamGeometry, material.seam);
      seam.rotation.y = yaw;
      mesh.add(seam);
    }
    layer.add(mesh);
    const ball = { id: `ball${i}`, kind: spot.kind, spot, rules, owner: '', mesh, localShotAt: null };
    seed(ball, restAt(ball, 0));
    return ball;
  });
  const byId = new Map(balls.map(ball => [ball.id, ball]));

  function setPose(ball, state) {
    ball.x = state.x;
    ball.y = state.y;
    ball.z = state.z;
    ball.mesh.position.set(state.x, state.y, state.z);
  }

  function seed(ball, state) {
    ball.state = state;
    ball.physics = { ...state };
    ball.ticks = 0;
    ball.scored = false;
    ball.bounced = false;
    ball.settled = !state.vx && !state.vy && !state.vz && state.y <= groundLevel(ball, state);
    ball.mesh.rotation.set(0, 0, 0);
    setPose(ball, state);
  }

  function heldState(ball, player, now) {
    const dx = Math.sin(player.a), dz = Math.cos(player.a);
    const foot = ball.kind === 'football';
    const hand = foot ? null : ctx.hand?.(player.id);
    if (hand) return { x: hand.x, y: hand.y, z: hand.z, vx: 0, vy: 0, vz: 0, at: now };
    return { x: player.x + dx * .69 + dz * (foot ? .05 : .32),
      y: ctx.ground(player.x, player.z) + (foot ? .34 : 1.16),
      z: player.z + dz * .69 - dx * (foot ? .05 : .32), vx: 0, vy: 0, vz: 0, at: now };
  }

  function launch(ball) {
    if (ball.owner !== me.id || me.ball !== ball.id) return;
    const now = link.elapsed(), shot = heldState(ball, me, now), { spot } = ball;
    const dx = Math.sin(me.a), dz = Math.cos(me.a);
    const power = { football: [14, 2.9], basketball: [7.6, 7.4], tennis: [13, 4.7], playground: [8.5, 5.5] }[ball.kind];
    shot.vx = dx * power[0];
    shot.vz = dz * power[0];
    shot.vy = power[1];
    let target = null, best = -Infinity;
    if (spot.net && distance(shot, spot) < 15) {
      const { nx, nz } = spot.net;
      const end = (shot.x - spot.x) * nx + (shot.z - spot.z) * nz < 0 ? 1 : -1;
      if ((dx * nx + dz * nz) * end > -.25) {
        target = { x: spot.x + end * nx * 6.8, z: spot.z + end * nz * 6.8 };
        target.y = groundLevel(ball, target);
      }
    }
    for (const goal of spot.targets || []) {
      const d = distance(shot, goal);
      if (d <= 1.1 || d >= (ball.kind === 'football' ? 21 : 13)) continue;
      if (goal.nx !== undefined && (shot.x - goal.x) * goal.nx + (shot.z - goal.z) * goal.nz >= 0) continue;
      const facing = (dx * (goal.x - shot.x) + dz * (goal.z - shot.z)) / d;
      const score = facing - d * .03;
      if (facing < .32 || score <= best) continue;
      target = ball.kind === 'football' ? { ...goal, y: goal.y - 1.15 } : goal;
      best = score;
    }
    if (target) {
      const d = distance(shot, target);
      const duration = ball.kind === 'basketball' ? Math.max(1.1, d / 8) :
        ball.kind === 'football' ? Math.max(.35, d / 15) : Math.max(1.05, d / 13);
      shot.vx = (target.x - shot.x) / duration;
      shot.vz = (target.z - shot.z) / duration;
      shot.vy = (target.y - shot.y) / duration + GRAVITY * duration / 2;
    }
    me.ball = '';
    me.action = 'throw';
    ball.owner = '';
    ball.localShotAt = shot.at;
    seed(ball, shot);
    link.release(ball.id, shot);
    ctx.sound('throw');
  }

  function score(ball, text) {
    if (ball.scored) return;
    ball.scored = true;
    if (ball.localShotAt === ball.state.at) {
      ctx.notify(text);
      ctx.sound('ball', 1);
    }
  }

  function crossing(goal, before, after) {
    const a = (before.x - goal.x) * goal.nx + (before.z - goal.z) * goal.nz;
    const b = (after.x - goal.x) * goal.nx + (after.z - goal.z) * goal.nz;
    if ((a < 0 && b < 0) || (a > 0 && b > 0) || a === b) return null;
    const t = a / (a - b);
    return { outward: b > a, x: before.x + (after.x - before.x) * t, z: before.z + (after.z - before.z) * t,
      y: before.y + (after.y - before.y) * t };
  }

  function advance(ball, now) {
    // All clients replay the release snapshot at the same fixed tick boundaries.
    const elapsed = Math.max(0, now - ball.state.at);
    const limit = Math.min(Math.floor(elapsed / TICK), 720);
    const body = ball.physics, { spot, rules } = ball;
    for (; ball.ticks < limit && !ball.settled; ball.ticks++) {
      const before = { x: body.x, y: body.y, z: body.z };
      body.x += body.vx * TICK;
      body.z += body.vz * TICK;
      body.y += (body.vy - GRAVITY * TICK / 2) * TICK;
      body.vy -= GRAVITY * TICK;
      if (spot.net) {
        const hit = crossing(spot.net, before, body);
        if (hit && distance(hit, spot.net) < spot.net.half && hit.y < spot.net.y + rules.radius) {
          body.x = before.x;
          body.z = before.z;
          body.vx *= -.27;
          body.vz *= -.27;
        }
      }
      if (!ball.scored) for (const goal of spot.targets || []) {
        if (ball.kind === 'basketball' && before.y > goal.y && body.y <= goal.y) {
          const t = (before.y - goal.y) / (before.y - body.y);
          if (distance(goal, { x: before.x + (body.x - before.x) * t, z: before.z + (body.z - before.z) * t }) < .32) score(ball, 'Basket!');
        } else if (ball.kind === 'football') {
          const hit = crossing(goal, before, body);
          if (hit?.outward && hit.y < goal.y && distance(hit, goal) < goal.half) {
            score(ball, 'Goal!');
            body.vx *= -.19;
            body.vz *= -.19;
          }
        }
      }
      if (distance(body, spot) > spot.range || ctx.inWater(body.x, body.z) || ctx.solid(body.x, body.z, rules.radius)) {
        Object.assign(body, restAt(ball, ball.state.at));
        ball.settled = true;
        break;
      }
      ball.mesh.rotation.x += (body.z - before.z) / rules.radius;
      ball.mesh.rotation.z -= (body.x - before.x) / rules.radius;
      const floor = groundLevel(ball, body);
      if (body.y > floor) continue;
      body.y = floor;
      if (body.vy < -1.5 && ball.ticks + 6 >= limit && distance(me, body) < 27) ctx.sound('bounce', .45);
      if (!ball.bounced && spot.net) {
        const { nx, nz } = spot.net;
        const startSide = (ball.state.x - spot.x) * nx + (ball.state.z - spot.z) * nz;
        const endSide = (body.x - spot.x) * nx + (body.z - spot.z) * nz;
        const across = (body.z - spot.z) * nx - (body.x - spot.x) * nz;
        if (startSide * endSide < 0 && Math.abs(endSide) < 11.885 && Math.abs(across) < 4.115) score(ball, 'In!');
      }
      ball.bounced = true;
      body.vx *= body.vy < -1.6 ? .75 : .95;
      body.vz *= body.vy < -1.6 ? .75 : .95;
      body.vy = body.vy < -1.6 ? -body.vy * rules.bounce : 0;
      ball.settled = !body.vy && Math.hypot(body.vx, body.vz) < .13;
    }
    if (limit === 720 && !ball.settled) {
      Object.assign(body, restAt(ball, ball.state.at));
      ball.settled = true;
    }
    setPose(ball, body);
  }

  async function pickUp(ball) {
    if (pending || disposed || ball.owner || me.ball || me.mode !== 'foot' || distance(me, ball) > 2.5) return;
    pending = ball.id;
    const attempt = generation;
    try {
      if (!await link.claim(ball.id)) return;
      const now = link.elapsed();
      if (disposed || attempt !== generation || me.mode !== 'foot' || distance(me, ball) > 3.1) {
        link.release(ball.id, { ...ball.physics, at: now });
        return;
      }
      ball.owner = me.id;
      me.ball = ball.id;
      const state = heldState(ball, me, now);
      seed(ball, state);
      nextSync = now + HOLD_INTERVAL;
      link.sync(ball.id, state);
      ctx.sound('pickup', .65);
    } catch {
      if (!disposed) ctx.notify('Ball is unavailable');
    } finally {
      pending = '';
    }
  }

  function stopPlaying() {
    playing = false;
    me.mode = 'foot';
    me.action = '';
  }

  function near(player) {
    if (player.mode === 'play' && playing) return { label: 'Stop playing', distance: 0, use: stopPlaying };
    if (player.mode !== 'foot') return null;
    const held = byId.get(player.ball);
    if (held?.owner === player.id) return { label: held.rules.hit, distance: 0, use: () => launch(held) };
    let best = null;
    for (const spot of spots) {
      if (spot.kind !== 'playground') continue;
      const d = distance(spot, player);
      if (d > 3.7 || (best && d >= best.distance) || ctx.solid(spot.x, spot.z, .2)) continue;
      best = { label: spot.label, distance: d, use() {
        if (me.mode !== 'foot' || me.ball || distance(spot, me) > 3.7) return;
        Object.assign(me, { x: spot.x, z: spot.z, a: spot.angle || 0, v: 0, mode: 'play', action: spot.action });
        playing = true;
        if (spot.action === 'swing' || spot.action === 'hop') ctx.sound(spot.action);
      } };
    }
    if (pending) return best;
    for (const ball of balls) {
      if (ball.owner || ball.y > ctx.ground(player.x, player.z) + 1.75) continue;
      const d = distance(player, ball);
      if (d <= 2.5 && (!best || d < best.distance)) best = { label: 'Pick up ball', distance: d, use: () => pickUp(ball) };
    }
    return best;
  }

  function apply({ id, owner, state }) {
    const ball = byId.get(id);
    if (!ball || disposed || (owner === me.id && ball.owner === me.id)) return;
    if (state && (!Number.isFinite(state.at) || !MOTION_KEYS.every(key => Number.isFinite(state[key])))) return;
    if (ball.owner === me.id && me.ball === id && owner !== me.id) me.ball = '';
    const sameMotion = state && MOTION_KEYS.every(key => state[key] === ball.state[key]);
    // The relay stamps its own release time while preserving the shot pose and velocity.
    const ownShot = !owner && !ball.owner && sameMotion && ball.localShotAt === ball.state.at;
    const scored = ownShot && ball.scored;
    if (ball.owner === (owner || '') && sameMotion && ball.state.at === state.at) return;
    ball.owner = owner || '';
    ball.localShotAt = ownShot ? state.at : null;
    if (state) seed(ball, state);
    ball.scored = scored;
  }

  function step(_dt, t) {
    for (const ball of balls) {
      if (!ball.owner) {
        if (!ball.settled) advance(ball, t);
        continue;
      }
      const player = players.get(ball.owner);
      if (!player) continue;
      const state = heldState(ball, player, t);
      setPose(ball, state);
      if (player.id === me.id && t >= nextSync && me.ball === ball.id) {
        nextSync = t + HOLD_INTERVAL;
        link.sync(ball.id, state);
      }
    }
  }

  function release() {
    generation++;
    const held = byId.get(me.ball);
    if (held?.owner === me.id) {
      const drop = heldState(held, me, link.elapsed());
      held.owner = '';
      seed(held, drop);
      link.release(held.id, drop);
    }
    me.ball = '';
    if (playing) stopPlaying();
  }

  function dispose() {
    disposed = true;
    release();
    layer.removeFromParent();
    sphere.dispose();
    seamGeometry.dispose();
    for (const material of Object.values(materials)) {
      material.sphere.dispose();
      material.seam.dispose();
    }
  }

  return { spots, balls, near, step, apply, release, dispose };
}
