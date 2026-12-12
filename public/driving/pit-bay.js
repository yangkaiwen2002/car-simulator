import * as THREE from '../vendor/three.module.min.js';
import {paintedMap} from './surfaces.js?v=0.15.0';
import {CONSTRUCTORS} from './constructors.js';

// Reuse the selected vehicle, including its paint and present damage.
export function createPitBay(environment){
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(42,1,.03,55);
  scene.background=new THREE.Color('#151b27');scene.environment=environment;
  scene.environmentIntensity=.85;
  scene.add(new THREE.HemisphereLight(0xd9edff,0xb7c2d9,1.75));
  const sun=new THREE.DirectionalLight(0xfff7ed,2.4);
  sun.position.set(-3,6,-3);scene.add(sun);
  const accent=new THREE.MeshStandardMaterial(),steel=new THREE.MeshStandardMaterial({color:0x69778b,metalness:.43}),
    wall=new THREE.MeshStandardMaterial({color:0x2e3541}),dark=new THREE.MeshStandardMaterial({color:0x12151d}),
    strip=new THREE.MeshBasicMaterial({color:new THREE.Color(3.1,3.4,3.7)});
  const unit=new THREE.BoxGeometry();
  function box(x,y,z,w,h,d,mat){
    const m=new THREE.Mesh(unit,mat);
    m.position.set(x,y,z);m.scale.set(w,h,d);scene.add(m);
  }
  box(0,-.08,0,26,.16,30,steel);
  for(const x of [-1.43,1.43])box(x,.003,0,.065,.005,8,accent);
  for(const x of [-3,0,3]){
    box(x,2.1,5,2.96,4.2,.18,wall);
    box(x,2.5,4.85,2.98,.36,.1,accent);
    box(x,2.05,4.78,2.85,.047,.08,strip);
    box(x,1.23,4.58,2.82,1.4,.45,dark);
    box(x,1.22,4.33,2.71,.98,.02,steel);
  }
  for(let i=0;i<12;i++){
    const z=(i-6)*.85;
    box(4,1.6,z,.44,3.2,.83,wall);box(3.74,2.24,z,.1,.17,.84,accent);
    box(3.68,2.49,z,.08,.056,.844,strip);
    box(3.49,.57,z,.87,1.14,.83,dark);
    for(let j=0;j<5;j++)box(3.04,.19+.18*j,z,.04,.03,.68,steel);
  }
  const tyre=new THREE.CylinderGeometry(.37,.37,.32,32);
  for(const x of [-2.3,-1.5,1.62])for(let i=0;i<4;i++){
    const m=new THREE.Mesh(tyre,dark);m.position.set(x,.161+i*.33,3.34);scene.add(m);
  }
  const header=new THREE.Mesh(new THREE.PlaneGeometry(5.8,.64),new THREE.MeshBasicMaterial());
  header.position.set(1.2,2.91,4.75);header.rotation.y=Math.PI;scene.add(header);
  function updateHeader(driver){
    const spec=CONSTRUCTORS.find(d=>d.team===driver.team);
    const material=header.material;
    material.map?.dispose();
    material.map=paintedMap(1536,168,(c,w,h)=>{
      c.fillStyle='#0c111c';c.fillRect(0,0,w,h);
      c.fillStyle=driver.color;c.fillRect(0,0,16,h);
      c.font='italic 900 120px Arial';c.fillStyle='white';c.fillText(driver.number,50,127);
      c.font='italic 800 63px Arial';c.fillText(driver.name.toUpperCase(),248,82,706);
      c.font='bold 37px Arial';c.fillStyle=driver.color;c.fillText(driver.team.toUpperCase(),249,136);
      c.font='italic 800 48px Arial';c.textAlign='right';c.fillStyle='white';
      c.fillText(spec.partner+'    /    '+spec.associate,w-42,105,454);
    });
    material.needsUpdate=true;
  }
  function render(optics){
    const portrait=innerWidth<=720,w=innerWidth,h=innerHeight;
    camera.position.set(-5.5,1.91,-5.5);
    camera.lookAt(0,.66,0);
    camera.fov=2*Math.atan(Math.max(.29, (portrait?.44:.665)/(w/h)))*180/Math.PI;
    camera.setViewOffset(w,h,portrait?0:w*.20,portrait?h*.30:0,w,h);
    optics.render(scene,camera,'day',0);
  }
  function park(vehicle,driver){
    updateHeader(driver);
    accent.color.set(driver.color);
    scene.add(vehicle.root);
    vehicle.root.position.set(0,0,0);vehicle.root.rotation.set(0,0,0);
    if(vehicle.driver)vehicle.driver.helmet.visible=true;
  }
  return {render,park};
}
