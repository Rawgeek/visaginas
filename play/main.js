import { createHUD } from './hud.js'
import { createVoice } from './voice.js'
import { connect } from './network.js'
import { createAudio } from './audio.js'
import { createCharacters } from './character.js'
import { createVehicles } from './vehicles.js'
import { createOcclusion } from './occlusion.js'
import { createCrowd } from './crowd.js'
import { createActivities } from './activities.js'
import { city, clearance, distance, afloat, blockedWalk } from './world.js'

const labels = { car:'Drive car', bus:'Drive bus', bike:'Ride bike', kayak:'Paddle kayak', pedal:'Use pedal boat', row:'Row boat' }
const copyPose = (p, o) => Object.assign(p,{x:o.x,z:o.z,a:o.a,v:o.v||0})
const nearby = (p,o,range) => Math.abs(o.x-p.x)<range && Math.abs(o.z-p.z)<range
const clamp = n => Math.max(-1, Math.min(n,1))

// The server owns clocks and claims. Smooth remote motion only, never feed
// interpolated coordinates back into a local driver's physics.
function smoothPose(p, dt) {
  const q=p.target
  if (!q) return
  const f=1-Math.exp(-dt*18)
  p.x+=(q.x-p.x)*f
  p.z+=(q.z-p.z)*f
  p.a+=Math.atan2(Math.sin(q.a-p.a),Math.cos(q.a-p.a))*f
}

