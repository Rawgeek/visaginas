import { createWakes } from './wake.js'

const specs = {
  car:   { width: 0.91, length: 2.16, speed: 19, accel: 6.4, turn: 1.55, grip: 13, toughness: 15 },
  bus:   { width: 1.26, length: 5.62, speed: 14, accel: 3.4, turn: 0.9, grip: 9, toughness: 19 },
  bike:  { width: 0.32, length: 0.99, speed: 8.5, accel: 3.9, turn: 2.3, grip: 8, toughness: 9 },
  kayak: { width: 0.39, length: 1.85, speed: 3.6, accel: 1.75, turn: 2.05, grip: 2.8, toughness: 5.4, water: true },
  row:   { width: 0.63, length: 1.76, speed: 3.7, accel: 1.65, turn: 1.55, grip: 2.6, toughness: 5.8, water: true },
  pedal: { width: 0.80, length: 1.34, speed: 3.0, accel: 1.35, turn: 1.45, grip: 2.6, toughness: 5.4, water: true },
}
const zeroCrush = [0, 0, 0, 0]
const clamp = (value, low, high) => Math.min(high, Math.max(low, value))
const moveToward = (value, target, step) => value + clamp(target - value, -step, step)
const isPerson = kind => kind === 'ped' || kind === 'foot'

export function radius(kind) {
  return specs[kind]?.width ?? 0.31
}

for (const spec of Object.values(specs)) {
  const reach = spec.length - spec.width
  const count = Math.ceil(reach * 2 / (spec.width * 1.15))
  spec.offsets = Array.from({ length: count + 1 }, (_, i) => reach * (2 * i / count - 1))
}

function footprint(spec, x, z, a) {
  if (!spec) return [[x, z]]
  const fx = Math.sin(a), fz = Math.cos(a)
  return spec.offsets.map(offset => [x + fx * offset, z + fz * offset])
}

function surfaceScore(ctx, spec, points) {
  let score = 0
  const r = spec.width
  const water = Boolean(spec.water)
  for (const [x, z] of points) {
    if (ctx.solid(x, z, r)) score += 5
    if (ctx.inWater(x, z) !== water) score += 3
    if (ctx.inWater(x + r, z) !== water) score++
    if (ctx.inWater(x - r, z) !== water) score++
    if (ctx.inWater(x, z + r) !== water) score++
    if (ctx.inWater(x, z - r) !== water) score++
  }
  return score
}

function overlap(points, target, minDistance, fallbackX, fallbackZ) {
  let contact = null
  for (const [x, z] of points) {
    for (const [otherX, otherZ] of target) {
      const dx = otherX - x, dz = otherZ - z
      const distance = Math.hypot(dx, dz)
      const depth = minDistance - distance
      if (depth > (contact?.depth ?? 0)) {
        contact = { depth, nx: distance > 0.00001 ? dx / distance : fallbackX,
          nz: distance > 0.00001 ? dz / distance : fallbackZ }
      }
    }
  }
  return contact
}

