const roadSpeed = { trunk: 14, primary: 13, secondary: 11, tertiary: 9, residential: 6.5, unclassified: 7 }
const roadLift = { trunk: .72, primary: .72, secondary: .65, tertiary: .58, residential: .51, unclassified: .44 }
const radius = 85
const mod = (n, base) => ((n % base) + base) % base
const mix = (a, b, t) => a + (b - a) * t
const clamp = (x, low, high) => Math.max(low, Math.min(x, high))
const smooth = x => x * x * (3 - 2 * x)

function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function makeGraph(ways, car, ctx) {
  const nodes = new Map()
  const edges = []
  for (const way of ways) {
    const access = (car ? way.motor_vehicle : way.foot) || way.access
    if (access === 'no' || access === 'private' || (car && !roadSpeed[way.c])) continue
    const points = []
    for (let i = 0; i + 1 < way.p.length; i += 2) {
      const x = way.p[i], z = way.p[i + 1]
      const key = way.nodes?.[i / 2] ?? `${x},${z}`
      if (!nodes.has(key)) nodes.set(key, { x, z, out: [] })
      points.push(nodes.get(key))
    }
    const link = (from, to) => {
      const len = Math.hypot(to.x - from.x, to.z - from.z)
      if (len < .15 || from.out.some(edge => edge.to === to)) return
      const dx = (to.x - from.x) / len, dz = (to.z - from.z) / len
      const lanes = way.l || 2
      // One-way roads use the rightmost lane. Positive offset is right of travel.
      const off = car && lanes > 1 ? way.w * (way.o ? .5 - .5 / lanes : .5 / lanes) : 0
      const x = from.x + dx * len / 2 - dz * off
      const z = from.z + dz * len / 2 + dx * off
      if (ctx.solid(x, z, car ? .55 : .22) || ctx.inWater(x, z)) return
      const edge = { from, to, len, dx, dz, off, way, used: 0 }
      from.out.push(edge)
      edges.push(edge)
    }
    for (let i = 1; i < points.length; i++) {
      link(points[i - 1], points[i])
      if (!car || !way.o) link(points[i], points[i - 1])
    }
  }
  return edges
}

// A* finds a return path for a directed starting edge without reversing at its endpoints.
function returnPath(first, maxDistance) {
  const goal = first.from, start = first.to
  const heuristic = node => Math.hypot(node.x - goal.x, node.z - goal.z)
  const queue = [{ node: start, score: heuristic(start), cost: 0 }]
  const costs = new Map([[start, 0]])
  const prev = new Map()
  while (queue.length) {
    let nearest = 0
    for (let i = 1; i < queue.length; i++) {
      if (queue[i].score < queue[nearest].score) nearest = i
    }
    const [{ node, cost }] = queue.splice(nearest, 1)
    if (cost !== costs.get(node)) continue
    if (node === goal) {
      const route = []
      for (let cursor = goal; cursor !== start;) {
        const edge = prev.get(cursor)
        route.push(edge)
        cursor = edge.from
      }
      return [first, ...route.reverse()]
    }
    for (const edge of node.out) {
      if (node === start && edge.to === goal) continue
      const next = cost + edge.len * (1 + edge.used * 1.15)
      const score = next + heuristic(edge.to)
      if (score > maxDistance || next >= (costs.get(edge.to) ?? Infinity)) continue
      costs.set(edge.to, next)
      prev.set(edge.to, edge)
      queue.push({ node: edge.to, cost: next, score })
    }
  }
  return null
}

