import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {buildRoute,createLapTimer} from '../public/driving/circuit-data.js';
import {createCollisionWorld,createBody} from '../public/driving/collision.js';
import {createQualifying,GRID,trackStatus} from '../public/driving/qualifying.js';
import {createTrafficPath,createTraffic} from '../public/driving/traffic.js';
import {createRace,startingGrid} from '../public/driving/race.js';
import {raceTowerPositions} from '../public/driving/qualifying-ui.js';
import {CONSTRUCTORS} from '../public/driving/constructors.js';
import {buildChassis} from '../public/driving/formula-body.js';

const route=buildRoute(JSON.parse(await readFile(new URL('../public/circuits/redbullring.geojson',import.meta.url))));
const lap=time=>({valid:true,time,sectors:[time*.32,time*.35,time*.33]});
const raceAt=(position,laps=1,world=createCollisionWorld())=>
  createRace(route,8,startingGrid('HAM',position),'HAM',laps,105,world);

test('compact race standings follow the player while retaining the leader and adjacent cars',()=>{
  assert.deepEqual(raceTowerPositions(10,22,false),[1,2,3,8,9,10,11,12]);
  assert.deepEqual(raceTowerPositions(10,22,true),[1,9,10,11]);
  assert.deepEqual(raceTowerPositions(1,22,true),[1,2]);
  assert.deepEqual(raceTowerPositions(2,22,true),[1,2,3]);
  assert.deepEqual(raceTowerPositions(22,22,true),[1,21,22]);
});

test('each team has a distinct player and opponent chassis even without the paint and lettering',()=>{
  assert.deepEqual(new Set(CONSTRUCTORS.map(c=>c.team)),new Set(GRID.map(d=>d.team)));
  for(const detail of [true,false]){
    const shapes=new Set();
    for(const spec of CONSTRUCTORS){
      assert.ok(GRID.some(r=>r.code===spec.seat&&r.team===spec.team));
      assert.ok(spec.partner&&spec.associate&&spec.sill);
      const g=buildChassis(spec,detail);
      const p=g.attributes.position.array;
      assert.ok(p.every(Number.isFinite));
      g.computeBoundingBox();
      const {min,max}=g.boundingBox;
      assert.ok(max.z-min.z>5&&max.x-min.x>1.8&&max.y>1);
      shapes.add(createHash('sha256').update(p).digest('hex'));
      g.dispose();
    }
    assert.equal(shapes.size,11);
  }
});

test('a real timing line crossing parks the car, preserves the best on release, then waits out Q1',()=>{
  const q=createQualifying(105,'HAM'),timer=createLapTimer(route,8,q.lap);
  for(let d=-35;d<=route.length+1;d+=.5){
    const {x,z}=route.at(d);
    timer.update(x,z,1/120);q.tick(1/120,timer);
  }
  assert.ok(q.inPit&&!q.flag);
  assert.equal(q.you.attempts,1);
  const best=q.you.best,t=q.elapsed;
  q.wait(1,10);
  assert.equal(q.elapsed,t+10);
  assert.ok(q.release()&&!q.inPit);
  q.lap({...lap(60),valid:false});
  assert.ok(!q.inPit);
  q.lap(lap(98));
  assert.equal(q.you.best,best);
  q.wait(100,60);
  assert.ok(q.flag&&q.inPit&&!q.finished&&q.outstanding>0);
  assert.equal(q.release(),false);
  q.wait(10,60);
  assert.ok(q.finished&&q.through);
  assert.equal(q.elapsed+q.breakRemaining,1080+420);
  q.wait(7,60);
  assert.equal(q.breakRemaining,0);
  assert.ok(q.next());assert.equal(q.stage.name,'Q2');
  assert.equal(q.you.best,null);assert.equal(q.rows.length,16);
});

test('a lap posted after zero can displace a provisional qualifier',()=>{
  const q=createQualifying(105,'HAM');
  q.lap(lap(105.23));q.tick(q.remaining);
  assert.ok(q.rows.indexOf(q.you)<16);
  assert.equal(q.next(),false);
  assert.throws(()=>q.raceGrid());
  q.wait(10,60);
  assert.ok(q.finished&&!q.through&&q.position>16);
  const before=q.rows.map(r=>r.code),after=q.raceGrid().map(d=>d.code);
  assert.equal(new Set(after).size,22);
  assert.deepEqual(after.slice(16),before.slice(16));
  assert.notDeepEqual(after.slice(0,16),before.slice(0,16));
  assert.deepEqual(q.rows.map(r=>r.code),before);
  assert.equal(q.next(),false);
});