function driveVehicle(ctx, o, input, dt, nearby, impact) {
  const spec = specs[o.kind]
  if (!spec || dt <= 0) return
  if (o.damage >= 1) {
    o.v = 0
    return
  }
  let throttle = clamp(input.throttle || 0, -1, 1)
  const steer = clamp(input.steer || 0, -1, 1)
  // North is -Z. A phone stick picks a bearing, independent of the vehicle's nose.
  const aiming = input.absolute && !input.brake && (steer || throttle)
  let angle = 0
  if (aiming) {
    const diff = Math.atan2(steer, -throttle) - o.a
    const delta = Math.atan2(Math.sin(diff), Math.cos(diff))
    const limit = spec.turn * dt * (1 + 2 / (1 + Math.abs(o.v)))
    angle = clamp(delta, -limit, limit)
    throttle = Math.min(1, Math.hypot(steer, throttle)) * Math.max(0, Math.cos(delta))
    // Pivot before pulling away. A full turn still checks the swept footprint.
    if (Math.abs(o.v) < 0.1 && Math.abs(delta) > limit) throttle = 0
  }
  const power = 1 - 0.35 * (o.damage || 0)
  const speed = spec.speed * power
  const opposite = Math.sign(o.v) !== Math.sign(throttle)
  const target = input.brake ? 0 : throttle * speed * (throttle < 0 ? 0.32 : 1)
  const accel = input.brake || (throttle && opposite) || (aiming && target < o.v) ? spec.grip :
    throttle ? spec.accel * power : spec.accel * (spec.water ? 0.26 : 0.42)
  o.v = moveToward(o.v || 0, target, accel * dt)
  if (!input.absolute) {
    const steering = spec.water && throttle >= 0 ? 0.28 + Math.min(0.72, Math.abs(o.v)) :
      clamp(o.v / 2.7, -0.8, 1)
    // For forward (sin a, cos a), a right turn decreases the heading.
    angle = -steer * spec.turn * steering * dt / (1 + Math.abs(o.v) / 29)
  }
  if (!o.v && !angle) return

  const others = []
  for (const other of nearby) {
    if (other === o || other.id === o.id) continue
    const kind = other.kind
    if (!specs[kind] && !isPerson(kind)) continue
    if (!isPerson(kind) && Boolean(specs[kind]?.water) !== Boolean(spec.water)) continue
    if (spec.water && isPerson(kind) && !ctx.inWater(other.x, other.z)) continue
    const range = spec.length + (specs[kind]?.length || 0.35) + Math.abs(o.v * dt) + 0.25
    if ((other.x - o.x) ** 2 + (other.z - o.z) ** 2 > range ** 2) continue
    others.push({ other, points: footprint(specs[kind], other.x, other.z, other.a || 0) })
  }

  // Half-width steps also bound the distance travelled by the tip during a turn.
  const steps = Math.max(1, Math.ceil((Math.abs(o.v * dt) + spec.length * Math.abs(angle)) / (spec.width * 0.45)))
  const turn = angle / steps
  const step = o.v * dt / steps
  let points = footprint(spec, o.x, o.z, o.a)
  let score = surfaceScore(ctx, spec, points)
  const hitPeople = new Set()
  for (let i = 0; i < steps; i++) {
    const dir = o.a + turn * 0.5
    const fx = Math.sin(dir), fz = Math.cos(dir)
    const sign = Math.sign(step) || 1
    const x = o.x + fx * step, z = o.z + fz * step, a = o.a + turn
    const next = footprint(spec, x, z, a)
    const nextScore = surfaceScore(ctx, spec, next)
    let hit = null
    if (nextScore > score || (nextScore > 0 && score === nextScore && Math.abs(step) < 0.001)) {
      // The boolean obstacle API gives no gradient, so sample on each side.
      const probe = 0.19
      const sampled = (dx, dz) => surfaceScore(ctx, spec, next.map(([px, pz]) => [px + dx, pz + dz]))
      const dx = sampled(probe, 0) - sampled(-probe, 0)
      const dz = sampled(0, probe) - sampled(0, -probe)
      const size = Math.hypot(dx, dz)
      hit = { other: null, nx: size ? dx / size : fx * sign, nz: size ? dz / size : fz * sign }
    }
    if (!hit) {
      for (const entry of others) {
        const { other } = entry
        const separation = spec.width + radius(other.kind)
        const contact = overlap(next, entry.points, separation, fx * sign, fz * sign)
        if (!contact) continue
        const before = overlap(points, entry.points, separation, fx * sign, fz * sign)
        if (before && contact.depth <= before.depth + 0.00001) continue
        if (isPerson(other.kind)) {
          if (!before && !hitPeople.has(other.id) && Math.abs(o.v) > 1.45) {
            hitPeople.add(other.id)
            impact(other, clamp(Math.abs(o.v) / 12, 0, 1), contact.nx, contact.nz)
          }
          continue
        }
        hit = { other, ...contact }
        break
      }
    }
    if (hit) {
      const { other, nx, nz } = hit
      const opposingSpeed = other ? (Math.sin(other.a || 0) * nx + Math.cos(other.a || 0) * nz) * (other.v || 0) : 0
      const approach = (fx * nx + fz * nz) * o.v - opposingSpeed
      const turnSpeed = Math.abs(angle) * spec.length / dt * 0.55
      const strength = clamp(Math.max(approach, aiming ? Math.min(Math.abs(o.v), turnSpeed) : turnSpeed) / spec.toughness, 0, 1)
      const prevDamage = o.damage || 0
      o.v = Math.abs(o.v) > 2.4 ? -o.v * 0.16 : 0
      if (strength >= 0.12) {
        const forward = fx * nx + fz * nz
        const lateral = fz * nx - fx * nz
        const dent = strength * strength
        const crush = o.crush || (o.crush = zeroCrush.slice())
        crush[forward >= 0 ? 0 : 1] = Math.min(1, crush[forward >= 0 ? 0 : 1] + dent * Math.abs(forward))
        crush[lateral < 0 ? 2 : 3] = Math.min(1, crush[lateral < 0 ? 2 : 3] + dent * Math.abs(lateral))
        o.damage = Math.min(1, prevDamage + dent * 1.13)
        if (o.damage >= 1) o.v = 0
        impact(other, strength, nx, nz)
      }
      break
    }
    o.x = x
    o.z = z
    o.a = a
    points = next
    score = nextScore
  }
  if (hitPeople.size) o.v *= 0.82
  o.a = Math.atan2(Math.sin(o.a), Math.cos(o.a))
}

const carColors = [0xb6483a, 0x6b858d, 0xe1ded1, 0x688475, 0x4f617a, 0xae9363, 0x806d87]
const busColor = 0xeaba48
const colors = {
  rubber: 0x25272b, metal: 0xb0b9bb, trim: 0x30343b, glass: 0x344f5c,
  white: 0xf3e8d0, tail: 0xb92e27, amber: 0xffac47, wooden: 0x9c6b42,
  seat: 0x44474b, hull: 0xe8e5d5,
}

function paletteIndex(id) {
  let hash = 0
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) | 0
  return Math.abs(hash) % carColors.length
}

