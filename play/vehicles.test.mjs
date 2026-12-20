import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createVehicles, radius } from './vehicles.js'

const dt = 1 / 60
const driveForward = { throttle: 1, steer: 0, brake: false }
const kinds = ['car', 'bus', 'bike', 'kayak', 'row', 'pedal']

function vehicle(kind = 'car', z = 0) {
  return { id: kind, kind, x: 0, z, a: 0, v: 0, owner: 'driver', damage: 0, crush: [0, 0, 0, 0] }
}

function setup(overrides = {}) {
  const group = new THREE.Group()
  const ctx = { THREE, group, ground: () => 0, waterY: 2, inWater: () => false, solid: () => false, ...overrides }
  const fleet = createVehicles(ctx)
  return { group, fleet }
}

test('the touch stick points north, south, east, west and diagonally in every vehicle', () => {
  for (const kind of kinds) {
    const { fleet } = setup({ inWater: () => ['kayak', 'row', 'pedal'].includes(kind) })
    for (const [steer, throttle] of [[0,1],[0,-1],[1,0],[-1,0],[.6,.8]]) {
      const o = { ...vehicle(kind), a: Math.atan2(-steer, throttle) }
      for (let i = 0; i < 180; i++) fleet.drive(o, { absolute: true, steer, throttle }, dt, [], assert.fail)
      assert.ok(o.x * steer - o.z * throttle > 1, kind)
      assert.ok(Math.abs(o.x * throttle + o.z * steer) < .01, kind)
      const angle = o.a
      for (let i = 0; i < 150; i++) fleet.drive(o, { absolute: true, brake: true, steer: 1 }, dt, [], assert.fail)
      assert.equal(o.v, 0)
      assert.equal(o.a, angle)
    }
    fleet.dispose()
  }
})

test('keyboard right and left turn relative to the forward-facing bike', () => {
  const { fleet } = setup()
  for (const steer of [-1, 1]) {
    const bike = { ...vehicle('bike'), a: Math.PI }
    for (let i = 0; i < 30; i++) fleet.drive(bike, { ...driveForward, steer }, dt, [], assert.fail)
    assert.ok(bike.x * steer > 0 && bike.z < 0)
  }
  fleet.dispose()
})

test('a high-speed wall impact yields the forward shell and stops acceleration after total damage', () => {
  const { fleet } = setup({ solid: (x, z, r) => z + r >= 4 })
  const car = vehicle()
  car.v = 19
  const hits = []
  for (let i = 0; i < 30; i++) fleet.drive(car, driveForward, dt, [], (...hit) => hits.push(hit))
  assert.equal(hits.length, 1)
  const [other, strength, x, z] = hits[0]
  assert.equal(other, null)
  assert.ok(strength > 0.9)
  assert.ok(Math.abs(x) < 0.01 && z > 0.99)
  assert.ok(car.z < 4 - 2.16)
  assert.equal(car.damage, 1)
  assert.equal(car.crush[0], 1)
  assert.equal(car.v, 0)
  fleet.dispose()
})

test('a running bus blocks side contact out near its front axle', () => {
  const { fleet } = setup()
  const car = { ...vehicle(), x: -4.5, z: 3.6, a: Math.PI / 2, v: 11 }
  const bus = { ...vehicle('bus'), v: 7 }
  const hits = []
  for (let i = 0; i < 20; i++) fleet.drive(car, driveForward, dt, [bus], (...hit) => hits.push(hit))
  assert.equal(hits[0][0], bus)
  assert.ok(hits[0][2] > 0.8)
  assert.ok(car.x < -2.7)
  assert.ok(car.crush[0] > 0.4)
  assert.ok(car.damage < 1)
  fleet.dispose()
})

test('people are notified on entry and do not behave like a rigid wall', () => {
  const { fleet } = setup()
  const car = { ...vehicle(), v: 7 }
  const person = { id: 'someone', kind: 'foot', x: 0, z: 3.1, v: 0 }
  const hits = []
  for (let i = 0; i < 70; i++) fleet.drive(car, driveForward, dt, [person], (...hit) => hits.push(hit))
  assert.equal(hits.length, 1)
  assert.equal(hits[0][0], person)
  assert.ok(car.z > person.z)
  assert.equal(car.damage, 0)
  fleet.dispose()
})

test('boats stay on water and a car cannot enter the same shore', () => {
  const { fleet } = setup({ inWater: (x, z) => z < 0 })
  for (const kind of ['kayak', 'row', 'pedal']) {
    const boat = vehicle(kind, -6)
    for (let i = 0; i < 240; i++) fleet.drive(boat, driveForward, dt, [], () => {})
    assert.ok(boat.z > -4 && boat.z < -1.3, kind)
  }
  const car = { ...vehicle('car', 6), a: Math.PI }
  for (let i = 0; i < 240; i++) fleet.drive(car, driveForward, dt, [], () => {})
  assert.ok(car.z > 2.16 && car.z < 3)
  fleet.dispose()
})

test('rendering pools six vehicle models and deforms actual vertices', () => {
  const { fleet, group } = setup()
  const objects = kinds.map(kind => vehicle(kind))
  fleet.draw(objects, dt, 10, false)
  assert.equal(group.children.filter(child => child.visible).length, kinds.length)
  const car = group.getObjectByName('Vehicle car')
  const shellMesh = car.children[0].children[0].children[0]
  const positions = shellMesh.geometry.getAttribute('position').array
  const base = positions.slice()
  objects[0].crush[0] = 0.8
  objects[0].damage = 1
  fleet.draw(objects, dt, 10 + dt, true)
  assert.ok(positions.some((value, i) => Math.abs(value - base[i]) > 0.025))
  const deflected = positions.slice()
  for (let i = 0; i < 300; i++) fleet.draw(objects, dt, 10 + i * dt, true)
  assert.ok(positions.some((value, i) => Math.abs(value - deflected[i]) > 0.025))
  assert.ok(positions.some((value, i) => Math.abs(value - base[i]) > 0.35))
  assert.ok(car.children.some(child => child.isMesh && child.visible))
  fleet.draw([], dt, 20, false)
  assert.ok(group.children.every(child => !child.visible))
  fleet.draw([{ ...vehicle(), id: 'fresh', y: 12 }], dt, 20, false)
  assert.equal(group.getObjectByName('Vehicle fresh'), car)
  assert.equal(car.position.y, 12)
  assert.ok(positions.every((value, i) => value === base[i]))
  assert.equal(group.children.length, kinds.length)
  assert.ok(radius('bus') > radius('car') && radius('car') > radius('bike'))
  fleet.dispose()
  assert.equal(group.children.length, 0)
})
