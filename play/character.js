// Joint pivots use local +z as forward. Walking speed travels in metres per second.
// Outfit colors follow the menu order. Hair pieces use the shared faceted sphere.
const OUTFITS = [
  {jacket: 0xe59c41, lining: 0x784a2e, trim: 0xffdc9a, skin: 0xf1bb8a, hair: 0x513227, pants: 0x32495d,
    cut: [[0, .112, -.047, .422, .28, .375], [-.063, .148, .124, .28, .12, .16, .29]]}, // Side part
  {jacket: 0x397ac0, lining: 0x243951, trim: 0xc4dcf1, skin: 0xa46c53, hair: 0x30272b, pants: 0x313844,
    cut: [[0, .126, -.026, .404, .29, .385], [0, .253, -.112, .184, .193, .19]]}, // Top knot
  {jacket: 0x3fa87a, lining: 0x235644, trim: 0xd2edac, skin: 0xd79568, hair: 0x8f5231, pants: 0x48413c,
    cut: [[0, .145, -.033, .417, .223, .369], [.04, .215, .064, .302, .168, .236, -.33]]}, // Swept quiff
  {jacket: 0xbd475a, lining: 0x552937, trim: 0xf2b4aa, skin: 0x774b3a, hair: 0x31272c, pants: 0x403447,
    cut: [[0, .111, -.042, .42, .31, .375], [0, .097, -.235, .171, .222, .229],
      [.14, .067, -.045, .16, .32, .27, .14], [-.14, .067, -.045, .16, .32, .27, -.14]]}, // Ponytail
  {jacket: 0x9255bd, lining: 0x47375e, trim: 0xe0c1f5, skin: 0xc58b70, hair: 0x432833, pants: 0x36364d,
    cut: [[0, .119, -.049, .432, .28, .38], [-.164, -.025, -.055, .163, .373, .269, .12],
      [.164, -.025, -.055, .163, .373, .269, -.12], [.024, .079, .134, .309, .103, .104, -.22]]}, // Bob
  {jacket: 0xe5ebe6, lining: 0x3a5c68, trim: 0x85bcca, skin: 0x965e46, hair: 0x352d36, pants: 0x31555d,
    cut: [[0, .127, -.047, .426, .27, .38], [-.12, .194, .081, .215, .198, .181, .21],
      [.026, .210, .073, .215, .198, .181, -.14], [.127, .169, .055, .194, .187, .18, -.29]]}, // Curls
];
const RIDERS = {
  bike: {hip: 1.075, x: 0, z: -.19, lean: .78},
  kayak: {hip: .30, x: 0, z: -.10, lean: .08},
  row: {hip: .46, x: 0, z: 0, lean: .14},
  pedal: {hip: .53, x: .30, z: -.22, lean: .10},
};
const HALF_PI = Math.PI / 2;
const TAU = Math.PI * 2;

function makeLabel(THREE, name, local) {
  const text = Array.from(name || 'Guest');
  const title = text.length > 24 ? text.slice(0, 23).join('') + '…' : text.join('');
  const canvas = document.createElement('canvas');
  const pen = canvas.getContext('2d');
  const font = '600 29px system-ui, sans-serif';
  pen.font = font;
  canvas.width = Math.max(80, Math.ceil(pen.measureText(title).width) + 36);
  canvas.height = 52;
  pen.beginPath();
  pen.roundRect(1, 1, canvas.width - 2, 50, 17);
  pen.fillStyle = local ? '#f9d881' : '#203346';
  pen.fill();
  pen.strokeStyle = local ? '#4d3929' : '#edede3';
  pen.lineWidth = 2;
  pen.stroke();
  pen.font = font;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillStyle = local ? '#30251e' : '#fff9ed';
  pen.fillText(title, canvas.width / 2, 26);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.minFilter = THREE.LinearFilter;
  const material = new THREE.SpriteMaterial({map, depthWrite: false, toneMapped: false});
  const sprite = new THREE.Sprite(material);
  sprite.center.y = 0;
  sprite.scale.set(canvas.width / 57, canvas.height / 57, 1);
  sprite.name = 'Player name';
  return sprite;
}