function geometryBuilder(THREE, resources, parent) {
  const parts = new Map()
  function append(material, geometry) {
    const source = geometry.getAttribute('position')
    const index = geometry.getIndex()
    if (!parts.has(material)) parts.set(material, [])
    const points = parts.get(material)
    for (let i = 0; i < (index?.count ?? source.count); i++) {
      const j = index ? index.getX(i) : i
      points.push(source.getX(j), source.getY(j), source.getZ(j))
    }
    geometry.dispose()
  }
  function box(material, x, y, z, w, h, l, pitch = 0) {
    append(material, new THREE.BoxGeometry(w, h, l).rotateX(pitch).translate(x, y, z))
  }
  function rod(material, from, to, radius) {
    const start = new THREE.Vector3(...from), end = new THREE.Vector3(...to)
    const dir = end.clone().sub(start)
    const rod = new THREE.CylinderGeometry(radius, radius, dir.length(), 7)
    rod.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()))
    rod.translate(...start.lerp(end, 0.5))
    append(material, rod)
  }
  // Stack tapered, chamfered cross-sections from the rear to the nose.
  function loft(material, sections) {
    const rings = sections.map(([z, width, bottom, top, topWidth = width * 0.95]) => [
      [-width * 0.9, bottom, z], [width * 0.9, bottom, z], [width, bottom + (top - bottom) * 0.24, z],
      [topWidth, top, z], [-topWidth, top, z], [-width, bottom + (top - bottom) * 0.24, z],
    ])
    const positions = []
    for (let i = 1; i < rings.length; i++) {
      const before = rings[i - 1], after = rings[i]
      for (let j = 0; j < before.length; j++) {
        const k = (j + 1) % before.length
        positions.push(...before[j], ...before[k], ...after[j], ...before[k], ...after[k], ...after[j])
      }
    }
    for (let j = 1; j < 5; j++) {
      positions.push(...rings[0][0], ...rings[0][j + 1], ...rings[0][j])
      const last = rings[rings.length - 1]
      positions.push(...last[0], ...last[j], ...last[j + 1])
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    append(material, g)
  }
  function finish(deform = true) {
    const deformables = []
    for (const [color, points] of parts) {
      const geometry = new THREE.BufferGeometry()
      const attr = new THREE.Float32BufferAttribute(points, 3)
      if (deform) attr.setUsage(THREE.DynamicDrawUsage)
      geometry.setAttribute('position', attr)
      geometry.computeVertexNormals()
      geometry.computeBoundingSphere()
      const mesh = new THREE.Mesh(geometry, resources.material(color))
      parent.add(mesh)
      if (deform) {
        geometry.boundingSphere.radius *= 1.3
        deformables.push({ mesh, geometry, attr, rest: attr.array.slice() })
      }
    }
    return deformables
  }
  return { box, rod, loft, finish }
}

function roadBody(body, kind, paint) {
  const { box, loft, rod } = body
  const { width, length } = specs[kind]
  if (kind === 'car') {
    loft(paint, [
      [-2.14, 0.76, 0.40, 0.74], [-1.88, 0.89, 0.36, 0.89], [-0.95, width, 0.41, 0.96],
      [0.89, width, 0.41, 0.94], [1.75, 0.87, 0.36, 0.78], [2.14, 0.74, 0.38, 0.68],
    ])
    loft(colors.glass, [
      [-1.36, 0.74, 0.84, 0.93], [-0.73, 0.77, 0.88, 1.47, 0.67],
      [0.35, 0.77, 0.88, 1.47, 0.67], [1.06, 0.77, 0.88, 0.95, 0.74],
    ])
    loft(paint, [
      [-0.83, 0.64, 1.425, 1.48], [-0.68, 0.69, 1.441, 1.52],
      [0.30, 0.69, 1.441, 1.52], [0.43, 0.64, 1.425, 1.48],
    ])
    box(colors.trim, 0, 0.49, 2.151, 1.35, 0.14, 0.12)
    box(colors.trim, 0, 0.48, -2.148, 1.43, 0.16, 0.09)
    box(colors.metal, 0, 0.68, 2.14, 0.58, 0.065, 0.06)
    box(colors.white, 0, 0.5, -2.197, 0.4, 0.12, 0.013)
    for (const side of [-1, 1]) {
      rod(paint, [side * 0.77, 0.94, -0.22], [side * 0.671, 1.46, -0.24], 0.027)
      rod(paint, [side * 0.76, 0.93, 1.057], [side * 0.65, 1.47, 0.35], 0.032)
      rod(paint, [side * 0.735, 0.89, -1.36], [side * 0.654, 1.46, -0.73], 0.031)
      box(colors.trim, side * 0.891, 0.53, 0, 0.04, 0.055, 2.14)
      box(colors.metal, side * 0.864, 0.884, -0.16, 0.035, 0.035, 0.17)
      box(colors.metal, side * 0.864, 0.884, -0.89, 0.035, 0.035, 0.16)
      box(paint, side * 0.908, 1.02, 0.69, 0.22, 0.084, 0.15)
      box(colors.white, side * 0.56, 0.615, 2.148, 0.29, 0.105, 0.035)
      box(colors.tail, side * 0.58, 0.665, -2.145, 0.29, 0.11, 0.038)
    }
    return
  }

  loft(paint, [
    [-length, 1.11, 0.48, 2.8], [-5.38, width, 0.44, 2.97],
    [5.32, width, 0.45, 2.97], [length, 1.12, 0.48, 2.8],
  ])
  box(colors.white, 0, 3, -0.25, 1.78, 0.17, 8.8)
  box(colors.white, 0, 3.12, -1.07, 1.20, 0.12, 1.75)
  box(colors.trim, 0, 0.57, length, 2.24, 0.23, 0.12)
  box(colors.trim, 0, 0.56, -length, 2.23, 0.23, 0.12)
  box(colors.glass, 0, 1.99, length + 0.01, 1.98, 0.92, 0.034)
  box(colors.glass, 0, 2.08, -length - 0.01, 1.92, 0.78, 0.033)
  box(colors.trim, 0, 2.655, length + 0.018, 1.8, 0.31, 0.048)
  box(colors.trim, 0, 2.02, length + 0.034, 0.048, 0.88, 0.034)
  box(colors.white, 0, 0.70, -length - 0.035, 0.36, 0.115, 0.015)
  for (const side of [-1, 1]) {
    box(colors.hull, side * 1.225, 1.31, 0, 0.085, 0.17, 10.65)
    box(colors.trim, side * 1.23, 0.71, 0, 0.09, 0.27, 10.70)
    box(colors.trim, side * 1.33, 1.92, 4.99, 0.22, 0.24, 0.13)
    box(colors.white, side * 0.86, 0.79, length + 0.02, 0.29, 0.15, 0.04)
    box(colors.tail, side * 0.96, 0.92, -length - 0.02, 0.15, 0.31, 0.04)
    box(colors.amber, side * 1.239, 0.92, -3.94, 0.06, 0.075, 0.14)
    for (const z of [-4.57, -2.95, -1.33, 0.29, 1.91, 3.53, 4.86]) {
      box(colors.glass, side * 1.21, 2.05, z, 0.094, 0.89, z === 4.86 ? 0.99 : 1.47)
    }
  }
  for (const z of [-1.33, 3.53]) {
    box(colors.trim, -1.252, 1.43, z, 0.025, 1.99, 1.38)
    for (const offset of [-0.355, 0.355]) {
      box(colors.glass, -1.27, 1.79, z + offset, 0.026, 1.20, 0.61)
      box(paint, -1.27, 0.93, z + offset, 0.028, 0.38, 0.61)
    }
  }
  box(colors.amber, -1.273, 2.05, 2.51, 0.012, 0.112, 0.43)
}

