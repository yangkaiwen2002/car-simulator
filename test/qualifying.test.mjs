import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createQualifying,remainingClock,splitColor,GRID} from '../public/driving/qualifying.js';
import {towerRows} from '../public/driving/qualifying-ui.js';
import {buildRoute,createLapTimer} from '../public/driving/circuit-data.js';
import {addAtmosphere,validPeriod} from '../public/driving/atmosphere.js';
import {createPhotoCamera} from '../public/driving/photo.js';
import * as THREE from '../public/vendor/three.module.min.js';

const lap=(time,valid=true)=>({valid,time,sectors:[time*.3,time*.4,time*.3]});
test('selecting a seat replaces exactly one time feed and preserves the driver through retry and progression',()=>{
 const teams=Object.groupBy(GRID,d=>d.team);
 assert.equal(Object.keys(teams).length,11);
 assert.ok(Object.values(teams).every(pair=>pair.length===2&&pair[0].color===pair[1].color));
 for(const field of ['number','code','name','zh'])assert.equal(new Set(GRID.map(d=>d[field])).size,22);
 assert.throws(()=>createQualifying(105,'YOU'),RangeError);
 for(const driver of GRID){
  const q=createQualifying(105,driver.code);
  q.tick(330,{start:null});
  assert.deepEqual(q.rows.filter(r=>r.best===null),[q.you]);
  assert.ok(q.rows[20].best-q.rows[0].best<105*.04);
  q.lap(lap(80));q.finish();q.next();q.reset();
  assert.equal(q.you.name,driver.name);assert.equal(q.you.team,driver.team);
  assert.equal(q.rows.filter(r=>r.player).length,1);
 }
});
test('tower waits for times before showing cutoff ranks and keeps the leader, bubble and player visible',()=>{
 const q=createQualifying(105,'HAM');
 assert.equal(towerRows(q,false).at(-1),q.you);
 assert.ok(!towerRows(q,false).includes(q.rows[15]));
 q.tick(270,{start:null});
 for(const small of [true,false]){
  const list=towerRows(q,small);
  for(const driver of [q.rows[0],q.rows[15],q.rows[16],q.you])assert.ok(list.includes(driver));
 }
 q.lap(lap(70));
 const list=towerRows(q,false);
 assert.equal(list[0],q.you);assert.equal(list.length,new Set(list).size);
});
test('22 entrants advance to 16 and 10, each session scores only fresh valid laps',()=>{
 const q=createQualifying(105);
 for(const [i,count,minutes] of [[0,22,18],[1,16,15],[2,10,13]]){
  assert.equal(q.index,i);assert.equal(q.rows.length,count);
  assert.equal(q.you.best,null);assert.equal(q.remaining,minutes*60);
  q.lap(lap(79,false));q.lap(lap(85));q.lap(lap(87));q.finish();
  assert.equal(q.you.best,85);assert.equal(q.position,1);
  assert.equal(new Set([...q.rows,...q.eliminated].map(r=>r.code)).size,22);
  assert.equal(q.next(),i<2);
 }
});
test('simulated opponents post progressively, retry reproduces the same field and preserves prior rounds',()=>{
 const q=createQualifying(105);q.tick(160,{start:null});
 const posted=q.rows.filter(r=>r.best!==null);
 assert.ok(posted.length>0&&posted.length<=21);
 q.lap(lap(88));q.finish();q.next();q.lap(lap(180));q.finish();
 const field=q.rows.filter(r=>r!==q.you).map(r=>[r.code,r.best]);
 assert.equal(q.next(),false);
 q.reset();assert.equal(q.index,1);assert.equal(q.eliminated.length,6);
 assert.equal(q.remaining,900);assert.equal(q.last,null);assert.equal(q.you.best,null);
 q.finish();assert.equal(q.through,false);
 assert.deepEqual(q.rows.filter(r=>r!==q.you).map(r=>[r.code,r.best]),field);
});
test('a flying lap started before the flag counts once; the out lap and invalid laps do not qualify',()=>{
 const q=createQualifying(105);
 q.tick(1080,{start:1020,valid:true});assert.ok(q.flag&&!q.finished);
 q.lap(lap(88));q.tick(28,{start:1108,valid:true});assert.equal(q.finished,true);
 q.lap(lap(70));assert.equal(q.you.best,88);
 for(const t of [{start:null,valid:true},{start:1080,valid:true},{start:1030,valid:false}]){
  q.reset();q.tick(1080,t);
  assert.ok(q.inPit&&q.flag&&!q.finished);assert.ok(q.outstanding>0);
  q.wait(6,60);assert.equal(q.finished,true);assert.equal(q.through,false);assert.equal(q.position,22);
 }
 assert.equal(remainingClock(60.1),'1:01');assert.equal(remainingClock(-.1),'0:00');
});
test('the actual circuit timer feeds valid laps and excludes deleted ones',async()=>{
 const route=buildRoute(JSON.parse(await readFile(new URL('../public/circuits/redbullring.geojson',import.meta.url))));
 const q=createQualifying(105,'NOR',false),timer=createLapTimer(route,8,q.lap);
 for(let d=-35;d<2*route.length+1;d+=.5){
  const p=route.at(d);timer.update(p.x,p.z,1/120);
  if(timer.lap===2)timer.invalidate('测试无效圈');
  q.tick(1/120,timer);
 }
 assert.equal(q.you.attempts,1);assert.equal(q.last.valid,false);
 assert.ok(Math.abs(q.you.best-route.length/60)<.01);
});
test('sector colours separate session best, driver best, slower and deleted laps',()=>{
 assert.deepEqual([21,22,23].map(v=>splitColor(v,23,21,true)),['purple','green','yellow']);
 assert.equal(splitColor(20,23,21,false),'invalid');assert.equal(splitColor(null,23,21,true),'');
});
test('lighting presets synchronize the sky and world-space sun, including elevation changes',()=>{
 assert.equal(validPeriod('broken'),'sunset');
 const scene=new THREE.Scene(),sun=new THREE.DirectionalLight(),hemi=new THREE.HemisphereLight();
 const sky=addAtmosphere(scene,sun,hemi);
 sky.apply('day');sky.follow(122,22,49);
 const high=sun.position.y-22;
 sky.apply('sunset');assert.ok(sun.position.y-22<high);
 assert.deepEqual(sun.target.position.toArray(),[122,22,49]);
 sky.apply('dusk');assert.ok(sun.intensity<2&&scene.environmentIntensity>0);
});
test('photo framing is independent of the moving state and bounds elevation and zoom',()=>{
 const c=new THREE.PerspectiveCamera(50,1.6,.1,500),view=createPhotoCamera();
 const pose=Object.freeze({x:5,z:7,yaw:2,groundHeight:17,roadPitch:.06});
 view.orbit(140,2000);view.zoom(180);view.frame(c,pose,2);
 assert.equal(c.fov,80);assert.ok(c.position.y>17);
 view.zoom(-22);assert.equal(view.fov,20);view.reset();assert.equal(view.fov,44);
});
