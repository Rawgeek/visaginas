import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createCrowd } from './crowd.js'

const square = (c, size, w) => ({ c, w, l: 2, p: [0, 0, size, 0, size, size, 0, size, 0, 0] })
const context = DATA => ({
  DATA, THREE, group: new THREE.Group(),
  solid: () => false, inWater: () => false,
  roadGround: () => 1, terrainY: () => 1, ground: () => 1.3,
})
const data = {
  roads: [square('residential', 36, 6)],
  paths: [square('footway', 32, 2)],
}
const player = { x: 15, z: 15 }
const ctx = context(data)
const first = createCrowd(ctx)
const late = createCrowd(context(data))
const time = 9702.75
assert.ok(first.sample(time, player).some(actor => actor.kind === 'car'))
assert.ok(first.sample(time, player).some(actor => actor.kind === 'ped'))
for (let t = 0; t < 30; t += .125) first.sample(t, player)
assert.deepEqual(first.sample(time, player), late.sample(time, player))
assert.equal(first.sample(time, { x: 600, z: 600 }).length, 0)
assert.ok(ctx.group.children[0].children.every(mesh => mesh.count === 0))

const baseline = structuredClone(late.sample(time + .44, player))
for (const actor of baseline) {
  first.react({ type: 'hit', id: actor.id, x: actor.x, z: actor.z,
    nx: Math.cos(actor.a), nz: -Math.sin(actor.a), force: 1, at: time })
}
const impact = first.sample(time + .44, player)
for (let i = 0; i < baseline.length; i++) {
  const after = impact[i], before = baseline[i]
  assert.equal(after.id, before.id)
  assert.ok(Math.hypot(after.x - before.x, after.z - before.z) > .1, 'hit shifts pose')
  assert.ok(after.v < before.v, 'hit reduces speed')
}
assert.deepEqual(first.sample(time + 5, player), late.sample(time + 5, player))
first.dispose()
late.dispose()
assert.equal(ctx.group.children.length, 0)

const city = JSON.parse(readFileSync(new URL('../data/city.json', import.meta.url)))
const crowd = createCrowd(context(city))
const spawn = { x: -45, z: -615 }
const unique = new Map()
let total = 0
for (let t = 0; t < 120; t++) {
  for (const actor of crowd.sample(t, spawn)) {
    assert.ok(Math.hypot(actor.x - spawn.x, actor.z - spawn.z) <= 85)
    assert.ok(Number.isFinite(actor.y) && Number.isFinite(actor.a) && actor.v >= 0)
    unique.set(actor.id, actor.kind)
    total++
  }
}
assert.ok([...unique.values()].includes('car'), 'mapped cars pass spawn')
assert.ok([...unique.values()].includes('ped'), 'mapped pedestrians pass spawn')
console.log(`Crowd contract passed. Spawn averages ${(total / 120).toFixed(1)} actors nearby.`)
crowd.dispose()
