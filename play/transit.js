// Clockwise city loop. Negative IDs
// traverse an undivided two-way OSM way in reverse. The roundabout uses its
// short west arc between the Taikos entrance and Energetikų exit.
const routeWays = [
  -25432180, 242184351, 1209762016, 1209762017, 688572217, 39533530,
  -25432076, 25432142, 1019999011, 38626490, 1209762013, 1019999008,
  25432157, 39532767, 1209762004,
]

// Local OSM bus-stop anchors in metres, ordered around the game loop.
// Use the road lane and a clear pavement alongside it for boarding.
const platforms = [
  ['Ežerynas', -104.6, -597.5],
  ['Turgus', -153.4, -890.8],
  ['Kosmoso', -50.7, -1387.6],
  ['Ligoninė', 404.4, -1379],
  ['Biblioteka', 962.6, -905.2],
  ['Statybininkų', 1284.7, -685.7],
  ['Vilkaragis', 1658.2, -322.2],
  ['Energetikų', 1836.8, -221.8],
  ['Draugystės', 1681.5, 152.7],
  ['Žalioji', 1358.9, 702.1],
  ['Jaunystės', 1060.7, 333.5],
  ['Santarvės', 849.8, -183.5],
  ['Parko', 543.3, -395.6],
]

const dwell = 12
const cruise = 13
const wrap = (value, length) => value - length * Math.floor(value / length)
const clamp = (value, low, high) => Math.max(low, Math.min(high, value))

function depot(id, way) {
  const [x0, z0, x1, z1] = way.p
  const a = Math.atan2(x0 - x1, z0 - z1)
  // Nose towards the driveway with clearance behind the bus at the canopy.
  const x = x1 + 6.6 * Math.sin(a)
  const z = z1 + 6.6 * Math.cos(a)
  return { id, kind: 'bus', x, z, a, v: 0, damage: 0, crush: [0, 0, 0, 0], owner: '' }
}

