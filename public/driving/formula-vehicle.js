import * as THREE from '../vendor/three.module.min.js';
import {GRID} from './qualifying.js?v=0.16.0';
import {buildChassis,buildWheel,markings} from './formula-body.js';
import {mcl39Cockpit} from './mcl39-cockpit.js';
import {formulaDisplay} from './formula-display.js?v=0.14.0';
import {addFormulaDriver} from './formula-driver.js';
import {updateGltfWheels} from './gltf-vehicle.js?v=0.15.0';
import {damageVisuals} from './damage-visuals.js';
import {paintedMap} from './surfaces.js?v=0.15.0';

let sidewall;
function tyreLetters(){
  if(sidewall)return sidewall;
  const map=paintedMap(512,512,c=>{
    c.translate(256,256);c.textAlign='center';c.font='900 27px Arial';c.fillStyle='#ff493d';
    for(const text of ['PIRELLI','P ZERO']){
      c.save();c.rotate(-.092*(text.length-1)/2);
      for(const ch of text){c.fillText(ch,0,-213);c.rotate(.092);}
      c.restore();c.rotate(Math.PI);
    }
    c.font='bold 11px monospace';c.fillStyle='#9c9fa4';c.rotate(Math.PI/2);
    c.fillText('SOFT  /  18″',0,-175);c.rotate(Math.PI);c.fillText('→  ROTATION',0,-175);
  });
  sidewall=new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false});
  return sidewall;
}
const wheelGeos=[];
export function loadFormulaVehicle(car,config,specs){
  const root=new THREE.Group(),source=new THREE.Group(),design=car.design;
  root.add(source);source.rotation.x=-Math.PI/2;
  const mat=new THREE.MeshPhysicalMaterial({vertexColors:true,metalness:.26,roughness:.29,clearcoat:.55,side:THREE.DoubleSide});
  const body=new THREE.Mesh(buildChassis(design).rotateX(Math.PI/2),mat);
  source.add(body);body.castShadow=body.receiveShadow=true;
  let decals;
  function setSeat(code){
    if(decals?.userData.code===code)return;
    if(decals){
      decals.removeFromParent();decals.geometry.dispose();decals.material.map.dispose();decals.material.dispose();
    }
    decals=markings(design,GRID.find(r=>r.code===code),true);
    decals.userData.code=code;
    root.add(decals);
  }
  setSeat(design.seat);
  const wheels=[];
  for(const axle of [0,1])for(const sign of [-1,1]){
    const pivot=new THREE.Group(),spin=new THREE.Group();
    source.add(pivot);pivot.add(spin);
    pivot.position.set(sign*.812,axle?-1.74:1.69,.364);
    wheelGeos[axle]??=buildWheel(axle,true).rotateX(Math.PI/2);
    const mesh=new THREE.Mesh(wheelGeos[axle],new THREE.MeshStandardMaterial({vertexColors:true,roughness:.72}));
    mesh.castShadow=true;spin.add(mesh);
    const mark=new THREE.Mesh(new THREE.PlaneGeometry(.708,.708),tyreLetters());
    mark.position.x=sign*(axle?.199:.164);mark.rotation.set(Math.PI/2,sign*Math.PI/2,0);
    spin.add(mark);
    wheels.push({pivot,spin,front:!axle,radius:.354});
  }
  const steering=new THREE.Group();
  mcl39Cockpit(source,steering);
  steering.position.set(0,.465,.677);
  const instruments=formulaDisplay(steering,2.4,specs.redline);
  const driver=addFormulaDriver(root,steering,car);
  specs.collider={hx:1,hz:2.52,cx:0,cz:0};
  const damage=damageVisuals(root,source,body,specs);
  return {root,source,driver,wheels,steering,setSeat,eye:new THREE.Vector3(...car.eye),collider:specs.collider,
    paint:new THREE.Color(car.color),bodyMaterial:mat,update(state,dt){
      damage(state);instruments(state);updateGltfWheels(wheels,steering,state,dt);
    }};
}
