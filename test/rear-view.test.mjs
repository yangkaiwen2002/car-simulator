import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../public/vendor/three.module.min.js';
import {createRearView,mirrorRect} from '../public/driving/rear-view.js';

test('mirror occupies the centre gap on wide displays and clears the lap timer in portrait',()=>{
  for(const [w,h] of [[1440,900],[1280,720],[844,390],[760,560],[390,844],[320,600]]){
    const r=mirrorRect(w,h);
    assert.ok(r.x>=0&&r.y>=0&&r.x+r.width<=w&&r.y+r.height<=h);
    if(w>=760)assert.ok(r.x>=200&&w-r.x-r.width>=200);
    else assert.ok(r.y>=160);
  }
  assert.equal(mirrorRect(480,300),null);
});

test('mirrored image keeps a left-side rival on the left and restores the main pass between captures',()=>{
  const scene=new THREE.Scene(),vehicle=new THREE.Group(),line=new THREE.Group();
  const frame={style:{},hidden:true},state={x:3,z:5,groundHeight:2,yaw:0,roadPitch:0};
  const initial=new THREE.Vector4(0,0,1280,720),viewport=initial.clone();
  let captures=0,blits=0,target=null,fail=false;
  const renderer={
    autoClear:true,shadowMap:{autoUpdate:true},
    setRenderTarget(value){target=value;},
    getViewport(out){return out.copy(viewport);},
    setViewport(x,y,w,h){if(x.isVector4)viewport.copy(x);else viewport.set(x,y,w,h);},
    render(object,camera){
      if(object===scene){
        assert.ok(!vehicle.visible&&!line.visible&&!this.shadowMap.autoUpdate);
        captures++;
        if(fail)throw new Error('test interruption');
        assert.ok(target);
        camera.updateMatrixWorld();
        const point=new THREE.Vector3(1,3,16).project(camera);
        assert.ok(point.z<1&&point.x>0);
        target.texture.updateMatrix();
        const uv=new THREE.Vector2((point.x+1)/2,.5).applyMatrix3(target.texture.matrix);
        assert.ok(uv.x<.5);
      }else{
        blits++;
        assert.equal(target,null);
        assert.equal(this.autoClear,false);
        assert.ok(viewport.z<1280);
      }
    },
  };
  const view=createRearView(renderer,frame);
  view.resize(1280,720);
  const draw=t=>view.render(scene,state,vehicle,line,t,'medium');
  draw(0);draw(12);draw(54);
  assert.equal(captures,2);assert.equal(blits,3);assert.equal(frame.hidden,false);
  assert.ok(renderer.autoClear&&viewport.equals(initial));
  view.hide();assert.equal(frame.hidden,true);
  fail=true;assert.throws(()=>draw(55),/test interruption/);
  assert.ok(vehicle.visible&&line.visible&&renderer.shadowMap.autoUpdate);
  assert.equal(target,null);
});
