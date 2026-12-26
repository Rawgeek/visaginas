// Exercise offline navigation against a real, stopped origin. No mock caches.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const { chromium } = require('playwright')

async function checkLocation(page, context) {
  const requests = []
  page.on('request', r => requests.push(r.url()))
  const state = () => page.evaluate(() => [document.querySelector('#myPosition').hidden,
    document.querySelector('#locate').getAttribute('aria-pressed')])
  const toggle = () => page.evaluate(() => document.querySelector('#locate').click())
  const before = await page.evaluate(() => [location.href, JSON.stringify(localStorage), JSON.stringify(sessionStorage)])
  assert.equal(await page.locator('#locate').getAttribute('title'),'Rodyti mano vietą')
  assert.deepEqual(await state(),[true,'false'])
  await context.grantPermissions(['geolocation'])
  // Bus station at (-186, -610) from an independent WGS84 fix.
  await context.setGeolocation({latitude:55.597986, longitude:26.422043, accuracy:8})
  await toggle()
  await page.waitForFunction(() => !document.querySelector('#myPosition').hidden,null,{polling:100})
  assert.ok(await page.evaluate(() => {
    const {x,z} = window.__diorama.controls.target
    const marker = document.querySelector('#myPosition').getBoundingClientRect()
    return Math.abs(x+186)<1 && Math.abs(z+610)<1 &&
      Math.abs(marker.x + marker.width/2 - innerWidth/2)<1 &&
      Math.abs(marker.y + marker.height/2 - innerHeight/2)<1
  }))
  await context.setGeolocation({latitude:55.5925,longitude:26.3964,accuracy:10})
  await page.waitForFunction(() => document.querySelector('#locate').getAttribute('aria-pressed')==='false',null,{polling:100})
  assert.deepEqual(await state(),[true,'false'])
  assert.match(await page.locator('#locationNotice').textContent(),/Visagino/)
  assert.equal(requests.length,0)
  assert.deepEqual(await page.evaluate(() => [location.href, JSON.stringify(localStorage), JSON.stringify(sessionStorage)]),before)
  await page.evaluate(() => {
    window.mocks = {stopped:[]}
    navigator.geolocation.watchPosition = (success,fail) => {
      mocks.send = (x,z,accuracy,age) => success({timestamp:Date.now()-age,coords:{
        latitude:55.5925-z/111200, longitude:26.425+x/62904.15, accuracy
      }})
      mocks.fail = code => fail({code})
      return mocks.stopped.length
    }
    navigator.geolocation.clearWatch = id => mocks.stopped.push(id)
  })
  const fix = (x,z,accuracy=5,age=0) => page.evaluate(args => mocks.send(...args),[x,z,accuracy,age])
  for (const code of [1,2,3]) {
    await toggle()
    await page.evaluate(n => mocks.fail(n),code)
    assert.deepEqual(await state(),[true,'false'])
    assert.ok(await page.locator('#locationNotice').textContent())
  }
  for (const invalid of [
    [-1800,0], [2100,-500], [1894,-500,25], [-990,0,35],
    [0,0,1500], [0,0,5,60000], [NaN,0], [0,0,NaN]
  ]) {
    await toggle()
    await fix(-92,-559)
    assert.deepEqual(await state(),[false,'true'])
    await fix(...invalid)
    assert.deepEqual(await state(),[true,'false'])
    await fix(0,0)
    assert.deepEqual(await state(),[true,'false'])
  }
  await toggle()
  await fix(0,0,900)
  assert.deepEqual(await state(),[true,'true'])
  await fix(0,0)
  assert.deepEqual(await state(),[false,'true'])
  await page.evaluate(() => mocks.fail(2))
  assert.deepEqual(await state(),[true,'true'])
  await fix(5,5)
  assert.deepEqual(await state(),[false,'true'])
  assert.equal(await page.evaluate(() => window.__diorama.controls.target.x),0)
  await toggle()
  await fix(0,0)
  assert.deepEqual(await state(),[true,'false'])
  await toggle()
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  assert.deepEqual(await state(),[true,'false'])
  await toggle()
  await fix(0,0)
  await page.evaluate(() => { mocks.fail(2); mocks.fail(2) })
  assert.deepEqual(await state(),[true,'false'])
  assert.deepEqual(await page.evaluate(() => mocks.stopped),Array.from({length:14},(_,i)=>i))
  console.log('Offline phone location passed, including map and town limits, accuracy, retries and cancellation')
}

