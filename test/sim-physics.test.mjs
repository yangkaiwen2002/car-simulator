import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {carSpecs,parseCar,CARS} from '../public/driving/catalog.js';
import {createState} from '../public/driving/physics.js';
import {stepSim,tireCurve,temperatureGrip,TIRE} from '../public/driving/sim-physics.js';
import {createRewind} from '../public/driving/rewind.js';
const specs=Object.fromEntries(await Promise.all(CARS.map(async c=>[c.id,carSpecs(parseCar(await readFile(new URL(`../public/vehicles/cars/${c.id}/${c.id}.car`,import.meta.url),'utf8')))])));
const H=1/120,run=(id,seconds,input,s=createState())=>{for(let i=0;i<seconds*120;i++)stepSim(s,typeof input==='function'?input(i/120,s):input,specs[id],H);return s;};
const moving=(v,extra={})=>Object.assign(createState(),{speed:v},extra);
function stop(id,extra={}){const s=run(id,.5,{throttle:.3},moving(100/3.6)),from=s.distance;let locked=0,n=0;while(Math.abs(s.speed)>.1&&n++<2400){stepSim(s,{brake:1,...extra},specs[id],H);if(s.lockup)locked++;}return {distance:s.distance-from,locked:locked/n,yaw:s.yaw};}

test('tire curve peaks at the limit and gives up grip when sliding; temperature has a working window',()=>{
 assert.ok(Math.abs(tireCurve(1)-1)<.01);assert.ok(tireCurve(.5)<tireCurve(1));assert.ok(tireCurve(4)<.9&&tireCurve(4)>.7);
 assert.equal(temperatureGrip(TIRE.road.optimum,TIRE.road),1);assert.ok(temperatureGrip(30,TIRE.road)<.9);assert.ok(temperatureGrip(150,TIRE.road)<.8);
});
test('every car is stable at rest, accelerates, and stops straight from 100 km/h in a plausible distance',()=>{
 for(const id of Object.keys(specs)){
  const rest=run(id,3,{steer:1});assert.ok(Math.abs(rest.speed)<.01&&Math.abs(rest.yawRate)<.01,id+' rest');
  const go=run(id,6,{throttle:1,tc:true});assert.ok(go.speed>12&&Number.isFinite(go.rpm),`${id} accelerates ${go.speed}`);assert.ok(Math.abs(go.yaw)<.05,id+' launches straight');
  const b=stop(id,{abs:true});assert.ok(b.distance>12&&b.distance<45,`${id} stop ${b.distance.toFixed(1)} m`);assert.ok(Math.abs(b.yaw)<.05,id+' stops straight');
 }
});
test('without ABS a full stop locks the wheels and takes longer; ABS keeps them turning',()=>{
 const raw=stop('M4'),abs=stop('M4',{abs:true});assert.ok(raw.locked>.5);assert.ok(abs.locked<.1);assert.ok(raw.distance>abs.distance+2,`${raw.distance} vs ${abs.distance}`);
});
test('cornering grip is near 1 g for a road car and far higher with downforce; outside tires carry the load',()=>{
 const peak=(id,v)=>{const s=moving(v);let g=0;for(let i=0;i<5*120;i++){stepSim(s,{steer:Math.min(1,i/60)*.5,throttle:.12},specs[id],H);if(i>180)g=Math.max(g,Math.abs(s.lateral)/9.81);}return {g,s};};
 const road=peak('M4',22),formula=peak('RB19',40);assert.ok(road.g>.85&&road.g<1.2,`M4 ${road.g}`);assert.ok(formula.g>1.5,`RB19 ${formula.g}`);
 const load=road.s.sim.load;assert.ok(load[1]>load[0]*2&&load[3]>load[2]*2,'left turn loads the right-hand tires');
 assert.ok(Math.abs(Math.atan2(road.s.sideSpeed,road.s.speed))<.2,'steady cornering does not spin');
});
test('full throttle from rest spins the driven wheels; traction control and lifting contain it',()=>{
 const wild=run('EF',1.5,{throttle:1}),tamed=run('EF',1.5,{throttle:1,tc:true});
 assert.ok(wild.wheelspin>.6,`spin ${wild.wheelspin}`);assert.ok(tamed.tractionCut>0||tamed.wheelspin<wild.wheelspin);assert.ok(tamed.speed>wild.speed);
 const early=run('EF',.5,{throttle:1});assert.ok(early.sim.omega[2]*specs.EF.radius>early.speed*1.3,`rear wheels turn faster than the road: ${early.sim.omega[2]*specs.EF.radius} vs ${early.speed}`);
});
test('too much power mid-corner breaks the rear loose in a powerful rear-drive car',()=>{
 const s=run('RB19',4,(t)=>({steer:Math.min(1,t*2)*.5,throttle:.6}),moving(22));
 assert.ok(Math.abs(Math.atan2(s.sideSpeed,Math.max(Math.abs(s.speed),1)))>.5||Math.abs(s.yaw)>2.5,'expected a spin');
});
test('sliding heats the tires; reverse gear and rewind snapshots work with the wheel state',()=>{
 const cold=run('M4',2,{throttle:.3},moving(20)),hot=run('M4',6,(t)=>({steer:1,throttle:1}),moving(20));
 assert.ok(Math.max(...hot.sim.temp)>Math.max(...cold.sim.temp)+8,`${hot.sim.temp} vs ${cold.sim.temp}`);
 const back=createState();back.direction=-1;run('M4',3,{throttle:.5},back);assert.ok(back.speed<-2);
 const rewind=createRewind(),s=run('M4',1,{throttle:1});rewind.record(s,1);const kept=[...s.sim.omega];run('M4',1,{throttle:1},s);rewind.record(s,1);rewind.scrub(s,.1);assert.deepEqual(s.sim.omega,kept);
});