function bikeBody(body, paint) {
  const { box, rod } = body
  const crank = [0, 0.37, 0], saddle = [0, 0.91, -0.23], stem = [0, 0.91, 0.47]
  const rear = [0, 0.322, -0.68], front = [0, 0.322, 0.68]
  rod(paint, crank, saddle, 0.038)
  rod(paint, crank, stem, 0.041)
  rod(paint, saddle, stem, 0.029)
  for (const side of [-1, 1]) {
    const dropout = [side * 0.05, rear[1], rear[2]]
    rod(paint, saddle, dropout, 0.019)
    rod(paint, crank, dropout, 0.022)
    rod(colors.metal, stem, [side * 0.049, front[1], front[2]], 0.017)
    rod(colors.metal, [0, 1.02, 0.58], [side * 0.25, 1.06, 0.56], 0.015)
    rod(colors.rubber, [side * 0.16, 1.046, 0.566], [side * 0.28, 1.065, 0.56], 0.024)
  }
  rod(colors.metal, stem, [0, 1.035, 0.58], 0.026)
  box(colors.seat, 0, 0.954, -0.26, 0.17, 0.068, 0.24, -0.05)
  box(colors.tail, 0, 0.9, -0.385, 0.07, 0.04, 0.026)
  box(colors.white, 0, 1.018, 0.62, 0.075, 0.05, 0.043)
}

function boatBody(THREE, resources, contents, body, kind, paint) {
  const { box, loft, rod } = body
  const { width, length } = specs[kind]
  const pedal = kind === 'pedal', kayak = kind === 'kayak'
  const deckHeight = kayak ? 0.16 : 0.30
  const taper = pedal ? 0.68 : 0.08
  loft(paint, [
    [-length, width * taper, -0.02, deckHeight + 0.06],
    [-length * 0.64, width * 0.85, -0.14, deckHeight],
    [-length * 0.25, width, -0.16, deckHeight - 0.03],
    [length * 0.28, width, -0.16, deckHeight - 0.03],
    [length * 0.68, width * 0.80, -0.12, deckHeight],
    [length, width * taper, -0.01, deckHeight + 0.085],
  ])
  const paddles = []
  if (pedal) {
    box(colors.hull, 0, 0.35, 0.67, 1.15, 0.21, 0.8, -0.09)
    for (const side of [-1, 1]) {
      box(colors.hull, side * 0.32, 0.337, -0.22, 0.51, 0.12, 0.53)
      box(paint, side * 0.32, 0.54, -0.51, 0.51, 0.48, 0.13, -0.13)
      box(colors.seat, side * 0.3, 0.393, 0.28, 0.28, 0.074, 0.123, 0.1)
    }
  } else if (kayak) {
    const opening = new THREE.CylinderGeometry(1, 1, 0.035, 18).scale(0.245, 1, 0.55)
    contents.add(new THREE.Mesh(opening, resources.material(colors.seat)))
    contents.children[0].position.y = deckHeight - 0.018
    for (const z of [-0.94, 1.01]) {
      rod(colors.trim, [-0.23, 0.178, z - 0.1], [0.23, 0.178, z + 0.1], 0.012)
      rod(colors.trim, [0.23, 0.178, z - 0.1], [-0.23, 0.178, z + 0.1], 0.012)
    }
  } else {
    box(colors.seat, 0, 0.278, 0, 0.79, 0.035, 1.92)
    for (const z of [-0.78, 0, 0.64]) {
      box(colors.wooden, 0, 0.303, z, 1.03, 0.064, 0.24)
    }
    for (const side of [-1, 1]) {
      rod(colors.hull, [side * 0.24, 0.318, -1.42], [side * 0.57, 0.285, -0.56], 0.025)
      rod(colors.hull, [side * 0.57, 0.285, -0.56], [side * 0.57, 0.285, 0.58], 0.025)
      rod(colors.hull, [side * 0.57, 0.285, 0.58], [side * 0.19, 0.342, 1.5], 0.025)
    }
  }
  if (kayak) {
    const paddle = new THREE.Group()
    const shapes = geometryBuilder(THREE, resources, paddle)
    shapes.rod(colors.trim, [-1.18, 0, 0], [1.18, 0, 0], 0.019)
    for (const side of [-1, 1]) shapes.box(colors.amber, side * 1.05, 0, 0, 0.28, 0.039, 0.139)
    shapes.finish(false)
    paddle.position.set(0, 0.23, 0.14)
    contents.add(paddle)
    paddles.push(paddle)
  } else if (!pedal) {
    for (const side of [-1, 1]) {
      const paddle = new THREE.Group()
      const shapes = geometryBuilder(THREE, resources, paddle)
      shapes.rod(colors.wooden, [-side * 0.46, 0, 0], [side * 1.06, 0, 0], 0.024)
      shapes.box(colors.wooden, side * 0.98, 0, 0, 0.36, 0.036, 0.13)
      shapes.finish(false)
      paddle.position.set(side * 0.56, 0.33, 0.15)
      contents.add(paddle)
      paddles.push(paddle)
    }
  }
  return paddles
}

