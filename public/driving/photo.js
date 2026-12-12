import {MathUtils} from '../vendor/three.module.min.js';

export function createPhotoCamera() {
  const view={
    angle:0, elevation:0, fov:44,
    reset(){this.angle=-.73;this.elevation=.18;this.fov=44;},
    orbit(dx,dy){
      this.angle-=dx*.007;
      this.elevation=MathUtils.clamp(this.elevation+dy*.005,.015,1.4);
    },
    zoom(degrees){this.fov=MathUtils.clamp(Math.round(degrees),20,80);},
    frame(camera,state,halfLength){
      const a=state.yaw+this.angle,h=state.groundHeight||0;
      const distance=(halfLength*1.8+1.6)/Math.min(1,camera.aspect);
      const radius=Math.cos(this.elevation)*distance;
      const slope=radius*Math.cos(this.angle)*Math.sin(state.roadPitch||0);
      camera.clearViewOffset();
      camera.fov=this.fov;
      camera.position.set(state.x+Math.sin(a)*radius,h+.59+Math.sin(this.elevation)*distance-slope,state.z+Math.cos(a)*radius);
      camera.lookAt(state.x,h+.59,state.z);
      camera.updateProjectionMatrix();
    },
  };
  view.reset();
  return view;
}

// Capture directly from WebGL to keep UI out of the photo without preserving every frame.
export async function downloadPhoto(renderer,scene,camera,carId,location) {
  renderer.render(scene,camera);
  const blob=await new Promise(resolve=>renderer.domElement.toBlob(resolve,'image/png'));
  if(!blob)throw new Error('无法生成照片');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download='Myracing-'+carId+'-'+location+'-'+Date.now()+'.png';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
