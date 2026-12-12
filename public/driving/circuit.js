import * as THREE from '../vendor/three.module.min.js';
import {createCollisionWorld} from './collision.js';
import {foliage} from './city.js?v=0.14.0';
import {addAtmosphere} from './atmosphere.js';
import {surface,paintedMap} from './surfaces.js';
import {addPaddock} from './paddock.js';
import {buildRoute} from './circuit-data.js';
const BOX=new THREE.BoxGeometry(1,1,1);
export async function createCircuit(info){
 const response=await fetch(`./circuits/${info.id}.geojson`);if(!response.ok)throw new Error('赛道数据加载失败');const route=buildRoute(await response.json());
 const forest=info.id==='nordschleife';
 const scene=new THREE.Scene();scene.background=new THREE.Color('#b0cfdf');scene.fog=new THREE.FogExp2('#bdd2db',.0007);const hemi=new THREE.HemisphereLight();scene.add(hemi);
 const sun=new THREE.DirectionalLight('#ffe5bc',3);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-85,right:85,top:85,bottom:-85,far:350});sun.shadow.normalBias=.025;scene.add(sun,sun.target);
 const start=route.at(0);
 const atmosphere=addAtmosphere(scene,sun,hemi,{
  heading:Math.atan2(start.tx,start.tz),relief:({redbullring:1,nordschleife:.75,monza:.52,silverstone:.24})[info.id],
 });
 const world=createCollisionWorld(),batches=new Map(),dummy=new THREE.Object3D();
 const mat=(color,roughness=.85)=>new THREE.MeshStandardMaterial({color,roughness});
 const grass=new THREE.MeshStandardMaterial({map:surface('grass'),roughness:1}),
 road=new THREE.MeshStandardMaterial({map:surface('track'),roughness:.77,bumpMap:surface('track'),bumpScale:.012}),
 gravel=new THREE.MeshStandardMaterial({map:surface('gravel'),roughness:1}),white=mat('#e1e0d7'),metal=mat('#adb4b5'),dark=mat('#36444c'),glass=mat('#5e8495',.3),seat=mat('#536a86');
 const curbMap=paintedMap(128,512,(c,w,h)=>{
  c.fillStyle='#e4ded5';c.fillRect(0,0,w,h);
  c.fillStyle='#c22a24';c.fillRect(0,0,w,h/2);
  for(let i=0;i<h;i+=16){
   c.fillStyle='#0002';c.fillRect(0,i,w,3);
   c.fillStyle='#fff3';c.fillRect(0,i+3,w,2);
  }
 });
 curbMap.wrapT=THREE.RepeatWrapping;
 const curb=new THREE.MeshStandardMaterial({map:curbMap,roughness:.78});
 const strip=mat('#297e70');
 const barrier=new THREE.MeshStandardMaterial({map:paintedMap(512,80,(ctx,w,h)=>{
  ctx.fillStyle='#d2d6df';ctx.fillRect(0,0,w,h);
  for(let i=0;i<3;i++){
   ctx.fillStyle='#576372';ctx.fillRect(0,i*27+10,w,12);
   ctx.fillStyle='#939da9';ctx.fillRect(0,i*27+10,w,7);
   ctx.fillStyle='#454a55';ctx.fillRect(40,i*27+5,4,4);
  }
 }),metalness:.26,roughness:.53});
 const fence=new THREE.MeshBasicMaterial({map:paintedMap(512,128,(ctx,w,h)=>{
  ctx.strokeStyle='#455060';ctx.lineWidth=1.6;
  ctx.beginPath();
  for(let i=-h;i<w+h;i+=14){ctx.moveTo(i,0);ctx.lineTo(i+h,h);ctx.moveTo(i,h);ctx.lineTo(i+h,0);}
  ctx.stroke();ctx.fillStyle='#202a39';ctx.fillRect(0,0,w,4);
 }),transparent:true,depthWrite:false,opacity:.67});
 const ground=new THREE.Mesh(new THREE.PlaneGeometry(7000,7000),grass);const groundUV=ground.geometry.attributes.uv;
 for(let i=0;i<groundUV.count;i++)groundUV.setXY(i,groundUV.getX(i)*360,groundUV.getY(i)*360);
 ground.rotation.x=-Math.PI/2;ground.position.set((route.bounds.minX+route.bounds.maxX)/2,Math.min(...route.points.map(p=>p.y))-.05,(route.bounds.minZ+route.bounds.maxZ)/2);ground.receiveShadow=true;scene.add(ground);
 function box(w,h,d,x,y,z,yaw,material,grade=0){
  if(forest)y+=route.nearest(x,z).y;
  if(!batches.has(material))batches.set(material,[]);
  batches.get(material).push({w,h,d:d*Math.hypot(1,grade),x,y,z,yaw,pitch:-Math.atan(grade)});
 }
 // Continuous ribbons share mitered vertices, so even tight chicanes have no road gaps.
 function ribbon(inner,outer,height,material){const positions=[],indices=[],uv=[];
  const count=route.points.length,tiles=Math.round(route.length/(material===road?26:material===curb?4:12));
  // Split the final UV pair so the last few metres do not span the entire texture range.
  for(let j=0;j<=count;j++){
   const i=j%count;
   const v=(j===count?1:route.segments[i].start/route.length)*tiles;
   uv.push(0,v,material===road||material===curb?1:Math.abs(outer-inner)/12,v);
   const p=route.points[i],prev=route.segments[(i+route.points.length-1)%route.points.length],next=route.segments[i];let nx=prev.tz+next.tz,nz=-prev.tx-next.tx;const l=Math.hypot(nx,nz)||1;nx/=l;nz/=l;const factor=Math.min(2,1/Math.max(.5,nx*next.tz-nz*next.tx));positions.push(p.x+nx*inner*factor,p.y+height,p.z+nz*inner*factor,p.x+nx*outer*factor,p.y+height,p.z+nz*outer*factor);}
  for(let i=0;i<route.points.length;i++){const a=i*2,b=(i+1)*2;indices.push(a,b,a+1,b,b+1,a+1);}const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(indices);geo.computeVertexNormals();const mesh=new THREE.Mesh(geo,material);mesh.material.side=THREE.DoubleSide;mesh.receiveShadow=true;scene.add(mesh);}
 if(forest)ribbon(-130,130,-.06,grass);
 ribbon(forest?-7:-20,forest?7:20,-.01,gravel);ribbon(-info.halfWidth,info.halfWidth,.01,road);for(const side of [-1,1]){
  const edge=side*info.halfWidth;
  ribbon(edge-side*.14,edge,.018,white);
  ribbon(edge,edge+side*.8,.024,curb);
  if(!forest)ribbon(edge+side*.8,edge+side*1.45,.009,strip);
 }
 for(const s of route.segments){
  const yaw=Math.atan2(s.tx,s.tz),mx=(s.a.x+s.b.x)/2,mz=(s.a.z+s.b.z)/2;
  for(const side of [-1,1]){
   const distance=forest?9:26,x=mx+s.tz*distance*side,z=mz-s.tx*distance*side;
   if(route.nearest(x,z).distance>(forest?7.8:18)){box(.35,.85,s.len+.3,x,.425,z,yaw,barrier,s.grade);world.addStatic({x,z,hx:.175,hz:(s.len+.3)/2,yaw,kind:'赛道护栏',friction:.4});if(!forest&&(s.start<260||s.start>route.length-180)){
    box(.07,2.65,.07,s.a.x+s.tz*distance*side,1.325,s.a.z-s.tx*distance*side,0,dark);
    box(.03,1.8,s.len,x,1.74,z,yaw,fence);
   }}
  }
 }
 const toWorld=(side,ahead)=>({x:start.x+start.tz*side+start.tx*ahead,z:start.z-start.tx*side+start.tz*ahead});
 // The community polyline origin defines this mode's timing line, not FIA timing loops.
 for(let i=0;i<info.halfWidth*4;i++)for(let z=0;z<2;z++){const p=toWorld(-info.halfWidth+i*.5+.25,z*.5);box(.5,.018,.5,p.x,.04,p.z,start.yaw,(i+z)%2?white:dark,-start.grade);}
 for(let i=0;i<22;i++){
  const p=route.at(-10-i*8),side=i%2?2.5:-2.5;
  const x=p.x+p.tz*side,z=p.z-p.tx*side;
  box(2.6,.012,.12,x,.032,z,p.yaw,white,-p.grade);
  for(const sign of [-1,1])box(.1,.012,1.35,x+sign*p.tz*1.25-p.tx*.66,.032,z-sign*p.tx*1.25-p.tz*.66,p.yaw,white,-p.grade);
 }
 addPaddock({info,forest,box,toWorld,start,world,metal,dark,white,glass,seat});
 // Distance boards before high-curvature sections provide a braking reference.
 const board=(text)=>{const c=document.createElement('canvas');c.width=128;c.height=96;const ctx=c.getContext('2d');ctx.fillStyle='#f1f0e3';ctx.fillRect(0,0,128,96);ctx.fillStyle='#1e2b36';ctx.font='bold 49px sans-serif';ctx.textAlign='center';ctx.fillText(text,64,66);return new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),side:THREE.DoubleSide});};
 const boardMaterials=[board('150'),board('100'),board('50')];let lastBoard=-500;
 for(let i=1;i<route.segments.length;i++){const a=route.segments[i-1],b=route.segments[i],angle=Math.acos(Math.max(-1,Math.min(1,a.tx*b.tx+a.tz*b.tz)));if(angle>.19&&b.start-lastBoard>250){lastBoard=b.start;[150,100,50].forEach((d,k)=>{const p=route.at(b.start-d),x=p.x+p.tz*(info.halfWidth+3),z=p.z-p.tx*(info.halfWidth+3);box(1.5,1.2,.1,x,1.1,z,p.yaw,boardMaterials[k]);});}}
 for(const [material,items] of batches){const mesh=new THREE.InstancedMesh(BOX,material,items.length);items.forEach((p,i)=>{dummy.position.set(p.x,p.y,p.z);dummy.rotation.set(p.pitch,p.yaw,0,'YXZ');dummy.scale.set(p.w,p.h,p.d);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);});mesh.castShadow=material!==fence;mesh.receiveShadow=true;scene.add(mesh);}
 // Tree belt outside the runoff, sized and positioned in real metres.
 let seed=914;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};const trees=[];for(let i=0;i<(forest?3000:1000);i++){let x=route.bounds.minX-80+rnd()*(route.bounds.maxX-route.bounds.minX+160),z=route.bounds.minZ-80+rnd()*(route.bounds.maxZ-route.bounds.minZ+160);if(forest){const p=route.at(rnd()*route.length),side=(rnd()>.5?1:-1)*(14+rnd()*70);x=p.x+p.tz*side;z=p.z-p.tx*side;}const near=route.nearest(x,z);if(near.distance>(forest?12:45))trees.push({x,z,y:near.y,h:5+rnd()*10});}
 if(!forest)for(let i=0;i<180;i++){
  const p=route.at(rnd()*route.length),side=(rnd()<.5?-1:1)*(60+rnd()*55);
  for(let j=0;j<6;j++){
   const x=p.x+p.tz*side+rnd()*30-15,z=p.z-p.tx*side+rnd()*30-15;
   if(route.nearest(x,z).distance>51)trees.push({x,z,y:0,h:7+rnd()*13});
  }
 }
 if(forest)for(let i=0;i<route.segments.length;i+=2){
  const p=route.segments[i];
  for(const dir of [-1,1]){
   const offset=dir*(13+rnd()*18);
   const x=p.a.x+p.tz*offset,z=p.a.z-p.tx*offset;
   const ground=route.nearest(x,z);
   if(ground.distance>11.5)trees.push({x,z,y:ground.y,h:9+rnd()*10});
  }
 }
 const canopy=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),new THREE.MeshStandardMaterial({map:foliage(),alphaTest:.45,side:THREE.DoubleSide,roughness:1}),trees.length*6);
 const trunks=new THREE.InstancedMesh(new THREE.CylinderGeometry(.14,.22,1,6),mat('#665d4c'),trees.length);
 trees.forEach((p,i)=>{const tint=new THREE.Color().setHSL(.12+rnd()*.15,.17+rnd()*.24,.52+rnd()*.27);
 dummy.position.set(p.x,p.y+p.h*.3,p.z);dummy.rotation.set(0,0,0);dummy.scale.set(1,p.h*.6,1);dummy.updateMatrix();trunks.setMatrixAt(i,dummy.matrix);
 for(let j=0;j<6;j++){const angle=j*Math.PI/3,ring=Math.floor(j/3);dummy.position.set(p.x+Math.sin(angle)*.55,p.y+p.h*(.62+ring*.1),p.z+Math.cos(angle)*.55);dummy.rotation.set(.07*(j%2),angle,0);dummy.scale.set(p.h*(.6-ring*.07),p.h*(.65-ring*.08),1);dummy.updateMatrix();canopy.setMatrixAt(i*6+j,dummy.matrix);canopy.setColorAt(i*6+j,tint);}});canopy.castShadow=trunks.castShadow=true;scene.add(canopy,trunks);
 return {scene,sun,world,route,info,spawn:route.at(-35),atmosphere,follow(x,z){atmosphere.follow(x,route.nearest(x,z).y,z);},addParked(){}};
}