function bakeRoute(edges, car, offset, speed, ctx) {
  const points = []
  // Cut corners with quadratics joining two lane tangents. The first point is
  // also the last point, so both position and heading agree at the loop seam.
  const corners = edges.map((out, i) => {
    const back = edges[mod(i - 1, edges.length)]
    const dot = back.dx * out.dx + back.dz * out.dz
    const r = Math.min(car ? 6 : 1.1, back.len * .37, out.len * .37)
    const inOff = car ? back.off : clamp(offset, -back.way.w * .25, back.way.w * .25)
    const outOff = car ? out.off : clamp(offset, -out.way.w * .25, out.way.w * .25)
    const { x, z } = out.from
    return {
      ax: x - back.dx * r - back.dz * inOff, az: z - back.dz * r + back.dx * inOff,
      bx: x - (back.dz * inOff + out.dz * outOff) / 2,
      bz: z + (back.dx * inOff + out.dx * outOff) / 2,
      cx: x + out.dx * r - out.dz * outOff, cz: z + out.dz * r + out.dx * outOff,
      speed: car ? mix(3.1, Math.min(roadSpeed[back.way.c], roadSpeed[out.way.c]), clamp((dot + .1) / 1.1, 0, 1)) * speed : speed,
      back: back.way, out: out.way,
    }
  })
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  let duration = 0
  const push = (x, z, v, way) => {
    const last = points.at(-1)
    if (last) {
      const len = Math.hypot(x - last.x, z - last.z)
      if (len < .001) return true
      const reach = car ? Math.ceil(len / 3) : Math.ceil(len / 2)
      for (let i = 1; i <= reach; i++) {
        const u = i / reach, px = mix(last.x, x, u), pz = mix(last.z, z, u)
        if (ctx.solid(px, pz, car ? .62 : .18) || ctx.inWater(px, pz)) return false
      }
      duration += 2 * len / (v + last.v)
    }
    points.push({ x, z, v, way, time: duration })
    minX = Math.min(minX, x); maxX = Math.max(maxX, x)
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z)
    return true
  }
  for (let i = 0; i < corners.length; i++) {
    const c = corners[i], next = corners[(i + 1) % corners.length]
    for (let j = 0; j <= 4; j++) {
      const u = j / 4, w = 1 - u
      const x = w * w * c.ax + 2 * w * u * c.bx + u * u * c.cx
      const z = w * w * c.az + 2 * w * u * c.bz + u * u * c.cz
      if (!push(x, z, c.speed, u < .5 ? c.back : c.out)) return null
    }
    const midSpeed = car ? roadSpeed[c.out.c] * speed : speed
    if (!push((c.cx + next.ax) / 2, (c.cz + next.az) / 2, midSpeed, c.out)) return null
  }
  const first = points[0]
  if (!push(first.x, first.z, first.v, first.way)) return null
  return { points, duration, minX, maxX, minZ, maxZ }
}

function makeRoutes(ways, car, ctx) {
  const random = seeded(car ? 5133047 : 7601903)
  const edges = makeGraph(ways, car, ctx)
  // Length-weighted order keeps OSM's short survey segments from drawing a
  // disproportionate share of the actors. Reused links cost more in routing.
  const starts = edges.map(edge => ({ edge, rank: -Math.log(1 - random()) / edge.len }))
  starts.sort((a, b) => a.rank - b.rank)
  const routes = []
  let nextId = 0
  const routeLimit = car ? 48 : 84
  for (const { edge } of starts) {
    if (edge.used || edge.from.out.length === 0 || edge.to.out.length === 0) continue
    const loop = returnPath(edge, car ? 2700 : 900)
    if (!loop || loop.some(link => link.used > (car ? 0 : 1))) continue
    const length = loop.reduce((sum, link) => sum + link.len, 0)
    if (length < (car ? 125 : 55)) continue
    const speed = car ? .87 + random() * .22 : 1.12 + random() * .52
    const route = bakeRoute(loop, car, (random() - .5) * .8, speed, ctx)
    if (!route) continue
    for (const link of loop) link.used++
    const count = clamp(Math.round(length / (car ? 150 : 57)), 1, car ? 9 : 8)
    const phase = random() * route.duration
    route.actors = Array.from({ length: count }, (_, i) => {
      const id = (car ? 'npc' : 'ped') + nextId++
      const pose = { id, kind: car ? 'car' : 'ped', x: 0, y: 0, z: 0, a: 0, v: 0 }
      if (car) Object.assign(pose, { owner: '', damage: 0, crush: [0, 0, 0, 0] })
      return { pose, phase: phase + (i + (random() - .5) * .3) * route.duration / count, style: random() }
    })
    routes.push(route)
    if (routes.length >= routeLimit) break
  }
  return routes
}

