import * as THREE from '../vendor/three.module.min.js';

// The small portrait display sits below the personal timer. In landscape
// reserve the sides for the standings and timing panels.
export function mirrorRect(w,h){
  const narrow=w<=600||h<=540;
  const margin=narrow?205:w<=960||h<=680?225:292;
  const room=w-2*margin;
  if(room<168){
    if(h<520)return null;
    const width=Math.min(Math.floor(w*.54),190);
    return {x:w-6-width,y:168,width,height:Math.round(width/4.5)};
  }
  const width=Math.min(456,room,Math.round(w*.32));
  return {x:Math.floor((w-width)/2),y:narrow?47:64,width,height:Math.round(width/4.5)};
}

export function createRearView(renderer,frame){
  const lens=new THREE.PerspectiveCamera(24,4.5,.12,350);
  const display=new THREE.OrthographicCamera(-1,1,1,-1,0,2);
  const focus=new THREE.Vector3(),viewport=new THREE.Vector4();
  const target=new THREE.WebGLRenderTarget(720,160);
  const image=new THREE.Mesh(new THREE.PlaneGeometry(2,2),
    new THREE.MeshBasicMaterial({map:target.texture,depthTest:false,depthWrite:false}));
  // The camera points backward. Flip the displayed texture so a car on
  // the driver's left remains on the left as it passes.
  target.texture.repeat.x=-1;
  target.texture.offset.x=1;
  image.position.z=-1;
  let rect,last=-Infinity;

  function resize(w,h){
    rect=mirrorRect(w,h);
    if(rect){
      const {x,y,width,height}=rect;
      Object.assign(frame.style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px'});
    }
    hide();
  }
  function hide(){
    if(!frame.hidden)frame.hidden=true;
    last=-Infinity;
  }
  function render(scene,state,vehicle,line,now,quality){
    if(!rect){hide();return;}
    // Keep the extra camera inexpensive. Reuse the main pass's shadows and
    // show the most recent image between captures without a CPU readback.
    if(now-last>=1000/(quality==='high'?30:quality==='low'?12:20)){
      const sin=Math.sin(state.yaw),cos=Math.cos(state.yaw),pitch=state.roadPitch||0;
      lens.position.set(state.x+sin,(state.groundHeight||0)+1.12-Math.sin(pitch),state.z+cos);
      lens.lookAt(focus.set(sin,-Math.tan(pitch+.07),cos).add(lens.position));
      const shadows=renderer.shadowMap.autoUpdate,visible=vehicle.visible,guide=line?.visible;
      try{
        renderer.shadowMap.autoUpdate=false;
        vehicle.visible=false;
        if(line)line.visible=false;
        renderer.setRenderTarget(target);
        renderer.render(scene,lens);
      }finally{
        renderer.setRenderTarget(null);
        renderer.shadowMap.autoUpdate=shadows;
        vehicle.visible=visible;
        if(line)line.visible=guide;
      }
      last=now;
    }
    const {x,y,width,height}=rect;
    renderer.getViewport(viewport);
    const clear=renderer.autoClear;
    try{
      renderer.autoClear=false;
      renderer.setViewport(x,viewport.w-y-height,width,height);
      renderer.render(image,display);
    }finally{
      renderer.setViewport(viewport);
      renderer.autoClear=clear;
    }
    if(frame.hidden)frame.hidden=false;
  }
  return {render,resize,hide};
}
