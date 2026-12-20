import test from 'node:test'
import assert from 'node:assert/strict'
import { blockedWalk } from './world.js'

test('only sustained blocked walking triggers recovery, with a cooldown', () => {
  const monitor=blockedWalk()
  const run=(seconds,trying,angle,progress)=>{
    let count=0
    for(let i=0;i<seconds*60;i++)
      if(monitor.step(1/60,trying,angle(i),progress)) count++
    return count
  }
  const forward=()=>0
  assert.equal(run(12,false,forward,0),0) // idle, stunned, seated, menu or driving
  assert.equal(run(5,true,forward,.018),0) // sliding against a wall
  assert.equal(run(6,true,i=>i/25,0),0) // continually turning
  assert.equal(run(1,false,forward,0),0)
  assert.equal(run(2,true,forward,0),0)
  assert.equal(run(1,false,forward,0),0)
  assert.equal(run(4,true,forward,0),1)
  assert.equal(run(8,true,forward,0),0)
  assert.equal(run(3,true,forward,0),1)
})