function makeResources(THREE) {
  const materials = new Map()
  const headLamp = new THREE.MeshBasicMaterial({ color: 0xffedb4 })
  const tailLamp = new THREE.MeshBasicMaterial({ color: 0xf54a2d })
  const smokeShape = new THREE.IcosahedronGeometry(1, 0)
  const wheelShape = new THREE.CylinderGeometry(1, 1, 1, 16).rotateZ(Math.PI / 2)
  const groundBeam = new THREE.PlaneGeometry(1, 1, 2, 7).rotateX(-Math.PI / 2)
  const beamPixels = new Uint8Array(32 * 32 * 4)
  // Soft-edged warm beam. UV y points towards the nose end of the plane.
  for (let j = 0; j < 32; j++) {
    for (let i = 0; i < 32; i++) {
      const offset = (j * 32 + i) * 4
      const along = j / 31
      const width = 0.17 + 0.67 * (1 - along)
      const falloff = Math.max(0, 1 - Math.abs(i / 15.5 - 1) / width)
      const alpha = falloff ** 0.6 * Math.sin(Math.PI * along) * along ** 0.4
      beamPixels.set([255, 229, 170, Math.round(alpha * 158)], offset)
    }
  }
  const beamTexture = new THREE.DataTexture(beamPixels, 32, 32)
  beamTexture.magFilter = THREE.LinearFilter
  beamTexture.minFilter = THREE.LinearFilter
  beamTexture.colorSpace = THREE.SRGBColorSpace
  beamTexture.needsUpdate = true
  const beamMaterial = new THREE.MeshBasicMaterial({
    map: beamTexture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  })
  function material(color) {
    if (!materials.has(color)) {
      const isGlass = color === colors.glass
      materials.set(color, new THREE.MeshStandardMaterial({
        color, metalness: isGlass ? 0.24 : 0.07, roughness: isGlass ? 0.29 : 0.71,
      }))
    }
    return materials.get(color)
  }
  function dispose() {
    for (const mat of materials.values()) mat.dispose()
    for (const resource of [headLamp, tailLamp, smokeShape, wheelShape, groundBeam, beamTexture, beamMaterial]) resource.dispose()
  }
  return { material, headLamp, tailLamp, smokeShape, wheelShape, groundBeam, beamMaterial, dispose }
}

function makeWheels(THREE, resources, parent, kind) {
  if (specs[kind].water) return []
  const bike = kind === 'bike', bus = kind === 'bus'
  const wheels = []
  const size = bike ? 0.322 : bus ? 0.515 : 0.342
  const distance = bike ? 0.675 : bus ? 3.52 : 1.27
  const offset = bus ? 1.107 : 0.793
  for (const x of bike ? [0] : [-offset, offset]) {
    for (const z of [-distance, distance]) {
      const hub = new THREE.Group()
      const spin = new THREE.Group()
      hub.position.set(x, size, z)
      parent.add(hub)
      hub.add(spin)
      if (bike) {
        const tire = new THREE.Mesh(new THREE.TorusGeometry(size - 0.023, 0.023, 6, 18).rotateY(Math.PI / 2),
          resources.material(colors.rubber))
        const rim = new THREE.Mesh(new THREE.TorusGeometry(size - 0.045, 0.012, 5, 18).rotateY(Math.PI / 2),
          resources.material(colors.metal))
        spin.add(tire, rim)
        const spokes = geometryBuilder(THREE, resources, spin)
        for (let i = 0; i < 8; i++) {
          const angle = i * Math.PI / 4
          spokes.rod(colors.metal, [0, 0, 0], [0, Math.sin(angle) * (size - 0.05), Math.cos(angle) * (size - 0.05)], 0.006)
        }
        spokes.finish(false)
      } else {
        const tire = new THREE.Mesh(resources.wheelShape, resources.material(colors.rubber))
        tire.scale.set(bus ? 0.29 : 0.245, size, size)
        const rim = new THREE.Mesh(resources.wheelShape, resources.material(colors.metal))
        rim.position.x = Math.sign(x) * (bus ? 0.15 : 0.13)
        rim.scale.set(0.023, size * 0.64, size * 0.64)
        const hubcap = new THREE.Mesh(resources.wheelShape, resources.material(colors.trim))
        hubcap.position.x = rim.position.x * 1.12
        hubcap.scale.set(0.02, size * 0.27, size * 0.27)
        spin.add(tire, rim, hubcap)
      }
      wheels.push({ hub, spin, size, x, z })
    }
  }
  return wheels
}