export function createTransit(ctx) {
  const roads = new Map(ctx.DATA.roads.map(way => [way.i, way]))
  const segments = []
  let length = 0
  for (const id of routeWays) {
    const { p, w, o } = roads.get(Math.abs(id))
    const points = []
    for (let i = 0; i < p.length; i += 2) points.push([p[i], p[i + 1]])
    const way = id === 39533530 ? points.slice(11, 15) : id < 0 ? points.reverse() : points
    const halfWidth = (w + 1.2) / 2 // Asphalt shoulder used by the diorama.
    const lane = o ? 0.65 : Math.min(w / 4, 2.5)
    for (let i = 1; i < way.length; i++) {
      const [x, z] = way[i - 1]
      const [endX, endZ] = way[i]
      const span = Math.hypot(endX - x, endZ - z)
      if (!span) continue
      segments.push({ x, z, dx: (endX - x) / span, dz: (endZ - z) / span,
        start: length, span, halfWidth, lane })
      length += span
    }
  }

  function segmentAt(distance) {
    let lo = 0
    let hi = segments.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >>> 1
      if (segments[mid].start <= distance) lo = mid
      else hi = mid - 1
    }
    return segments[lo]
  }

  function center(distance) {
    const d = wrap(distance, length)
    const segment = segmentAt(d)
    const fromStart = d - segment.start
    return { x: segment.x + segment.dx * fromStart, z: segment.z + segment.dz * fromStart }
  }

  function laneAt(distance, curbWeight) {
    // Average a moving window of lane offsets so changes in width taper
    // continuously through junctions and short connector segments.
    const window = 18
    let lane = 0
    for (let cursor = distance - window / 2; cursor < distance + window / 2 - 1e-8;) {
      const d = wrap(cursor, length)
      const segment = segmentAt(d)
      const span = Math.min(distance + window / 2 - cursor, segment.start + segment.span - d)
      const offset = segment.lane + (segment.halfWidth - 1.45 - segment.lane) * curbWeight
      lane += span * offset / window
      // Ensure floating-point rounding can't pin the cursor on a way boundary.
      cursor += Math.max(span, 1e-8)
    }
    return lane
  }

  function roadPose(distance, curbWeight = 0) {
    const here = center(distance)
    const before = center(distance - 3.5)
    const after = center(distance + 3.5)
    const back = center(distance - 5.5)
    const front = center(distance + 5.5)
    const a = Math.atan2(front.x - back.x, front.z - back.z)
    const offset = laneAt(distance, curbWeight)
    // Round corners within the paved junction and blend the lane shift into bends.
    const x = (before.x + 2 * here.x + after.x) / 4 - offset * Math.cos(a)
    const z = (before.z + 2 * here.z + after.z) / 4 + offset * Math.sin(a)
    return { x, z, a }
  }

  function snap(x, z) {
    let best = Infinity
    let distance = 0
    for (const s of segments) {
      const along = clamp((x - s.x) * s.dx + (z - s.z) * s.dz, 0, s.span)
      const gap = Math.hypot(x - s.x - along * s.dx, z - s.z - along * s.dz)
      if (gap < best) {
        best = gap
        distance = s.start + along
      }
    }
    return distance
  }

  const timing = platforms.map(([name, x, z]) => {
    const distance = snap(x, z)
    const bus = roadPose(distance, 1)
    const a = bus.a
    const sidewalk = (offset, along) => ({
      name, a, x: bus.x - offset * Math.cos(a) + along * Math.sin(a),
      z: bus.z + offset * Math.sin(a) + along * Math.cos(a),
    })
    // Clear of the curb and the bus's footprint. A short along-kerb adjustment
    // gives an exit if a shelter or a building occupies the point.
    const candidates = [0, 1.3, -1.3, 2.6, -2.6].map(along => sidewalk(2.55, along))
    const stop = candidates.find(p => !ctx.solid(p.x, p.z, 0.35) && !ctx.inWater(p.x, p.z))
    if (!stop) throw new Error('No accessible bus stop at ' + name)
    return { stop: Object.freeze(stop), distance }
  })

  const stops = Object.freeze(timing.map(entry => entry.stop))
  const depots = [depot('depot0', roads.get(1530688412)), depot('depot1', roads.get(1530688415))]
  let period = 0
  for (let i = 0; i < timing.length; i++) {
    const entry = timing[i]
    const next = timing[(i + 1) % timing.length]
    const span = wrap(next.distance - entry.distance, length)
    entry.arrive = period
    entry.ramp = Math.min(4.5, span / cruise)
    entry.move = span / cruise + entry.ramp
    entry.span = span
    period += dwell + entry.move
  }

  function sample(t) {
    const now = wrap(t, period)
    const index = timing.findLastIndex(entry => entry.arrive <= now)
    const entry = timing[index]
    const next = timing[(index + 1) % timing.length]
    const moveTime = now - entry.arrive - dwell
    const stopped = moveTime < 0
    let along = 0
    let v = 0
    if (!stopped) {
      const ramp = entry.ramp
      const remaining = entry.move - moveTime
      if (moveTime < ramp) {
        v = cruise * moveTime / ramp
        along = v * moveTime / 2
      } else if (remaining < ramp) {
        v = cruise * remaining / ramp
        along = entry.span - v * remaining / 2
      } else {
        v = cruise
        along = cruise * (moveTime - ramp / 2)
      }
    }
    const awayFromStop = Math.min(along, entry.span - along)
    const ease = clamp(1 - awayFromStop / 16, 0, 1)
    return { id: 'line', kind: 'bus', ...roadPose(entry.distance + along, ease * ease * (3 - 2 * ease)),
      v, stopped, stop: entry.stop, next: next.stop }
  }

  function arrival(t, stop) {
    const entry = timing.find(item => item.stop === stop)
    if (!entry) return Infinity
    const now = wrap(t, period)
    if (now >= entry.arrive && now < entry.arrive + dwell) return 0
    return wrap(entry.arrive - now, period)
  }

  return { stops, depots, sample, arrival }
}