test('each tire separately crosses the painted kerb and gravel, causing asymmetric braking',()=>{
 const input={road:{x:0,z:0,tx:0,tz:-1},halfWidth:8,brake:1,abs:true};
 const s=moving(32,{x:7.6,z:0});
 stepSim(s,input,specs.M4,H);
 assert.deepEqual(s.sim.grip,[1,.92,1,.92]);
 s.x=8.2;stepSim(s,input,specs.M4,H);
 assert.deepEqual(s.sim.grip,[1,.55,1,.55]);
 run('M4',.22,input,s);
 assert.ok(Math.abs(s.yawRate)>.01);
 assert.ok(s.sim.absPressure.some(p=>p<.99));
});
test('steering geometry, tire deflection and wheel lift respect the axle load budget',()=>{
 const s=moving(22),p=specs.M4;
 stepSim(s,{steer:.9},p,H);
 assert.ok(s.sim.steer[0]>s.sim.steer[1]&&s.sim.steer[1]>0);
 assert.ok(Math.abs(s.sim.relaxedSlip[0])<Math.abs(Math.tan(s.sim.slipAngle[0])));
 s.sim.lateralG=45;s.loadAcceleration=-45;
 const weight=p.mass*9.81+p.downforce*s.speed*s.speed;
 stepSim(s,{steer:.9},p,H);
 assert.ok(s.sim.load.every(x=>x>=0));
 assert.ok(Math.abs(s.sim.load.reduce((x,y)=>x+y)-weight)<1e-6);
});
test('moving bias forward loads the front brakes and takes pressure off the rear',()=>{
 const sample=brakeBias=>run('M4',.13,{brake:.45,brakeBias},moving(30)).sim.slipRatio;
 const front=sample(5),rear=sample(-5);
 assert.ok(front[0]<rear[0]&&front[2]>rear[2]);
 assert.deepEqual(front,sample(15));
});

test('visual wheel rotation comes from the simulation, including a locked wheel and reverse spin',async()=>{
 const {updateJoeWheels}=await import('../public/driving/joe.js');
 const {updateGltfWheels}=await import('../public/driving/gltf-vehicle.js');
 const {Group}=await import('../public/vendor/three.module.min.js');
 const state={speed:30,steer:.06,sim:{omega:[0,40,90,-6],steer:[.07,.05,0,0]}};
 for(const joe of [true,false]){
  const wheels=[0,1,2,3].map(i=>({pivot:new Group(),spin:new Group(),front:i<2,radius:.3,axleIndex:i}));
  if(joe){wheels.reverse();updateJoeWheels(wheels,new Group(),{'max-angle':450},.5,state,.5);wheels.reverse();}
  else updateGltfWheels(wheels,new Group(),state,.5);
  assert.deepEqual(wheels.map(w=>w.pivot.rotation.z),state.sim.steer);
  assert.deepEqual(wheels.map(w=>w.spin.rotation.x),[0,-20,-45,3]);
 }
});