function makePlacard(THREE, shell, length) {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 40
  const pen = canvas.getContext('2d')
  if (!pen) return null
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  const material = new THREE.MeshBasicMaterial({ map: texture })
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.73, 0.265, 10, 2), material)
  plate.geometry.translate(0, 2.655, length + 0.045)
  plate.geometry.getAttribute('position').setUsage(THREE.DynamicDrawUsage)
  shell.add(plate)
  return {
    plate, texture,
    update(label) {
      pen.fillStyle = '#201c15'
      pen.fillRect(0, 0, 256, 40)
      pen.fillStyle = '#ffba54'
      pen.textBaseline = 'middle'
      pen.textAlign = 'center'
      pen.font = 'bold 31px monospace'
      pen.fillText(label, 128, 21, 244)
      texture.needsUpdate = true
    },
  }
}

function deformShell(model, o, dt) {
  const target = o.crush || zeroCrush
  let changed = false
  for (let i = 0; i < 4; i++) {
    const next = clamp(target[i] || 0, 0, 1)
    if (next !== model.rest[i]) {
      // Plastic yield moves the permanent rest position. The collision transfers
      // the same rest displacement as an impulse to the shell's point masses.
      model.velocity[i] += Math.max(0, next - model.rest[i]) * 20
      model.rest[i] = next
      changed = true
    }
  }
  const time = Math.min(dt, 0.1)
  const steps = Math.max(1, Math.ceil(time * 120))
  const h = time / steps
  const { spring, velocity, rest } = model
  for (let step = 0; step < steps; step++) {
    // Couple each end to both adjoining sides. Springs damp displacement
    // relative to the permanent shape so dents remain after vibration stops.
    for (let i = 0; i < 4; i++) {
      const other = i < 2 ? 2 : 0
      const deflection = spring[i] - rest[i]
      const adjacent = spring[other] - rest[other] + spring[other + 1] - rest[other + 1]
      velocity[i] += h * (-113 * deflection + 17 * adjacent - 11 * velocity[i])
    }
    for (let i = 0; i < 4; i++) spring[i] += velocity[i] * h
  }
  for (let i = 0; i < 4; i++) {
    if (Math.abs(spring[i] - model.presented[i]) > 0.001) changed = true
  }
  if (!changed && !model.forceUpdate) return
  const { width, length } = specs[o.kind]
  const [front, rear, left, right] = spring.map(value => clamp(value, -0.15, 1.35))
  for (const part of model.deformables) {
    const { rest: positions, attr, geometry } = part
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i], y = positions[i + 1], z = positions[i + 2]
      const u = clamp(x / width, -1, 1), v = clamp(z / length, -1, 1)
      const cap = v > 0 ? front : rear
      const flank = u < 0 ? left : right
      const longitudinal = cap * v * v
      const lateral = flank * u * u
      const wrinkle = Math.sin(z * 5.2 + y * 5.4) * Math.cos(x * 8.7)
      attr.array[i] = x - Math.sign(u) * lateral * width * (0.34 + 0.075 * wrinkle)
        + longitudinal * (right - left) * 0.17
      attr.array[i + 1] = y + (longitudinal * (0.18 + 0.25 * wrinkle) - lateral * (0.15 - 0.21 * wrinkle))
        * (0.4 + 0.6 * Math.min(1, Math.abs(y)))
      attr.array[i + 2] = z - Math.sign(v) * longitudinal * (Math.min(1.29, length * 0.41) + 0.08 * wrinkle)
    }
    attr.needsUpdate = true
    geometry.computeVertexNormals()
  }
  for (let i = 0; i < 4; i++) model.presented[i] = spring[i]
  model.forceUpdate = false
}

