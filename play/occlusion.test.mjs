import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from '../vendor/three-0.170.0/three.module.min.js'
import { createOcclusion } from './occlusion.js'

function fixture(buildings) {
  const vertices = [], buildingRanges = new Map()
  for (const boxes of buildings) {
    const first = vertices.length
    for (const [x, y, z, w, h, d] of boxes) {
      const geometry = new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y, z)
      vertices.push(...geometry.attributes.position.array)
    }
    buildingRanges.set({}, [[first, vertices.length]])
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  const bldMeshes = [new THREE.Mesh(geometry)], material = bldMeshes[0].material
  material.clippingPlanes = [new THREE.Plane()]
  material.clipShadows = true
  const original = material.clippingPlanes
  const renderer = { localClippingEnabled: false }
  const camera = new THREE.PerspectiveCamera()
  camera.position.set(0, 3, 12)
  const target = new THREE.Vector3(0, 3, 0)
  const occlusion = createOcclusion({ THREE, camera, renderer, buildingMaterials: new Set([material]), bldMeshes, buildingRanges })
  const cut = (x, y, z) => material.clippingPlanes.every(plane => plane.distanceToPoint(new THREE.Vector3(x, y, z)) < 0)
  return { camera, target, material, renderer, original, occlusion, cut }
}

test('cuts the sight line through two occluders while preserving nearby walls and geometry behind the player', () => {
  const { target, occlusion, cut } = fixture([
    [[0, 3, 8, 10, 6, 1]], [[0, 3, 4, 8, 6, 1]], [[4, 3, 7, 2, 6, 2]], [[0, 3, -2, 9, 6, 1]],
  ])
  assert.equal(occlusion.update(target), true)
  assert.equal(cut(0, 3, 8), true)
  assert.equal(cut(0, 3, 4), true)
  assert.equal(cut(3, 3, 8), false)
  assert.equal(cut(0, 3, -2), false)
  assert.equal(cut(0, 3, 13), false)
  assert.equal(cut(0, 5.2, 8), false)
  assert.equal(occlusion.update(target, { kind: 'car' }), true)
  assert.equal(cut(2.5, 3, 8), true)
  assert.equal(cut(3, 3, 8), false)
  assert.equal(occlusion.update(target, { kind: 'bus' }), true)
  assert.equal(cut(3, 3, 8), true)
})

test('low garages, open galleries and off-axis buildings leave a clear sight line', () => {
  const { target, occlusion, cut } = fixture([
    [[0, 1, 8, 8, 2, 2]],
    [[-3, 3, 4, 2, 6, 2], [3, 3, 4, 2, 6, 2], [0, 5, 4, 4, 2, 2]],
    [[3, 3, 2, 2, 6, 2]], [[0, 3, -2, 9, 6, 1]],
  ])
  assert.equal(occlusion.update(target), false)
  assert.equal(cut(0, 3, 4), false)
})

test('detects geometry when the eye or target starts inside a building', () => {
  const { camera, target, occlusion, cut } = fixture([[[0, 3, 6, 6, 6, 4]]])
  camera.position.z = 6
  assert.equal(occlusion.update(target), true)
  assert.equal(cut(0, 3, 4), true)
  camera.position.z = 12
  target.z = 6
  assert.equal(occlusion.update(target), true)
  assert.equal(cut(0, 3, 8), true)
  assert.equal(cut(0, 3, 4), false)
})

test('transitions reuse the same planes and disposal restores exact rendering state', () => {
  const { camera, target, occlusion, cut, material, original, renderer } =
    fixture([[[0, 3, 6, 6, 6, 3]]])
  const planes = material.clippingPlanes, version = material.version
  assert.equal(renderer.localClippingEnabled, true)
  assert.equal(material.clipShadows, false)
  assert.equal(material.clipIntersection, true)
  assert.equal(occlusion.update(target), true)
  camera.position.x = target.x = 9
  assert.equal(occlusion.update(target), false)
  assert.equal(cut(0, 3, 6), false)
  assert.equal(material.clippingPlanes, planes)
  assert.equal(material.version, version)
  occlusion.dispose()
  occlusion.dispose()
  assert.equal(occlusion.update(target), false)
  assert.equal(renderer.localClippingEnabled, false)
  assert.equal(material.clippingPlanes, original)
  assert.equal(material.clipShadows, true)
  assert.equal(material.clipIntersection, false)
})
