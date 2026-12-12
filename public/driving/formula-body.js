import * as THREE from '../vendor/three.module.min.js';
import {paintedMap} from './surfaces.js?v=0.15.0';

const carbon='#16191f',dark='#080b11',titanium='#787e88',white='#fafafa';
const {sin,cos,PI}=Math;
const paint=c=>new THREE.Color(c);
const ink=c=>paint(c).getHSL({}).l>.56?'#111522':white;
const haloHeight=.973;
const cover=spec=>[[.196,spec.scoop[0]*.72,.53,.865],[.358,spec.scoop[0]+.025,.402,.942+spec.scoop[1]],
  [.567,.201,.355,1.018],[.79,.226,.326,.864],[1.03,.236,.284,.747],[1.63,.171,.231,.52],[2.02,.132,.22,.416]];

// Cross-sections follow the body from the nose (-Z) to the gearbox (+Z).
// A squared ellipse gives a flat floor while keeping the shoulders rounded.
function loft(sections,steps,power=.65){
  const pos=[],indices=[];
  const shape=x=>Math.sign(x)*Math.abs(x)**power;
  for(const [i,[z,r,low,high,cx=0]] of sections.entries()){
    for(let j=0;j<steps;j++){
      const angle=j*2*PI/steps;
      pos.push(cx+r*shape(cos(angle)),(low+high+(high-low)*shape(sin(angle)))/2,z);
      if(i){
        const a=i*steps+j,b=i*steps+(j+1)%steps;
        indices.push(a-steps,b-steps,a,b-steps,b,a);
      }
    }
  }
  const end=(sections.length-1)*steps;
  for(let j=1;j<steps-1;j++)indices.push(0,j+1,j,end,end+j,end+j+1);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setIndex(indices);g.computeVertexNormals();return g;
}

// Subdivide the contour, preserving the inlet and outlet edges. Markings
// use these same stations so they follow the taper towards the gearbox.
function podContour(spec){
  const points=spec.pod,out=[];
  for(let i=0;i<points.length-1;i++){
    const a=points[Math.max(i-1,0)],b=points[i],c=points[i+1],d=points[Math.min(i+2,points.length-1)];
    for(let j=0;j<4;j++){
      const t=j/4;
      out.push(b.map((v,k)=>.5*(2*v+(-a[k]+c[k])*t+(2*a[k]-5*v+4*c[k]-d[k])*t*t+
        (-a[k]+3*v-3*c[k]+d[k])*t*t*t)));
    }
  }
  return [...out,points.at(-1)];
}

// Combine parts into a vertex-painted mesh per team, avoiding one draw per fin.
function builder(){
  const positions=[],normals=[],colors=[];
  function add(color,g,x=0,y=0,z=0,rx=0,ry=0,rz=0){
    g.rotateX(rx);g.rotateY(ry);g.rotateZ(rz);g.translate(x,y,z);
    const geo=g.index?g.toNonIndexed():g,c=paint(color);
    positions.push(...geo.attributes.position.array);normals.push(...geo.attributes.normal.array);
    for(let i=0;i<geo.attributes.position.count;i++)colors.push(c.r,c.g,c.b);
    geo.dispose();g.dispose();
  }
  const box=(m,x,y,z,w,h,d,...a)=>add(m,new THREE.BoxGeometry(w,h,d),x,y,z,...a);
  const bulb=(m,x,y,z,w,h,d)=>add(m,new THREE.SphereGeometry(1,14,9).scale(w,h,d),x,y,z);
  function link(m,a,b,r){
    const from=new THREE.Vector3(...a),to=new THREE.Vector3(...b),mid=from.clone().lerp(to,.5),axis=to.sub(from);
    const tube=new THREE.CylinderGeometry(r,r,axis.length(),7);
    tube.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize()));
    add(m,tube,mid.x,mid.y,mid.z);
  }
  function bake(){
    const g=new THREE.BufferGeometry();
    for(const [key,values] of [['position',positions],['normal',normals],['color',colors]])g.setAttribute(key,new THREE.Float32BufferAttribute(values,3));
    return g;
  }
  return {add,box,bulb,link,bake};
}