function buildModel(ctx, resources, kind) {
  const { THREE } = ctx
  const spec = specs[kind]
  const group = new THREE.Group()
  const attitude = new THREE.Group()
  const contents = new THREE.Group()
  const shell = new THREE.Group()
  group.add(attitude)
  attitude.add(shell, contents)
  ctx.group.add(group)
  const body = geometryBuilder(THREE, resources, shell)
  const paint = kind === 'bus' ? busColor : kind === 'kayak' ? 0xcf5d37 :
    kind === 'row' ? 0x6c9181 : kind === 'pedal' ? 0x75b6be : carColors[0]
  let paddles = []
  if (spec.water) paddles = boatBody(THREE, resources, contents, body, kind, paint)
  else if (kind === 'bike') bikeBody(body, paint)
  else roadBody(body, kind, paint)
  const deformables = body.finish()
  const paintMesh = deformables.find(part => part.mesh.material === resources.material(paint)).mesh
  const placard = kind === 'bus' ? makePlacard(THREE, shell, spec.length) : null
  if (placard) {
    const { geometry } = placard.plate
    const attr = geometry.getAttribute('position')
    deformables.push({ mesh: placard.plate, geometry, attr, rest: attr.array.slice() })
  }
  const wheels = makeWheels(THREE, resources, attitude, kind)
  const beam = spec.water ? null : new THREE.Mesh(resources.groundBeam.clone(), resources.beamMaterial)
  const lights = new THREE.Group()
  if (beam) {
    group.add(beam)
    shell.add(lights)
    const front = kind === 'bus' ? [0.86, 0.79, 0.28, 0.14] : kind === 'bike' ?
      [0, 1.018, 0.071, 0.044] : [0.56, 0.615, 0.281, 0.095]
    const [x, y, width, height] = front
    const frontZ = kind === 'bike' ? 0.646 : spec.length + 0.044
    for (const side of x ? [-1, 1] : [0]) {
      const head = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.015), resources.headLamp)
      head.position.set(side * x, y, frontZ)
      lights.add(head)
      if (kind !== 'bike') {
        const tail = new THREE.Mesh(new THREE.BoxGeometry(kind === 'car' ? 0.26 : 0.13, height, 0.015), resources.tailLamp)
        tail.position.set(side * (kind === 'bus' ? 0.96 : 0.58), kind === 'bus' ? 0.92 : 0.665, -spec.length - 0.05)
        lights.add(tail)
      }
    }
  }
  const smoke = []
  const model = {
    group, attitude, deformables, wheels, paintMesh, paddles, placard, label: '', beam, lights, smoke,
    spring: zeroCrush.slice(), rest: zeroCrush.slice(), velocity: zeroCrush.slice(),
    presented: zeroCrush.slice(), forceUpdate: false, damage: 0, smokeAge: Infinity,
    wheelPhase: 0, strokePhase: 0, heading: null, steer: 0,
  }
  return model
}

function updateBeam(ctx, model, o, night) {
  if (!model.beam) return
  const broken = o.damage >= 1
  model.lights.visible = Boolean(night) && !broken
  model.beam.visible = Boolean(night) && !broken && (Boolean(o.owner) || Math.abs(o.v || 0) > 0.3)
  if (!model.beam.visible) return
  const length = o.kind === 'bike' ? 10 : 24
  const width = o.kind === 'bike' ? 5 : 11
  const start = o.kind === 'bike' ? 0.95 : specs[o.kind].length
  const attr = model.beam.geometry.getAttribute('position')
  const fx = Math.sin(o.a), fz = Math.cos(o.a)
  for (let i = 0; i < attr.count; i++) {
    const side = (i % 3 - 1) * width * 0.5
    const depth = start + Math.floor(i / 3) * length / 7
    const x = o.x + fx * depth + fz * side, z = o.z + fz * depth - fx * side
    attr.setXYZ(i, side, ctx.ground(x, z) - model.group.position.y + 0.046, depth)
  }
  attr.needsUpdate = true
  model.beam.frustumCulled = false
}

function updateSmoke(ctx, resources, model, o, dt) {
  const damage = o.damage || 0
  if (damage > model.damage + 0.035 && damage > 0.5) model.smokeAge = 0
  model.damage = damage
  model.smokeAge += dt
  const duration = damage >= 1 ? 16 : 6
  const show = model.smokeAge < duration + 2.5 && !specs[o.kind].water
  if (show && !model.smoke.length) {
    for (let i = 0; i < 9; i++) {
      const material = new ctx.THREE.MeshBasicMaterial({
        color: i % 3 ? 0x5b5e60 : 0x767b7e, transparent: true, depthWrite: false,
      })
      const puff = new ctx.THREE.Mesh(resources.smokeShape, material)
      model.group.add(puff)
      model.smoke.push(puff)
    }
  }
  for (let i = 0; i < model.smoke.length; i++) {
    const puff = model.smoke[i]
    const started = model.smokeAge - i * 0.28
    const elapsed = started % 2.52
    puff.visible = show && started >= 0 && started - elapsed + i * 0.28 <= duration
    if (!puff.visible) continue
    puff.position.set(
      Math.cos(i * 6.2) * 0.31 + elapsed * (0.2 + 0.1 * Math.sin(i * 6.8)),
      0.78 + elapsed * 1.36,
      specs[o.kind].length * (0.68 - (model.spring[0] || 0) * 0.20) - elapsed * 0.23,
    )
    puff.scale.setScalar(0.17 + elapsed * 0.38)
    puff.material.opacity = Math.min(elapsed * 2.6 + 0.28, 1) * (1 - elapsed / 2.52) * 0.48
  }
}

