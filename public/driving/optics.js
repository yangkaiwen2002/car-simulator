import * as THREE from '../vendor/three.module.min.js';

// The canvas presents sRGB. Scene lighting and highlight diffusion stay linear
// up to the final pass. Bound allocations independently of monitor pixel density.
export function opticalBudget(width,height,quality,canMultisample) {
  const high=quality==='high';
  const scale=Math.min(1,Math.sqrt((high?4_200_000:2_300_000)/(width*height)));
  const w=Math.max(1,Math.floor(width*scale)),h=Math.max(1,Math.floor(height*scale));
  return {w,h,samples:high&&canMultisample&&w*h<=2_400_000?4:0};
}

const vertexShader=`
  varying vec2 vUv;
  void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }
`;
const reduceShader=`
  varying vec2 vUv;
  uniform sampler2D source;
  uniform vec2 pixel;
  uniform bool extractLight;
  void main(){
    // Overlapping samples avoid bright single-pixel glints flickering between levels.
    vec2 d=pixel*.86;
    vec3 light=texture2D(source,vUv).rgb*.25;
    light+=.1875*(texture2D(source,vUv+d).rgb+texture2D(source,vUv-d).rgb+
      texture2D(source,vUv+vec2(d.x,-d.y)).rgb+texture2D(source,vUv+vec2(-d.x,d.y)).rgb);
    if(extractLight){
      float peak=max(light.r,max(light.g,light.b));
      light=min(light,vec3(9.))*smoothstep(.75,1.9,peak);
    }
    gl_FragColor=vec4(light,1.);
  }
`;
const finishShader=`
  varying vec2 vUv;
  uniform sampler2D frame,depthMap,nearBloom,farBloom;
  uniform vec2 pixel,clipRange,focus;
  uniform float shutter,exposure,warmth,aspect;
  uniform bool smoothEdges;
  float distanceAt(vec2 uv){
    float z=texture2D(depthMap,uv).r;
    return clipRange.x*clipRange.y/(clipRange.x+(1.-z)*(clipRange.y-clipRange.x));
  }
  vec3 antialias(vec3 center){
    vec2 dx=vec2(pixel.x,0.),dy=vec2(0.,pixel.y);
    float l=luminance(texture2D(frame,vUv-dx).rgb);
    float r=luminance(texture2D(frame,vUv+dx).rgb);
    float t=luminance(texture2D(frame,vUv+dy).rgb);
    float b=luminance(texture2D(frame,vUv-dy).rgb);
    float lo=min(min(l,r),min(t,b)),hi=max(max(l,r),max(t,b));
    if(hi-lo<max(.032,hi*.125))return center;
    vec2 tangent=vec2(t-b,r-l);
    vec2 shift=.68*pixel*tangent/(length(tangent)+.0001);
    vec3 along=.5*(texture2D(frame,vUv-shift).rgb+texture2D(frame,vUv+shift).rgb);
    return mix(center,along,.58);
  }
  float occlusionPair(vec2 delta,float depth,float radius){
    // Opposing taps cancel the slope of the road and reject background silhouettes.
    vec2 slope=(depth-vec2(distanceAt(vUv-delta),distanceAt(vUv+delta)))/radius;
    vec2 weight=1.-smoothstep(vec2(.32),vec2(1.),abs(slope));
    return max(0.,dot(clamp(slope,-.35,.35),weight)-.034);
  }
  float ambientContact(float z){
    if(z>65.)return 1.;
    float radius=clamp(.11*z,.11,1.1);
    vec2 d=vec2(1./aspect,1.)*radius*.16/z;
    float ao=occlusionPair(d*vec2(.4,0.),z,radius)+occlusionPair(d*vec2(0.,.4),z,radius)
       +occlusionPair(d*vec2(.76,.76),z,radius)+occlusionPair(d*vec2(.76,-.76),z,radius);
    return 1.-min(.27,ao*.32)*(1.-smoothstep(28.,65.,z));
  }
  vec3 diffuseLight(sampler2D tex,vec2 stepSize){
    vec2 a=stepSize*vec2(.85,.36),b=stepSize*vec2(-.36,.85);
    return .25*(texture2D(tex,vUv+a).rgb+texture2D(tex,vUv-a).rgb+
      texture2D(tex,vUv+b).rgb+texture2D(tex,vUv-b).rgb);
  }
  void main(){
    vec3 c=texture2D(frame,vUv).rgb;
    if(smoothEdges)c=antialias(c);
    float z=distanceAt(vUv);
    #ifdef DETAIL
      c*=ambientContact(z);
    #endif
    // Short, depth-limited exposure at the edge of the frame. Keep the cockpit,
    // player car, horizon, vanishing point and all DOM instruments sharp.
    vec2 ray=vUv-focus;
    float edge=smoothstep(.25,.55,length(ray*vec2(aspect,.82)));
    float amount=shutter*edge*smoothstep(1.8,4.,z)*(1.-smoothstep(12.,48.,z));
    if(amount>.001){
      vec2 stepUV=ray*amount*.006;
      vec3 blur=texture2D(frame,vUv-stepUV).rgb+texture2D(frame,vUv+stepUV).rgb;
      blur+=texture2D(frame,vUv-2.*stepUV).rgb+texture2D(frame,vUv+2.*stepUV).rgb;
      c=mix(c,blur*.25,.66*amount);
    }
    vec3 radiance=.077*diffuseLight(nearBloom,pixel*4.)+.113*diffuseLight(farBloom,pixel*16.);
    vec2 corner=vUv-.5;
    c*=1.-.32*dot(corner,corner);
    c+=radiance;
    c*=exposure;
    // Cool shaded metal and preserve neutral whites. The final conversion is done once.
    c+=vec3(.0020,.0031,.0052);
    c*=mix(vec3(.965,1.,1.065),vec3(1.035,1.,.965),smoothstep(.04,.68,luminance(c))*warmth);
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    gl_FragColor.rgb+=(dither-.5)/255.;
  }
`;