export function buildChassis(spec,detail=true){
  const {add,box,bulb,link,bake}=builder();
  const [body,contrast,pin]=spec.colors,[tip,level,bridge,reach]=spec.nose;
  const [width,arch,sweep,rear]=spec.wing,[airW,airH,type]=spec.scoop;
  const n=detail?32:12;
  box(carbon,0,.105,.46,1.61,.088,3.43);
  add(body,loft([[-reach,.052,level-.04,level+.03],[-reach+.08,tip,.138,level+.06],
    [-2.03,bridge*.7,.195,.406],[-1.51,bridge,.242,.524],[-.95,.301,.169,.575],
    [-.53,.381,.153,.62],[.34,.398,.16,.59],[.87,.364,.136,.552],[1.91,.202,.183,.408]],n));
  // Spine, airbox, roll hoop and head surround.
  add(contrast,loft(cover(spec),n,.91));
  add(body,loft([[.28,.028,.735,.96],[.55,.038,.611,1.01],[1.46,.018,.461,.728],[1.86,.01,.38,.583]],8));
  const scoopY=.947;
  if(type==='triangle'){
    for(const [color,r] of [[body,1.15],[dark,1]])add(color,new THREE.CylinderGeometry(airW*r,airW*r,.18,3).scale(1,1,airH/airW),0,scoopY,.31+r*.029,PI/2);
  }else{
    bulb(body,0,scoopY,.342,airW+.028,airH+.019,.171);
    bulb(dark,0,scoopY,.251,airW,airH,.113);
    if(type==='split')box(pin,0,scoopY,.14,.034,airH*2,.036);
  }
  box(carbon,0,1.112,.388,.253,.037,.083);
  box(pin,0,1.128,.388,.14,.013,.08);
  bulb(dark,0,.586,-.174,.308,.083,.557);
  // Open horseshoe with rear fairings. Leave a clear sight line between
  // the front fixing and overhead tube at the driver's default eye point.
  add(carbon,new THREE.TorusGeometry(.328,.027,10,40,PI).rotateZ(PI).scale(1,1.58,1),0,haloHeight,-.13,PI/2);
  link(carbon,[0,.535,-.725],[0,haloHeight,-.65],.017);
  bulb(carbon,0,haloHeight-.018,-.65,.042,.047,.033);
  if(!detail){
    bulb(white,0,.763,-.075,.154,.164,.164);
    bulb(pin,0,.786,-.122,.153,.089,.147);
    bulb(carbon,0,.779,-.184,.141,.056,.082);
  }
  for(const side of [-1,1]){
    const color=spec.id==='MAC26'&&side>0?contrast:body;
    const contour=podContour(spec);
    const stations=contour.map(([z,w,l,h])=>[z,(w-.218)/2,l,h,side*(w+.218)/2]);
    add(color,loft(stations,n,spec.id==='R26'?.35:.58));
    const [entry,x,low,high]=spec.pod[0];
    add(dark,loft([[entry-.011,(x-.31)/2,low+.022,high-.019,side*(x+.218)/2],stations[0]],n));
    for(let i=1;i<contour.length;i++){
      const a=contour[i-1],b=contour[i];
      link(pin,[side*a[1]*.954,a[3]-.045,a[0]],[side*b[1]*.954,b[3]-.045,b[0]],.012);
    }
    if(detail){
      for(let i=0;i<spec.fins;i++){
        const z=-.255+.079*i;
        const k=spec.pod.findIndex(p=>p[0]>=z),a=spec.pod[k-1],b=spec.pod[k];
        const y=a[3]+(b[3]-a[3])*(z-a[0])/(b[0]-a[0]);
        box(carbon,side*.478,y+.001,z,.201,.016,.041,.16,-side*.084);
      }
      for(let i=0;i<4;i++)box(carbon,side*(.711-i*.084),.175,-.918,.018,.133,.428,0,side*.127);
    }
    box(contrast,side*.8,.145,.21,.044,.047,2.49);
    link(body,[side*.30,.49,-.565],[side*.677,.648,-.61],.019);
    bulb(color,side*.695,.655,-.61,.107,.056,.069);
    box(titanium,side*.692,.657,-.551,.144,.066,.015);
    link(contrast,[side*.296,.505,.258],[side*.328,haloHeight,-.13],.034);
    if(detail){
      link(pin,[side*.311,.653,.148],[side*.34,haloHeight-.012,-.13],.008);
      for(const z of [-.724,-.591])bulb(titanium,side*.183,.59,z,.008,.007,.008);
    }
    // Upper and lower wishbones, track rod and pushrod.
    for(const axle of [-1.69,1.74]){
      for(const k of [-1,1]){
        link(carbon,[side*.77,.427,axle],[side*.134,.437,axle+k*.417],.023);
        link(carbon,[side*.77,.219,axle],[side*.128,.18,axle+k*.39],.019);
      }
      link(titanium,[side*.696,.234,axle],[side*.168,.502,axle-.055],.017);
    }
    // Each wing element is a spanwise loft with independently swept tips.
    for(let i=0;i<3;i++){
      const y=.089+i*.051,z=-reach+.035+i*.123;
      const blade=loft([[0,.108,y,y+.043],[.28,.109,y+arch*.53,y+arch*.53+.038,sweep*.17],
        [width*.36,.124,y+arch,y+arch+.035,sweep*.73],[width/2,.108,y+.02,y+.057,sweep]],10);
      blade.rotateY(PI/2);if(side<0)blade.rotateY(PI).scale(1,1,-1);
      add(i===1?color:carbon,blade,0,0,z);
    }
    box(color,side*width/2,.201,-reach+sweep+.136,.038,.274,.545,.06);
    box(pin,side*width/2,.332,-reach+sweep+.136,.04,.019,.547,.06);
    const end=spec.tail==='blade'?.438:.528;
    box(color,side*.571,rear-.109,2.219,.044,.391,end,.13);
    box(pin,side*.571,rear+.086,2.195,.048,.022,end,.13);
    if(spec.tail==='twin')link(carbon,[side*.157,.253,1.993],[side*.139,rear,2.22],.033);
    if(spec.tail==='blade')link(carbon,[side*.073,.28,2.232],[side*.483,rear-.19,2.1],.026);
    box('#ff1818',side*.56,rear-.085,2.224+end*.5,.036,.222,.025);
  }
  if(spec.tail==='swan'){
    link(carbon,[0,.25,2.06],[0,rear+.05,1.963],.054);
    link(carbon,[0,rear+.05,1.963],[0,rear+.05,2.24],.043);
  }
  // The mainplane arches into the endplates. A second, steeper element
  // carries the team lettering across the back of the wing.
  const rise=spec.tail==='twin'?.046:spec.tail==='swan'?.076:.023;
  const mainplane=[-1,-.86,-.49,0,.49,.86,1].map(t=>{
    const y=rear-.193+rise*t*t;
    return [t*.57,.178-sweep*.18*t*t,y,y+.061,t*t*arch];
  });
  add(contrast,loft(mainplane,16).rotateY(PI/2),0,0,2.188,.25);
  box(carbon,0,rear+.009,2.344,1.16,.176,.137,.21);
  box(pin,0,rear+.098,2.324,1.14,.018,.142,.21);
  box(carbon,0,.226,2.034,1.293,.133,.413,.205);
  for(let i=-4;i<=4;i++)box(carbon,i*.151,.18,2.14,.019,.224,.349,.14);
  add(titanium,new THREE.CylinderGeometry(.074,.087,.267,20),0,.495,2.073,PI/2);
  add(dark,new THREE.CircleGeometry(.067,20),0,.495,2.212);
  for(let i=0;i<4;i++)box('#fa1523',0,.296+.036*i,2.283,.105,.025,.035);
  return bake();
}