function locate(route, time) {
  const s = mod(time, route.duration)
  const points = route.points
  let low = 0, high = points.length - 1
  while (high - low > 1) {
    const mid = (low + high) >> 1
    if (points[mid].time <= s) low = mid
    else high = mid
  }
  const a = points[low], b = points[high]
  const duration = b.time - a.time
  const u = (s - a.time) / duration
  const v = mix(a.v, b.v, u)
  // Constant acceleration on this section. The segment time was baked using
  // its average endpoint speed, so this reaches exactly the next sample.
  const f = u * (a.v + v) / (a.v + b.v)
  return { x: mix(a.x, b.x, f), z: mix(a.z, b.z, f), v, way: f < .5 ? a.way : b.way }
}

function makePeople(ctx, capacity) {
  const { THREE } = ctx
  const group = new THREE.Group()
  group.name = 'Game pedestrians'
  ctx.group.add(group)
  const mesh = (geometry, slots = capacity) => {
    const material = new THREE.MeshStandardMaterial({ roughness: .86 })
    const item = new THREE.InstancedMesh(geometry, material, slots)
    item.count = 0
    item.frustumCulled = false
    item.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    group.add(item)
    return item
  }
  const coat = mesh(new THREE.CylinderGeometry(.218, .16, .57, 7).scale(1, 1, .71))
  const head = mesh(new THREE.SphereGeometry(.135, 8, 6).scale(.86, 1.18, .96))
  const limb = mesh(new THREE.BoxGeometry(1, 1, 1), capacity * 4)
  coat.castShadow = true
  const root = new THREE.Object3D(), part = new THREE.Object3D()
  const color = new THREE.Color()
  const skin = [0xad7654, 0xd9a37f, 0xb98468, 0xe0b091]
  const clothes = [0x526b72, 0x6b4857, 0x997a53, 0x3c5347, 0x43516a, 0x79685d, 0xa35448, 0x676879]
  const put = (mesh, index, x, y, z, sx, sy, sz, tilt, tint) => {
    part.position.set(x, y, z)
    part.scale.set(sx, sy, sz)
    part.rotation.set(tilt, 0, 0)
    part.updateMatrix()
    part.matrix.premultiply(root.matrix)
    mesh.setMatrixAt(index, part.matrix)
    mesh.setColorAt(index, color.setHex(tint))
  }
  return {
    write(index, actor, t, lean) {
      const { pose, style } = actor
      const walk = Math.sin(t * 6.5 + style * 42)
      const swing = walk * .52 * Math.min(1, pose.v / 1.2)
      const jacket = clothes[Math.floor(style * clothes.length)]
      root.position.set(pose.x, pose.y + Math.abs(swing) * .045, pose.z)
      root.rotation.set(0, pose.a, lean)
      root.scale.setScalar(.9 + mod(style * 4, 1) * .18)
      root.updateMatrix()
      put(coat, index, 0, 1.095, 0, 1, 1, 1, 0, jacket)
      put(head, index, 0, 1.51, 0, 1, 1, 1, 0, skin[Math.floor(style * skin.length)])
      for (let j = 0; j < 2; j++) {
        const side = j ? 1 : -1, stride = swing * side
        put(limb, index * 4 + j, side * .085, .42, -.39 * Math.sin(stride), .13, .79, .14, stride, 0x303641)
        put(limb, index * 4 + 2 + j, side * .227, 1.01, .23 * Math.sin(stride), .105, .52, .11, -stride, jacket)
      }
    },
    finish(count) {
      coat.count = head.count = count
      limb.count = count * 4
      for (const item of group.children) {
        item.instanceMatrix.needsUpdate = true
        if (item.instanceColor) item.instanceColor.needsUpdate = true
      }
    },
    dispose() {
      group.removeFromParent()
      for (const item of group.children) {
        item.dispose()
        item.geometry.dispose()
        item.material.dispose()
      }
    },
  }
}