test('3D qualifying traffic reaches the timing lines at its own posted splits and leaves the track',()=>{
  const q=createQualifying(105),path=createTrafficPath(route,8);
  const observer={...route.at(-35),side:0};
  const cars=createTraffic(route,8).sample(q,observer,1/60);
  assert.ok(cars.length>0&&cars.some(c=>c.distance<60));
  for(const car of cars){
    assert.notEqual(car.driver.code,q.you.code);
    const run=car.run;
    assert.equal(trackStatus(car.driver,run.start),'PUSH');
    let clock=run.start;
    for(let i=0;i<=3;i++){
      assert.ok(Math.abs(path.progress(run,clock)-route.length*i/3)<1e-6);
      if(i<3)clock+=run.sectors[i];
    }
    assert.equal(trackStatus(car.driver,run.at),'IN');
    assert.equal(trackStatus(car.driver,run.inEnd),'PIT');
  }
});

test('Q3 results retain both sets of eliminated drivers in race grid order',()=>{
  const q=createQualifying(105,'HAM');
  for(let i=0;i<3;i++){
    q.lap(lap(88));q.finish();
    if(i<2)q.next();
  }
  const r=createRace(route,8,q.raceGrid(),'HAM',3,105,createCollisionWorld());
  assert.equal(r.you.slot,1);
  assert.equal(r.cars.length,21);
  assert.deepEqual(r.rows.slice(10).map(c=>c.driver.code),q.eliminated.map(c=>c.code));
  assert.throws(()=>startingGrid('WHO',1),RangeError);
  assert.throws(()=>startingGrid('HAM',23),RangeError);
});

test('lights hold the grid, a jump is rejected, two actual laps finish and retry restores the grid',()=>{
  const r=raceAt(10,2);
  r.lights(5);r.tick(1,r.you,r.you.progress);
  assert.equal(r.elapsed,0);
  assert.ok(r.rows.every(c=>!c.speed));
  r.lights(2);
  const gridD=r.you.d,gridProgress=r.you.progress;
  r.tick(1/120,r.you,route.length/2);
  r.tick(1/120,r.you,gridProgress);
  assert.equal(r.you.d,gridD);
  for(let d=gridD;d<route.length*2+4&&!r.finished;d+=3){
    const p=route.at(d);
    r.tick(1/30,{...p,speed:90},p.progress);
    assert.equal(r.you.completed,Math.max(0,Math.floor(d/route.length)));
  }
  assert.ok(r.flag&&r.finished&&r.you.best>0);
  assert.equal(r.position,1);
  const finish=r.you.finish;
  for(let n=0;n<60&&!r.classified;n++)r.settle();
  assert.ok(r.classified&&r.cars.every(c=>c.finish!==null));
  assert.equal(r.you.finish,finish);
  assert.equal(r.position,1);
  assert.equal(r.timing.fastest.driver.code,'HAM');
  assert.equal(r.timing.fastest.time,r.you.best);
  assert.equal(r.you.timing.previous.length,3);
  assert.ok(r.rows.every((c,i)=>!i||c.finish>=r.rows[i-1].finish));
  r.reset();
  assert.ok(!r.finished&&!r.flag&&r.countdown>0);
  assert.equal(r.timing.fastest,null);
  assert.equal(r.you.timing.latest,-1);
  assert.deepEqual(r.you.timing.previous,[]);
  assert.equal(r.position,10);assert.equal(r.you.completed,0);
});

test('the grid can overtake a stationary player and finish without waiting on the player clock',()=>{
  const r=raceAt(10),parked={...r.you};
  r.lights(7);
  for(let k=0;k<160*30&&!r.cars.every(c=>c.finish!==null);k++){
    r.tick(1/30,parked,parked.progress);
  }
  assert.ok(r.flag&&!r.finished);
  assert.equal(r.position,22);
  assert.ok(r.cars.every(c=>c.finish!==null));
  assert.ok(r.rows[0].rollout>0);
  assert.ok(r.rows[0].finish<r.rows[20].finish);
});

test('impact transfers momentum to a nearby rival without leaving stale obstacle bodies in the world',()=>{
  const world=createCollisionWorld(),r=raceAt(10,1,world),car=r.cars[0];
  const s=Math.sin(car.yaw),c=Math.cos(car.yaw);
  const body=createBody({x:car.x+s*5.12,z:car.z+c*5.12,yaw:car.yaw,vx:-s*20,vz:-c*20,hx:.97,hz:2.58,mass:800});
  const hit=r.contacts.advance(body,1/120);
  assert.equal(hit.kind,car.driver.code);
  assert.ok(hit.energy>0&&car.speed>0);
  assert.equal(world.dynamic.length,0);
});
