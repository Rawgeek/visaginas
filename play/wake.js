// Distances in metres from the rendered hull centre.
const hullEdges = {
  kayak: { tip: 1.85, halfWidth: 0.39, spraySide: 1.02 },
  row: { tip: 1.76, halfWidth: 0.63, spraySide: 1.52 },
  pedal: { tip: 1.34, halfWidth: 0.80, spraySide: 0.46 },
}
const waveLife = 1.65
const sprayLife = 0.44
const wavesPerBoat = 6
const waveSegments = 8
const capacity = 8192
const sides = [-1, 1]

export function createWakes(ctx) {
  const { THREE, waterY, inWater } = ctx
  const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const color = new THREE.BufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', position)
  geometry.setAttribute('color', color)
  const material = new THREE.MeshBasicMaterial({
    transparent: true, vertexColors: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Boat wakes and splashes'
  mesh.visible = false
  mesh.frustumCulled = false
  const attributes = [position, color]

  const boats = new Map()
  let count = 0
  let frame = 0

  function vertex(x, y, z, alpha) {
    position.setXYZ(count, x, y, z)
    color.setXYZW(count++, 1, 1, 1, alpha)
  }

  function crest(x, z, fx, fz, tip, sweep, spread, width, alpha, curve) {
    const y = waterY + 0.04
    for (let i = 0; i < waveSegments && count + 12 <= capacity; i++) {
      const u = 2 * i / waveSegments - 1
      const v = 2 * (i + 1) / waveSegments - 1
      const head = tip - sweep * Math.abs(u) ** curve
      const tail = tip - sweep * Math.abs(v) ** curve
      const ax = x + fx * head + fz * spread * u
      const az = z + fz * head - fx * spread * u
      const bx = x + fx * tail + fz * spread * v
      const bz = z + fz * tail - fx * spread * v
      const wx = width * fx, wz = width * fz
      // Probe both edges and the midpoint so a crest can break along a bank or pier.
      if (!inWater(ax + wx, az + wz) || !inWater(ax - wx, az - wz)
          || !inWater(bx + wx, bz + wz) || !inWater(bx - wx, bz - wz)
          || !inWater((ax + bx) * 0.5, (az + bz) * 0.5)) continue
      const a = alpha * (1 - Math.abs(u) ** 2)
      const b = alpha * (1 - Math.abs(v) ** 2)
      for (const side of sides) {
        vertex(ax, y, az, a)
        vertex(bx, y, bz, b)
        vertex(ax + side * wx, y, az + side * wz, 0)
        vertex(ax + side * wx, y, az + side * wz, 0)
        vertex(bx, y, bz, b)
        vertex(bx + side * wx, y, bz + side * wz, 0)
      }
    }
  }

  function splash(wave, hull, kind, age) {
    const life = age / sprayLife
    const { x, z, fx, fz, strength, side, direction } = wave
    for (let i = 0; i < 6 && count + 6 <= capacity; i++) {
      const sign = kind === 'kayak' ? side : i % 2 ? -1 : 1
      const along = (kind === 'pedal' ? -hull.tip * 0.78 : 0.15 * direction) - age * (0.65 + i * 0.27)
      const across = sign * (hull.spraySide + i * 0.033 + age * (0.44 + i * 0.14))
      const px = x + fx * along + fz * across
      const pz = z + fz * along - fx * across
      const size = (0.035 + (i % 3) * 0.017) * (1 - life * 0.62)
      if (!inWater(px, pz) || !inWater(px + size, pz) || !inWater(px - size, pz)
          || !inWater(px, pz + size) || !inWater(px, pz - size)) continue
      const y = waterY + 0.09 + life * (1 - life) * (0.82 + strength * 0.86 + (i % 3) * 0.31)
      const alpha = 0.95 * strength * (1 - life)
      // Two crossed triangles keep small droplets visible as the camera turns.
      vertex(px - size, y, pz, alpha)
      vertex(px + size, y, pz, alpha)
      vertex(px, y + size * 2.3, pz, alpha * 0.45)
      vertex(px, y, pz - size, alpha)
      vertex(px, y, pz + size, alpha)
      vertex(px, y + size * 2.3, pz, alpha * 0.45)
    }
  }

  function draw(objects, dt, t, night) {
    count = 0
    frame++
    for (const o of objects) {
      const hull = hullEdges[o.kind]
      if (!hull || reducedMotion?.matches || !inWater(o.x, o.z)) continue
      let boat = boats.get(o.id)
      if (!boat || boat.kind !== o.kind) {
        boat = { x: o.x, z: o.z, frame, kind: o.kind, waves: Array.from({ length: wavesPerBoat }, () => ({ time: -Infinity })),
          strength: 0, direction: 1, next: 0, nextWave: t, side: 1 }
        boats.set(o.id, boat)
      }
      boat.frame = frame
      const travelled = Math.hypot(o.x - boat.x, o.z - boat.z)
      boat.x = o.x
      boat.z = o.z
      // Drop old waves when a reset or a large correction relocates a boat.
      if (travelled > Math.max(0.6, dt * 5.6) ||
          (o.target && Math.hypot(o.target.x - o.x, o.target.z - o.z) > 1.6)) {
        for (const wave of boat.waves) wave.time = -Infinity
        boat.strength = 0
        boat.nextWave = t
        continue
      }
      const speed = Math.min(Math.abs(o.v || 0), travelled / Math.max(dt, 0.001))
      const strength = Math.max(0, Math.min(1, (speed - 0.12) / 2.35))
      boat.strength += (strength - boat.strength) * (1 - Math.exp(-dt * 10))
      if (strength > 0) boat.direction = Math.sign(o.v)
      const fx = Math.sin(o.a) * boat.direction
      const fz = Math.cos(o.a) * boat.direction

      if (strength > 0 && t >= boat.nextWave) {
        const wave = boat.waves[boat.next]
        wave.x = o.x
        wave.z = o.z
        wave.fx = fx
        wave.fz = fz
        wave.strength = strength
        wave.time = t
        wave.side = boat.side
        wave.direction = boat.direction
        boat.next = (boat.next + 1) % wavesPerBoat
        boat.side *= -1
        boat.nextWave = t + 0.51 - 0.20 * strength
      }
      if (boat.strength > 0.015) {
        crest(o.x, o.z, fx, fz, hull.tip + 0.24, hull.tip * 0.52, hull.halfWidth + 0.61,
          0.105, boat.strength * 0.76, 2)
      }
      for (const wave of boat.waves) {
        const age = t - wave.time
        if (age >= waveLife || age < 0) continue
        const life = age / waveLife
        const fade = Math.min(1, age * 16 + 0.35) * (1 - life) ** 1.5
        crest(wave.x, wave.z, wave.fx, wave.fz, -hull.tip - age * 0.42, 0.66 + life * 0.85,
          hull.halfWidth + 0.31 + life * 1.28, 0.12, wave.strength * fade * 0.68, 1.2)
        if (age < sprayLife) splash(wave, hull, o.kind, age)
      }
    }
    for (const [id, boat] of boats) if (boat.frame !== frame) boats.delete(id)

    mesh.visible = count > 0
    geometry.setDrawRange(0, count)
    if (!count) return
    if (!mesh.parent) ctx.group.add(mesh)
    material.color.setHex(night ? 0x91bbb9 : 0xe0fcf4)
    for (const attr of attributes) {
      attr.clearUpdateRanges()
      attr.addUpdateRange(0, count * attr.itemSize)
      attr.needsUpdate = true
    }
  }

  function dispose() {
    mesh.removeFromParent()
    geometry.dispose()
    material.dispose()
    boats.clear()
  }

  return { draw, dispose }
}