export function createCrowd(ctx) {
  const roads = makeRoutes(ctx.DATA.roads, true, ctx)
  const paths = makeRoutes(ctx.DATA.paths.concat(ctx.DATA.tunnels || []), false, ctx)
  const routes = [...roads, ...paths]
  const actors = new Map(routes.flatMap(route => route.actors.map(actor => [actor.pose.id, actor])))
  const people = makePeople(ctx, Math.max(1, paths.reduce((sum, route) => sum + route.actors.length, 0)))
  const nearby = []

  return {
    sample(t, player) {
      nearby.length = 0
      let count = 0
      if (player) for (const route of routes) {
        if (player.x < route.minX - radius - 3 || player.x > route.maxX + radius + 3 ||
            player.z < route.minZ - radius - 3 || player.z > route.maxZ + radius + 3) continue
        for (const actor of route.actors) {
          const { pose, hit } = actor
          const car = pose.kind === 'car'
          const age = hit ? t - hit.at : -1
          const duration = car ? 4.3 : 2.25
          const reacting = age >= 0 && age < duration
          const peak = car ? .85 : .48
          const impulse = reacting ? hit.strength : 0
          const recovery = clamp((age - peak) / (duration - peak), 0, 1)
          const rise = clamp(age / peak, 0, 1)
          const envelope = smooth(rise) * (1 - smooth(recovery))
          const delay = impulse * envelope * (car ? .54 : .30)
          const rate = age < peak ? 6 * rise * (1 - rise) / peak :
            -6 * recovery * (1 - recovery) / (duration - peak)
          const travelT = t + actor.phase - delay
          const point = locate(route, travelT)
          const proximity = (point.x - player.x) ** 2 + (point.z - player.z) ** 2
          if (proximity > (radius + 2) ** 2) continue
          const headingSpan = car ? .20 : .28
          const before = locate(route, travelT - headingSpan)
          const after = locate(route, travelT + headingSpan)
          const a = Math.atan2(after.x - before.x, after.z - before.z)
          const strafe = hit ? hit.nx * Math.cos(a) - hit.nz * Math.sin(a) : 0
          let x = point.x, z = point.z, lean = 0, yaw = a
          if (reacting) {
            const slip = envelope * impulse * (car ? .62 * strafe : 1.4)
            const dx = car ? Math.cos(a) : hit.nx, dz = car ? -Math.sin(a) : hit.nz
            if (!ctx.solid(x + dx * slip, z + dz * slip, car ? .85 : .28) &&
                !ctx.inWater(x + dx * slip, z + dz * slip)) {
              x += dx * slip
              z += dz * slip
              lean = car ? 0 : strafe * impulse * envelope * .55
              yaw += car ? strafe * impulse * rate * .12 : strafe * impulse * envelope * .52
            }
          }
          if ((x - player.x) ** 2 + (z - player.z) ** 2 > radius ** 2) continue
          pose.x = x
          pose.z = z
          pose.y = car ? ctx.roadGround(x, z) + roadLift[point.way.c] :
            point.way.layer < 0 ? ctx.terrainY(x, z) + .3 : ctx.ground(x, z)
          pose.a = yaw
          pose.v = point.v * (1 - impulse * rate * (car ? .54 : .30))
          if (car) pose.brake = reacting && age < peak
          else people.write(count++, actor, t, lean)
          nearby.push(pose)
        }
      }
      people.finish(count)
      return nearby
    },

    react({ type, id, nx, nz, force, at }) {
      if (type !== 'hit' || !Number.isFinite(at) || !Number.isFinite(force)) return
      const actor = actors.get(id)
      const len = Math.hypot(nx, nz)
      if (!actor || !Number.isFinite(len) || len < .01 || (actor.hit && actor.hit.at + .6 > at)) return
      actor.hit = { at, nx: nx / len, nz: nz / len, strength: clamp(Math.sqrt(Math.max(0, force)), .32, 1) }
    },

    dispose() {
      people.dispose()
      actors.clear()
      nearby.length = 0
    },
  }
}
