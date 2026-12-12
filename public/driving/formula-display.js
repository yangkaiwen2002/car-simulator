import * as THREE from '../vendor/three.module.min.js';

// The physical screen moves with the steering wheel and reads the actual powertrain.
export function formulaDisplay(steering,scale,redline=15000){
 const canvas=document.createElement('canvas');
 canvas.width=512;canvas.height=216;
 const ctx=canvas.getContext('2d'),texture=new THREE.CanvasTexture(canvas);
 texture.colorSpace=THREE.SRGBColorSpace;
 const screen=new THREE.Mesh(new THREE.PlaneGeometry(.064*scale,.027*scale),new THREE.MeshBasicMaterial({map:texture,toneMapped:false,side:THREE.DoubleSide}));
 screen.rotation.x=Math.PI/2;screen.position.set(0,-.010*scale,.006*scale);steering.add(screen);
 let last='';
 return state=>{
  const speed=Math.round(Math.abs(state.speed)*3.6);
  const gear=state.direction<0?'R':state.direction===0?'N':state.gear;
  const rpm=Math.round(state.rpm/100)*100;
  const gas=Math.round((state.throttle||0)*100),brake=Math.round((state.brakePressure||0)*100);
  const key=[speed,gear,rpm,gas,brake].join('/');
  if(key===last)return;
  last=key;
  ctx.fillStyle='#070c16';ctx.fillRect(0,0,512,216);
  const lamps=Math.round(Math.max(0,state.rpm/redline-.48)*30);
  for(let i=0;i<15;i++){
    ctx.fillStyle=i<lamps?(i<5?'#51ff7b':i<10?'#ff493e':'#599fff'):'#252d3b';
    ctx.fillRect(10+i*33,8,28,14);
  }
  ctx.textAlign='center';
  ctx.fillStyle=state.rpm>redline*.96?'#ef3630':'#f0f4fb';ctx.fillRect(204,34,107,144);
  ctx.fillStyle='#0a101b';ctx.font='bold 132px Arial';ctx.fillText(gear,258,152);
  ctx.fillStyle='white';ctx.font='bold 83px Arial';ctx.fillText(speed,104,123);
  ctx.font='bold 55px Arial';ctx.fillText(rpm,413,114);
  ctx.fillStyle='#95bbd9';ctx.font='bold 25px Arial';ctx.fillText('KM/H',103,163);ctx.fillText('RPM',413,157);
  ctx.fillStyle='#303947';ctx.fillRect(10,188,492,16);
  ctx.fillStyle='#fc4743';ctx.fillRect(254-brake*2.44,188,brake*2.44,16);
  ctx.fillStyle='#30eb8e';ctx.fillRect(258,188,gas*2.44,16);
  texture.needsUpdate=true;
 };
}
