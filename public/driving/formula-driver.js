import * as THREE from '../vendor/three.module.min.js';

// The helmet uses vehicle coordinates (Y up); gloves use the wheel's local Z-up frame.
export function addFormulaDriver(root,steering,car){
  const suit=new THREE.MeshStandardMaterial({color:'#141820',roughness:.86});
  const trim=new THREE.MeshStandardMaterial({color:car.accent||car.color,roughness:.38});
  const shell=new THREE.MeshPhysicalMaterial({color:'#ece9dd',clearcoat:1,roughness:.3});
  const visor=new THREE.MeshPhysicalMaterial({color:'#254454',roughness:.12,metalness:.76,clearcoat:1});
  const unit=new THREE.SphereGeometry(1,28,18);
  function shape(parent,mat,x,y,z,w,h,d){
    const mesh=new THREE.Mesh(unit,mat);
    mesh.position.set(x,y,z);mesh.scale.set(w,h,d);
    parent.add(mesh);return mesh;
  }
  const helmet=new THREE.Group();
  helmet.position.set(0,car.eye[1]-.035,car.eye[2]+.07);
  root.add(helmet);
  shape(helmet,suit,0,-.193,.045,.226,.133,.116);
  shape(helmet,shell,0,0,0,.132,.153,.16);
  shape(helmet,trim,0,.039,.003,.133,.089,.159);
  shape(helmet,suit,0,.015,-.031,.136,.074,.15);
  shape(helmet,visor,0,.013,-.05,.137,.055,.141);
  shape(helmet,shell,0,-.071,-.064,.117,.063,.125);
  shape(helmet,trim,0,-.102,-.045,.109,.041,.136);
  const hands=new THREE.Group();
  steering.add(hands);
  const span=car.id==='MCL39'?.153:.137;
  for(const sign of [-1,1]){
    const x=sign*span;
    const palm=shape(hands,suit,x+sign*.022,-.018,.001,.046,.047,.065);
    palm.rotation.y=-sign*.22;
    const thumb=shape(hands,suit,x-sign*.009,-.041,.021,.019,.023,.043);
    thumb.rotation.y=sign*.7;
    for(let i=0;i<4;i++){
      shape(hands,suit,x,.019,.039-i*.023,.043,.022,.013);
      shape(hands,trim,x+sign*.044,-.04,.032-i*.017,.013,.013,.005);
    }
    shape(hands,trim,x+sign*.038,-.036,-.047,.044,.042,.023);
    const cuff=shape(hands,suit,x+sign*.053,-.063,-.091,.047,.051,.076);
    cuff.rotation.y=-sign*.38;
  }
  helmet.visible=hands.visible=false;
  return {helmet,hands};
}
