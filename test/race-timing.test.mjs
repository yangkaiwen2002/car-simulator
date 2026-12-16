import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRaceTiming,formatRaceGap,raceSplits} from '../public/driving/race-timing.js';
import {raceMark} from '../public/driving/qualifying-ui.js';

function track(length=300){
  const timing=createRaceTiming(length);
  const driver=()=>({d:-10,timing:timing.driver(),finish:null,completed:0,last:null,lastCross:0});
  function cross(car,d,t,dt){
    const prev=car.d;
    car.d=d;
    timing.record(car,prev,t,dt);
  }
  return {timing,driver,cross};
}

test('intervals interpolate time at the same position even when the cars travel at different speeds',()=>{
  const {timing,driver,cross}=track();
  const a=driver(),b=driver(),c=driver();
  // At t=6, the leader passed 20 m at t=1.5, P2 at t=3, P3 at t=6.
  cross(a,110,6,6);cross(b,50,6,6);cross(c,20,6,6);
  const race={rows:[a,b,c],you:b,timing};
  assert.equal(raceMark(race,1,'interval'),'领跑');
  assert.equal(raceMark(race,2,'interval'),'+3.000');
  assert.equal(raceMark(race,3,'interval'),'+3.000');
  assert.equal(raceMark(race,3,'leader'),'+4.500');
  assert.equal(raceMark(race,3,'distance'),'30 m');
  assert.equal(raceMark(race,2,'distance'),'你');
});

test('grid gaps and overtakes use metres until the new order crosses a common timing line',()=>{
  const {timing,driver,cross}=track();
  const a=driver(),b=driver();b.d=-18;
  assert.deepEqual(timing.gap(a,b),{metres:8});
  cross(a,12,2,2);cross(b,10,2,2);
  cross(b,14,2.1,.1);
  assert.deepEqual(timing.gap(b,a),{metres:2});
  cross(b,20,2.3,.2);cross(a,15,2.5,.5);
  assert.equal(formatRaceGap(timing.gap(b,a)),'+0.367');
  const first=a.timing.times[3];
  cross(a,10,3,.5);cross(a,16,4,1);
  assert.equal(a.timing.times[3],first);
});

test('timing history wraps without mixing laps, including a lapped car and the finishing margin',()=>{
  const {timing,driver,cross}=track();
  const a=driver(),b=driver();
  const size=a.timing.times.length;
  cross(a,350,36,36);cross(b,295,36,36);
  assert.ok(timing.gap(a,b).seconds>0);
  cross(a,622,62,26);
  assert.equal(formatRaceGap(timing.gap(a,b)),'+1 圈');
  cross(b,605,62,26);
  assert.equal(a.timing.times.length,size);
  assert.ok(timing.gap(a,b).seconds>0);
  a.finish=71;b.finish=71.128;
  assert.equal(formatRaceGap(timing.gap(a,b)),'+0.128');
  a.completed=3;b.completed=1;
  assert.equal(formatRaceGap(timing.gap(a,b)),'+2 圈');
});

test('first lap includes the standing start and previous sectors hold briefly before the new lap',()=>{
  const {timing,driver,cross}=track();
  const you=driver(),other=driver(),race={timing,you,elapsed:0};
  assert.deepEqual(raceSplits(race).map(s=>s.color),['active','','']);
  cross(you,100,11,11);cross(you,200,21,10);cross(you,300,31,10);
  you.last=31;you.lastCross=31;race.elapsed=33;
  assert.deepEqual(raceSplits(race).map(s=>s.time),[11,10,10]);
  race.elapsed=36;
  assert.deepEqual(raceSplits(race).map(s=>s.time),[null,null,null]);
  cross(other,100,9,9);cross(you,400,41,10);cross(you,500,54,13);race.elapsed=54;
  assert.deepEqual(raceSplits(race).map(s=>s.color),['green','yellow','active']);
  cross(you,600,61,7);you.lastCross=61;race.elapsed=62;
  assert.deepEqual(raceSplits(race).map(s=>s.color),['green','yellow','purple']);
});