export function openGame(ctx) {
  const {THREE,camera,scene,enter,exit}=ctx
  const world=city(ctx)
  const {fleet,transit}=world
  const audio=createAudio()
  const me={id:'',name:'',skin:0,x:0,z:0,a:0,v:0,vehicle:'',ball:'',mode:'foot',action:''}
  const players=new Map()
  const group=new THREE.Group()
  group.name='Visaginas players'
  Object.assign(ctx,{group,me,players,sound:audio.sound,notify:text=>hud.notify(text)})

  let active=false, disposed=false, claiming=false, pressed=false
  const stuck=blockedWalk()
  let generation=0
  let link, bus, vehicles, characters, crowd, activities, timer, occlusion
  let saveAt=0
  let previous=0, lag=0, sendAt=0, stunUntil=0, hitAfter=0, transientUntil=0
  let local=[], bodies=[], prompt=null, queueStop=null, alight=false
  const listeners=new AbortController()
  let cameraScale=1
  const touchOnly=matchMedia('(pointer: coarse) and (hover: none)').matches
  const voice=createVoice({
    me,players,requestToken:()=>link.requestVoice(),
    onState:state=>hud.voiceState?.(state),notify:key=>hud.notify?.(key)
  })
  const hud=createHUD(ctx,{
    locations:world.locations,join,recover,exit:()=>exit(),use:()=>{pressed=true},
    toggleVoice:voice.toggle,
    mute:()=>{
      const muted=audio.mute()
      if (muted) voice.stop()
      return muted
    },
    profile:(name,skin)=>!!link?.profile(name,skin),
    zoom:touchOnly?null:scale=>{cameraScale=Math.min(1.4,Math.max(.8,scale))}
  })
  const fail=()=>exit('The game stopped. Please rejoin the city.')
  const leave=()=>exit()
  window.addEventListener('pagehide',leave,{signal:listeners.signal})
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden && link) leave()
  },{signal:listeners.signal})

  function join(name,place) {
    if (disposed || link) return
    audio.unlock()
    me.name=name
    try {
      link=connect(name,{
        onWelcome(snapshot) {
          if (disposed) return
          clearTimeout(timer)
          try {
            me.id=snapshot.id
            hud.rememberName(name)
            players.set(me.id,me)
            ctx.link=link
            characters=createCharacters(ctx)
            ctx.hand=characters.hand
            activities=createActivities(ctx)
            vehicles=createVehicles(ctx)
            crowd=createCrowd(ctx)
            for (const p of snapshot.players) onPlayer(p)
            for (const o of snapshot.objects) onObject(o)
            for (const e of snapshot.events) crowd.react(e)
            const t=link.elapsed()
            Object.assign(me,world.start(place,t,activities,snapshot.players))
            bus=transit.sample(t)
            scene.add(group)
            enter()
            occlusion=createOcclusion(ctx)
            active=true
            hud.start(snapshot.voice)
            link.pose(me)
            camera.fov=36
            camera.updateProjectionMatrix()
            follow(0,true)
            audio.sound('bell')
          } catch (err) {
            console.error('City setup failed',err)
            fail()
          }
        },
        onPlayer,onObject,onEvent,
        onLeave:id=>players.delete(id),
        onClose() {
          clearTimeout(timer)
          if (disposed) return
          voice.stop()
          link=null
          const message='Connection lost. Check your network and join again.'
          if (active) exit(message)
          else hud.error(message)
        }
      })
      timer=setTimeout(()=>link?.close(),10000)
    } catch {
      link=null
      hud.error('Could not connect. Try again when you are online.')
    }
  }

  function onPlayer(p) {
    // An acknowledged profile change must never rewind the local simulation.
    if (p.id===me.id) {
      if (me.name!==p.name) hud.rememberName(p.name)
      me.name=p.name
      me.skin=p.skin
      return
    }
    const current=players.get(p.id)
    if (!current || current.mode!==p.mode || distance(current,p)>14) players.set(p.id,p)
    else Object.assign(current,{name:p.name,skin:p.skin,v:p.v,action:p.action,ball:p.ball,vehicle:p.vehicle,target:p})
  }

  function onObject(o) {
    if (o.id.startsWith('ball')) return activities.apply(o)
    const car=fleet.get(o.id)
    if (!car || (o.owner===me.id && car.owner===me.id)) return
    const smooth=o.owner && o.owner===car.owner && o.state && distance(car,o.state)<14
    car.owner=o.owner
    car.target=smooth?o.state:null
    if (!o.state) return
    delete car.y
    if (!smooth) copyPose(car,o.state)
    car.v=o.owner ? o.state.v : 0
    car.crush=o.state.crush.slice()
    car.damage=o.state.damage
  }

  function dent(o,e) {
    const front=Math.sin(o.a)*e.nx+Math.cos(o.a)*e.nz
    const side=Math.cos(o.a)*e.nx-Math.sin(o.a)*e.nz
    const strength=Math.min(1,e.force**2)
    const k=Math.abs(front)>Math.abs(side)?(front<0?0:1):(side<0?3:2)
    o.crush[k]=Math.min(1,o.crush[k]+strength)
    o.damage=Math.min(1,o.damage+strength)
    o.v=o.damage>=1?0:o.v*.35
  }

  function stagger(e) {
    if (me.mode!=='foot' || link.elapsed()<hitAfter) return
    const t=link.elapsed()
    me.action='hit'
    stunUntil=t+.55
    transientUntil=t+.85
    hitAfter=t+1.45
    for(let j=0;j<8;j++) {
      const x=me.x+clamp(e.nx)*.24, z=me.z+clamp(e.nz)*.24
      if(ctx.solid(x,z,.3) || ctx.inWater(x,z)) break
      me.x=x
      me.z=z
    }
    audio.sound('hit',Math.min(1,e.force))
  }

  function onEvent(e) {
    if (e.id===me.id) stagger(e)
    else if (me.mode==='drive' && e.id===me.vehicle) {
      dent(fleet.get(me.vehicle),e)
      audio.sound('impact',Math.min(1,e.force))
    } else crowd.react(e)
  }

  function impact(o,force,nx,nz) {
    audio.sound('impact',force)
    if (!o) return
    const e={type:'hit',id:o.id,x:o.x,z:o.z,nx:clamp(nx),nz:clamp(nz),force,at:link.elapsed()}
    link.event(e)
    if (!fleet.has(o.id)) crowd.react(e)
    else if (!o.owner && !o.repairing) {
      // A second short claim makes a parked car's dents survive late joins.
      o.repairing=true
      link.claim(o.id).then(ok=>{
        o.repairing=false
        if (!ok || disposed) return
        dent(o,e)
        link.release(o.id,o)
      })
    }
  }

  async function take(o) {
    if (claiming || disposed || o.owner || o.damage>=1) return
    claiming=true
    const attempt=generation
    const ok=await link.claim(o.id)
    claiming=false
    if (disposed) return
    if (attempt!==generation) {
      if (ok) link.release(o.id,o)
      return
    }
    if (!ok) return hud.notify('Someone else took that vehicle.')
    if (me.mode!=='foot' || me.ball || o.damage>=1 || clearance(me,o)>4.5) {
      link.release(o.id,o)
      return
    }
    me.vehicle=o.id
    me.mode='drive'
    me.action=''
    delete o.y
    copyPose(me,o)
    link.sync(o.id,o)
    link.pose(me)
    audio.sound(o.kind==='bike'?'bell':'board')
  }

  function stand({x,z,a}) {
    Object.assign(me,{x,z,a,v:0,mode:'foot',action:'',vehicle:''})
    delete me.y
    alight=false
    audio.sound('exit')
  }

  function releaseVehicle(o) {
    o.v=0
    link.release(o.id,o)
  }

  function recover() {
    if (!active || disposed) return
    const others=[bus,...bodies.filter(o=>o.kind==='ped' || o.id?.startsWith('npc'))]
    for (const p of players.values()) if (p!==me) others.push(p)
    const spot=world.recovery(me,others)
    if (!spot) return hud.notify('No clear spot found. Try again.')
    generation++
    if (me.mode==='drive') releaseVehicle(fleet.get(me.vehicle))
    activities.release()
    queueStop=prompt=null
    pressed=false
    stunUntil=transientUntil=0
    hitAfter=link.elapsed()+1
    hud.resetInputs()
    stuck.reset(8)
    stand(spot)
    follow(0,true)
    link.pose(me)
    hud.notify('Moved to a clear spot.')
  }

  function getOut(o) {
    const water=afloat(o)
    const spot=world.free({...o,a:o.a-Math.PI/2},water?1.5:1,water?5:8)
    if(!spot && (!water || o.damage<1)) {
      hud.notify(water?'Paddle closer to a dock or shore.':'Find space beside the vehicle.')
      return
    }
    releaseVehicle(o)
    stand(spot || world.start('kayak',link.elapsed(),activities))
    link.pose(me)
  }

  function board() {
    queueStop=null
    me.mode='ride'
    me.vehicle='line'
    me.action=''
    copyPose(me,bus)
    audio.sound('board')
  }

  function interact(t) {
    if (claiming) return null
    if (me.mode==='drive') {
      const o=fleet.get(me.vehicle)
      return {label:o.damage>=1?'Wrecked · get out':afloat(o)?'Go ashore':'Get out', use:()=>getOut(o)}
    }
    if (me.mode==='sit') return {label:'Stand up',use:()=>stand(world.free(me,1)||me)}
    if (me.mode==='ride') {
      if (bus.stopped) return {label:'Get off · '+bus.stop.name,use:()=>stand(bus.stop)}
      return {label:(alight?'Cancel stop · ':'Get off at ')+bus.next.name,use:()=>{alight=!alight;audio.sound('bell')}}
    }
    if (queueStop) {
      if (distance(me,queueStop)>4) queueStop=null
      else if (bus.stopped && queueStop===bus.stop) { board();return null }
      else return {label:'Cancel wait · '+Math.ceil(transit.arrival(t,queueStop))+'s',use:()=>{queueStop=null}}
    }
    let best=activities.near(me)
    if (me.mode==='play' || me.ball) return best
    function offer(d,reach,label,use) {
      if(d<=reach && (!best || d<best.distance)) best={distance:d,label,use}
    }
    for (const o of local) {
      if(o.owner || o.damage>=1) continue
      offer(Math.max(0,clearance(me,o)),afloat(o)?3.9:2.45,labels[o.kind],()=>take(o))
    }
    for(const b of seats) {
      if (!nearby(me,b,3)) continue
      offer(distance(me,b),2.6,'Sit down',()=>{
        Object.assign(me,b,{v:0,mode:'sit',action:''})
        audio.sound('seat')
      })
    }
    for(const s of transit.stops) {
      if(!nearby(me,s,5)) continue
      if (bus.stopped && s===bus.stop) offer(0,1,'Board city bus',board)
      else offer(distance(me,s),4,'Wait for bus · '+Math.ceil(transit.arrival(t,s))+'s',()=>{queueStop=s})
    }
    return best
  }

  function walk(dt,t) {
    const {steer,throttle}=hud.input
    me.v=t>=stunUntil && (steer || throttle) ? 6 : 0
    if (me.v>0) {
      me.a=Math.atan2(steer,-throttle)
      const can=(x,z)=>!ctx.solid(x,z,.28) && !ctx.inWater(x,z) &&
        !bodies.some(o=>o.kind!=='ped' && o.kind!=='foot' && clearance({x,z},o)<.25 &&
          clearance({x,z},o)<clearance(me,o))
      const x=me.x+dt*me.v*Math.sin(me.a), z=me.z+dt*me.v*Math.cos(me.a)
      if(can(x,me.z)) me.x=x
      if(can(me.x,z)) me.z=z
    }
    if (t<hitAfter) return
    for(const o of bodies) {
      if((o.kind!=='car' && o.kind!=='bus') || Math.abs(o.v)<2 || clearance(me,o)>.4) continue
      stagger({nx:Math.sin(o.a),nz:Math.cos(o.a),force:Math.min(1,Math.abs(o.v)/9)})
      if(o.id.startsWith('npc')) impact(o,.5,-Math.sin(o.a),-Math.cos(o.a))
      break
    }
  }

  const seats=ctx.benches.concat(ctx.terraces)
  const target=ctx.focus
  function follow(dt,instant=false) {
    const mount=me.mode==='drive'?fleet.get(me.vehicle):me.mode==='ride'?bus:null
    const y=me.y ?? (mount && afloat(mount)?ctx.waterY:ctx.ground(me.x,me.z))
    const speed=Number.isFinite(me.v)?Math.abs(me.v):0
    const base=mount?.kind==='bus'?39:touchOnly?35:29
    const zoom=base+Math.min(21,Math.max(0,speed-.1)*1.1)
    const h=zoom*cameraScale*Math.min(1.42,Math.max(1,.72/camera.aspect))
    target.set(me.x,y+.8,me.z)
    const offset=h*.46
    const approach=instant?1:1-Math.exp(-dt*9)
    camera.position.x+=(me.x-camera.position.x)*approach
    camera.position.y+=(y+h-camera.position.y)*approach
    camera.position.z+=(me.z+offset-camera.position.z)*approach
    camera.lookAt(target)
    occlusion?.update(target,mount)
  }

  function frame(now,night) {
    const dt=previous?Math.max(0,Math.min(.2,(now-previous)/1000)):1/60
    previous=now
    const t=link.elapsed(), hours=(14+t/150)%24
    bus=transit.sample(t)
    if(alight && bus.stopped) stand(bus.stop)
    const remote=[]
    for(const p of players.values()) if(p!==me) {
      smoothPose(p,dt)
      if(p.mode==='ride') copyPose(p,bus)
      remote.push(p)
    }
    const reach=Math.max(32,Math.min(82,26*camera.aspect+Math.abs(me.v)))
    local=world.close(me,reach+12)
    for(const o of local) smoothPose(o,dt)
    const ambient=crowd.sample(t,me)
    bodies=[...local,...ambient,bus,...remote.filter(p=>p.mode==='foot').map(p=>({...p,kind:'foot'}))]
      .filter(o=>nearby(me,o,16))
    if (me.action && me.mode==='foot' && t>=transientUntil) me.action=''
    prompt=interact(t)
    if (pressed) {
      pressed=false
      prompt?.use()
      if (me.action==='throw') transientUntil=t+.5
    }
    const vehicle=me.mode==='drive'?fleet.get(me.vehicle):me.mode==='ride'?bus:null
    lag+=dt
    while (lag>=1/60) {
      const x=me.x, z=me.z
      if(me.mode==='foot') walk(1/60,t)
      const trying=me.mode==='foot' && me.v>1 && !me.ball && !claiming && !queueStop && t>=stunUntil
      const moved=Math.hypot(me.x-x,me.z-z)
      // Keep pushing against a wall eligible for recovery, but use actual
      // progress for camera distance, footsteps and the pose sent to peers.
      if (me.mode==='foot') me.v=Math.min(6,moved*60)
      if (stuck.step(1/60,trying,me.a,moved)) recover()
      if(me.mode==='drive') vehicles.drive(vehicle,hud.input,1/60,bodies,impact)
      lag-=1/60
    }
    if(vehicle) copyPose(me,vehicle)
    if(t>=sendAt) {
      sendAt=t+.09
      if(me.mode==='drive') link.sync(vehicle.id,vehicle)
      link.pose(me)
    }
    follow(dt)
    if (t>=saveAt) {
      world.remember(me)
      saveAt=t+3
    }
    const visible=[...local,...ambient,bus].filter(o=>o.kind!=='ped' && nearby(me,o,reach))
    vehicles.draw(visible,dt,t,night)
    const avatars=[me,...remote.filter(p=>nearby(me,p,reach))]
    for (const p of avatars) {
      const mount=p.mode==='drive' && fleet.get(p.vehicle)
      p.kind=mount?.kind
      if (mount && p!==me) copyPose(p,mount)
    }
    characters.draw(avatars,dt,t)
    activities.step(dt,t)
    audio.update(me,vehicle,dt)
    const markers=[...visible,...ambient.filter(o=>o.kind==='ped'),
      ...remote.map(p=>({kind:'peer',x:p.x,z:p.z})),
      ...activities.balls.map(b=>({kind:'ball',x:b.x,z:b.z}))]
    voice.update()
    hud.update({player:me,vehicle,people:players.size,hours,prompt:prompt?.label,markers,t})
    return hours
  }

  function dispose() {
    if(disposed) return
    disposed=true
    voice.stop()
    if(active) world.remember(me)
    occlusion?.dispose()
    active=false
    listeners.abort()
    clearTimeout(timer)
    activities?.dispose()
    if(link && me.mode==='drive') releaseVehicle(fleet.get(me.vehicle))
    link?.close()
    for(const subsystem of [characters,vehicles,crowd,audio,hud]) subsystem?.dispose()
    group.removeFromParent()
  }
  return {get active(){return active},frame,fail,dispose}
}
