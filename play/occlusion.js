const cell = n => Math.floor(n / 24)

export function createOcclusion({ THREE, camera, renderer, buildingMaterials, bldMeshes, buildingRanges }) {
  const cells = new Map()
  const positions = bldMeshes.map(mesh => mesh.geometry.attributes.position.array)
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  for (const ranges of buildingRanges.values()) {
    const bounds = new THREE.Box3(), spans = []
    ranges.forEach(([first, end], i) => {
      if (first === end) return
      const array = positions[i]
      spans.push({ array, first, end })
      for (let j = first; j < end; j += 3) bounds.expandByPoint(a.fromArray(array, j))
    })
    if (!spans.length) continue
    const building = { bounds, spans }
    for (let i = cell(bounds.min.x); i <= cell(bounds.max.x); i++) {
      for (let j = cell(bounds.min.z); j <= cell(bounds.max.z); j++) {
        const key = `${i},${j}`
        if (!cells.has(key)) cells.set(key, [])
        cells.get(key).push(building)
      }
    }
  }

  const localClippingEnabled = renderer.localClippingEnabled
  const originals = Array.from(buildingMaterials, material => ({
    material, clippingPlanes: material.clippingPlanes,
    clipIntersection: material.clipIntersection, clipShadows: material.clipShadows,
  }))
  const planes = Array.from({ length: 6 }, () => new THREE.Plane())

  function hideNothing() {
    // These half spaces cannot overlap. Keep the shader's plane count fixed.
    planes[4].setComponents(0, 1, 0, 1)
    planes[5].setComponents(0, -1, 0, 1)
  }
  hideNothing()
  renderer.localClippingEnabled = true
  for (const { material } of originals) {
    material.clippingPlanes = planes
    material.clipIntersection = true
    material.clipShadows = false
    material.needsUpdate = true
  }

  const ray = new THREE.Ray(), hit = new THREE.Vector3(), segment = new THREE.Box3()
  const forward = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3()
  const visited = new Set()
  let disposed = false
  function blocked(eye, target, lengthSquared) {
    segment.min.copy(eye).min(target)
    segment.max.copy(eye).max(target)
    visited.clear()
    for (let i = cell(segment.min.x); i <= cell(segment.max.x); i++) {
      for (let j = cell(segment.min.z); j <= cell(segment.max.z); j++) {
        const buildings = cells.get(`${i},${j}`)
        if (!buildings) continue
        for (const building of buildings) {
          if (visited.has(building)) continue
          visited.add(building)
          if (!building.bounds.intersectsBox(segment)) continue
          for (const { array, first, end } of building.spans) {
            for (let offset = first; offset < end; offset += 9) {
              a.fromArray(array, offset)
              b.fromArray(array, offset + 3)
              c.fromArray(array, offset + 6)
              if (ray.intersectTriangle(a, b, c, false, hit) && eye.distanceToSquared(hit) < lengthSquared) return true
            }
          }
        }
      }
    }
    return false
  }

  function update(target, vehicle) {
    if (disposed) return false
    const eye = camera.position
    const lengthSquared = forward.subVectors(target, eye).lengthSq()
    ray.set(eye, forward.normalize())
    if (lengthSquared < .0001 || !blocked(eye, target, lengthSquared)) {
      hideNothing()
      return false
    }

    right.crossVectors(forward, camera.up)
    if (right.lengthSq() < .0001) right.set(1, 0, 0).addScaledVector(forward, -forward.x)
    right.normalize()
    up.crossVectors(right, forward)
    const width = vehicle?.kind === 'bus' ? 3.3 : vehicle?.kind === 'car' ? 2.7 : 2
    planes[0].set(right, -right.dot(eye) - width)
    planes[1].setComponents(-right.x, -right.y, -right.z, right.dot(eye) - width)
    planes[2].set(up, -up.dot(eye) - 2)
    planes[3].setComponents(-up.x, -up.y, -up.z, up.dot(eye) - 2)
    planes[4].set(forward, -forward.dot(target))
    planes[5].setComponents(-forward.x, -forward.y, -forward.z, forward.dot(eye))
    return true
  }

  function dispose() {
    if (disposed) return
    disposed = true
    renderer.localClippingEnabled = localClippingEnabled
    for (const { material, ...clipping } of originals) {
      Object.assign(material, clipping)
      material.needsUpdate = true
    }
  }

  return { update, dispose }
}
