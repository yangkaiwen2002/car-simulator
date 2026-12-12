import * as THREE from '../vendor/three.module.min.js';
import {CONSTRUCTORS} from './constructors.js';
import {buildChassis,buildWheel,markings} from './formula-body.js';
import {paintedMap} from './surfaces.js?v=0.15.0';

// One chassis batch per constructor. Only wheels and the contact shadows are
// shared across the grid. Use the player body profiles at lower tessellation.
export function createFieldView(){
  const group=new THREE.Group(),teams=new Map(),plates=new Map();
  const mat=new THREE.MeshStandardMaterial({vertexColors:true,metalness:.26,roughness:.36,side:THREE.DoubleSide});
  function batch(geo,material,count){
    const mesh=new THREE.InstancedMesh(geo,material,count);
    mesh.castShadow=mesh.receiveShadow=material===mat;
    mesh.frustumCulled=false;mesh.count=0;group.add(mesh);return mesh;
  }
  for(const spec of CONSTRUCTORS)teams.set(spec.team,{spec,mesh:batch(buildChassis(spec,false),mat,2)});
  const wheels=[false,true].map(rear=>batch(buildWheel(rear,false),mat,42));
  const shade=paintedMap(128,256,(c,w,h)=>{
    c.scale(w,h);const g=c.createRadialGradient(.5,.5,.2,.5,.5,.56);
    g.addColorStop(0,'#000c');g.addColorStop(1,'#0000');c.fillStyle=g;c.fillRect(0,0,1,1);
  });
  const shadow=batch(new THREE.PlaneGeometry(2.64,5.9).rotateX(-Math.PI/2).translate(0,.039,0),
    new THREE.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false}),21);
  const dummy=new THREE.Object3D(),wheel=new THREE.Matrix4();
  function update(cars,state,quality){
    for(const plate of plates.values())plate.visible=false;
    for(const m of group.children)if(m.isInstancedMesh)m.count=0;
    for(const car of cars){
      const distance=Math.hypot(car.x-state.x,car.z-state.z);
      if(car.retired||car.overlap||distance>(quality==='low'?210:490))continue;
      const {mesh,spec}=teams.get(car.driver.team);
      dummy.position.set(car.x,car.y+.016,car.z);
      dummy.rotation.set(car.pitch,car.yaw,0,'YXZ');dummy.updateMatrix();
      mesh.setMatrixAt(mesh.count++,dummy.matrix);
      shadow.setMatrixAt(shadow.count++,dummy.matrix);
      for(const [axle,pair] of wheels.entries())for(const sign of [-1,1]){
        wheel.makeRotationX(-(car.d+(car.rollout||0))/.354);
        wheel.setPosition(sign*.812,.355,axle?1.74:-1.69).premultiply(dummy.matrix);
        pair.setMatrixAt(pair.count++,wheel);
      }
      if(distance<80){
        if(!plates.has(car.driver.code)){
          const plate=markings(spec,car.driver,false);
          plate.matrixAutoUpdate=false;group.add(plate);plates.set(car.driver.code,plate);
        }
        const plate=plates.get(car.driver.code);
        plate.visible=true;plate.matrix.copy(dummy.matrix);plate.matrixWorldNeedsUpdate=true;
      }
    }
    for(const m of group.children)if(m.isInstancedMesh&&m.count)m.instanceMatrix.needsUpdate=true;
  }
  return {group,update};
}