export function createVehicles(ctx) {
  const { THREE } = ctx
  const resources = makeResources(THREE)
  const wakes = createWakes(ctx)
  const active = new Map()
  const pools = new Map()

  function release(id, model) {
    active.delete(id)
    model.group.visible = false
    const pool = pools.get(model.kind) || []
    pools.set(model.kind, pool)
    pool.push(model)
  }

  function acquire(o) {
    if (active.has(o.id)) return active.get(o.id)
    const model = pools.get(o.kind)?.pop() || buildModel(ctx, resources, o.kind)
    model.kind = o.kind
    model.group.name = 'Vehicle ' + o.id
    model.group.visible = true
    model.heading = null
    model.steer = 0
    model.damage = 0
    model.smokeAge = Infinity
    model.wheelPhase = 0
    model.strokePhase = 0
    model.velocity.fill(0)
    model.spring.fill(0)
    model.rest.fill(0)
    model.forceUpdate = true
    if (o.kind === 'car' || o.kind === 'bike') {
      model.paintMesh.material = resources.material(carColors[paletteIndex(o.id)])
    }
    active.set(o.id, model)
    return model
  }

  function draw(objects, dt, t, night) {
    wakes.draw(objects, dt, t, night)
    const visible = new Set(objects.filter(o => specs[o.kind]).map(o => o.id))
    for (const [id, model] of active) if (!visible.has(id)) release(id, model)
    for (const o of objects) {
      const spec = specs[o.kind]
      if (!spec) continue
      const previous = active.get(o.id)
      if (previous && previous.kind !== o.kind) release(o.id, previous)
      const model = acquire(o)
      const fx = Math.sin(o.a), fz = Math.cos(o.a)
      const speed = o.v || 0
      let pitch = 0, lean = 0
      let y = ctx.waterY
      if (spec.water) {
        y += 0.035 * Math.sin(t * 2.4 + o.x * 0.12)
        pitch = 0.017 * Math.cos(t * 2.4 + o.x * 0.12)
        lean = 0.033 * Math.sin(t * 1.6 + o.z * 0.09)
      } else {
        const halfAxle = o.kind === 'bus' ? 3.52 : o.kind === 'bike' ? 0.675 : 1.27
        const front = ctx.ground(o.x + fx * halfAxle, o.z + fz * halfAxle)
        const rear = ctx.ground(o.x - fx * halfAxle, o.z - fz * halfAxle)
        y = o.y ?? ((front + rear) * 0.5 + 0.015)
        pitch = -Math.atan2(front - rear, 2 * halfAxle)
        const turn = o.a - (model.heading ?? o.a)
        const yawRate = Math.atan2(Math.sin(turn), Math.cos(turn)) / Math.max(dt, 0.008)
        model.steer = moveToward(model.steer, clamp(yawRate * 0.29 * (Math.sign(speed) || 1), -0.53, 0.53), 6 * dt)
        model.heading = o.a
        lean = -model.steer * clamp(Math.abs(speed) / 6, 0, 1) * (o.kind === 'bike' ? 0.7 : 0.10)
      }
      model.group.position.set(o.x, y, o.z)
      model.group.rotation.y = o.a
      model.attitude.rotation.set(pitch, 0, lean)
      deformShell(model, o, dt)
      if (model.wheels.length) {
        model.wheelPhase = (model.wheelPhase + speed * dt / model.wheels[0].size) % (Math.PI * 2)
      }
      for (const { hub, spin, x, z } of model.wheels) {
        const contact = model.spring[z > 0 ? 0 : 1]
        const side = model.spring[x < 0 ? 2 : 3]
        hub.position.z = z - Math.sign(z) * clamp(contact, 0, 1) * (o.kind === 'bus' ? 0.60 : 0.38)
        hub.rotation.y = (z > 0 ? model.steer : 0) + clamp(contact + side * 0.5, 0, 1.35) * 0.35 * (x < 0 ? -1 : 1)
        hub.rotation.z = clamp(side + contact * 0.3, 0, 1.35) * -Math.sign(x) * 0.22
        spin.rotation.x = model.wheelPhase
      }
      if (model.paddles.length) {
        model.strokePhase += dt * Math.abs(speed) * 2.1
        const performing = o.owner && Math.abs(speed) > 0.15
        for (let i = 0; i < model.paddles.length; i++) {
          const paddle = model.paddles[i], side = i === 0 ? -1 : 1
          const stroke = Math.sin(model.strokePhase), lift = Math.cos(model.strokePhase)
          paddle.rotation.y = performing ? stroke * 0.44 * (o.kind === 'row' ? side : 1) : 0
          paddle.rotation.z = performing ? lift * 0.24 * (o.kind === 'row' ? side : 1) : 0
          paddle.position.y = performing && o.kind === 'kayak' ? 0.78 : (o.kind === 'kayak' ? 0.23 : 0.33)
        }
      }
      const label = o.destination || '1  STOTIS'
      if (model.placard && model.label !== label) {
        model.placard.update(label)
        model.label = label
      }
      updateBeam(ctx, model, o, night)
      updateSmoke(ctx, resources, model, o, dt)
    }
  }

  function dispose() {
    const models = [...active.values(), ...Array.from(pools.values()).flat()]
    wakes.dispose()
    for (const model of models) {
      model.group.removeFromParent()
      model.group.traverse(child => {
        if (child.geometry && child.geometry !== resources.wheelShape && child.geometry !== resources.smokeShape) {
          child.geometry.dispose()
        }
      })
      for (const puff of model.smoke) puff.material.dispose()
      model.placard?.texture.dispose()
      model.placard?.plate.material.dispose()
    }
    active.clear()
    pools.clear()
    resources.dispose()
  }

  return { drive(o, input, dt, nearby, impact) { driveVehicle(ctx, o, input, dt, nearby, impact) }, draw, dispose }
}
