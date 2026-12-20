import { radius } from './vehicles.js'
import { createTransit } from './transit.js'

export const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z)
export const afloat = o => o.kind === 'kayak' || o.kind === 'pedal' || o.kind === 'row'
const pos = ([x,z],a=0) => ({x,z,a})
const fingers = [0,7.8,15.6,23.4]
const positionKey='visaginas.gamePosition.v1'

// This is a bookmark in scene metres, independent of the viewer's GPS watch.
function readPosition([width,depth]) {
  try {
    const p=JSON.parse(localStorage.getItem(positionKey))
    if (p && [p.x,p.z,p.a].every(Number.isFinite) &&
        Math.abs(p.x)<width-3 && Math.abs(p.z)<depth-3) return p
  } catch { /* Storage may be unavailable or contain an old entry. */ }
}

function indexObstacles({obstacleDiscs = [], obstaclePolygons = [], pointInPoly, edgeDistance}) {
  const cells = new Map()
  const cell = n => Math.floor(n / 8)
  function insert(left, top, right, bottom, overlaps) {
    for (let i = cell(left); i <= cell(right); i++) for (let j = cell(top); j <= cell(bottom); j++) {
      const key = `${i},${j}`
      if (!cells.has(key)) cells.set(key, [])
      cells.get(key).push(overlaps)
    }
  }
  for (let i = 0; i < obstacleDiscs.length; i += 3) {
    const x = obstacleDiscs[i], z = obstacleDiscs[i + 1], radius = obstacleDiscs[i + 2]
    insert(x - radius, z - radius, x + radius, z + radius,
      (u, v, r) => (u - x) ** 2 + (v - z) ** 2 <= (r + radius) ** 2)
  }
  for (const p of obstaclePolygons) {
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
    for (let i = 0; i < p.length; i += 2) {
      left = Math.min(left, p[i]); right = Math.max(right, p[i])
      top = Math.min(top, p[i + 1]); bottom = Math.max(bottom, p[i + 1])
    }
    insert(left, top, right, bottom, (x, z, r) =>
      x + r >= left && x - r <= right && z + r >= top && z - r <= bottom &&
      (pointInPoly(x, z, p) || edgeDistance(x, z, p) <= r))
  }
  return (x, z, r) => {
    for (let i = cell(x - r); i <= cell(x + r); i++) for (let j = cell(z - r); j <= cell(z + r); j++) {
      if (cells.get(`${i},${j}`)?.some(overlaps => overlaps(x, z, r))) return true
    }
    return false
  }
}

// Use the same pavement elevations and launch pontoons as the map. Boats and
// walkers share the waterline so there is no invisible gap between the two.
function surfaces(ctx) {
  const {DATA,quay,terrainY,waterY,inBuilding,pointInPoly} = ctx
  const lake = DATA.water[0]
  const bounds = DATA.half
  const hitsObstacle = indexObstacles(ctx)
  const smooth = (lo,hi,n) => {
    const t = Math.min(1,Math.max(0,(n-lo)/(hi-lo)))
    return t*t*(3-2*t)
  }
  function deck(x,z) {
    if (Math.abs(x+430)>65 || Math.abs(z+150)>60) return null
    const [u,v] = quay.local(x,z)
    if (u < -31.4 || u > 42.6) return null
    const shore = .54+1.05*smooth(14,24,u)+1.35*smooth(23,28,u)-1.28*smooth(28,43,u)
    if (v <= shore && v >= -5.25) return waterY+.81+.51*Math.max(0,-v/14)
    if (u >= -1 && u < 23 && v < -5.25 && v > -42) return waterY+.81+.51*Math.min(1,-v/14)
    for (const f of fingers) {
      const d = v - (.31+1.05*smooth(14,24,f)+1.35*smooth(23,28,f))
      if (Math.abs(u-f)<(d<3.25?.84:1.46) && d>=0 && d<=18.25)
        return waterY+.29+.52*Math.max(0,1-d/3.25)
    }
    return null
  }
  ctx.ground = (x,z) => deck(x,z) ?? ctx.surface(x,z)
  ctx.inWater = (x,z) => {
    if (z < -520 || deck(x,z) !== null) return false
    return terrainY(x,z) < waterY && pointInPoly(x,z,lake.outer) &&
      !lake.holes.some(h=>pointInPoly(x,z,h))
  }
  ctx.solid = (x,z,r=0) => Math.abs(x)+r>=bounds[0]-3 || Math.abs(z)+r>=bounds[1]-3 ||
    hitsObstacle(x,z,r) || inBuilding(x,z) ||
    (r>0 && (inBuilding(x+r,z) || inBuilding(x-r,z) || inBuilding(x,z+r) || inBuilding(x,z-r)))
}