export function buildWheel(rear,detail=true){
  const {add,box,bake}=builder(),depth=rear?.38:.308,face=depth*.5,steps=detail?48:20;
  add('#1b1c21',new THREE.CylinderGeometry(.354,.354,depth,steps),0,0,0,0,0,PI/2);
  for(const side of [-1,1]){
    const x=side*face;
    add('#25262a',new THREE.TorusGeometry(.313,.041,8,steps),x-side*.037,0,0,0,PI/2);
    add(titanium,new THREE.CylinderGeometry(.214,.214,.009,steps),x,0,0,0,0,PI/2);
    add(dark,new THREE.CylinderGeometry(.197,.197,.012,steps),x,0,0,0,0,PI/2);
    add('#ff3041',new THREE.TorusGeometry(.288,.007,5,steps),x+side*.005,0,0,0,PI/2);
    const spokes=detail?10:5;
    for(let j=0;j<spokes;j++)box('#434957',x+side*.01,0,0,.015,.014,.386,PI*j/spokes);
    add('#d5a135',new THREE.CylinderGeometry(.044,.044,.029,6),x+side*.02,0,0,0,0,PI/2);
    if(detail){
      add(carbon,new THREE.CylinderGeometry(.025,.025,.034,12),x+side*.02,0,0,0,0,PI/2);
      add('#57575b',new THREE.TorusGeometry(.143,.017,5,steps),x+side*.005,0,0,0,PI/2);
      for(let j=0;j<18;j++){
        const a=PI*j/9;
        add(dark,new THREE.CylinderGeometry(.006,.006,.003,6),x+side*.022,.144*sin(a),.144*cos(a),0,0,PI/2);
      }
    }
  }
  return bake();
}

