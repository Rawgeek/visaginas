import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createWakes } from './wake.js'

const dt = 1 / 60
const waterY = 2
const boat = (kind = 'kayak', x = 0, v = 3) => ({ id: kind, kind, x, z: 0, a: 0, v })

function setup(inWater = () => true) {
  const group = new THREE.Group()
  return { group, wakes: createWakes({ THREE, group, waterY, inWater }) }
}

function advance(wakes, boats, steps, start = 0) {
  for (let i = 0; i < steps; i++) {
    for (const o of boats) o.z += o.v * dt
    wakes.draw(boats, dt, start + i * dt, false)
  }
}

function positions(mesh) {
  const { geometry } = mesh
  const attribute = geometry.getAttribute('position')
  return Array.from({ length: geometry.drawRange.count }, (_, i) => [
    attribute.getX(i), attribute.getY(i), attribute.getZ(i),
  ])
}

test('moving kayaks and boats draw a shared batch of surface waves and airborne spray', () => {
  const { group, wakes } = setup()
  const boats = [boat('kayak', -10), boat('pedal'), boat('row', 10)]
  boats[2].owner = 'remote-driver'
  advance(wakes, boats, 11)
  assert.equal(group.children.length, 1)
  const [mesh] = group.children
  const points = positions(mesh)
  assert.ok(mesh.visible)
  assert.ok(mesh.material.transparent)
  assert.ok(mesh.material.depthTest)
  assert.equal(mesh.material.depthWrite, false)
  assert.equal(mesh.castShadow, false)

  for (const o of boats) {
    const nearby = points.filter(([x]) => Math.abs(x - o.x) < 3)
    assert.ok(nearby.some(([, y, z]) => y < waterY + 0.06 && z > o.z + 1))
    assert.ok(nearby.some(([, y, z]) => y < waterY + 0.06 && z < o.z - 1))
    assert.ok(nearby.some(([, y]) => y > waterY + 0.14))
  }
  const alpha = mesh.geometry.getAttribute('color')
  assert.equal(alpha.itemSize, 4)
  assert.ok(points.some((_, i) => alpha.getW(i) > 0))
  assert.ok(points.some((_, i) => alpha.getW(i) === 0))
})

test('moving astern reverses the wake and clips its edges at the shore', () => {
  const inWater = (x, z) => x < 0 && z < 2.25
  const { group, wakes } = setup(inWater)
  const kayak = boat('kayak', -0.4, -1.1)
  advance(wakes, [kayak], 13)
  const points = positions(group.children[0])
  assert.ok(points.length)
  assert.ok(points.every(([x, , z]) => inWater(x, z)))
  assert.ok(points.some(([, y, z]) => y < waterY + 0.06 && z < kayak.z - 1.7))
  assert.ok(points.some(([, y, z]) => y < waterY + 0.06 && z > kayak.z + 1.7))
})

test('stationary and dry boats emit no spray and old waves fade or clear', () => {
  const { group, wakes } = setup((x) => x < 100)
  const kayak = boat()
  for (let i = 0; i < 80; i++) wakes.draw([kayak], dt, i * dt, false)
  assert.equal(group.children.length, 0)

  advance(wakes, [kayak], 20, 2)
  const [mesh] = group.children
  const emitted = mesh.geometry.drawRange.count
  assert.ok(emitted > 0)
  wakes.draw([kayak], dt, 2.4, false)
  assert.ok(mesh.visible)
  for (let i = 0; i < 130; i++) wakes.draw([kayak], dt, 2.5 + i * dt, false)
  assert.equal(mesh.geometry.drawRange.count, 0)

  advance(wakes, [kayak], 20, 5)
  assert.ok(mesh.visible)
  kayak.z += 20
  wakes.draw([kayak], dt, 6, false)
  assert.equal(mesh.geometry.drawRange.count, 0)
  advance(wakes, [kayak], 20, 7)
  assert.ok(mesh.visible)

  kayak.x = 101
  advance(wakes, [kayak], 20, 8)
  assert.equal(mesh.visible, false)
  kayak.x = 0
  advance(wakes, [kayak], 20, 9)
  assert.ok(mesh.visible)

  wakes.draw([], dt, 10, false)
  assert.equal(mesh.visible, false)
  assert.equal(mesh.geometry.drawRange.count, 0)
  wakes.draw([kayak], dt, 10 + dt, false)
  assert.equal(mesh.visible, false)
})

test('reduced motion clears existing effects and disposal releases the batch', () => {
  const previous = globalThis.matchMedia
  const preference = { matches: false }
  globalThis.matchMedia = query => {
    assert.equal(query, '(prefers-reduced-motion: reduce)')
    return preference
  }
  try {
    const { group, wakes } = setup()
    const kayak = boat()
    advance(wakes, [kayak], 20)
    const [mesh] = group.children
    assert.ok(mesh.visible)
    preference.matches = true
    advance(wakes, [kayak], 20, 1)
    assert.equal(mesh.visible, false)
    assert.equal(mesh.geometry.drawRange.count, 0)

    let disposed = 0
    mesh.geometry.addEventListener('dispose', () => disposed++)
    mesh.material.addEventListener('dispose', () => disposed++)
    wakes.dispose()
    assert.equal(group.children.length, 0)
    assert.equal(disposed, 2)
  } finally {
    if (previous === undefined) delete globalThis.matchMedia
    else globalThis.matchMedia = previous
  }
})
