import * as THREE from '../vendor/three.module.min.js';

// One palette drives the sky, direct light, bounce light and distance haze.
export const PERIODS = {
  day: {
    label:'晴昼', zenith:'#175195', horizon:'#c8e8fc', cloud:'#fffef9', ridge:'#254f59',
    sun:'#fff1dc', sky:'#d6edff', ground:'#948675', power:3.45, bounce:1.45, env:.41, elevation:.76,
  },
  sunset: {
    label:'落日', zenith:'#364a89', horizon:'#ffbd8b', cloud:'#ffe6c6', ridge:'#443856',
    sun:'#ffbd7a', sky:'#ffdccc', ground:'#9d7978', power:4.1, bounce:1.56, env:.5, elevation:.19,
  },
  dusk: {
    label:'蓝调', zenith:'#091138', horizon:'#ca8eb3', cloud:'#9da0da', ridge:'#151d43',
    sun:'#a9c6ff', sky:'#9bbffd', ground:'#726294', power:1.58, bounce:1.3, env:.32, elevation:.32,
  },
};
export function validPeriod(id) {
  return Object.hasOwn(PERIODS,id) ? id : 'sunset';
}

// Filtered repeating noise lets all five courses share a single small texture.
let noiseMap;
function noiseTexture() {
  if (noiseMap) return noiseMap;
  let seed=793;
  const bytes=new Uint8Array(256*256);
  for(let i=0;i<bytes.length;i++) {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    bytes[i]=seed>>>24;
  }
  noiseMap=new THREE.DataTexture(bytes,256,256,THREE.RedFormat);
  noiseMap.wrapS=noiseMap.wrapT=THREE.RepeatWrapping;
  noiseMap.magFilter=THREE.LinearFilter;
  noiseMap.minFilter=THREE.LinearMipMapLinearFilter;
  noiseMap.generateMipmaps=true;
  noiseMap.needsUpdate=true;
  return noiseMap;
}

const vertexShader=`
  varying vec3 ray;
  void main(){
    ray=position;
    // A direction only. Translation, including track elevation, is ignored.
    vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
    gl_Position=clip.xyww;
  }`;

const fragmentShader=`
  varying vec3 ray;
  uniform sampler2D grain;
  uniform vec3 zenith,horizon,cloud,ridge,sunDir;
  uniform float relief,twilight;
  float noiseAt(vec2 p){return texture2D(grain,p/256.).r;}
  float fbm(vec2 p){
    return noiseAt(p)*.49 + noiseAt(p*2.01)*.26 + noiseAt(p*4.05)*.15 + noiseAt(p*8.3)*.10;
  }
  void main(){
    vec3 d=normalize(ray);
    float y=max(d.y,0.);
    float distanceToSun=length(d-sunDir);
    float halo=exp(-4.*distanceToSun);
    vec3 sky=mix(zenith,horizon,exp(-4.6*y));
    vec2 plane=d.xz/max(.055,y+.04);
    vec2 cloudUV=plane*vec2(1.35,2.6)+17.;
    float n=.82*fbm(cloudUV)+.18*fbm(cloudUV*7.);
    n+=.06*(noiseAt(plane*80.)-.5);
    float cover=smoothstep(.45,.65,n)*smoothstep(.015,.24,y);
    sky=mix(sky,mix(cloud*.45,cloud,smoothstep(.44,.64,n+halo*.3)),cover*.84);
    vec3 glow=mix(vec3(1.6,.75,.28),vec3(.35,.45,.9),twilight);
    sky+=glow*halo*(.78-cover*.4);
    sky+=vec3(1.,.86,.73)*(exp(-30.*distanceToSun)*1.5+2.*(1.-smoothstep(.021,.023,distanceToSun)));
    if(d.y < .31 && d.y > -.40){
      // Sample closed circles in noise space, so the horizon has no longitude seam.
      vec2 a=normalize(d.xz);
      for(int i=0;i<3;i++){
        float k=float(i);
        vec2 uv=a*(3.+k*3.3)+k*33.;
        float h=(.037+.21*fbm(uv)-k*.049+.006*noiseAt(uv*33.))*relief;
        float face=fbm(uv*5.+vec2(d.y*63.,d.y*33.));
        float sunlit=smoothstep(.45,.7,face)*smoothstep(.0,.09,d.y)*.24;
        vec3 hill=mix(ridge,horizon,.04+.205*(2.-k)+.12*face+sunlit);
        hill+=glow*halo*(.48-.18*k);
        hill=mix(hill,horizon,.21*(1.-smoothstep(-.012,.048,d.y)));
        sky=mix(sky,hill,1.-smoothstep(h-.001,h+.001,d.y));
      }
    }
    gl_FragColor=vec4(sky,1.);
    #include <colorspace_fragment>
  }`;