// Team-specific lettering is drawn on local surfaces; there are no remote
// logo textures. A single texture atlas covers every marking on the car.
export function markings(spec,driver,close){
  const [color,contrast,pin]=spec.colors;
  const rows=[
    [spec.partner,carbon,white],
    [spec.partner,color,ink(color)],[spec.sill,carbon,white],
    [String(driver.number),color,ink(color)],[spec.team.toUpperCase(),color,ink(color)],
    [driver.code+'   '+driver.number,carbon,white],
    [spec.associate,contrast,ink(contrast)],[spec.associate,carbon,white],
  ];
  const size=close?1024:512;
  const map=paintedMap(size,size,c=>{
    const w=1024;
    c.scale(size/w,size/w);
    rows.forEach(([label,bg,fg],i)=>{
      const y=i*128;
      if(i!==1&&i!==6){
        c.fillStyle=bg;c.fillRect(0,y,w,128);c.fillStyle=pin;
        c.fillRect(0,y,18,128);c.fillRect(w-18,y,18,128);
      }
      if(i===0){
        c.textAlign='center';
        c.fillStyle=color;c.fillRect(0,0,157,128);
        c.fillStyle=ink(color);c.font='italic 900 100px Arial';c.fillText(driver.number,78,101,132);
        c.fillStyle=white;c.font='italic 900 112px Arial';c.fillText(label,508,104,636);
        c.fillStyle=pin;c.fillRect(850,25,6,78);
        c.fillStyle=white;c.font='bold 55px Arial';c.fillText(driver.code,933,84,128);
        return;
      }
      c.fillStyle=fg;c.font='italic 900 100px Arial';c.textAlign='center';
      if(i===1||i===6){
        c.font='italic 900 114px Arial';c.lineWidth=5;c.strokeStyle=ink(fg);
        c.strokeText(label,w/2,y+101,935);
      }
      c.fillText(label,w/2,y+101,i===1?935:960);
    });
  });
  map.anisotropy=4;
  const positions=[],uv=[],index=[];
  function panel(row,x,y,z,w,h,angle=0,tilt=0){
    const off=positions.length/3;
    const normal=new THREE.Euler(tilt,angle,0,'YXZ');
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
      const p=new THREE.Vector3((u-.5)*w,(v-.5)*h,0).applyEuler(normal);
      positions.push(x+p.x,y+p.y,z+p.z);
      const trim=row===3?.376:row===5?.25:0;
      uv.push(trim+u*(1-2*trim),1-(row+.98-.96*v)/rows.length);
    }
    index.push(off,off+1,off+2,off,off+2,off+3);
  }
  panel(0,0,spec.wing[3]-.007,2.418,1.12,.166,0,.21);
  for(const side of [-1,1]){
    const face=side*PI/2,power=spec.id==='R26'?.35:.58;
    const stations=podContour(spec).filter(([z])=>z>=-.72&&z<=.64);
    const divisions=close?8:4;
    stations.forEach(([z,w,lo,hi],i)=>{
      const t=(z-stations[0][0])/(stations.at(-1)[0]-stations[0][0]);
      for(let j=0;j<=divisions;j++){
        const f=j/divisions,dy=(f-.5)*.95;
        const curve=(1-Math.abs(dy)**(2/power))**(power*.5);
        const x=(w+.218)/2+(w-.218)*curve*.5;
        const a=positions.length/3,b=a-divisions-1;
        positions.push(side*(x+.003),(hi+lo+(hi-lo)*dy)/2,z);
        const span=spec.partner.length<4?.375:.5;
        uv.push(.5+side*(.5-t)*2*span,1-(1.98-f*.96)/rows.length);
        if(i&&j)index.push(b-1,a-1,b,b,a-1,a);
      }
    });
    // Follow the tapered engine housing, above the cooling louvres.
    const spine=cover(spec).slice(1,5);
    spine.forEach(([z,w,lo,hi],i)=>{
      const t=(z-spine[0][0])/(spine.at(-1)[0]-spine[0][0]);
      for(let j=0;j<=divisions;j++){
        const f=j/divisions,dy=.04+f*.53;
        const x=w*(1-dy**(2/.91))**(.91/2);
        const a=positions.length/3,b=a-divisions-1;
        positions.push(side*(x+.004),(hi+lo+(hi-lo)*dy)/2,z);
        const span=Math.min(1,.155*spec.associate.length);
        uv.push(.5+side*(.5-t)*span,1-(6.98-f*.96)/rows.length);
        if(i&&j)index.push(b-1,a-1,b,b,a-1,a);
      }
    });
    panel(5,side*.597,spec.wing[3]-.091,2.205,.366,.129,face,.13);
    panel(7,side*(spec.wing[0]/2+.023),.191,-spec.nose[3]+spec.wing[2]+.136,.48,.116,face,.06);
    panel(2,side*.827,.141,.33,.864,.08,face);
    if(close){
      panel(4,side*.356,.502,-.568,.418,.079,face);
    }
  }
  panel(3,0,.449,-1.865,.171,.291,0,-1.795);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(index);
  const mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial({map,alphaTest:.4,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1}));
  mesh.name='lettering';return mesh;
}
