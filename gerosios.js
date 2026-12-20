// Park between Gerosios vilties and VKC Sedulina. Plan registered to Esri
// World Imagery z18 and checked against the Kalinin 2020 overhead and school
// September 2026 courtyard photographs.
const rowTop = [[185.1, -1018.7], [171.8, -1006.7], [170.7, -980.5], [184.4, -965.5]];
const rowLanding = [[190.7, -1012.8], [178.5, -1003.4], [177.7, -983.9], [190.2, -971.2]];
const rowLower = [[194.0, -1008.9], [183.0, -1000.7], [182.5, -986.7], [194.0, -975.6]];
const rowFoot = [[198.6, -1004.3], [189.5, -997.6], [189.3, -989.1], [198.8, -981.3]];
const stage = [[204.1, -1004.6], [208.6, -1007.0], [213.6, -1003.4],
  [213.6, -983.7], [208.4, -979.2], [204.1, -982.4]];
const runnerZ = -993.4;
const stageStair = 4.9;
const upperExit = [[181.1, -1021.5], [165.8, -1007.7], [164.8, -979.1], [181.2, -961.3]];
const stageApron = [[202.6, -1006.1], [208.9, -1011.1], [221.1, -1006.2],
  [221.1, -981.6], [209.1, -975.9], [202.6, -978.9]];
const footprint = [...upperExit, ...rowTop.slice(-1), ...stageApron.slice().reverse(), rowTop[0]];

function inside(x, z, ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i], [c, d] = ring[j];
    if ((b > z) !== (d > z) && x < a + (c - a) * (z - b) / (d - b)) hit = !hit;
  }
  return hit;
}

export function gerosiosFootprint(x, z) {
  return x >= 164.8 && x <= 221.1 && z >= -1021.5 && z <= -961.3 && inside(x, z, footprint);
}

const lerp = (a, b, t) => a + (b - a) * t;
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

