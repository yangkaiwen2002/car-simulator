import * as THREE from '../vendor/three.module.min.js';

import {landscapeMap} from './landscape.js';

// One palette drives the sky, direct light, bounce light and distance haze.
export const PERIODS = {
  day: {
    label:'晴昼', zenith:'#175195', horizon:'#c8e8fc', cloud:'#fffef9', ridge:'#254f59',
    sun:'#fff1dc', sky:'#d6edff', ground:'#948675', power:3.35, bounce:1.38, env:.48, elevation:.76,
  },
  sunset: {
    label:'落日', zenith:'#364a89', horizon:'#ffbd8b', cloud:'#ffe6c6', ridge:'#443856',
    sun:'#ffc082', sky:'#cad9ff', ground:'#ab8378', power:4.45, bounce:1.66, env:.64, elevation:.218,
  },
  dusk: {
    label:'蓝调', zenith:'#091138', horizon:'#ca8eb3', cloud:'#9da0da', ridge:'#151d43',
    sun:'#a9c6ff', sky:'#9bbffd', ground:'#726294', power:1.35, bounce:1.32, env:.48, elevation:.32,
  },
};
export function validPeriod(id) {
  return Object.hasOwn(PERIODS,id) ? id : 'sunset';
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
  uniform sampler2D cloudMap,rangeMap;
  uniform vec3 zenith,horizon,cloud,ridge,sunDir;
  uniform float relief,twilight,golden,heading;
  uniform bool cloudsReady,rangesReady;
  void main(){
    vec3 d=normalize(ray);
    float y=max(d.y,0.);
    float sunDistance=length(d-sunDir);
    float halo=exp(-4.6*sunDistance);
    float day=1.-twilight-golden;
    vec3 sky=mix(zenith,horizon,exp(-4.8*y));
    // Fold longitude at the edges of the panoramas, keeping both poles continuous.
    float theta=atan(d.x,d.z+.000001)-heading;
    float u=acos(clamp(cos(theta+.52*3.14159),-1.,1.))*.31831;
    vec3 cloudSample=texture2D(cloudMap,vec2(u,y*1.25)).rgb;
    float cover=smoothstep(.035,.73,cloudSample.r)*smoothstep(.025,.18,y);
    if(cloudsReady){
      vec3 glowEdge=mix(cloud*.18,cloud*1.44,smoothstep(.08,.8,cloudSample.r));
      vec3 colour=mix(sky*.79,glowEdge,clamp(cover*1.55,0.,1.));
      colour=mix(colour,cloudSample*1.32,day*.88);
      sky=mix(sky,colour,(1.-smoothstep(.62,.82,y))*smoothstep(.0,.07,y));
    }
    vec3 glow=mix(vec3(1.,.83,.64),vec3(1.,.42,.14),golden);
    sky+=glow*halo*(1.22-cover*.53)*(1.-twilight);
    sky+=mix(vec3(1.,.86,.67),vec3(.55,.72,1.),twilight)*(
      exp(-35.*sunDistance)*2.4+12.*(1.-smoothstep(.012,.014,sunDistance)))*(1.-twilight*.94);
    float v=.145+d.y/(.40*relief);
    float longitude=acos(clamp(cos(2.*theta+1.42+.16*sin(theta*5.)),-1.,1.))*.31831;
    // Below the panorama, fade into the valley instead of stretching its last texel.
    vec3 land=texture2D(rangeMap,vec2(longitude,abs(v))).rgb;
    if(rangesReady && v<.67){
      // Key just the clear blue sky above the peaks. Snow and shaded slopes keep their colour.
      float blue=smoothstep(.68,.90,land.b)*smoothstep(.21,.39,land.b-land.r);
      float mask=(1.-blue*smoothstep(.41,.52,v))*(1.-smoothstep(.615,.66,v));
      float albedo=dot(land,vec3(.25,.57,.18));
      vec3 rocks=mix(land*.72,vec3(1.07,.64,.47)*albedo,golden);
      rocks=mix(rocks,land*vec3(.42,.42,.67),twilight);
      vec3 haze=mix(ridge,horizon,.17+.18*smoothstep(.05,.55,v));
      rocks=mix(rocks,haze,.29+.26*smoothstep(.27,.57,v));
      rocks+=glow*halo*(.08+.44*golden);
      rocks=mix(haze*.62+glow*halo*.17,rocks,smoothstep(-.14,.08,v));
      sky=mix(sky,rocks,mask);
    }else if(!rangesReady){
      float h=relief*(.075+.018*sin(12.*theta)+.026*sin(7.*theta));
      sky=mix(sky,mix(ridge,horizon,.28),1.-smoothstep(h-.001,h+.001,d.y));
    }
    gl_FragColor=vec4(sky,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function addAtmosphere(scene,sun,hemi,{heading=0,relief=1,studio=false}={}) {
  const uniforms={
    cloudMap:{value:landscapeMap('cirrus.jpg')},rangeMap:{value:landscapeMap('foothills.jpg')},
    cloudsReady:{value:false},rangesReady:{value:false},heading:{value:heading},golden:{value:0},
    sunDir:{value:new THREE.Vector3()}, relief:{value:relief},
    twilight:{value:0},
  };
  for(const key of ['zenith','horizon','cloud','ridge'])uniforms[key]={value:new THREE.Color()};
  const sky=new THREE.Mesh(new THREE.BoxGeometry(2,2,2),new THREE.ShaderMaterial({
    uniforms,vertexShader,fragmentShader,side:THREE.BackSide,depthWrite:false,
  }));
  sky.onBeforeRender=()=>{
    uniforms.cloudsReady.value=!!uniforms.cloudMap.value.image;
    uniforms.rangesReady.value=!!uniforms.rangeMap.value.image;
  };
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
    uniforms.golden.value=period==='sunset'?1:0;
    const elevation=studio&&period==='sunset'?.117:preset.elevation;
    const angle=heading-(studio?.22:.43), cos=Math.cos(elevation);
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
  return {apply,follow,sun,direction:uniforms.sunDir.value};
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
