import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createTransit } from './transit.js'

const DATA = JSON.parse(readFileSync(new URL('../data/city.json', import.meta.url)))

function inside(x, z, ring) {
  let hit = false
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i], zi = ring[i + 1], xj = ring[j], zj = ring[j + 1]
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit
  }
  return hit
}

const contains = (x, z, outer, holes) => inside(x, z, outer) && !holes?.some(h => inside(x, z, h))
const inWater = (x, z) => DATA.water.some(w => contains(x, z, w.outer, w.holes))
const solid = (x, z) => DATA.buildings.some(b => b.t !== 'roof' && contains(x, z, b.p, b.holes))

const roads = DATA.roads.flatMap(r => Array.from({ length: r.p.length / 2 - 1 }, (_, i) => {
  const [x, z, endX, endZ] = r.p.slice(i * 2, i * 2 + 4)
  const dx = endX - x, dz = endZ - z
  return { x, z, dx, dz, spanSquared: dx * dx + dz * dz, halfWidth: (r.w + 1.2) / 2 }
}).filter(s => s.spanSquared > 0))

function onRoad(x, z) {
  return roads.some(s => {
    const dx = x - s.x, dz = z - s.z
    const u = Math.max(0, Math.min(1, (dx * s.dx + dz * s.dz) / s.spanSquared))
    return Math.hypot(dx - u * s.dx, dz - u * s.dz) <= s.halfWidth
  })
}

function clearBus({ x, z, a }) {
  for (const along of [-5.62, 0, 5.62]) for (const side of [-1.26, 0, 1.26]) {
    const px = x + along * Math.sin(a) + side * Math.cos(a)
    const pz = z + along * Math.cos(a) - side * Math.sin(a)
    assert.ok(!inWater(px, pz) && !solid(px, pz), `Bus footprint blocked at ${px}, ${pz}`)
    assert.ok(onRoad(px, pz), `Bus footprint off road at ${px}, ${pz}`)
  }
}

const ctx = { DATA, solid, inWater }
const { stops, depots, sample, arrival } = createTransit(ctx)
assert.equal(stops.length, 13)
assert.deepEqual(depots.map(d => d.id), ['depot0', 'depot1'])
for (const bus of depots) {
  assert.equal(bus.owner, '')
  assert.equal(bus.v, 0)
  assert.ok(onRoad(bus.x, bus.z))
  clearBus(bus)
}

const dwell = 12
const period = dwell + arrival(dwell, stops[0])
let lastAt = -1
for (const [i, stop] of stops.entries()) {
  const at = arrival(0, stop)
  assert.ok(at > lastAt && at < period)
  lastAt = at
  const waiting = sample(at + 1)
  assert.equal(waiting.id, 'line')
  assert.equal(waiting.stop, stop)
  assert.equal(waiting.next, stops[(i + 1) % stops.length])
  assert.ok(waiting.stopped)
  assert.equal(waiting.v, 0)
  assert.deepEqual(sample(at + dwell - .01), waiting)
  assert.ok(!sample(at + dwell + .01).stopped)
  assert.equal(arrival(at + 1, stop), 0)
  assert.ok(arrival(at + dwell + .01, stop) > period - 13)
  assert.ok(Math.hypot(waiting.x - stop.x, waiting.z - stop.z) < 4)
  assert.ok(!solid(stop.x, stop.z) && !inWater(stop.x, stop.z) && !onRoad(stop.x, stop.z))
}

let areaTwice = 0
let previous = sample(0)
for (let t = 0; t <= period; t += .1) {
  const bus = sample(t)
  assert.ok(onRoad(bus.x, bus.z), `Bus center off road at ${t}s`)
  clearBus(bus)
  areaTwice += previous.x * bus.z - bus.x * previous.z
  previous = bus
}
assert.ok(areaTwice > 0, 'Clockwise in east/south map coordinates')
assert.deepEqual(sample(period + 1), sample(1))
assert.deepEqual(sample(120.5), createTransit(ctx).sample(120.5))
console.log(`Transit contract passed. ${stops.length} stops, ${period.toFixed(1)}s clockwise circuit.`)