export function createCharacters(ctx) {
  const {THREE} = ctx;
  const characters = new Map();
  const container = new THREE.Group();
  container.name = 'Player avatars';
  ctx.group.add(container);

  const box = new THREE.BoxGeometry(1, 1, 1);
  const fabric = new THREE.CylinderGeometry(0.49, 0.41, 1, 8);
  const rounded = new THREE.SphereGeometry(0.5, 8, 5);
  const ringGeometry = new THREE.RingGeometry(0.87, 1.03, 36).rotateX(-HALF_PI);
  const borderGeometry = new THREE.RingGeometry(0.80, 1.10, 36).rotateX(-HALF_PI);
  const pointer = new THREE.Shape();
  pointer.moveTo(-0.34, -1.12);
  pointer.lineTo(0, -1.69);
  pointer.lineTo(0.34, -1.12);
  pointer.closePath();
  const pointerGeometry = new THREE.ShapeGeometry(pointer).rotateX(-HALF_PI);
  const gold = new THREE.MeshBasicMaterial({color: 0xffdf7a});
  const border = new THREE.MeshBasicMaterial({color: 0x37373c});
  const wool = new Map();
  function cloth(color) {
    if (!wool.has(color)) {
      wool.set(color, new THREE.MeshStandardMaterial({color, roughness: 0.86, flatShading: true}));
    }
    return wool.get(color);
  }

  function part(parent, geo, material, x, y, z, sx = 1, sy = 1, sz = 1) {
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    parent.add(mesh);
    return mesh;
  }

  function joint(parent, x, y, z) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    parent.add(pivot);
    return pivot;
  }

  function makeAvatar(player, local) {
    const outfitMeshes = {jacket: [], lining: [], trim: [], skin: [], hair: [], pants: []};
    function outfitPart(slot, parent, geometry, ...transform) {
      const mesh = part(parent, geometry, cloth(OUTFITS[0][slot]), ...transform);
      outfitMeshes[slot].push(mesh);
      return mesh;
    }
    const shoes = cloth(0x293441);
    const root = new THREE.Group();
    root.name = 'Player ' + player.id;
    container.add(root);
    const marker = joint(root, 0, 0.10, 0);
    marker.name = 'Local player marker';
    if (local) {
      part(marker, borderGeometry, border, 0, 0, 0);
      part(marker, ringGeometry, gold, 0, 0.006, 0);
      part(marker, pointerGeometry, border, 0, 0, -0.03, 1.21, 1, 1.04);
      part(marker, pointerGeometry, gold, 0, 0.007, 0);
    }
    const body = joint(root, 0, 0.87, 0);
    body.name = 'Articulated player';
    outfitPart('pants', body, fabric, 0, -0.028, 0, 0.46, 0.22, 0.32);
    outfitPart('jacket', body, fabric, 0, 0.275, 0, 0.59, 0.56, 0.42);
    outfitPart('trim', body, box, 0, 0.315, 0.188, 0.034, 0.43, 0.035);
    outfitPart('lining', body, rounded, 0, 0.49, -0.14, 0.41, 0.29, 0.26);
    outfitPart('trim', body, fabric, 0, 0.57, 0, 0.32, 0.12, 0.29);
    const head = joint(body, 0, 0.76, 0);
    outfitPart('skin', head, rounded, 0, 0, 0, 0.40, 0.43, 0.37);
    outfitPart('skin', head, rounded, 0, -0.01, 0.166, 0.079, 0.087, 0.081);
    const hairstyle = Array.from({length: 4}, () => outfitPart('hair', head, rounded, 0, 0, 0));
    const eyes = cloth(0x30252a);
    for (const side of [-1, 1]) {
      part(head, rounded, eyes, side * 0.083, 0.033, 0.166, 0.037, 0.045, 0.036);
      outfitPart('skin', head, rounded, side * 0.186, -0.01, -0.009, 0.078, 0.11, 0.078);
    }
    outfitPart('lining', body, rounded, 0, 0.295, -0.224, 0.37, 0.42, 0.245);
    outfitPart('trim', body, rounded, 0, 0.32, -0.339, 0.24, 0.076, 0.018);

    const limbs = [-1, 1].map(side => {
      const arm = joint(body, side * 0.292, 0.432, 0);
      outfitPart('jacket', arm, fabric, 0, -0.117, 0, 0.19, 0.29, 0.19);
      const elbow = joint(arm, 0, -0.253, 0);
      outfitPart('jacket', elbow, fabric, 0, -0.108, 0, 0.158, 0.245, 0.16);
      outfitPart('lining', elbow, fabric, 0, -0.223, 0, 0.15, 0.075, 0.15);
      outfitPart('skin', elbow, rounded, 0, -0.279, 0, 0.132, 0.157, 0.133);

      const leg = joint(body, side * 0.131, -0.062, 0);
      outfitPart('pants', leg, fabric, 0, -0.177, 0, 0.216, 0.402, 0.218);
      const knee = joint(leg, 0, -0.364, 0);
      outfitPart('pants', knee, fabric, 0, -0.156, 0, 0.176, 0.346, 0.178);
      part(knee, rounded, shoes, 0, -0.369, 0.057, 0.218, 0.154, 0.334);
      outfitPart('trim', knee, box, 0, -0.413, 0.081, 0.173, 0.036, 0.207);
      return {arm, elbow, leg, knee};
    });
    const grip = joint(limbs[1].elbow, 0.012, -0.41, 0.027);
    const handPosition = new THREE.Vector3();
    return {root, body, head, marker, grip, handPosition, limbs, local, outfitMeshes, hairstyle, skin: -1, name: null, label: null, phase: 0, ridePhase: 0, action: '', started: 0};
  }

  function reskin(avatar, skin) {
    if (!Number.isInteger(skin) || !OUTFITS[skin]) skin = 0;
    if (avatar.skin === skin) return;
    avatar.skin = skin;
    const style = OUTFITS[skin];
    for (const [slot, meshes] of Object.entries(avatar.outfitMeshes)) {
      const material = cloth(style[slot]);
      for (const mesh of meshes) mesh.material = material;
    }
    avatar.hairstyle.forEach((mesh, index) => {
      const shape = style.cut[index];
      mesh.visible = Boolean(shape);
      if (!shape) return;
      const [x, y, z, width, height, depth, roll = 0] = shape;
      mesh.position.set(x, y, z);
      mesh.scale.set(width, height, depth);
      mesh.rotation.z = roll;
    });
  }

  function poseRider(avatar, spec, kind, speed, dt) {
    const {body, head, limbs} = avatar;
    const cycle = kind === 'bike' || kind === 'pedal';
    const active = Math.min(1, speed / .65);
    avatar.ridePhase = (avatar.ridePhase + dt * Math.min(12, speed * (cycle ? 2.4 : 2.1))) % TAU;
    const stroke = active * Math.sin(avatar.ridePhase);
    body.position.set(spec.x, spec.hip, spec.z);
    body.rotation.set(spec.lean + (cycle ? 0 : stroke * .17), 0, kind === 'kayak' ? stroke * .115 : 0);
    head.rotation.set(-spec.lean * .67, 0, 0);

    limbs.forEach(({arm, elbow, leg, knee}, index) => {
      const side = index === 0 ? -1 : 1;
      arm.rotation.z = side * (kind === 'row' ? .37 : .04);
      arm.rotation.x = kind === 'bike' ? -1.58 : kind === 'pedal' ? -.43 : -.95 + stroke * side * .32;
      elbow.rotation.x = kind === 'bike' ? -.35 : kind === 'pedal' ? -1.28 : -1.09 + stroke * .20;
      leg.rotation.x = kind === 'bike' ? -.85 + stroke * side * .32 : -1.38 + (cycle ? stroke * side * .23 : 0);
      knee.rotation.x = kind === 'bike' ? 1.40 - stroke * side * .61 : kind === 'pedal' ? 1.39 - stroke * side * .49 : .56;
    });
  }

  function dropLabel(avatar) {
    if (!avatar.label) return;
    avatar.label.removeFromParent();
    avatar.label.material.map.dispose();
    avatar.label.material.dispose();
  }

  function draw(players, dt, t) {
    const active = new Set();
    for (const player of players) {
      const {id, x, z, a, mode} = player;
      active.add(id);
      const local = id === ctx.me?.id || id === ctx.me;
      let avatar = characters.get(id);
      if (avatar && avatar.local !== local) {
        dropLabel(avatar);
        avatar.root.removeFromParent();
        avatar = null;
      }
      if (!avatar) {
        avatar = makeAvatar(player, local);
        characters.set(id, avatar);
      }
      const {root, body, head, marker, limbs} = avatar;
      reskin(avatar, player.skin);
      if (player.name !== avatar.name || !avatar.label) {
        dropLabel(avatar);
        avatar.label = makeLabel(THREE, player.name, local);
        avatar.name = player.name;
        root.add(avatar.label);
      }

      const occupied = mode === 'ride' || mode === 'drive';
      const rider = occupied && Object.hasOwn(RIDERS, player.kind) ? RIDERS[player.kind] : null;
      let y = Number.isFinite(player.y) ? player.y : ctx.ground(x, z);
      if (rider) {
        if (player.kind !== 'bike' && Number.isFinite(ctx.waterY)) {
          y = ctx.waterY + .035 * Math.sin(t * 2.4 + x * .12);
        } else if (player.kind === 'bike' && !Number.isFinite(player.y)) {
          const dx = Math.sin(a) * .675, dz = Math.cos(a) * .675;
          y = (ctx.ground(x + dx, z + dz) + ctx.ground(x - dx, z - dz)) * .5 + .015;
        }
      }
      const seated = mode === 'sit';
      root.position.set(x, y, z);
      root.rotation.y = a;
      body.visible = !occupied || Boolean(rider);
      marker.visible = local && !occupied;
      let labelHeight = seated ? 1.7 : 2.15;
      if (occupied) labelHeight = rider ? rider.hip + 1.3 : player.vehicle === 'line' ? 3.75 : 2.55;
      avatar.label.position.y = Number.isFinite(player.labelY) ? player.labelY - y : labelHeight;

      if (player.action !== avatar.action) {
        avatar.action = player.action;
        avatar.started = t;
      }
      if (occupied) {
        if (rider) poseRider(avatar, rider, player.kind, Math.abs(player.v || 0), dt);
        continue;
      }

      const age = Math.max(0, t - avatar.started);
      const speed = mode === 'foot' ? Math.abs(player.v || 0) : 0;
      const stride = Math.min(1, speed / 3.7);
      avatar.phase = (avatar.phase + dt * Math.min(17, speed * 4.8)) % TAU;
      const wave = Math.sin(avatar.phase);
      const play = mode === 'play';
      const swing = play && player.action === 'swing';
      const balance = play && player.action === 'balance';
      const climb = play && player.action === 'climb';
      const hop = play && player.action === 'hop';
      const playWave = Math.sin(age * 5.2);
      const throws = player.action === 'throw' && age < 0.48;
      const stagger = player.action === 'hit' ? Math.max(0, 1 - age / 0.55) : 0;
      const holding = Boolean(player.ball && player.ball.trim());
      body.position.y = seated ? 0.59 : 0.87 + Math.abs(wave) * 0.07 * stride;
      if (swing) body.position.y = (ctx.terrainY?.(x, z) ?? y) - y + 0.78;
      body.position.x = 0;
      body.position.z = swing ? playWave * 0.10 : 0;
      if (hop) body.position.y += Math.abs(playWave) * 0.30;
      if (climb) body.position.y += (1 - Math.cos(age * 2.4)) * 0.23;
      if (play) avatar.label.position.y = body.position.y + 1.28;
      body.rotation.x = stride * 0.23 - stagger * 0.32 + (swing ? playWave * 0.21 : 0);
      body.rotation.z = stagger * 0.48 + (balance ? playWave * 0.2 : 0);
      head.rotation.set(0, wave * stride * 0.08, 0);

      limbs.forEach(({arm, elbow, leg, knee}, index) => {
        const side = index === 0 ? -1 : 1;
        const pace = wave * side;
        arm.rotation.z = side * (balance ? 1.32 : 0.16 + stagger * 0.9);
        arm.rotation.x = pace * stride * 0.88 - stagger * 0.65;
        elbow.rotation.x = -0.1 - stride * 0.83 * Math.max(0, -pace);
        leg.rotation.x = -pace * stride * 0.85;
        knee.rotation.x = Math.max(0, -pace) * stride * 0.93;
        if (seated || swing) {
          const kick = swing ? playWave * 0.34 : 0;
          leg.rotation.x = -HALF_PI + kick;
          knee.rotation.x = HALF_PI - kick * 2.1;
          arm.rotation.x = swing ? -1.4 : -0.55;
          elbow.rotation.x = swing ? -0.65 : -0.8;
        } else if (climb || hop) {
          const reach = climb ? 0.5 + Math.sin(age * 8 + side * HALF_PI) * 0.5 : Math.abs(playWave);
          arm.rotation.x = -0.9 - reach * 1.8;
          leg.rotation.x = -0.1 - reach * 0.75;
          knee.rotation.x = reach * 0.94;
        }
        if (index === 1 && (holding || throws)) {
          arm.rotation.x = throws ? -0.7 - 2.7 * Math.sin(Math.PI * age / 0.48) : -0.48;
          elbow.rotation.x = throws ? -0.3 : -1.13;
        }
      });
    }
    for (const [id, avatar] of characters) {
      if (!active.has(id)) {
        dropLabel(avatar);
        avatar.root.removeFromParent();
        characters.delete(id);
      }
    }
  }

  function hand(id) {
    const avatar = characters.get(id);
    if (!avatar?.body.visible) return null;
    return avatar.grip.getWorldPosition(avatar.handPosition);
  }

  function dispose() {
    for (const avatar of characters.values()) dropLabel(avatar);
    characters.clear();
    container.clear();
    container.removeFromParent();
    for (const geometry of [box, fabric, rounded, ringGeometry, borderGeometry, pointerGeometry]) geometry.dispose();
    for (const material of [gold, border, ...wool.values()]) material.dispose();
    wool.clear();
  }
  return {draw, hand, dispose};
}