async function main() {
  const prefix = '/3d-map/'
  const server = http.createServer((req, res) => {
    const relative = new URL(req.url, 'http://localhost').pathname.slice(prefix.length) || 'index.html'
    if (!req.url.startsWith(prefix) || relative.includes('..') || req.method !== 'GET')
      return res.writeHead(404).end()
    const file = path.join(__dirname, relative)
    if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return res.writeHead(404).end()
    const type = { '.html':'text/html', '.js':'application/javascript', '.json':'application/json' }
    res.setHeader('Content-Type', type[path.extname(file)] || 'application/octet-stream')
    fs.createReadStream(file).pipe(res)
  })
  const browser = await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const url = 'http://127.0.0.1:' + server.address().port + prefix
    const context = await browser.newContext({locale:'ru-RU', reducedMotion:'reduce',
      viewport:{width:390,height:780}, hasTouch:true})
    context.setDefaultNavigationTimeout(120000)
    const errors = []
    context.on('page', page => page.on('pageerror', error => errors.push(error.message)))
    // Build the real scene, suppress perpetual software rendering.
    await context.addInitScript(() => { window.requestAnimationFrame = () => 1 })
    const ready = page => page.waitForFunction(() =>
      window.__diorama?.scene.children.length > 1 && navigator.serviceWorker.controller &&
      !document.querySelector('#loading'), null, {polling:100, timeout:90000})
    const initial = await context.newPage()
    await initial.goto(url)
    await ready(initial)
    assert.equal(await initial.locator('#locate').getAttribute('aria-pressed'),'false')
    assert.equal(await initial.locator('#locate').getAttribute('title'),'Показать моё местоположение')
    await initial.selectOption('.lang-picker select','lt',{force:true})
    await initial.close()
    await new Promise(resolve => { server.close(resolve); server.closeAllConnections() })
    for (const preset of ['', 'gerosios', 'station', 'unknown']) {
      const page = await context.newPage()
      const link = url + (preset ? '#' + preset : '')
      const check = async response => {
        assert.equal(response.status(),200)
        assert.ok(response.fromServiceWorker())
        await ready(page)
        const houses = await page.evaluate(async () => {
          const entry = performance.getEntriesByType('resource').find(r => r.name.includes('/data/house_overrides.json?'))
          const response = await fetch(entry.name)
          return Object.keys((await response.json()).houses).length
        })
        assert.equal(houses,10)
        assert.equal(page.url(),link)
        assert.equal(await page.evaluate(() => document.documentElement.lang),'lt')
        assert.equal(await page.locator('#places').inputValue(),!preset || preset==='unknown' ? 'overview' : preset)
      }
      await check(await page.goto(link))
      if (preset==='gerosios') await checkLocation(page, context)
      if (preset==='gerosios' || preset==='station') await check(await page.reload())
      assert.equal(await page.evaluate(() => fetch('play/main.js').then(() => true, () => false)),false)
      await page.close()
      console.log('Offline preset passed',preset || 'overview')
    }
    const outside = await context.newPage()
    for (const target of [url+'?other=1#station',url+'ws',url+'other',new URL('/outside',url).href])
      await assert.rejects(outside.goto(target), /ERR_CONNECTION_REFUSED/)
    assert.deepEqual(errors,[])
    console.log('Offline scope passed')
  } finally {
    if (server.listening) server.close()
    await browser.close()
  }
}
main().catch(error => { console.error(error);process.exitCode = 1 })