export function addAtmosphere(scene,sun,hemi,{heading=0,relief=1,studio=false}={}) {
  const uniforms={
    grain:{value:noiseTexture()}, sunDir:{value:new THREE.Vector3()}, relief:{value:relief},
    twilight:{value:0},
  };
  for(const key of ['zenith','horizon','cloud','ridge'])uniforms[key]={value:new THREE.Color()};
  const sky=new THREE.Mesh(new THREE.BoxGeometry(2,2,2),new THREE.ShaderMaterial({
    uniforms,vertexShader,fragmentShader,side:THREE.BackSide,depthWrite:false,toneMapped:false,
  }));
  sky.frustumCulled=false;
  sky.renderOrder=100;
  scene.add(sky);
  const offset=new THREE.Vector3();
  function follow(x,y,z) {
    sun.target.position.set(x,y,z);
    sun.position.copy(sun.target.position).add(offset);
  }
  function apply(period) {
    const preset=PERIODS[validPeriod(period)];
    for(const key of ['zenith','horizon','cloud','ridge'])uniforms[key].value.set(preset[key]);
    uniforms.twilight.value=period==='dusk'?1:0;
    const elevation=studio&&period==='sunset'?.092:preset.elevation;
    const angle=heading-(studio?.15:.43), cos=Math.cos(elevation);
    uniforms.sunDir.value.set(Math.sin(angle)*cos,Math.sin(elevation),Math.cos(angle)*cos);
    offset.copy(uniforms.sunDir.value).multiplyScalar(studio?12:145);
    sun.color.set(preset.sun);
    sun.intensity=preset.power;
    hemi.color.set(preset.sky);
    hemi.groundColor.set(preset.ground);
    hemi.intensity=preset.bounce;
    scene.fog?.color.set(preset.horizon).lerp(uniforms.ridge.value,.23);
    scene.environmentIntensity=preset.env+(studio?.22:0);
    const {x,y,z}=sun.target.position;
    follow(x,y,z);
  }
  return {apply,follow,sun};
}

// Capture once on scene/lighting changes, never on the animation loop.
// Each cached world owns a single probe. Its previous render target is released.
export function updateReflections(renderer,scene,position,hidden,quality,studioMap) {
  const old=scene.reflectionTarget;
  scene.environment=studioMap;
  scene.reflectionTarget=null;
  old?.dispose();
  if(quality==='low')return;
  const visible=hidden.filter(o=>o?.visible);
  const generator=new THREE.PMREMGenerator(renderer);
  const shadows=renderer.shadowMap.enabled;
  try {
    visible.forEach(o=>o.visible=false);
    renderer.shadowMap.enabled=false;
    scene.reflectionTarget=generator.fromScene(scene,0,.1,500,{position,size:quality==='high'?256:128});
    scene.environment=scene.reflectionTarget.texture;
  } finally {
    visible.forEach(o=>o.visible=true);
    renderer.shadowMap.enabled=shadows;
    generator.dispose();
  }
}