// Distance to the capsule down the long axis, including both ends of a bus.
export function clearance(p,o) {
  const dx=p.x-o.x, dz=p.z-o.z, fx=Math.sin(o.a), fz=Math.cos(o.a)
  const length=o.kind==='bus'?4.36:o.kind==='car'?1.25:o.kind==='bike'?.67:1
  const along=Math.min(length,Math.max(-length,dx*fx+dz*fz))
  return Math.hypot(dx-along*fx,dz-along*fz)-radius(o.kind)
}

// Sample actual walking steps. Turning, sliding along a wall, or letting go
// breaks the streak. A normal pause or a seated passenger never counts.
export function blockedWalk() {
  let blocked=0, heading=0, cooldown=0
  function reset(delay=0) {
    blocked=0
    cooldown=delay
  }
  function step(dt,trying,angle,progress) {
    cooldown=Math.max(0,cooldown-dt)
    if (!trying || cooldown>0 || progress>dt*.12) {
      blocked=0
      return false
    }
    if (!blocked || Math.cos(angle-heading)<.87) {
      blocked=0
      heading=angle
    }
    blocked+=dt
    if (blocked<3) return false
    reset(8)
    return true
  }
  return {step,reset}
}

export function city(ctx) {
  surfaces(ctx)
  const transit=createTransit(ctx)
  const fleet=new Map()
  function add(id,kind,p) {
    const o={id,kind,v:0,owner:'',damage:0,crush:[0,0,0,0],...p}
    fleet.set(id,o)
    return o
  }
  const parked=ctx.parked
  for(let i=0;i<parked.length;i+=4) {
    const p={x:parked[i],z:parked[i+1],a:parked[i+2],y:parked[i+3]}
    if (!transit.depots.some(d=>clearance(p,d)<2.3)) add('park'+i/4,'car',p)
  }
  for (const bus of transit.depots) fleet.set(bus.id,bus)
  const pier = (u,v) => pos(ctx.quay.point(u,v),ctx.quay.yaw)
  for (const [i,kind] of ['kayak','pedal','row','kayak'].entries())
    add('launch'+i,kind,pier(fingers[i]+3.5,15))
  const center=pos(ctx.clockPoint(-30,29))
  const cycle=pos(ctx.clockPoint(-11,17),Math.PI*.8)
  const racks = [cycle, pier(4,-4), {x:-303,z:-1196,a:.4}, {x:-223,z:-612,a:1},
    {x:243,z:-306,a:1}, {x:-570,z:-217,a:Math.PI},...transit.stops]
  for (const [i,r] of racks.entries()) {
    const p=free(r, i<6?0:5)
    if (p) add('cycle'+i,'bike',{...p,a:r.a||0})
  }

  function close(p,reach) {
    const result=[]
    for(const o of fleet.values())
      if(Math.abs(o.x-p.x)<reach && Math.abs(o.z-p.z)<reach) result.push(o)
    return result
  }
  function free(p,min=0,max=10,avoid=close(p,max+7),accept=null) {
    for(let r=min;r<=max;r+=.5) {
      const n=Math.max(1,Math.ceil(r*6))
      for(let i=0;i<n;i++) {
        const a=(p.a||0)+i*2*Math.PI/n, x=p.x+r*Math.sin(a), z=p.z+r*Math.cos(a)
        if(!ctx.solid(x,z,.32) && !ctx.inWater(x,z) && !avoid.some(o=>clearance({x,z},o)<.42) &&
          (!accept || accept(x,z)))
          return {x,z,a}
      }
    }
  }
  function recovery(player,others) {
    function safe(x,z) {
      const height=ctx.ground(x,z)
      if (!Number.isFinite(height) || ctx.solid(x,z,.95)) return false
      for (const o of others) {
        if (o.kind==='ped' || o.mode) {
          if (Math.hypot(o.x-x,o.z-z)<1.2) return false
        } else if (clearance({x,z},o)<1) return false
      }
      for (const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const y=ctx.ground(x+dx,z+dz)
        if (!Number.isFinite(y) || Math.abs(y-height)>.5 || ctx.inWater(x+dx,z+dz)) return false
      }
      return true
    }
    // Back away from the obstacle first. Do not cut through a building.
    const nearby=free({...player,a:player.a+Math.PI},2,8,close(player,15),(x,z)=>{
      if (!safe(x,z)) return false
      const steps=Math.ceil(Math.hypot(player.x-x,player.z-z)/.4)
      for (let i=1;i<steps;i++) {
        const u=x+(player.x-x)*i/steps, v=z+(player.z-z)*i/steps
        if (ctx.solid(u,v,.2) || ctx.inWater(u,v)) return false
      }
      return true
    })
    if (nearby) return nearby
    const fallback=player.mode==='drive' && ctx.inWater(player.x,player.z) ? pier(0,-3) : center
    return free(fallback,1,12,close(fallback,20),safe)
  }
  const locations=[
    ['city','Parko · cars'],['cycle','Bicycle stand'],['stop','City bus · next stop'],
    ['depot','Bus station'],['kayak','Kayak dock'],['pedal','Pedal boats'],['row','Rowing club'],
    ['basketball','Basketball'],['football','Football'],['tennis','Tennis'],['playground','Playground'],['bench','Park bench'],
    ['gerosios','Gerosios vilties amphitheater'],['school','Gerosios vilties school']
  ].map(([id,name])=>({id,name}))

  let saved=readPosition(ctx.DATA.half)
  if (saved) locations.unshift({id:'resume',name:'Last position'})
  function remember({x,z,a}) {
    if (![x,z,a].every(Number.isFinite)) return
    if (saved && saved.x===x && saved.z===z && saved.a===a) return
    saved={x,z,a}
    try { localStorage.setItem(positionKey,JSON.stringify(saved)) } catch { /* Session only. */ }
  }

  function start(id,t,activities,peers=[]) {
    const bus=transit.sample(t)
    if (id==='resume' && saved) {
      // Re-evaluate the new world after applying the welcome snapshot. A bus
      // seat, boat or ball from the previous session is never reclaimed.
      const clear=(x,z)=>Number.isFinite(ctx.ground(x,z)) && peers.every(p=>Math.hypot(p.x-x,p.z-z)>1)
      const land=p=>free(p,0,8,[...close(p,15),bus],clear)
      const restored=land(saved) || (ctx.inWater(saved.x,saved.z) && land(pier(0,-3))) || land(center)
      if (restored) return {...restored,a:saved.a}
    }
    const spot=activities.balls.find(b=>b.kind===id)
    const park=activities.spots.find(s=>s.action==='swing')
    const choices={
      city:center,cycle,stop:bus.stopped?bus.stop:bus.next,depot:transit.depots[0],
      kayak:pier(0,15),pedal:pier(7.8,15),row:pier(15.6,15),
      gerosios:ctx.terraces[0],school:{x:165.2,z:-1060.9,a:2.4},
      bench:ctx.benches.find(p=>!ctx.inBuilding(p.x,p.z))||center,playground:park
    }
    const target=choices[id] || spot || center
    const p=free(target,id==='depot'?2:id==='cycle'?1.5:1) || free(center)
    p.a=Math.atan2(target.x-p.x,target.z-p.z)
    return p
  }
  return {fleet,transit,locations,close,free,start,recovery,remember}
}
