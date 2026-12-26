// Docker + Playwright. Serve only the map and its pinned Three.js dependency in memory.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

async function check(browser, corrupt = false) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const errors = [];
  let canopyFallback = false;
  page.on('console', msg => {
    if (msg.text().startsWith('Using local woodland outlines')) canopyFallback = true;
  });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.route('http://map.test/**', route => {
    const resource = new URL(route.request().url()).pathname.slice(1) || 'index.html';
    if (corrupt && resource === 'data/canopy.json') return route.fulfill({ json: { zones: {} } });
    if (resource === 'index.html') {
      // Expose internals in this test page only.
      const body = fs.readFileSync(path.join(__dirname, resource), 'utf8')
        .replace('function moveTraffic(tdt) {', '$& (window.trafficDeltas ||= []).push(tdt);')
        .replace('const sign=(style,mid,width,y,height,d=.13)=>{',
          '$& (window.shopSigns ||= []).push([b.i,style,index]);')
        .replace('function chooseEntries(b,walls,spacing,gy) {',
          '$& (window.homeWalls ||= new Map()).set(b.i,walls);')
        .replace('entrancePads.push(pad.flat());',
          '$& (window.approaches ||= []).push({w,t,route,pad});')
        .replace('window.__diorama = {','window.__diorama = { stairCounts,entryAspects, parked, ikiLot, clockPoint, galleryLevel, civicTiles, civicDay, civicNight,')
        .replace('function surface(flat, ground, lift, color) {', `
          const grades = new Set(DATA.roads.map(r => ROAD_Y[r.c]));
          const roadPaint = new Map();
          function surface(flat, ground, lift, color) {
            if (ground === roadGround && grades.has(lift)) {
              if (!roadPaint.has(lift)) roadPaint.set(lift, new Set());
              roadPaint.get(lift).add(color.getHex());
            }`)
        .replace('window.__diorama = {', 'window.__diorama = { theatre, terraces, lakeTraffic, edgeDistance, quay, G, DATA, detail, heroBoxes, onTrack, schoolEntries, schoolAprons, lakeOuter, roadPaint, grades, THREE, eastWalk, westWalk, pointInPoly, tapers, stairY, stoneSteps, gardenSteps, eastSteps, plazaY, plazaBase, eastY, westY, carGraph, laneOffset, streetField, fountainFx, marketShops, safetyIslands, stairFlights, pathLift, moveTraffic, cars, isInView, inBuilding, roadMesh, garageMesh, canopySupports, trafficFleet, beamMesh, tailGlowMesh,');
      return route.fulfill({ body, contentType: 'text/html' });
    }
    return route.fulfill({ path: path.join(__dirname, resource) });
  });
  // Step the existing frame callback manually so software WebGL is deterministic.
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame;
    window.requestAnimationFrame = f => {
      if (f.name !== 'animate') return raf(f);
      window.frame = f;
      return 1;
    };
  });
  await page.goto('http://map.test/#station', { timeout: 120000 });
  await page.waitForFunction(() => window.__diorama && window.frame, null, { timeout: 90000 });
  const info = await page.evaluate(() => {
    const { scene, camera, controls, flyTo, setTime, qa } = window.__diorama;
    const el = id => document.getElementById(id);
    const get = name => scene.getObjectByName(name);
    const { DATA, stairFlights, pathLift, terrainY } = window.__diorama;
    const { inBuilding, roadMesh, garageMesh, canopySupports, trafficFleet, beamMesh, tailGlowMesh } = window.__diorama;
    for (const relation of [929845, 2667489]) {
      const matches = DATA.buildings.filter(b => b.relation === relation);
      if (matches.length !== 1 || matches[0].holes?.length !== 1) throw new Error('Missing courtyard ' + relation);
      const hole = matches[0].holes[0];
      let x = 0, z = 0;
      for (let i = 0; i < hole.length; i += 2) { x += hole[i]; z += hole[i + 1]; }
      if (inBuilding(2 * x / hole.length, 2 * z / hole.length)) throw new Error('Blocked courtyard ' + relation);
    }
    // Measure actual horizontal roof triangles. The old single-height shell
    // passed the footprint and courtyard checks even with both bays filled in.
    const outer = DATA.buildings.find(b => b.relation === 2667489).p;
    let grade = 0;
    for (let i = 0; i < outer.length; i += 2) grade += terrainY(outer[i], outer[i + 1]);
    grade /= outer.length / 2;
    const probes = [[481,-1519,16.9], [552,-1567,16.9], [487,-1610,10.3],
                    [492,-1616,4.3], [512,-1602,4.3], [483,-1588,0]];
    const hits = probes.map(() => []);
    const positions = window.__diorama.G.s.p;
    let area = 0;
    for (let i = 0; i < positions.length; i += 9) {
      const x = positions[i], z = positions[i + 2];
      if (x < 450 || x > 574 || z < -1623 || z > -1509) continue;
      const y = [4.3,10.3,16.9].find(h =>
        [1,4,7].every(k => Math.abs(positions[i + k] - grade - h) < 1e-6));
      if (!y) continue;
      const bx = positions[i + 3] - x, bz = positions[i + 5] - z;
      const cx = positions[i + 6] - x, cz = positions[i + 8] - z;
      const det = bx * cz - cx * bz;
      if (Math.abs(det) < 1e-9) continue;
      area += Math.abs(det) / 2;
      probes.forEach(([px,pz], j) => {
        const u = ((px - x) * cz - (pz - z) * cx) / det;
        const v = ((pz - z) * bx - (px - x) * bz) / det;
        if (u >= 0 && v >= 0 && u + v <= 1) hits[j].push(y);
      });
    }
    if (Math.abs(area - 3977.5) > .01 || probes.some(([, , h], j) =>
        h ? hits[j].length !== 1 || hits[j][0] !== h : hits[j].length)) {
      throw new Error('Hospital roof coverage ' + area + ' ' + JSON.stringify(hits));
    }
    if (!get('Hospital ambulance apron')) throw new Error('Missing ambulance apron');
    const { stairY, stoneSteps, gardenSteps, eastSteps, plazaY, plazaBase, eastY, westY,
      carGraph, laneOffset, streetField, fountainFx, marketShops, safetyIslands } = window.__diorama;
    if (marketShops.lv !== 1 || marketShops.h !== 3.65 || get('Festivalio stall roofs')?.count !== 8)
      throw new Error('Missing Festivalio kiosks or market stalls');
    const mast = get('Visagino retransliavimo bokštas');
    if (mast?.count !== 541 || Math.hypot(mast.position.x - 394.3, mast.position.z + 2064.9) > 1)
      throw new Error('Incorrect relay mast or base');
    if (fountainFx.lampN !== 40 || Math.abs(2 * fountainFx.R * Math.cos(Math.PI / 8) - 9.5) > .01)
      throw new Error('Incorrect Saulutė bowl or lanterns');
    if (!streetField.image.data.some(x => x > 120)) throw new Error('Empty street lighting');
    const near = (a, b) => Number.isFinite(a) && Math.abs(a - b) < .001;
    if (!near(plazaY(1, 108) - plazaBase, 2.5) || !near(westY(-14) - westY(-9), .9) ||
        !near(eastY(168, 0) - eastY(216, 0), 2.9)) throw new Error('Incorrect Sedulinos levels');
    for (const flight of [stoneSteps, gardenSteps, eastSteps]) {
      for (let run = 0; run < flight.runs; run++) {
        for (const t of [0, .25, .5, .75, 1]) {
          const x = 1.7 + 12.5 * (run % 2 ? 1 - t : t), v = flight.start + run * 3.4 + 1.9 * t + .75;
          if (!near(stairY(flight, x, v), flight.low + flight.rise * (run + t) / flight.runs))
            throw new Error('Disconnected Sedulinos ramp');
        }
      }
    }
    // Raycast the rendered terraces. The coarse elevation grid alone
    // cannot reveal an inverted lawn, buried step or missing wall return.
    const { THREE, eastWalk, westWalk, pointInPoly, tapers } = window.__diorama;
    const {clockPoint,galleryLevel,civicTiles,civicDay,civicNight}=window.__diorama;
    for (const [id,brand,face] of [[59739058,'bikuva',4],[450520933,'moki',3],[60012756,'police',3],
      [56684184,'norfa',1],[298003501,'norfa',1],[60012519,'norfa',3],[60151713,'maxima',0],
      [60226805,'maxima',0],[594016589,'lidl',5],[59739085,'iki',3],[60151746,'iki',1],[56684205,'iki',16]]) {
      if(!window.shopSigns?.some(([way,name,i])=>way===id && name===brand+'Sign' && face===i))
        throw new Error('Missing sign or wrong facade '+id);
    }
    if(DATA.buildings.find(b=>b.i===1526448100)?.lv!==1 || civicTiles.size*256*128>civicDay.canvas.width*civicDay.canvas.height)
      throw new Error('Bikuva annex or civic atlas');
    for(const name of ['techName','artsName','educName','vkcName','galleryGlass','goldWing','highArch','gintName'])
      if(!civicTiles.has(name)) throw new Error('Missing cultural or education facade '+name);
    const paving = get('Sedulinos granite and bus platforms');
    const down = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0,-1,0));
    const {parked,ikiLot}=window.__diorama;
    const origin=clockPoint(0,0), unit=clockPoint(1,0);
    const rows=[0,0];
    for(let i=0;i<parked.length;i+=4) {
      const x=parked[i],z=parked[i+1];
      if(!pointInPoly(x,z,ikiLot)) continue;
      const u=(x-origin[0])*(unit[0]-origin[0])+(z-origin[1])*(unit[1]-origin[1]);
      const v=(z-origin[1])*(unit[0]-origin[0])-(x-origin[0])*(unit[1]-origin[1]);
      if(Math.abs(u+49.5)<2.85 || (v<30 && Math.abs(u+21.9)<4.2) ||
          Math.abs(v-29.15+.031*u)<5 || v>36.9) throw new Error('Blocked IKI access '+[u,v]);
      rows[+(v>30)]++;
    }
    if(Math.min(...rows)<4 || !get('Parko 7B parking').material.map)
      throw new Error('Missing IKI parking row '+rows);
    for (const [u,v] of [[-32,43],[4,22],[27,19.9],[34,25],[49,41],[-49.5,21]]) {
      const [x,z]=clockPoint(u,v);
      down.ray.origin.set(x,50,z);
      const hit=down.intersectObject(roadMesh,false)[0];
      if(!hit || hit.point.y-terrainY(x,z)<.35 || !hit.uv) throw new Error('Parko paving gap '+[u,v]);
    }
    const {grit,uv,position}=roadMesh.geometry.attributes;
    const sizes=new Set();
    for(let i=0;i<grit.count;i++) {
      const scale=grit.getX(i);
      if(!scale) continue;
      sizes.add(scale);
      if(Math.abs(uv.getX(i)*scale-position.getX(i))>.001 ||
         Math.abs(uv.getY(i)*scale-position.getZ(i))>.001) throw new Error('Path UV seam');
    }
    if(sizes.size<3) throw new Error('Missing path texture');
    const {stairCounts,entryAspects}=window.__diorama;
    const doorstep=get('Entrance paving');
    if(!doorstep?.material.map || !doorstep.geometry.attributes.uv || !get('Fuel forecourts')?.material.map)
      throw new Error('Missing entrance texture');
    // Parko 19 contributes six estimated stairwells beyond the register.
    if(stairCounts.size!==244 || stairCounts.get(40188068)!==6 ||
       [...stairCounts.values()].reduce((n,k)=>n+k,0)!==548)
      throw new Error('Stairwell coverage');
    const homes=window.homeWalls;
    const sedulinosCourt=homes.get(56684206);
    const inner=[[-29.5,-751.3],[-1.8,-728.9],[-28.1,-696.5],[-56.1,-719.2]];
    const doors=new Set();
    for(let i=0;i<3;i++) {
      const side=sedulinosCourt.find(w=>[w.a,w.c].every(([x,z])=>
        inner.slice(i,i+2).some(([u,v])=>x===u && z===v)));
      if(!side?.entries.length) throw Error('Missing Sedulinos 3 courtyard side '+i);
      for(const t of side.entries) doors.add([i,t].join('/'));
    }
    if(doors.size!==9 || sedulinosCourt.flatMap(w=>w.entries).length!==9)
      throw Error('Sedulinos 3 must have nine courtyard entrances and no others');
    for (const [id,count] of stairCounts)
      if(homes.get(id)?.flatMap(w=>w.entries).length!==count) throw new Error('Stairwell mismatch '+id);
    for(const id of [434854976,1121681686,1456368727])
      if(homes.has(id) || DATA.buildings.find(b=>b.i===id)?.lv!==1) throw new Error('Trackside tower '+id);
    // Probe actual triangles along the last metre of each connector. A kerb
    // can meet a landing before its far edge. Test both sides of the join.
    const surfaces=new Map();
    for (const mesh of [roadMesh,get('Car parks'),get('Parko 7B parking')]) {
      const {position:p}=mesh.geometry.attributes;
      for(let i=0;i<p.count;i+=3) {
        const ax=p.getX(i),az=p.getZ(i),bx=p.getX(i+1),bz=p.getZ(i+1),cx=p.getX(i+2),cz=p.getZ(i+2);
        for(let a=Math.floor(Math.min(ax,bx,cx)/12);a<=Math.floor(Math.max(ax,bx,cx)/12);a++)
          for(let b=Math.floor(Math.min(az,bz,cz)/12);b<=Math.floor(Math.max(az,bz,cz)/12);b++) {
            const key=a*4096+b;
            if(!surfaces.has(key)) surfaces.set(key,[]);
            surfaces.get(key).push([p,i]);
          }
      }
    }
    const vertices=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()], hit=new THREE.Vector3();
    function contact(x,z) {
      down.ray.origin.set(x,60,z);
      const cell=surfaces.get(Math.floor(x/12)*4096+Math.floor(z/12))||[];
      for(const [p,i] of cell) {
        vertices.forEach((v,j)=>v.fromBufferAttribute(p,i+j));
        if(down.ray.intersectTriangle(...vertices,false,hit)) return hit.y;
      }
    }
    function checkContact(pad,p) {
      const end=p || pad.flat();
      const mx=(end[4]+end[6])/2,mz=(end[5]+end[7])/2;
      const dx=mx-(end[0]+end[2])/2,dz=mz-(end[1]+end[3])/2,d=Math.hypot(dx,dz);
      for(const side of [-.72,0,.72]) {
        let joined=false;
        for(let j=0;j<=10;j++) {
          const x=mx-(dx*Math.min(d,1.6)*j/10+dz*side)/d,z=mz-(dz*Math.min(d,1.6)*j/10-dx*side)/d;
          const y=contact(x,z);
          if(y===undefined) continue;
          down.ray.origin.set(x,60,z);
          if(!down.intersectObject(doorstep,false).some(r=>Math.abs(r.point.y-y)<.145)) continue;
          joined=true;
          break;
        }
        if(!joined) throw new Error('Missed entrance contact '+[...pad[0],mx,mz,side]);
      }
    }
    const byWall=new Map();
    for(const {w,t,route,pad} of window.approaches) {
      if(!byWall.has(w)) byWall.set(w,new Set());
      byWall.get(w).add(t);
      if(!route || route.score===90) throw new Error('Disconnected approach '+pad[0]);
      const p=route.strip;
      checkContact(pad,p);
      if(!p) continue;
      for(let j=0;j<=10;j++) {
        const x=(p[0]+p[2])*.5*(1-j/10)+(p[4]+p[6])*.5*j/10;
        const z=(p[1]+p[3])*.5*(1-j/10)+(p[5]+p[7])*.5*j/10;
        if(inBuilding(x,z)) throw new Error('Path blocked '+[x,z]);
      }
    }
    for(const [id,walls] of homes) {
      if(!walls.some(w=>w.entries.length)) throw new Error('No home entrance '+id);
      for(const w of walls) for(const t of w.entries) {
        const n=entryAspects[id];
        if(n && w.nrm[0]*n[0]+w.nrm[2]*n[1]<(n[2]??.72)) throw new Error('Reversed entrance '+id);
        if(!byWall.get(w)?.has(t)) throw new Error('Missing landing '+id);
      }
    }
    // Inspect actual instances, including their elevations. An entrance on
    // a reversed footprint can look plausible from the other side.
    const { detail, heroBoxes, onTrack, schoolEntries, schoolAprons, lakeOuter } = window.__diorama;
    const { theatre, terraces } = window.__diorama;
    const bowl = theatre.ground(197,-993.4);
    if (!get('Gerosios vilties school entrance lettering') || bowl == null ||
        !(theatre.ground(176,-993.4) > bowl + .75) || !(theatre.ground(209,-994) > bowl + .28) ||
        !theatre.solid(213.5,-994) || theatre.solid(203.25,-993.4) || !terraces.length ||
        terraces.some(s => Math.abs(theatre.ground(s.x,s.z)-s.y) > .01 || theatre.solid(s.x,s.z)))
      throw Error('Gerosios vilties seating, stage or school entrance missing');
    const boxAt = (buf, stride, x, z, width, depth, tolerance=.04) => {
      for (let i=0;i<buf.length;i+=stride) {
        if (Math.abs(buf[i+4]-width)<.01 && Math.abs(buf[i+6]-depth)<.02 &&
            Math.hypot(buf[i]-x,buf[i+2]-z)<tolerance) return buf.slice(i,i+stride);
      }
    };
    for (const [id, x, z] of [[60012159,170.59,-1054.92],[59738294,1039.04,-635.79],[60013326,952.17,-1299.24]]) {
      const e=schoolEntries.get(id);
      const door=e.at(e.centre,0);
      if (Math.hypot(door[0]-x,door[1]-z)>.12) throw new Error('School entrance misplaced '+id);
      const [px,pz]=e.at(e.centre,e.toe-(e.rise>.15 ? .18 : e.landing/2));
      const step=boxAt(detail,8,px,pz,e.width,e.rise>.15 ? .36 : e.landing);
      if (!step) throw new Error('Missing entrance step '+id);
      for (const side of [-.48,0,.48]) {
        const [tx,tz]=e.at(e.centre+side*e.width,e.toe+.04);
        down.ray.origin.set(tx,100,tz);
        const receivers=down.intersectObject(roadMesh,false);
        if (!receivers.some(hit=>Math.abs(hit.point.y+.15-step[1]-step[5]/2)<.01))
          throw new Error('School steps do not meet paving '+id);
      }
    }
    for (const p of schoolAprons) {
      for (const u of [.005,.5,.995]) for (const v of [.005,.5,.995]) {
        const x=p[0]+u*(p[2]-p[0])+v*(p[6]-p[0]), z=p[1]+u*(p[3]-p[1])+v*(p[7]-p[1]);
        if (inBuilding(x,z)) throw new Error('School apron under wing '+[x,z]);
      }
    }
    if (!boxAt(heroBoxes,9,...onTrack(-66.45,2.25),17.6,57) ||
        !boxAt(heroBoxes,9,1403.3,-23.55,.072,10.4,.1)) throw new Error('Missing stand canopy or volleyball net');
    const pier=boxAt(heroBoxes,9,254.7,-280.8,2,.2,.14);
    if (!pier || Math.abs(pier[1]+pier[5]/2-2.5)>.01) throw new Error('Pier approach height');
    for (const t of [0,.5,1]) for (const side of [-1,1]) {
      const x=261.6+t*6.5+.954*side,z=-304+t*20.7-.3*side;
      if (pointInPoly(x,z,lakeOuter) || !boxAt(heroBoxes,9,x-.954*side,z+.3*side,2,.2,.14))
        throw new Error('Missing or submerged accessible deck '+[x,z]);
    }
    const levelAt = (axis, u, v, expected) => {
      const [x,z] = axis.point(u,v);
      down.ray.origin.set(x,100,z);
      const top = down.intersectObject(paving,false)[0]?.point.y;
      if (!Number.isFinite(top) || Math.abs(top-expected) > .025 || top <= terrainY(x,z))
        throw new Error('Incorrect surface at ' + [x,z] + ' expected ' + expected + ' saw ' + top);
    };
    // Measure the built terraces and boat launches independently of the
    // constructor coordinates. The old five-storey shells passed map loading.
    for(const [id, floors] of [[242505372,2],[660659024,1],[660658999,1],[755014461,2]]) {
      const b=DATA.buildings.find(b=>b.i===id);
      if (b?.lv!==floors || b.s!=='estimate') throw new Error('Incorrect Parko building '+id);
    }
    if (DATA.buildings.some(b=>b.i===1075473000 || b.i===1075473009) ||
        !inBuilding(-558.075,-247.25) || inBuilding(-559.4,-247.25) || inBuilding(-576,-271))
      throw new Error('Tennis practice wall must have a thin footprint and no buildings');
    const windows=window.__diorama.G.f.p;
    for (const id of [833742565,1468224389,1468285319,243137702,1019999037,619868402,
      243137703,243420297,243420299,660659036,828733303,1019999039,1019999046,1019999049,1025663066]) {
      const b=DATA.buildings.find(b=>b.i===id);
      if (b?.lv!==1 || b.h>4) throw new Error('Multi-storey service building '+id);
      const x=b.p[0], z=b.p[1];
      for(let i=0;i<windows.length;i+=3) {
        if(Math.abs(windows[i]-x)<.02 && Math.abs(windows[i+2]-z)<.02)
          throw new Error('Residential windows on utility facade '+id);
      }
    }
    for (const id of [1525742594,1529401043]) {
      const b=DATA.buildings.find(b=>b.i===id);
      if (b?.lv!==1 || b.h>3.2) throw new Error('Oversized recycling kiosk '+id);
    }
    if (DATA.buildings.find(b=>b.i===60226830)?.lv!==2) throw new Error('Wrong height on Idilė');
    for (const name of ['abandoned','abandonedSchool']) {
      const tile=civicTiles.get(name);
      if (!tile) throw new Error('Missing dark abandoned tile '+name);
      const px=civicNight.getImageData(tile.x0+2,tile.y0+2,252,124).data;
      for (let i=0;i<px.length;i+=4) if (px[i]>0 || px[i+1]>0 || px[i+2]>0)
        throw new Error('Lit night window on abandoned tile '+name);
    }
    const parkAxis=(x,z,a)=>({point:(u,v)=>[x+u*Math.cos(a)+v*Math.sin(a),z-u*Math.sin(a)+v*Math.cos(a)]});
    const hall=parkAxis(221.15,-384.25,.084), quay=parkAxis(-433.2,-148.3,.38);
    levelAt(hall,27,9,8.55);
    levelAt(hall,32,9,8);
    levelAt(hall,37,9,7.16);
    levelAt(hall,45,9,6.34);
    levelAt(hall,53,9,6.89);
    for (let j=0;j<5;j++) {
      levelAt(hall,33.335+j*.37,9,8-(j+1)*.14);
      levelAt(hall,40.2+j*.4,9,7.16-(j+1)*.82/6);
    }
    for (const [v,y] of [[25,6.34],[27.3,5.79],[37.9,5.79],[39.3,5.24],[47,5.24]])
      levelAt(hall,43,v,y);
    levelAt(quay,6,-46.3,3.12);
    levelAt(quay,2,-19,3.12);
    levelAt(quay,29,-3,3.12);
    for (const [u,run] of [[0,14],[23.4,2]]) for (const fraction of [.075,.25,.5,.75,1])
      levelAt(quay,u,-run*fraction,2.61+.51*fraction);
    const details=get('Landmark details');
    if(DATA.buildings.some(b=>b.i>=1075267080 && b.i<=1075267084))
      throw new Error('Enclosed Gintarėlis shelters');
    for(const [x,z] of [[1373.65,-155.55],[1391.5,-132.95],[1404.5,-110.95],[1429.35,-96.95],
        [1447.15,-118.45],[1429,-239],[1452,-221]]) {
      if(!boxAt(heroBoxes,9,x,z,8.54,8.54,.15) || inBuilding(x,z))
        throw new Error('Gintarėlis shade roof '+[x,z]);
    }
    for (const [u,v] of [[12,56],[-9,61],[-5,99]]) {
      const [x,z]=clockPoint(u,v);
      down.ray.origin.set(x,galleryLevel+2,z);
      const hit=down.intersectObjects(scene.children.filter(o=>o.isMesh && o.geometry.userData.base),false)[0];
      if(!hit || Math.abs(hit.point.y-galleryLevel)>.03) throw new Error('Missing terrace '+u+','+v);
    }
    const lobby=get('Draugystė gallery paving'), buildings=get('Building details');
    // Camera and sun each cull whole districts against their own frustum.
    for (const [group, count, casts] of [[buildings, detail.length/8, false], [details, heroBoxes.length/9, true]]) {
      let total=0;
      if (!group?.isGroup || group.children.length<2) throw new Error('Missing detail groups');
      for (const m of group.children) {
        if (!m.isInstancedMesh || !m.frustumCulled || m.castShadow!==casts || !m.receiveShadow ||
            !(m.boundingSphere?.radius > 0 && m.boundingSphere.radius < 800))
          throw new Error('Invalid detail bounds or shadows for '+group.name);
        total+=m.count;
      }
      if (total!==count) throw new Error('Lost instances in '+group.name);
    }
    for(const u of [15.76,16.06,18.69,21.31,21.98,23.68]) {
      const [x,z]=clockPoint(u,83.25);
      down.ray.origin.set(x,galleryLevel+.04,z);
      const y=down.intersectObjects([buildings,details,paving,lobby],true)[0]?.point.y;
      const n=Math.min(17,Math.max(0,Math.ceil((u-15.9)*17/5.58)));
      if (!(Math.abs(y-(stoneSteps.low+n*(galleryLevel-stoneSteps.low)/17))<.032))
        throw new Error('Cinema stair or threshold '+[u,y]);
    }
    for(const v of [81.87,84.63]){
      const [x,z]=clockPoint(18.69,v);
      if(!boxAt(detail,8,x,z,.062,.062)) throw new Error('Cinema handrail missing');
    }
    for(const [u,v] of [[12.9,75.66],[15.46,75.66],[18.78,75.66],[20.2,75.66],[16.1,78.05],[18.9,78.05]]){
      const [x,z]=clockPoint(u,v);
      down.ray.origin.set(x,galleryLevel+.05,z);
      const ceiling=down.intersectObject(buildings,true)[0]?.point.y;
      if (!(Math.abs(ceiling-galleryLevel)<.03)) throw new Error('Missing cinema gallery '+[u,v]);
      down.ray.origin.set(x,galleryLevel-.48,z);
      const y=down.intersectObjects([buildings,details,paving],true)[0]?.point.y;
      if (!(Math.abs(y-stoneSteps.low)<.05)) throw new Error('Blocked cinema passage '+[u,v,y]);
    }
    function topAt(x,z) {
      down.ray.origin.set(x,50,z);
      return down.intersectObject(details,true)[0]?.point.y;
    }
    if (!(Math.abs(topAt(-453.3,-172.4)-10.175)<.03) || !boxAt(heroBoxes,9,-413.925,-177.35,17.48,32.24))
      throw new Error('Rowing roofs');
    for(const [u,start] of [[-22,.31],[0,.31],[7.8,.31],[15.6,.382],[23.4,1.38]]) {
      levelAt(quay,u,.12,2.61);
      for (const [v,y] of [[start+.3,2.57],[start+3.1,2.13],[start+4.25,2.09]]) {
        const [x,z]=quay.point(u,v), top=topAt(x,z);
        if (!(Math.abs(top-y)<.04 && top>terrainY(x,z))) throw new Error('Broken gangway '+[u,v,top]);
      }
      const [x,z]=quay.point(u,15);
      if(u>=0 && !(pointInPoly(x,z,lakeOuter) && Math.abs(topAt(x,z)-2.09)<.02))
        throw new Error('Missing launch deck '+u);
    }
    if (topAt(...quay.point(-22,10))!==undefined || boxAt(heroBoxes,9,-429.25,-140,18.484,1.7))
      throw new Error('Obstructed berth or duplicate pier');
    const court = plazaBase + 1.8;
    for (const t of [.002, .2, .6, .998]) {
      levelAt(westWalk, 15, -13.3 + 13*t, court + 1-t);
      levelAt(westWalk, -13.3 + 13*t, 15, court + .8*(1-t));
    }
    for (let k=0; k<6; k++) levelAt(westWalk, -10-.6*k, 0, court+.15*k);
    levelAt(eastWalk, 216, -8, gardenSteps.low-.035);
    levelAt(eastWalk, 219, 19, gardenSteps.low);
    for (const [u,v] of [[217.23,-10],[221,21],[213,-5.36],[213,11.1]])
      levelAt(eastWalk, u, v, gardenSteps.low+.16);
    for (const v of [-2,8]) levelAt(eastWalk, 229, v, eastY(229,v)+.067);
    const pins = scene.children.filter(o => o.name.startsWith('Landmark / '));
    const sites = DATA.heroes.filter(h => ['artwork','stone','grave','memorial','clock'].includes(h.k));
    if (pins.length !== sites.length || sites.some(h => !pins.some(p =>
      p.position.x === h.x && p.position.z === h.z && p.name === 'Landmark / ' + h.n &&
      p.geometry === pins[0].geometry))) throw new Error('Missing location marker');
    // Probe the outside of Veteranų near the Parko turn. A square end
    // previously reached almost 14 m away from the road centre here.
    for (let d=21; d<=31; d+=.5) {
      const covered = offset => tapers.some(p => pointInPoly(493+.649*d-.761*offset, -463.3-.761*d-.649*offset,p));
      if (covered(8.4) || (d<27 && !covered(6.4))) throw new Error('Broken Veteranų shoulder at ' + d);
    }
    // Check the actual asphalt at the Taikos split, including the grass
    // outside the parking taper. A full-width start leaves a square lip.
    const along = Math.hypot(2.3,54.6);
    const asphaltAt = (s,v) => {
      down.ray.origin.set(191.4+(s*2.3-v*54.6)/along,100,-1666.5+(s*54.6+v*2.3)/along);
      return down.intersectObject(roadMesh,false).some(hit =>
        new THREE.Color().fromBufferAttribute(roadMesh.geometry.attributes.color,hit.face.a).getHex() === 0x3a3e44);
    };
    if (asphaltAt(.1,-5.65)) throw new Error('Square start to Taikos parking');
    for (const s of [.1,10,20,30,35]) {
      const edge = 3.6 + 2.3*Math.min(s/30,1);
      if (!asphaltAt(s,edge-.12) || !asphaltAt(s,.12) || (s>=10 && asphaltAt(s,edge+.12)))
        throw new Error('Broken Taikos parking taper at ' + s);
    }
    const square = terrainY(864.4,-413.6);
    for (const [x,z] of [[846,-425],[864,-414],[881,-400]])
      if (Math.abs(terrainY(x,z)-square)>.05) throw new Error('Santarvės grade at ' + [x,z]);
    // Each split needs to meet the two through lanes and recenter at the median.
    for (const [id, start] of [[39532767, true], [39532772, false]]) {
      const r = DATA.roads.find(r => r.i === id), i = start ? 0 : r.nodes.length - 2;
      const edge = carGraph.edges.get(r.nodes[i] + '>' + r.nodes[i + 1]);
      const len = Math.hypot(r.p[2*i+2] - r.p[2*i], r.p[2*i+3] - r.p[2*i+1]);
      for (const [laneSeed, offset] of [[.2, -1.5], [.8, 1.5]]) {
        const at = s => laneOffset({edge, laneSeed, len, s});
        if (!near(at(start ? 0 : len), offset + 3) || !near(at(start ? len : 0), offset))
          throw new Error('Parko lane discontinuity on ' + id);
      }
    }
    if (DATA.crossings.filter(c => c.marked && safetyIslands.has(c.i)).length !== 5)
      throw new Error('Missing pedestrian refuge');
    const garages = DATA.buildings.filter(b => b.t === 'garages');
    if (garages.length !== 25 || garages.some(b => b.h > 4.2) ||
        garageMesh.material.emissive.getHex() || garageMesh.material.emissiveMap) throw new Error('Lit or tall garages');
    if (canopySupports.length !== 9 || inBuilding(854.95, -221) || inBuilding(-1362.6, -544.4) || !inBuilding(-1354, -553))
      throw new Error('Blocked or missing pump bays');
    const stands = scene.children.filter(o => o.name.startsWith('Amphitheatre '));
    if (stands.length !== 3 || stands.some(o => !o.geometry.attributes.position.count)) throw new Error('Missing stands');
    if (trafficFleet.length !== 3 || trafficFleet.some(m => !m.count) ||
        trafficFleet.reduce((n, m) => n + m.count, 0) !== window.__diorama.cars.length) throw new Error('Missing traffic');
    // Asphalt includes road bends, tapered approaches and junction fills.
    // Check it before lighting, separately from markings and footway layers.
    const { roadPaint, grades } = window.__diorama;
    for (const grade of grades) {
      const colors = roadPaint.get(grade);
      if (colors?.size !== 1 || !colors.has(0x3a3e44)) throw new Error('Inconsistent asphalt at ' + grade);
    }
    // Float32 rounding can reverse narrow paving triangles even when the source vertices are valid.
    const p = roadMesh.geometry.attributes.position.array;
    for (let k = 0; k < p.length; k += 9) {
      const up = (p[k+5]-p[k+2])*(p[k+6]-p[k]) - (p[k+3]-p[k])*(p[k+8]-p[k+2]);
      if (!(up > 0 && Number.isFinite(p[k+1] + p[k+4] + p[k+7]))) throw new Error('Broken paving at ' + k / 9);
    }
    const steps = DATA.paths.filter(w => w.c === 'steps');
    for (const way of steps) {
      for (const reverse of [false, true]) {
        const p = way.p;
        const [x, z, nx, nz] = reverse ? [p.at(-2), p.at(-1), p.at(-4), p.at(-3)] : p;
        const y = stairFlights.get(x + ',' + z + '>' + nx + ',' + nz);
        if (!y || !(Math.abs(y(0) - terrainY(x,z) - pathLift(way)) < .01)) {
          throw new Error('Detached stair landing on way ' + way.i);
        }
      }
    }
    const landmarks = ['Bus stop signs', 'Zebra signs', 'Parko blossoms', 'Playground rails',
      'Parko 12A station', 'Alauša fascia', 'VIADA fascia', 'Saitema fascia', 'Visaginas apartment blocks', 'Visaginas public buildings',
      'Summer grass', 'Sedulinos perennials', 'Shoreline reeds', 'Parko wings', 'Parko paving', 'City clock',
      'Outdoor pitches', 'Basket and goal nets', 'Landmark / Katinas', 'Landmark / Kankorėžis',
      'Stadium floodlight lamps', 'Stadium floodlight beams', 'Practice pitch floodlight lamps',
      'Tennis floodlight lamps', 'Tennis floodlight beams', 'Parko Vytis flag',
      'Banga • terrace', 'Irklavimo bazė • gable', 'Irklavimo bazė • kayaks',
      'Šventosios Trejybės sentikių maldos cerkvė • walls and roofs'];
    for (const name of landmarks) {
      const obj = get(name);
      if (!obj?.geometry?.attributes.position.count || obj.count === 0) throw new Error('Missing ' + name);
    }
    if ((get('Shoreline reeds')?.count || 0) < 100) throw new Error('Too few shoreline reeds');
    const artwork = pins.length;
    const cupolas = scene.children.filter(o => o.name.endsWith(' • cupolas')).length;
    const selected = el('places').value;
    const language = document.querySelector('.top-left .lang-picker select');
    if (document.documentElement.lang !== 'ru' || language.value !== 'ru') throw Error('Expected Russian fallback');
    const before = el('places').selectedOptions[0].textContent;
    language.value = 'lt';
    language.dispatchEvent(new Event('change'));
    if (document.documentElement.lang !== 'lt' || el('places').value !== selected ||
        el('places').selectedOptions[0].textContent === before || el('explore').title !== 'Žaisti mieste')
      throw Error('Switching language changed the destination or left stale controls');
    language.value = 'ru';
    language.dispatchEvent(new Event('change'));
    if (el('places').selectedOptions[0].textContent !== before || el('explore').innerText.trim())
      throw Error('Viewer icons or localized place names failed to restore');
    if (!get('City clock').material.map) throw new Error('Missing digital display');
    const names = [...el('places').options].map(o => o.value);
    if (!['banga','rowing','parko','clock','cinema','ezerynas','gintarelis','letters'].every(name=>names.includes(name)))
      throw new Error('Missing Parko camera stops');
    for (const name of names) {
      flyTo(name, true);
      if (!camera.position.toArray().every(Number.isFinite) || !controls.target.toArray().every(Number.isFinite)) {
        throw new Error('Invalid camera at ' + name);
      }
    }
    flyTo('station', true);
    const next = () => window.frame(performance.now());
    setTime(14);
    window.frame(0);
    window.frame(16);
    window.frame(5);
    window.frame(3160);
    const deltas = window.trafficDeltas.slice(-4);
    if (deltas.length !== 4 || deltas[0] !== 0 || !(deltas[1] > 0) || deltas[2] !== 0 ||
        !(deltas[3] > 0 && deltas[3] <= .2) ||
        window.__diorama.cars.some(car => !Number.isFinite(car.ang) || Math.abs(car.ang) > 1000))
      throw Error('Invalid traffic after stale frame or long delay: ' + deltas);
    next();
    for (let frame = 0; frame < 60; frame++) {
      window.__diorama.moveTraffic(.2);
      const { overlapping, cars } = window.__diorama.carOverlaps();
      if (overlapping || !cars) throw new Error('Invalid traffic at frame ' + frame);
    }
    const sim = window.__diorama;
    // Sample the entire lap including its join, not just the initial poses.
    const {routes,update,group}=sim.lakeTraffic;
    const piers=DATA.heroes.filter(h=>h.k==='pier').map(h=>h.p);
    for (const route of routes) {
      const {kind,samples,colours}=route, swim=kind==='swim', radius=swim ? .7 : 2.75;
      if (samples[0].distanceTo(samples.at(-1))>.001) throw new Error('Open lap '+kind);
      for(let j=0;j<samples.length-1;j++) {
        const a=samples[j], {x,z}=a;
        if (!(a.distanceTo(samples[j+1])<.45 && terrainY(x,z)<1.8 &&
              pointInPoly(x,z,lakeOuter) && sim.edgeDistance(x,z,lakeOuter)>radius) ||
            DATA.water[0].holes.some(r=>pointInPoly(x,z,r)) ||
            piers.some(p=>sim.edgeDistance(x,z,p,false)<radius+1.55 || (!swim && p.length===10 && pointInPoly(x,z,p))))
          throw new Error('Water clearance '+[kind,x,z]);
        if(kind==='kayak') {
          const [u,v]=sim.quay.local(x,z);
          if(v<22 && u>-34 && u<28 && !(u> -11.3 && u< -4 && v>6))
            throw new Error('Launch collision '+[u,v]);
        }
        for(let k=1;k<colours.length;k++) {
          const other=samples[(j+Math.round(k*(samples.length-1)/colours.length))%(samples.length-1)];
          if(a.distanceTo(other)<radius*2) throw new Error('Lake traffic overlap '+kind);
        }
      }
    }
    const all={intersectsSphere:()=>true};
    update(0,all);
    const kayaks=get('Racing hulls'), start=kayaks.instanceMatrix.array.slice();
    if(kayaks.count!==8 || !routes.some(r=>r.kind==='pedal') || !routes.some(r=>r.kind==='row') ||
        !routes.some(r=>r.kind==='swim') || !boxAt(heroBoxes,9,225,-298.6,.64,.39))
      throw new Error('Missing beach activity');
    update(.05,all);
    if(start.every((v,i)=>v===kayaks.instanceMatrix.array[i]) ||
        group.children.some(m=>m.count>m.instanceMatrix.count || !m.instanceMatrix.array.every(Number.isFinite)))
      throw new Error('Invalid lake animation');
    update(0,{intersectsSphere:()=>false});
    if(group.children.some(m=>m.count)) throw new Error('Hidden lake traffic still drawn');
    // Keep the junction in view. A car that vanishes to escape a queue
    // would otherwise pass both the overlap and the wait checks.
    for (const [x, z] of [[-260, -741], [910, -950], [1860, -138]]) {
      controls.target.set(x, terrainY(x, z) + 1, z);
      camera.position.set(x, controls.target.y + 105, z + 55);
      camera.lookAt(controls.target);
      let seen = false;
      for (let i = 0; i < 220; i++) {
        sim.moveTraffic(.2);
        if (sim.carOverlaps().overlapping) throw new Error('Overlapping cars near ' + x);
        for (const car of sim.cars) {
          if (car.onScreen && !car.vis) throw new Error('Visible car removed near ' + x);
          if (!car.vis || !sim.isInView(car)) continue;
          seen = true;
          if (car.wait > 20) throw new Error('Blocked junction near ' + x);
        }
      }
      if (!seen) throw new Error('No visible traffic near ' + x);
    }
    flyTo('station', true);
    const day = el('clockReadout').textContent;
    if (get('Stadium floodlight beams').visible || get('Tennis floodlight beams').visible ||
        get('Stadium floodlight lamps').material.color.r > 1.0)
      throw new Error('Sports floodlights stayed on in daylight');
    el('nextView').click();
    const jumped = el('places').value;
    el('labelsBtn').click();
    el('trafficBtn').click();
    qa();
    setTime(23.25);
    next();
    if (!get('Stadium floodlight beams').visible || !get('Tennis floodlight beams').visible ||
        !(get('Stadium floodlight lamps').material.color.r > 1.2) ||
        !(get('Stadium floodlight beams').material.uniforms.uOpacity.value > 0.05))
      throw new Error('Sports floodlights failed to illuminate at night');
    const night = el('clockReadout').textContent;
    const off = !sim.lakeTraffic.group.visible && el('labels').style.display === 'none' && el('trafficBtn').ariaPressed === 'false';
    const heights = el('legend').style.display === 'block';
    qa();
    el('labelsBtn').click();
    el('trafficBtn').click();
    el('prevView').click();
    el('speedBtn').click();
    el('timeSlider').value = '24';
    el('timeSlider').dispatchEvent(new Event('input'));
    next();
    for (const light of [beamMesh, tailGlowMesh]) {
      const { count } = light.geometry.drawRange;
      if (!light.visible || !(count > 0 && count <= light.geometry.index.count)) throw new Error('Missing vehicle lights');
    }
    const midnight = el('clockReadout').textContent;
    const restored = sim.lakeTraffic.group.visible && el('labels').style.display !== 'none' && el('trafficBtn').ariaPressed === 'true'
      && el('legend').style.display === 'none' && el('places').value === 'station';
    const fits = [...document.querySelectorAll('nav,button,input,select,summary,.credit')].every(control => {
      const r = control.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
    });
    return { artwork, cupolas, flights: steps.length, selected, jumped, day, night, midnight, off, heights, restored, fits, speed: el('speedValue').textContent,
      stadium: !!get('Visagino stadionas'), views: names.length };
  });
  console.log(corrupt ? 'canopy fallback' : 'map', info);
  assert.deepEqual(errors, []);
  assert.equal(canopyFallback, corrupt);
  assert.ok(info.views >= 30);
  assert.equal(info.flights, 43);
  assert.equal(info.artwork, 20);
  assert.equal(info.cupolas, 3);
  assert.equal(info.selected, 'station');
  assert.equal(info.jumped, 'crane');
  assert.equal(info.day, '14:00 · День');
  assert.equal(info.night, '23:15 · Ночь');
  assert.equal(info.midnight, '00:00 · Ночь');
  assert.equal(info.speed, '4×');
  assert.ok(info.off && info.heights && info.restored && info.fits && info.stadium);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  try {
    await check(browser);
    await check(browser, true);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
