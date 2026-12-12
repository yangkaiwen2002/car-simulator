import * as THREE from '../vendor/three.module.min.js';

// Shared by the showroom, circuits and city. Never hold up driving on a texture request.
const maps = new Map();
const waiting=new Set();
let changed=false;
function loaded(file){
  waiting.delete(file);
  changed=true;
}
export function sceneryChanged(){
  if(!changed||waiting.size)return false;
  changed=false;
  return true;
}
export function landscapeMap(file,wrap=false) {
  // Track data, lighting presets and camera calculations can run without a DOM.
  if(typeof document==='undefined')return new THREE.Texture();
  if(!maps.has(file)) {
    const url = new URL('../textures/'+file,import.meta.url);
    waiting.add(file);
    const map = new THREE.TextureLoader().load(url.href,()=>loaded(file),undefined,()=>{
      waiting.delete(file);
      console.warn('环境贴图未加载，使用基础材质',file);
    });
    map.colorSpace=THREE.SRGBColorSpace;
    if(wrap)map.wrapS=map.wrapT=THREE.RepeatWrapping;
    map.anisotropy=wrap?8:2;
    maps.set(file,map);
  }
  return maps.get(file);
}

// Cross the two sides of each tree round the trunk. Curved normals avoid dark
// vertical seams where the flat cards meet. One draw per species per world.
function crownGeometry(species) {
  const geometry=new THREE.PlaneGeometry(1,1,4,3);
  const {normal,uv}=geometry.attributes;
  for(let i=0;i<uv.count;i++) {
    const u=uv.getX(i),v=uv.getY(i);
    const n=new THREE.Vector3((u-.5)*1.1,.5+v*.55,.38).normalize();
    normal.setXYZ(i,n.x,n.y,n.z);
    uv.setXY(i,(species+.003+.994*u)/2,.003+.994*v);
  }
  return geometry;
}

export function plantTrees(group,trees,rnd,spruceFraction) {
  const atlas=landscapeMap('treeline.png');
  const dummy=new THREE.Object3D(),tint=new THREE.Color();
  const batches=[[],[]];
  for(const p of trees)batches[rnd()<spruceFraction?1:0].push(p);
  const material=new THREE.MeshLambertMaterial({map:atlas,alphaTest:.36,side:THREE.DoubleSide});
  // A leaf's translucent underside still sees the skylight.
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      normal *= faceDirection;
    `);
  };
  batches.forEach((batch,species)=>{
    if(!batch.length)return;
    const mesh=new THREE.InstancedMesh(crownGeometry(species),material,batch.length*2);
    for(let i=0;i<batch.length;i++){
      const {x,y,z,h}=batch[i];
      const yaw=rnd()*Math.PI, width=h*(.78+rnd()*.32);
      const luma=.81+rnd()*.45;
      tint.setRGB(luma*(.85+rnd()*.31),luma,luma*(.82+rnd()*.28));
      dummy.position.set(x,y+h*.49,z);
      for(let j=0;j<2;j++) {
        dummy.rotation.set(0,yaw+Math.PI*.5*j,0);
        dummy.scale.set(width*(1-j*.09),h,1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i*2+j,dummy.matrix);
        mesh.setColorAt(i*2+j,tint);
      }
    }
    mesh.castShadow=true;
    mesh.receiveShadow=true;
    group.add(mesh);
  });
}
