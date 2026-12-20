/* Docker Chromium integration. Use an isolated loopback instance of the actual
 * relay. Test accessors are injected into the served module only. */
const {chromium}=require('playwright')
const fs=require('node:fs')
const http=require('node:http')
const net=require('node:net')
const path=require('node:path')
const assert=require('node:assert/strict')
const {spawn}=require('node:child_process')
const origin='http://127.0.0.1:18080', prefix='/3d-map/'
const errors=[]
const server=http.createServer((req,res)=>{
  const rel=new URL(req.url,origin).pathname.slice(prefix.length)||'index.html'
  if (!/^(index\.html|(?:sw|gerosios|locale|location)\.js|(?:play|data|vendor)\/[\w./-]+)$/.test(rel) || rel.includes('..')) return res.writeHead(404).end()
  const file=path.join(__dirname,rel)
  if (!fs.statSync(file,{throwIfNoEntry:false})?.isFile()) return res.writeHead(404).end()
  const type={'.js':'text/javascript','.html':'text/html','.json':'application/json'}[path.extname(file)]
  res.setHeader('Content-Type',type||'application/octet-stream')
  // Keep the real animation loop and WebSocket clock running between captures.
  // A single city overview frame can take seconds under software WebGL.
  if (rel==='index.html') {
    res.end(fs.readFileSync(file,'utf8').replace('renderer.render(scene, camera);',
      'if (window.drawNext) { renderer.render(scene,camera); window.drawNext=false }'))
    return
  }
  if (rel==='play/main.js') {
    res.end(fs.readFileSync(file,'utf8').replace('return {get active()',`
      window.sessionTest = () => ({me,world,activities,link,players,ctx,frame,impact,hud,bus,prompt,vehicles,occlusion,follow,active})
      return {get active()`))
  } else fs.createReadStream(file).pipe(res)
})
server.on('upgrade',(req,client,head)=>{
  const conn=net.connect(17844,'127.0.0.1',()=>{
    conn.write('GET '+req.url+' HTTP/1.1\r\n'+Object.entries(req.headers).map(([k,v])=>k+': '+v+'\r\n').join('')+'\r\n')
    conn.write(head)
    client.pipe(conn).pipe(client)
  })
  client.on('error',()=>conn.destroy())
  conn.on('error',()=>client.destroy())
})
const wait=(p,f)=>p.waitForFunction(f,undefined,{timeout:60000})
const snapshot=p=>p.evaluate(()=>{
  const {me,players,prompt,link,world,bus,activities}=sessionTest()
  return {...me,count:players.size,prompt:prompt?.label,t:link.elapsed(),fleet:world.fleet.size,stop:bus.stop.name,balls:activities.balls.length}
})
async function shot(p,file) {
  if(process.env.SHOTS) {
    await p.evaluate(()=>window.drawNext=true)
    await wait(p,()=>!window.drawNext)
    await p.screenshot({path:path.join(process.env.SHOTS,file+'.png'),timeout:60000})
  }
}
async function open(browser,mobile) {
  const p=await browser.newPage({viewport:mobile?{width:390,height:780}:{width:780,height:520},hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce'})
  p.on('pageerror',e=>{errors.push(e.message);console.error(e)})
  p.setDefaultTimeout(90000)
  p.on('requestfailed',req=>console.log('request failed',req.url(),req.failure()))
  p.on('console',msg=>{if(msg.type()==='error'){errors.push(msg.text());console.error(msg.text())}
    if (msg.type()==='warning' && msg.text().includes('game')) console.log(msg.text())})
  await p.goto(origin+prefix,{waitUntil:'domcontentloaded'})
  await wait(p,()=>window.__diorama!==undefined)
  const views=mobile?[[320,568],[667,375],[390,780]]:[[780,520]]
  for (const [width,height] of views) {
    await p.setViewportSize({width,height})
    await p.locator('.tools summary').click()
    assert.ok(await p.evaluate(()=>{
      const tools=document.querySelector('.toolbar')
      const controls=tools.querySelectorAll('button,summary,select')
      const rects=[...controls].map(el=>el.getBoundingClientRect())
      return tools.contains(document.querySelector('#explore')) && rects.length===11 &&
        rects.every((a,i)=>a.width>=40 && a.height>=40 && a.left>=0 && a.top>=0 &&
          a.right<=innerWidth && a.bottom<=innerHeight && rects.every((b,j)=>
            i===j || a.right<=b.left || b.right<=a.left || a.bottom<=b.top || b.bottom<=a.top)) &&
        document.querySelector('.tools details[open] .credit a[href*="openstreetmap"]').offsetWidth>0
    }), 'All viewer icons and credits must be reachable at '+width)
    await p.locator('.tools summary').click()
  }
  await p.evaluate(()=>window.beforeGame=__diorama.camera.position.toArray())
  return p
}
async function join(p,where,name,previousName) {
  console.log('Opening',where)
  await p.evaluate(()=>document.querySelector('#explore').click())
  await wait(p,()=>!!document.querySelector('.join form')||!document.querySelector('#gameError').hidden)
  await p.evaluate(([name,where,previousName])=>{
    const form=document.querySelector('.join form')
    if (!form) throw Error(document.querySelector('#gameError').textContent)
    if(previousName && form.elements.playerName.value!==previousName) throw Error('Missing saved name')
    if(where==='resume' && form.elements.startLocation.value!==where) throw Error('Resume is not the default')
    form.elements.playerName.value=name
    form.elements.startLocation.value=where
    form.requestSubmit()
  },[name,where,previousName])
  await wait(p,()=>window.sessionTest?.().active && sessionTest().bus || document.querySelector('.join [role=alert]:not([hidden])') || !document.querySelector('#gameError').hidden)
  assert.ok(await p.evaluate(()=>window.sessionTest?.().active),await p.locator('body').innerText())
  await p.waitForFunction(()=>document.querySelector('.session') && !document.querySelector('.session').hidden)
  await p.evaluate(()=>new Promise(requestAnimationFrame))
  assert.ok(await p.evaluate(()=>{
    const {me,ctx}=sessionTest()
    const icons=[...document.querySelectorAll('.session button:not([hidden])')]
    const language=document.querySelector('.actions .lang-picker select')
    return localStorage.getItem('visaginas.playerName')===me.name &&
      document.querySelector('[data-action=brake]').hidden && ctx.renderer.localClippingEnabled &&
      document.querySelector('[name=zoom]').closest('label').hidden===matchMedia('(pointer: coarse)').matches &&
      Math.hypot(ctx.focus.x-me.x, ctx.focus.z-me.z)<.1 &&
      icons.length>=3 && icons.every(el=>!el.innerText.trim() && el.querySelector('svg')) &&
      getComputedStyle(language).opacity==='0'
  }))
  console.log(where,await snapshot(p))
  if(where==='city') assert.ok(await p.evaluate(()=>{
    const {ctx,me,follow}=sessionTest()
    const sample=v=>{
      me.v=v
      for (let i=0;i<60;i++) follow(1/60)
      return ctx.camera.position.y
    }
    const rest=sample(0),slow=sample(3),fast=sample(18),reverse=sample(-18),stop=sample(0)
    return rest<slow && slow<fast && Math.abs(fast-reverse)<.01 && Math.abs(stop-rest)<.01
  }),'Automatic speed zoom, reverse and stop')
}
async function leave(p) {
  await p.evaluate(()=>{
    document.querySelector('[data-action=menu]').click()
    if (!document.querySelector('.game-menu').open) throw Error('Menu missing')
    document.querySelector('[data-action=exit]').click()
  })
  await p.waitForFunction(()=>!document.querySelector('.vg-play') && !document.querySelector('#explore').disabled)
  assert.ok(await p.evaluate(()=>document.querySelector('#gameError').hidden &&
    !sessionTest().ctx.renderer.localClippingEnabled && [...sessionTest().ctx.buildingMaterials].every(m=>!m.clippingPlanes)))
  assert.ok(await p.evaluate(()=>__diorama.camera.position.distanceTo({x:beforeGame[0],y:beforeGame[1],z:beforeGame[2]})<.02))
}
async function use(p) { await p.keyboard.press('e') }
async function checkStick(page) {
  const cdp=await page.context().newCDPSession(page)
  const box=await page.locator('.stick').boundingBox()
  const x=box.x+box.width/2, y=box.y+box.height/2
  const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  await touch('touchStart',[{x,y}])
  await touch('touchMove',[{x,y:y-19}])
  await wait(page,()=>sessionTest().hud.input.absolute && sessionTest().me.v>5.99)
  assert.ok(await page.evaluate(()=>{
    const {me,hud,ctx}=sessionTest()
    return hud.input.throttle>.25 && Math.abs(Math.abs(me.a)-Math.PI)<.04 &&
      getComputedStyle(ctx.renderer.domElement).touchAction==='none'
  }))
  await touch('touchEnd',[])
  await wait(page,()=>!sessionTest().hud.input.absolute && sessionTest().me.v===0)
  await cdp.detach()
}
async function resetCharacter(page,touch=false) {
  const before=await snapshot(page)
  if (touch) {
    await page.tap('[data-action=menu]')
    await page.tap('[data-action=recover]')
  } else {
    await page.keyboard.press('Escape')
    await page.click('[data-action=recover]')
  }
  const after=await snapshot(page)
  assert.deepEqual([after.id,after.name,after.skin,after.count],[before.id,before.name,before.skin,before.count])
  assert.deepEqual([after.mode,after.ball,after.vehicle,after.action],['foot','','',''])
  assert.ok(Math.hypot(before.x-after.x,before.z-after.z)>1)
  assert.ok(await page.evaluate(()=>{
    const {me,ctx}=sessionTest()
    return !ctx.solid(me.x,me.z,.32) && !ctx.inWater(me.x,me.z) && !document.querySelector('.game-menu').open
  }))
}

async function checkBlockedWalk(page) {
  const start=await page.evaluate(()=>{
    const {me,ctx,world}=sessionTest()
    const {solid,ground}=ctx
    ctx.ground=()=>NaN
    if (world.recovery(me,[])) throw Error('Bad grade accepted')
    ctx.ground=ground
    ctx.solid=()=>true
    if (world.recovery(me,[])) throw Error('No room to recover')
    const wall=me.z-.001
    ctx.solid=(x,z,r)=>z<wall || solid(x,z,r)
    window.restoreSolid=()=>{ctx.solid=solid}
    return [me.x,me.z]
  })
  await page.keyboard.down('w')
  try {
    await page.waitForFunction(()=>{
      const {me,hud,ctx}=sessionTest()
      return hud.input.throttle>0 && me.v===0 && Math.abs(ctx.camera.position.y-ctx.ground(me.x,me.z)-
        35*Math.min(1.42,Math.max(1,.72/ctx.camera.aspect)))<.1
    },null,{timeout:10000})
    await page.waitForFunction(([x,z])=>{
      const {me}=sessionTest()
      return me.mode==='foot' && Math.hypot(me.x-x,me.z-z)>1.5 && me.z>=z
    },start,{timeout:30000})
  } finally {
    await page.keyboard.up('w')
    await page.evaluate(()=>restoreSolid())
  }
  console.log('Recovered from blocked walking and rejected invalid ground')
}

async function checkDelayedClaim(page,place) {
  await join(page,place,'Test')
  await page.evaluate(()=>{
    const {link}=sessionTest(), claim=link.claim
    window.grant=null
    link.claim=async id=>{
      const ok=await claim(id)
      if (!ok) throw Error('Expected lease')
      return new Promise(resolve=>{window.grant={id,finish:()=>resolve(ok)}})
    }
  })
  await use(page)
  await wait(page,()=>!!window.grant)
  await resetCharacter(page)
  await page.evaluate(()=>window.grant.finish())
  await wait(page,()=>{
    const {world,activities}=sessionTest(),id=window.grant.id
    return !(world.fleet.get(id)||activities.balls.find(b=>b.id===id)).owner
  })
  const now=await snapshot(page)
  assert.equal(now.mode,'foot')
  assert.equal(now.ball,'')
  await leave(page)
}
async function main() {
  const relay=spawn(process.argv[2],[],{env:{...process.env,VISAGINAS_RELAY_ORIGIN:origin,VISAGINAS_RELAY_ADDR:'127.0.0.1:17844'},stdio:'inherit'})
  let browser
  try {
    await new Promise(resolve=>server.listen(18080,'127.0.0.1',resolve))
    browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage','--no-sandbox','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']})
    const p=await open(browser,false)
    await join(p,'city','Rūta')
    assert.deepEqual(await p.evaluate(()=>{
      const {ctx}=sessionTest()
      return [[-70.115,-577.789],[-74.851,-581.79],[255.03,-387.103],[-23.469,-555.523],
        [43.6,-729.5],[91.522,-737.564],[356,-358]].map(([x,z])=>ctx.solid(x,z,.28))
    }),[true,false,true,true,true,true,true])
    await shot(p,'city')
    const all=await p.evaluate(()=>{
      const {world,activities,ctx,me,link}=sessionTest()
      const saved={...me}, rows=[]
      for(const {id} of world.locations) {
        const spawn=world.start(id,link.elapsed(),activities)
        Object.assign(me,spawn)
        const near=activities.near(me)
        const options=world.close(me,7).map(o=>[o.id,o.kind,Math.hypot(me.x-o.x,me.z-o.z).toFixed(1),ctx.inWater(o.x,o.z)]).sort((a,b)=>a[2]-b[2])
        rows.push([id,spawn.x.toFixed(1),spawn.z.toFixed(1),ctx.solid(me.x,me.z,.2),ctx.inWater(me.x,me.z),near?.label,options[0]])
      }
      Object.assign(me,saved)
      return rows
    })
    console.log('Spawns',JSON.stringify(all))
    for (const [id,,,solid,water] of all) assert.ok(!solid && !water, id+' must be on dry open ground')
    assert.equal((await snapshot(p)).prompt,'Drive car')
    await use(p)
    await wait(p,()=>sessionTest().me.mode==='drive')
    const driving=await snapshot(p)
    await p.keyboard.down('w')
    await wait(p,()=>sessionTest().me.v>0)
    await p.keyboard.up('w')
    const q=await open(browser,true)
    // Simulate an outstanding phone watch, including a fix queued before clearWatch.
    await q.evaluate(()=>{
      window.geoTest={started:0,stopped:[]}
      navigator.geolocation.watchPosition=cb=>{
        geoTest.send=()=>cb({coords:{latitude:55.5925,longitude:26.425,accuracy:8},timestamp:Date.now()})
        return geoTest.started++
      }
      navigator.geolocation.clearWatch=id=>geoTest.stopped.push(id)
    })
    await q.tap('#locate')
    await join(q,'city','Tadas')
    assert.deepEqual(await q.evaluate(()=>{
      geoTest.send()
      const button=document.querySelector('#locate')
      return [geoTest.started,geoTest.stopped,button.disabled,document.querySelector('#myPosition').hidden]
    }),[1,[0],true,true])
    console.log('Location watch cancelled on play, stale callback ignored')
    await wait(q,()=>sessionTest().players.size===2)
    await wait(p,()=>sessionTest().players.size===2)
    const owner=await q.evaluate(id=>sessionTest().world.fleet.get(id).owner,driving.vehicle)
    assert.equal(owner,driving.id)
    assert.equal(await q.evaluate(id=>sessionTest().link.claim(id),driving.vehicle),false)
    assert.equal(await q.evaluate(()=>sessionTest().link.claim('line')),false)
    await p.keyboard.press('Escape')
    await p.waitForSelector('dialog.game-menu[open]')
    await p.evaluate(()=>{
      const menu=document.querySelector('.game-menu')
      const select=menu.querySelector('.lang-picker select')
      select.value='lt'
      select.dispatchEvent(new Event('change'))
      if (document.documentElement.lang!=='lt' || document.querySelector('#explore').title!=='Žaisti mieste')
        throw Error('Language did not propagate from menu')
      menu.querySelector('[name=nick]').value='Рута Ė'
      menu.querySelector('[name=skin][value="3"]').click()
      menu.querySelector('form').requestSubmit()
    })
    await wait(p,()=>sessionTest().me.name==='Рута Ė' && sessionTest().me.skin===3)
    await q.waitForFunction(id=>{
      const peer=sessionTest().players.get(id)
      return peer?.name==='Рута Ė' && peer.skin===3 && peer.mode==='drive'
    },driving.id)
    assert.equal((await snapshot(p)).vehicle,driving.vehicle)
    await q.tap('[data-action=menu]')
    await q.waitForSelector('dialog.game-menu[open]')
    if(process.env.SHOTS) await q.screenshot({path:path.join(process.env.SHOTS,'menu.png')})
    await q.tap('[data-action=resume]')
    await shot(q,'mobile')
    await checkStick(q)
    await checkBlockedWalk(q)
    await resetCharacter(p)
    await wait(p,()=>sessionTest().me.mode==='foot')
    await q.waitForFunction(id=>!sessionTest().world.fleet.get(id).owner,driving.vehicle)
    await q.waitForFunction(id=>{
      const peer=sessionTest().players.get(id)
      return peer?.mode==='foot' && peer.name==='Рута Ė' && peer.skin===3 && !peer.vehicle
    },driving.id)
    await resetCharacter(q,true)
    assert.equal((await snapshot(p)).count,2)
    console.log('Recovered driver and touch player in same session, released car and preserved profile')
    await leave(q)
    await wait(p,()=>sessionTest().players.size===1)
    const bookmark=await snapshot(p)
    await leave(p)
    const saved=await p.evaluate(()=>JSON.parse(localStorage.getItem('visaginas.gamePosition.v1')))
    assert.deepEqual(saved,{x:bookmark.x,z:bookmark.z,a:bookmark.a})
    await join(p,'resume','Рута Ė','Рута Ė')
    // The driven car returns to its parking space when the last player
    // leaves. Check the first clear point in that new world.
    const reset=await p.evaluate(b=>sessionTest().world.free(b,0,8),saved)
    const afterReset=await snapshot(p)
    assert.ok(afterReset.mode==='foot' && !afterReset.vehicle && afterReset.a===saved.a &&
      Math.hypot(afterReset.x-reset.x,afterReset.z-reset.z)<.01)
    const clear=await p.evaluate(()=>{
      const {world,activities}=sessionTest()
      return world.start('cycle',0,activities)
    })
    await p.evaluate(point=>Object.assign(sessionTest().me,point),clear)
    await leave(p)
    await join(p,'resume','Рута Ė','Рута Ė')
    const again=await snapshot(p)
    assert.ok(again.mode==='foot' && !again.vehicle && again.a===clear.a &&
      Math.hypot(again.x-clear.x,again.z-clear.z)<.1)
    assert.ok(await p.evaluate(()=>{
      const {me,world,ctx,activities}=sessionTest()
      const other=world.start('resume',0,activities,[me])
      const car=world.fleet.get('park342')
      world.remember(car)
      const beside=world.start('resume',0,activities)
      const first=world.free(car,0,8)
      if (Math.hypot(beside.x-car.x,beside.z-car.z)<1 ||
          Math.hypot(beside.x-first.x,beside.z-first.z)>.01) return false
      const boat=world.fleet.get('launch0')
      world.remember(boat)
      const dry=world.start('resume',0,activities)
      world.remember(me)
      return Math.hypot(other.x-me.x,other.z-me.z)>1 &&
        [other,beside,dry].every(p=>!ctx.inWater(p.x,p.z) && !ctx.solid(p.x,p.z,.32))
    }))
    console.log('Restored exact clear position and heading, checked reset car, occupied positions and water')
    await p.evaluate(()=>window.dispatchEvent(new Event('pagehide')))
    await wait(p,()=>!document.querySelector('.vg-play') && document.querySelector('#gameError').hidden)
    await join(q,'stop','Test','Tadas')
    assert.ok((await snapshot(q)).t<8)
    await q.tap('[data-action=use]')
    await wait(q,()=>sessionTest().me.mode==='ride')
    await q.tap('[data-action=use]')
    await wait(q,()=>sessionTest().me.mode==='foot')
    assert.equal((await snapshot(q)).name,'Test')
    await shot(q,'bus')
    await leave(q)
    await join(q,'gerosios','Test')
    await q.tap('[data-action=use]')
    await wait(q,()=>sessionTest().me.mode==='sit')
    await shot(q,'terrace')
    await resetCharacter(q,true)
    await leave(q)
    await q.close()
    for(const [place,mode] of Object.entries({depot:'drive',cycle:'drive',kayak:'drive',pedal:'drive',row:'drive',bench:'sit',playground:'play',basketball:'foot',football:'foot',tennis:'foot'})) {
      await join(p,place,'Test')
      const fresh=await snapshot(p)
      assert.ok(fresh.t<8,'last person must reset the world')
      await use(p)
      if (mode==='foot') {
        await wait(p,()=>!!sessionTest().me.ball)
        assert.equal(await p.evaluate(()=>sessionTest().activities.balls.find(o=>o.id===sessionTest().me.ball).kind),place)
      } else await p.waitForFunction(m=>sessionTest().me.mode===m,mode)
      if(mode==='drive') {
        const kind=await p.evaluate(()=>sessionTest().world.fleet.get(sessionTest().me.vehicle).kind)
        assert.equal(kind,({depot:'bus',cycle:'bike'})[place]||place)
        if (place==='kayak') await p.emulateMedia({reducedMotion:'no-preference'})
        await p.keyboard.down('w')
        await wait(p,()=>Math.abs(sessionTest().me.v)>.06)
        if (place==='kayak') {
          await wait(p,()=>sessionTest().me.v>1.5 && sessionTest().ctx.group.getObjectByName('Boat wakes and splashes')?.visible)
        }
        await p.keyboard.up('w')
      }
      if(['depot','kayak','playground','basketball'].includes(place)) await shot(p,place)
      await use(p)
      await wait(p,()=>sessionTest().me.mode==='foot' && !sessionTest().me.ball)
      await leave(p)
    }
    await join(p,'basketball','Test')
    await use(p)
    await wait(p,()=>!!sessionTest().me.ball)
    await resetCharacter(p)
    await wait(p,()=>sessionTest().activities.balls.every(o=>!o.owner))
    await leave(p)
    for (const place of ['city','basketball']) await checkDelayedClaim(p,place)
    console.log('Released ball and cancelled delayed car and ball claims')
    assert.deepEqual(errors,[])
    console.log('PASS multiplayer, profile, language, world reset, keyboard, touch, vehicles, transit, seating, sports, map restoration')
  } finally {
    await browser?.close()
    relay.kill()
    server.close()
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
