import * as THREE from '../vendor/three.module.min.js';
import {landscapeMap} from './landscape.js';

export function paintedMap(w,h,draw) {
  const canvas=document.createElement('canvas');
  canvas.width=w;
  canvas.height=h;
  draw(canvas.getContext('2d'),w,h);
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

const surfaces=new Map();
export function surface(kind) {
  if(surfaces.has(kind))return surfaces.get(kind);
  const colors={track:[73,76,82],street:[67,71,78],gravel:[173,156,125],grass:[87,116,62]};
  const texture=paintedMap(512,512,(ctx,w,h)=>{
    let seed=914;
    function rand(){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      return seed/4294967296;
    }
    const data=ctx.createImageData(w,h);
    const palette=colors[kind];
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const u=x/w,v=y/h;
      const grain=(rand()+rand()-1)*(kind==='gravel'?79:kind==='grass'?52:15);
      const patches=4*Math.sin(19*u+Math.sin(v*12.57))+3*Math.cos(25.13*v+Math.sin(u*6.28));
      const stripes=kind==='grass'?3*Math.cos(25.13*u)+6*Math.sin(6.283*v+Math.sin(6.283*u)):0;
      const i=4*(x+y*w);
      for(let c=0;c<3;c++)data.data[i+c]=palette[c]+grain+patches+stripes;
      data.data[i+3]=255;
    }
    ctx.putImageData(data,0,0);
    if(kind==='grass'){
      for(let i=0;i<26000;i++){
        const x=rand()*w,y=rand()*h;
        ctx.fillStyle=rand()>.46?'#a9ae5e55':'#20371952';
        ctx.fillRect(x,y,1,1+rand()*4);
      }
    }
    if(kind!=='track')return;
    // Parallel rubber deposits along the line, fine aggregate and two paving seams.
    for(let i=0;i<3200;i++){
      const lane=i%2===0?.43:.57;
      const x=(lane+(rand()+rand()-1)*.14)*w;
      ctx.fillStyle='rgba(13,15,21,'+rand()*.106+')';
      const y=rand()*h,len=rand()*230;
      ctx.fillRect(x,y,1,len);
      ctx.fillRect(x,y-h,1,len);
    }
    for(const x of [w*.26,w*.74]){
      ctx.fillStyle='#080f193e';ctx.fillRect(x,0,1.5,h);
      ctx.fillStyle='#ffffff12';ctx.fillRect(x+1.5,0,1,h);
    }
  });
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  surfaces.set(kind,texture);
  return texture;
}

// Keep the lane-wide wear map aligned with the circuit. A second layer at
// metre scale provides aggregate relief, even when the two lanes differ in width.
export function roadMaterial(kind,width=8.33) {
  const base=surface(kind), track=kind==='track';
  if(!track)base.repeat.set(72,72);
  base.anisotropy=8;
  const aggregate=landscapeMap('bitumen.jpg',true);
  const material=new THREE.MeshStandardMaterial({map:base,roughness:.76});
  const ready={value:!!aggregate.image};
  material.onBeforeRender=()=>{ready.value=!!aggregate.image;};
  material.onBeforeCompile=shader=>{
    shader.uniforms.aggregate={value:aggregate};
    shader.uniforms.grainLoaded=ready;
    shader.uniforms.tiling={value:new THREE.Vector2(width/4,track?6:2)};
    shader.fragmentShader=`uniform sampler2D aggregate;
      uniform vec2 tiling;
      uniform bool grainLoaded;
    `+shader.fragmentShader
      .replace('#include <map_fragment>',`
        #include <map_fragment>
        vec2 pavementUV=vMapUv*tiling;
        vec3 stones=texture2D(aggregate,pavementUV).rgb;
        float grain=grainLoaded?clamp(stones.g*10.0,.31,2.7):1.;
        float rubber=1.-smoothstep(.037,.082,diffuseColor.g);
        diffuseColor.rgb*=mix(1.,grain,.60);
      `)
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor+.09*(grain-1.)-.16*rubber,.47,.9);
      `)
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec2 slope=vec2(dFdx(grain),dFdy(grain));
        vec3 stoneNormal=vec3(slope,0.);
        normal=normalize(normal-.082*(stoneNormal-normal*dot(normal,stoneNormal)));
      `);
  };
  return material;
}

// Share the contact falloff across cars and keep it on low quality without shadow maps.
let shadowMap;
export function addContactShadow(root,collider,wheels) {
  shadowMap??=paintedMap(128,256,(ctx,w,h)=>{
    const pixels=ctx.createImageData(w,h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const d=Math.pow(Math.pow(x/w*2-1,4)+Math.pow(y/h*2-1,4),.25);
      pixels.data[(y*w+x)*4+3]=210*(1-THREE.MathUtils.smoothstep(d,.32,1));
    }
    ctx.putImageData(pixels,0,0);
  });
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(collider.hx*3.1,collider.hz*2.65),
    new THREE.MeshBasicMaterial({map:shadowMap,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));
  shadow.position.set(collider.cx,.035,collider.cz);
  shadow.rotation.x=-Math.PI/2;
  root.add(shadow);
  // Separate small patches keep the wheels of wide open-wheel cars on the road.
  const patch=new THREE.InstancedMesh(new THREE.PlaneGeometry(.66,.83),shadow.material,wheels.length);
  const dummy=new THREE.Object3D();
  dummy.rotation.x=-Math.PI/2;
  wheels.forEach((wheel,i)=>{
    wheel.pivot.getWorldPosition(dummy.position);
    root.worldToLocal(dummy.position);
    dummy.position.y=.04;
    dummy.updateMatrix();patch.setMatrixAt(i,dummy.matrix);
  });
  root.add(patch);
}
