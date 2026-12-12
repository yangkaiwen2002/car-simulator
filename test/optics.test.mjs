import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../public/vendor/three.module.min.js';
import {opticalBudget} from '../public/driving/optics.js';
import {reflectCamera} from '../public/driving/showroom.js';

test('the floor reflection meets the tyres at the contact patch, even with an off-centre framing',()=>{
 const camera=new THREE.PerspectiveCamera(48,1.6,.1,500);
 camera.position.set(-4,3,7);camera.lookAt(1,.3,0);camera.rotateZ(.08);
 camera.setViewOffset(1920,1080,160,70,1280,720);
 const mirror=new THREE.PerspectiveCamera();
 const height=-.25;
 reflectCamera(camera,mirror,height);
 for(const point of [new THREE.Vector3(-1,height,1),new THREE.Vector3(2,height,-1),new THREE.Vector3(.2,1,-.5)]){
  const expected=point.clone();expected.y=2*height-point.y;expected.project(camera);
  const actual=point.clone().project(mirror);actual.y*=-1;
  assert.ok(actual.distanceTo(expected)<1e-8);
 }
});

test('HDR render budget caps large monitors and disables expensive or unavailable multisampling',()=>{
 for(const [quality,max] of [['high',4200000],['medium',2300000]]){
  const {w,h,samples}=opticalBudget(7680,4320,quality,true);
  assert.ok(w*h<=max&&w*h>max*.99);assert.ok(Math.abs(w/h-16/9)<.002);
  assert.equal(samples,0);
 }
 assert.equal(opticalBudget(1920,1080,'high',false).samples,0);
 assert.equal(opticalBudget(1920,1080,'high',true).samples,4);
});