function screenMaterial(fragmentShader,values,toneMapped){
  const uniforms=Object.fromEntries(Object.entries(values).map(([k,value])=>[k,{value}]));
  return new THREE.ShaderMaterial({uniforms,vertexShader,fragmentShader,toneMapped,depthTest:false,depthWrite:false});
}

export function createOptics(renderer){
  const gl=renderer.getContext();
  const hdr=renderer.extensions.has('EXT_color_buffer_float');
  const supports4x=format=>gl.getInternalformatParameter(gl.RENDERBUFFER,format,gl.SAMPLES)?.includes(4);
  const msaa=hdr&&supports4x(gl.RGBA16F)&&supports4x(gl.DEPTH_COMPONENT24);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const reduce=screenMaterial(reduceShader,{source:null,pixel:new THREE.Vector2(),extractLight:true},false);
  const finish=screenMaterial(finishShader,{
    frame:null,depthMap:null,nearBloom:null,farBloom:null,pixel:new THREE.Vector2(),
    clipRange:new THREE.Vector2(),focus:new THREE.Vector2(.5,.5),shutter:0,
    exposure:1,warmth:1,aspect:1,smoothEdges:false,
  },true);
  const triangle=new THREE.Mesh(geometry,reduce),camera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  triangle.frustumCulled=false;
  const levels=[],uniforms=finish.uniforms;
  let frame,detail=false,disabled=false;
  function release(){
    frame?.dispose();frame=null;
    for(const level of levels)level.dispose();
    levels.length=0;
    for(const key of ['frame','depthMap','nearBloom','farBloom'])uniforms[key].value=null;
    reduce.uniforms.source.value=null;
  }
  function resize(quality){
    if(!hdr||quality==='low'||disabled){release();return;}
    const {width,height}=renderer.domElement;
    const {w,h,samples}=opticalBudget(width,height,quality,msaa);
    if(detail!==(quality==='high')){
      detail=quality==='high';finish.defines=detail?{DETAIL:1}:{};finish.needsUpdate=true;
    }
    if(frame&&frame.width===w&&frame.height===h&&frame.samples===samples)return;
    release();
    frame=new THREE.WebGLRenderTarget(w,h,{
      type:THREE.HalfFloatType,depthTexture:new THREE.DepthTexture(w,h,THREE.UnsignedIntType),samples,
    });
    for(let i=1;i<=4;i++)levels.push(new THREE.WebGLRenderTarget(Math.max(1,w>>i),Math.max(1,h>>i),{
      type:THREE.HalfFloatType,depthBuffer:false,
    }));
    uniforms.frame.value=frame.texture;uniforms.depthMap.value=frame.depthTexture;
    uniforms.nearBloom.value=levels[1].texture;uniforms.farBloom.value=levels[3].texture;
    uniforms.pixel.value.set(1/w,1/h);uniforms.smoothEdges.value=!samples;
    // Drivers may advertise float storage without a complete depth/MSAA pairing.
    try{
      renderer.setRenderTarget(frame);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)disabled=true;
    }catch{disabled=true;}
    finally{renderer.setRenderTarget(null);}
    if(disabled)release();
  }
  function render(scene,view,period,speed){
    if(!frame){renderer.render(scene,view);return;}
    renderer.setRenderTarget(frame);
    renderer.render(scene,view);
    triangle.material=reduce;
    let input=frame;
    for(const output of levels){
      reduce.uniforms.source.value=input.texture;
      reduce.uniforms.pixel.value.set(1/input.width,1/input.height);
      reduce.uniforms.extractLight.value=input===frame;
      renderer.setRenderTarget(output);
      renderer.render(triangle,camera);
      input=output;
    }
    triangle.material=finish;
    uniforms.clipRange.value.set(view.near,view.far);
    uniforms.aspect.value=view.aspect;
    uniforms.shutter.value=THREE.MathUtils.smoothstep(Math.abs(speed),26,80);
    uniforms.exposure.value=period==='dusk'?1.13:period==='day'?.94:1.01;
    uniforms.warmth.value=period==='dusk'?.17:period==='day'?.65:1;
    renderer.setRenderTarget(null);
    renderer.render(triangle,camera);
  }
  return {resize,render,dispose(){release();geometry.dispose();reduce.dispose();finish.dispose();}};
}