export function gerosios({ THREE, scene, terrainY, inBuilding, benches }) {
  const group = new THREE.Group();
  group.name = 'Gerosios vilties amphitheatre';
  scene.add(group);

  const surfaces = [];
  const walls = [];
  const batches = new Map();
  const tint = new THREE.Color();
  const pavers = 0xb8b1a5, landingPavers = 0xbdb6a7, rose = 0xb47666;
  const riser = 0x92685d, cream = 0xc6baac, gray = 0x9d9b92, soil = 0x53483a;

  function triangle(a, b, c, color, tiled = false) {
    let batch = batches.get(tiled);
    if (!batch) {
      batch = { positions: [], colors: [], uv: [] };
      batches.set(tiled, batch);
    }
    tint.setHex(color);
    for (const [x, y, z] of [a, b, c]) {
      batch.positions.push(x, y, z);
      batch.colors.push(tint.r, tint.g, tint.b);
      batch.uv.push(x / .56, z / .56);
    }
  }

  function top(ring, elevation, color, tiled = true, walkable = true) {
    const contour = ring.map(([x, z]) => new THREE.Vector2(x, z));
    const vertices = ring.map(([x, z]) => [x, elevation(x, z), z]);
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, [])) {
      const a = vertices[i], b = vertices[j], c = vertices[k];
      triangle(a, c, b, color, tiled);
      if (walkable) {
        const den = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
        if (Math.abs(den) < 1e-7) continue;
        surfaces.push({ a, b, c, den });
      }
    }
  }

  function face(a, b, bottom, ceiling, color) {
    const point = ([x, z], y) => [x, y(x, z), z];
    const corners = [point(a, bottom), point(b, bottom), point(b, ceiling), point(a, ceiling)];
    triangle(corners[0], corners[1], corners[2], color);
    triangle(corners[0], corners[2], corners[3], color);
  }

  function wall(a, b, width, bottom, ceiling, color) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = (a[1] - b[1]) * width / (2 * len), dz = (b[0] - a[0]) * width / (2 * len);
    const ring = [[a[0] + dx, a[1] + dz], [b[0] + dx, b[1] + dz],
      [b[0] - dx, b[1] - dz], [a[0] - dx, a[1] - dz]];
    top(ring, ceiling, color, false, false);
    for (let i = 0; i < ring.length; i++) face(ring[i], ring[(i + 1) % ring.length], bottom, ceiling, color);
    walls.push(ring);
  }

  const base = terrainY(189, runnerZ) + .43;
  const floorY = (x, z) => base - .011 * (x - 189) + .002 * (z - runnerZ);
  const lowerY = (x, z) => floorY(x, z) + .78;
  const upperY = (x, z) => floorY(x, z) + 1.68;
  const subgrade = (x, z) => Math.min(terrainY(x, z), floorY(x, z)) - .08;

  function strip(back, front, ceiling, bottom, color, split = true) {
    for (let i = 0; i < back.length - 1; i++) {
      const a = back[i], b = back[i + 1], c = front[i], d = front[i + 1];
      if (i === 1 && split) {
        const edge = (p, q, z) => mix(p, q, (z - p[1]) / (q[1] - p[1]));
        const line = [runnerZ - 2.4, runnerZ + 2.4];
        const l = edge(a, b, line[0]), r = edge(a, b, line[1]);
        const ll = edge(c, d, line[0]), rr = edge(c, d, line[1]);
        top([a, l, ll, c], ceiling, color);
        top([l, r, rr, ll], ceiling, rose);
        top([r, b, d, rr], ceiling, color);
      } else {
        top([a, b, d, c], ceiling, color);
      }
      face(c, d, bottom, ceiling, riser);
    }
    face(back[0], front[0], subgrade, ceiling, 0xa58272);
    face(front.at(-1), back.at(-1), subgrade, ceiling, 0xa58272);
  }

  function bank(back, front, high, low, count) {
    for (let i = 0; i < count; i++) {
      const a = i / count, b = (i + 1) / count;
      const row = back.map((p, j) => mix(p, front[j], a));
      const next = back.map((p, j) => mix(p, front[j], b));
      const height = (x, z) => lerp(high(x, z), low(x, z), a);
      const below = (x, z) => lerp(high(x, z), low(x, z), b);
      strip(row, next, height, below, i % 2 ? 0xb98777 : 0xb17f6f);
      if (i % 2) for (const z of [runnerZ - 7.4, runnerZ + 7.4]) {
        const k = .76;
        const s = mix(row[1], next[1], k), t = mix(row[2], next[2], k);
        const f = (z - s[1]) / (t[1] - s[1]);
        if (f <= .07 || f >= .93) continue;
        const x = lerp(s[0], t[0], f);
        benches.push({ x, z, y: height(x, z), a: Math.PI / 2 });
      }
    }
  }

  // The two stair banks share the long red-tile aisle. Each treading
  // surface is also used for player ground height.
  bank(rowTop, rowLanding, upperY, lowerY, 5);
  strip(rowLanding, rowLower, lowerY, lowerY, landingPavers);
  bank(rowLower, rowFoot, lowerY, floorY, 5);

  // Approach meets the existing path on the west. The paved threshold
  // follows top of the tiers rather than burying one side in the DEM.
  for (let i = 0; i < upperExit.length - 1; i++) {
    const [a, b, c, d] = [upperExit[i], upperExit[i + 1], rowTop[i + 1], rowTop[i]];
    const len = Math.max(.1, Math.hypot(d[0] - a[0], d[1] - a[1]));
    const grad = (x, z) => {
      const t = THREE.MathUtils.clamp(((x - a[0]) * (d[0] - a[0]) + (z - a[1]) * (d[1] - a[1])) / (len * len), 0, 1);
      return lerp(terrainY(x, z) + .29, upperY(x, z), t);
    };
    top([a, b, c, d], grad, pavers);
    face(rowTop[i], rowTop[i + 1], subgrade, upperY, cream);
  }

  const court = [...rowFoot, [202.6, -978.9], [204.1, -982.4], [204.1, -1004.6], [202.6, -1006.1]];
  top(court, floorY, pavers);
  const runner = [[189.36, runnerZ - 2.4], [204.1, runnerZ - 2.4],
    [204.1, runnerZ + 2.4], [189.36, runnerZ + 2.4]];
  top(runner, (x, z) => floorY(x, z) + .009, rose);
  for (let i of [0, 3, 4, 6, 7]) face(court[i], court[(i + 1) % court.length], subgrade, floorY, gray);

  // Low angular planting beds separate the lower seats from the event floor.
  const planters = [
    [[190.4, -996.7], [191.5, -996.6], [198.9, -1003.0], [198.4, -1004.0]],
    [[190.3, -990.2], [198.1, -982.3], [198.9, -983.0], [191.5, -990.2]],
  ];
  const plantingY = (x, z) => floorY(x, z) + .19;
  for (const ring of planters) {
    top(ring, plantingY, soil, false, false);
    walls.push(ring);
    for (let i = 0; i < ring.length; i++) face(ring[i], ring[(i + 1) % ring.length], floorY, plantingY, cream);
    // Small masses of foliage in the beds. The leaf colours stay muted so
    // the terracotta bands and the two concrete planters read at a distance.
    for (let i = 0; i < 30; i++) {
      const t = (i + .5) / 30;
      const left = mix(ring[0], ring[1], t), right = mix(ring[3], ring[2], t);
      const [x, z] = mix(left, right, .18 + .61 * ((i * 37) % 29) / 28);
      if (!inside(x, z, ring)) continue;
      const y = plantingY(x, z), w = .13 + (i % 4) * .033;
      triangle([x - w, y, z], [x + w, y, z], [x, y + .24, z - w], i % 3 ? 0x617b42 : 0x798346);
      triangle([x, y, z - w], [x, y, z + w], [x, y + .23, z], 0x718445);
    }
  }

  const stageY = (x, z) => floorY(x, z) + .48;
  const parapetY = (x, z) => stageY(x, z) + .91;
  const stageFront = stage[0][0];
  const lo = runnerZ - stageStair / 2, hi = runnerZ + stageStair / 2;
  const apronEdge = (x, z) => terrainY(x, z) + .295;
  const stageBase = (x, z) => floorY(x, z) - .09;
  top(stage, stageY, landingPavers);
  face(stage[5], stage[0], subgrade, stageY, cream);
  for (let i = 0; i < 5; i++) {
    const [a, b, c, d] = [stageApron[i], stageApron[i + 1], stage[i + 1], stage[i]];
    // Use surveyed pad edges as vertices so the old DEM slope joins the
    // raised stage without a detached skirt around the concrete.
    const outside = (x, z) => (x === a[0] && z === a[1]) || (x === b[0] && z === b[1]);
    const apronY = (x, z) => outside(x, z) ? apronEdge(x, z) : stageBase(x, z);
    top([a, b, c, d], apronY, pavers);
    face(stage[i], stage[i + 1], stageBase, stageY, 0xa86d64);
    wall(stage[i], stage[i + 1], .33, stageY, parapetY, cream);
  }
  for (const [start, end] of [[stage[0][1], lo], [hi, stage[5][1]]])
    wall([stageFront, start], [stageFront, end], .34, floorY, stageY, cream);
  for (let i = 0; i < 3; i++) {
    const x = stageFront - 1.23 + i * .41;
    const t = (u, z) => floorY(u, z) + .16 * (i + 1);
    top([[x, lo], [x + .41, lo], [x + .41, hi], [x, hi]], t, rose);
    face([x, lo], [x, hi], (u, z) => t(u, z) - .16, t, riser);
  }

  // The paving has fine slab joints and lightly varied concrete in a tiny
  // repeat texture. Geometry and UVs remain in city metres.
  const pixels = new Uint8Array(64 * 64 * 4);
  for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) {
    const k = 4 * (j * 64 + i);
    const shade = i === 0 || j === 0 ? 138 : 223 + ((i * 17 + j * 21 + i * j * 7) % 25);
    pixels.set([shade, shade, shade, 255], k);
  }
  const tile = new THREE.DataTexture(pixels, 64, 64);
  tile.colorSpace = THREE.SRGBColorSpace;
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.magFilter = THREE.LinearFilter;
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.generateMipmaps = true;
  tile.anisotropy = 4;
  tile.needsUpdate = true;

  for (const [tiled, batch] of batches) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(batch.colors, 3));
    if (tiled) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(batch.uv, 2));
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide,
      roughness: .92, map: tiled ? tile : null });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = tiled ? 'Gerosios vilties pavers and seats' : 'Gerosios vilties stage and masonry';
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }

  // The entrance and facade stay on their original building. The 2026
  // lettering is a small sign on the existing pale entrance fascia.
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 128;
    const paint = canvas.getContext('2d');
    paint.clearRect(0, 0, canvas.width, canvas.height);
    paint.fillStyle = '#666456';
    paint.font = '600 42px Arial, sans-serif';
    paint.textAlign = 'center';
    paint.textBaseline = 'middle';
    paint.fillText('„GEROSIOS VILTIES“ PROGIMNAZIJA', 512, 64);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.45, .681),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
    const length = Math.hypot(20.1, 18.3);
    const dx = 20.1 / length, dz = -18.3 / length;
    const at = (s, d) => [160.9 + dx * s + dz * d, -1046.1 + dz * s - dx * d];
    const [x, z] = at(13.1, 2.24);
    sign.rotation.y = Math.atan2(dz, -dx);
    sign.position.set(x, terrainY(...at(13.1, 8.08)) + .259 + .6 + 3.05, z);
    sign.name = 'Gerosios vilties school entrance lettering';
    group.add(sign);
  }

  function ground(x, z) {
    if (x < 164.7 || x > 221.1 || z < -1021.5 || z > -961.3 || inBuilding(x, z)) return null;
    let y = null;
    for (const { a, b, c, den } of surfaces) {
      const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / den;
      const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / den;
      const w = 1 - u - v;
      if (Math.min(u, v, w) < -1e-6) continue;
      const h = u * a[1] + v * b[1] + w * c[1];
      y = y === null ? h : Math.max(y, h);
    }
    return y;
  }

  const solid = (x, z) => x >= 189 && x <= 214 && z >= -1008 && z <= -978 &&
    walls.some(ring => inside(x, z, ring));
  return { ground, solid, center: [196.5, floorY(196.5, runnerZ), runnerZ] };
}
