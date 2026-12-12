import * as THREE from '../vendor/three.module.min.js';

// Mirror the view and its off-centre composition across the horizontal floor.
// Two flips (world Y and camera Y) preserve winding for ordinary mesh culling.
export function reflectCamera(source,mirror,height) {
  source.updateMatrixWorld();
  mirror.matrix.copy(source.matrixWorld);
  const m=mirror.matrix.elements;
  for(const i of [1,9,4,6])m[i]*=-1;
  m[13]=2*height-m[13];
  mirror.matrix.decompose(mirror.position,mirror.quaternion,mirror.scale);
  mirror.near=source.near;
  mirror.far=source.far;
  mirror.projectionMatrix.copy(source.projectionMatrix);
  mirror.projectionMatrix.elements[9]*=-1;
  mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
  mirror.updateMatrixWorld();
}

export function polishedFloor(scene,floor) {
  const camera=new THREE.PerspectiveCamera();
  const reflection={value:null},polish={value:0};
  let target;
  floor.material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{reflection,polish});
    shader.vertexShader='varying vec4 vFloorClip;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vFloorClip=gl_Position;
    `);
    shader.fragmentShader='varying vec4 vFloorClip; uniform sampler2D reflection; uniform float polish;\n'+
      shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec2 reflectedUV=vFloorClip.xy/vFloorClip.w*vec2(.5,-.5)+.5;
        vec3 bounce=texture2D(reflection,reflectedUV,1.25).rgb;
        float grazing=pow(1.-saturate(dot(normal,normalize(vViewPosition))),4.);
        outgoingLight=mix(outgoingLight,min(bounce,vec3(2.4)),polish*(.18+.29*grazing));
        #include <opaque_fragment>
      `);
  };
  function release(){
    target?.dispose();target=null;reflection.value=null;polish.value=0;
  }
  function capture(renderer,view,quality){
    if(quality==='low'||view.position.y<=floor.position.y){release();return;}
    const {width,height}=renderer.domElement;
    const scale=Math.min(.65,(quality==='high'?1280:768)/Math.max(width,height));
    if(!target)target=new THREE.WebGLRenderTarget(1,1,{
      generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter,
    });
    target.setSize(Math.max(1,Math.round(width*scale)),Math.max(1,Math.round(height*scale)));
    const last=renderer.getRenderTarget(),shadows=renderer.shadowMap.autoUpdate;
    reflectCamera(view,camera,floor.position.y);
    try{
      floor.visible=false;
      renderer.shadowMap.autoUpdate=false;
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
      reflection.value=target.texture;
      polish.value=1;
    }finally{
      renderer.setRenderTarget(last);
      renderer.shadowMap.autoUpdate=shadows;
      floor.visible=true;
    }
  }
  return {capture,release};
}
