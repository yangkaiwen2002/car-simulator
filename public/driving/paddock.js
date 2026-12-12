import * as THREE from '../vendor/three.module.min.js';
import {paintedMap} from './surfaces.js?v=0.15.0';

// Track-local dimensions in metres. All decorative pieces go through the circuit batches.
export function addPaddock({info,forest,box,toWorld,start,world,metal,dark,white,glass,seat}){
  const width=Math.max(17,info.halfWidth*2+6);
  const put=(w,h,d,side,y,ahead,mat)=>{
    const p=toWorld(side,ahead);
    box(w,h,d,p.x,y,p.z,start.yaw,mat);
  };
  const sign=new THREE.MeshBasicMaterial({toneMapped:false,map:paintedMap(2048,160,(ctx,w,h)=>{
    const panel=ctx.createLinearGradient(0,0,w,0);
    for(const [f,c] of [[0,'#ef4a2a'],[.24,'#29172b'],[.48,'#121a2b'],[.8,'#171829'],[1,'#ff6422']])panel.addColorStop(f,c);
    ctx.fillStyle=panel;ctx.fillRect(0,0,w,h);
    ctx.transform(1,0,-.23,1,24,0);
    ctx.fillStyle='#ffffff80';
    for(const x of [42,110,178,1810,1878,1946])ctx.fillRect(x,0,27,h);
    ctx.fillStyle='#fff';ctx.font='italic 900 100px Arial';ctx.textAlign='center';
    ctx.fillText('MYRACING',626,116,680);
    ctx.fillStyle='#ffad54';ctx.font='bold 78px Arial';ctx.fillText(info.title,1410,110,660);
    ctx.fillRect(1020,38,6,84);
  })});
  put(width,1.45,.62,0,6,0,sign);
  put(width,.12,.8,0,5.24,0,dark);
  put(width,.12,.8,0,6.78,0,metal);
  const lamps=Array.from({length:5},()=>new THREE.MeshBasicMaterial({toneMapped:false}));
  put(4.15,1.08,.51,0,4.68,0,dark);
  for(let i=0;i<5;i++)for(const y of [4.46,4.9])put(.39,.35,.12,(i-2)*.775,y,-.29,lamps[i]);
  function startLights(countdown){
    lamps.forEach((m,i)=>m.color.set(countdown==null?'#38feb2':countdown>0&&countdown<=5.65-i?'#ff1710':'#27181a'));
  }
  startLights(null);
  for(const side of [-1,1]){
    const lateral=side*width/2;
    const p=toWorld(lateral,0);
    put(.36,6,.45,lateral,3,0,metal);
    put(.62,1.5,.76,lateral,.75,0,dark);
    world.addStatic({x:p.x,z:p.z,hx:.31,hz:.38,yaw:start.yaw,kind:'计时门架'});
  }
  if(forest)return startLights;

  const orange=new THREE.MeshStandardMaterial({color:'#ff5b24'});
  for(let i=0;i<12;i++){
    const a=-70+i*13,p=toWorld(40,a);
    put(12,6,12.85,40,3,a,white);
    put(.22,3,11.6,34,1.58,a,dark);
    put(.25,2.2,12.6,34,4.65,a,glass);
    for(let j=-5;j<=5;j+=2.5)put(.3,2.3,.09,33.87,4.65,a+j,metal);
    put(14,.3,13,39,6.1,a,dark);
    put(.18,.4,13,32,6.1,a,i%3?white:orange);
    put(2.6,.15,13,33.1,3.3,a,metal);
    world.addStatic({x:p.x,z:p.z,hx:6,hz:6.425,yaw:start.yaw,kind:'维修区建筑'});
  }

  // One audience texture per grandstand, no draw calls per spectator.
  const crowd=new THREE.MeshBasicMaterial({map:paintedMap(1024,64,(ctx,w,h)=>{
    ctx.fillStyle='#232e44';ctx.fillRect(0,0,w,h);
    let seed=9702;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let i=0;i<82;i++){
      if(rand()<.08)continue;
      const x=i*12.5,y=14+rand()*12;
      ctx.fillStyle=['#b56b48','#7f5443','#e6b098'][i%3];ctx.beginPath();ctx.arc(x+6,y-4,3.6,0,Math.PI*2);ctx.fill();
      ctx.fillStyle=['#b74a29','#547489','#253044','#e7bf6e','#979c99','#a6c7cf','#1d2536'][Math.floor(rand()*7)];
      ctx.beginPath();ctx.roundRect(x,y,12,19,4);ctx.fill();
    }
  })});
  for(let i=0;i<11;i++){
    put(1.35,.55+i*.62,90,-40-i*1.2,(.55+i*.62)/2,20,seat);
    for(let j=-1;j<=1;j++)put(.12,.94,30,-40-i*1.2,.98+i*.62,20+j*30,crowd);
  }
  for(let i=0;i<=9;i++)put(.24,10,.28,-52,5,-25+i*10,dark);
  put(18,.38,94,-46,10,20,metal);
  put(.46,.64,94,-37,9.9,20,orange);
  for(const side of [-1,1])for(let i=0;i<18;i++){
    const ahead=-38+i*11,offset=27.5*side,h=5.6+(i%2)*.6;
    put(.07,h,.07,offset,h/2,ahead,metal);
    put(1.65,1.1,.05,offset+.82*side,h-.59,ahead,[orange,white,dark][i%3]);
    put(1.65,.13,.06,offset+.82*side,h-.93,ahead,metal);
  }
  return startLights;
}
