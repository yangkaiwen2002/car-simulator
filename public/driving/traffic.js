import {computeLine} from './driving-line.js?v=0.12.0';
import {stintAt} from './qualifying.js?v=0.16.0';

const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const mix=(a,b,f)=>a+(b-a)*f;
const smooth=f=>f*f*(3-2*f);
const separation=(a,b,len)=>((a-b+len*1.5)%len)-len*.5;

function interval(values,value){
  let lo=0,hi=values.length-1;
  while(lo+1<hi){
    const mid=(lo+hi)>>1;
    if(values[mid]<=value)lo=mid;else hi=mid;
  }
  return lo;
}

// Integrate a speed profile once per circuit. Invert it at the desired time
// within each timed sector, so the 3D car actually crosses each timing beam
// when its split is recorded, including during a fast-forward in the pit.
export function createTrafficPath(route,halfWidth){
  const {segments,length}=route,n=segments.length;
  const line=computeLine(route,{mass:800,tireGrip:1.55,downforce:1.65},halfWidth);
  const speed=line.speed.map(v=>clamp(v,17,84));
  for(let pass=0;pass<2;pass++)for(let i=0;i<n;i++){
    const prev=(i+n-1)%n;
    speed[i]=Math.min(speed[i],Math.sqrt(speed[prev]**2+19*segments[prev].len));
  }
  const distance=segments.map(s=>s.start),clock=[0];
  distance.push(length);
  for(let i=0;i<n;i++)clock.push(clock[i]+segments[i].len/speed[i]);
  const gates=[0,1,2,3].map(k=>{
    const d=k*length/3,i=interval(distance,d);
    return clock[i]+(d-distance[i])/speed[i];
  });
  function progress(run,elapsed){
    if(elapsed<run.start){
      const t=run.start-elapsed;
      return -t*(31-1.8*t);
    }
    if(elapsed>=run.at){
      const t=elapsed-run.at;
      return length+t*(44-3.2*t);
    }
    let s=0,dt=elapsed-run.start;
    while(s<2&&dt>=run.sectors[s])dt-=run.sectors[s++];
    const t=mix(gates[s],gates[s+1],dt/run.sectors[s]),i=interval(clock,t);
    return distance[i]+(t-clock[i])*speed[i];
  }
  function point(d){
    d=(d+length)%length;
    const i=interval(distance,d),seg=segments[i],local=d-distance[i];
    return {x:seg.a.x+seg.tx*local,z:seg.a.z+seg.tz*local,y:seg.a.y+seg.grade*local,
      offset:mix(line.offset[i],line.offset[(i+1)%n],local/seg.len)};
  }
  function locate(d,side){
    const base=point(d),a=point(d-4),b=point(d+4);
    const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz)||1;
    return {x:base.x+side*dz/len,z:base.z-side*dx/len,y:base.y,
      yaw:Math.atan2(-dx,-dz),pitch:Math.atan2(b.y-a.y,len)};
  }
  function targetSpeed(d){
    const i=interval(distance,(d+length)%length);
    return speed[i];
  }
  return {progress,point,locate,length,edge:halfWidth-1.15,targetSpeed,referenceTime:clock[n]};
}

export function createTraffic(route,halfWidth){
  const path=createTrafficPath(route,halfWidth);
  const vehicles=new Map();
  function sample(q,player,dt){
    const active=[];
    for(const driver of q.rows){
      if(driver.player)continue;
      const run=stintAt(driver,q.elapsed);
      if(!run)continue;
      const d=path.progress(run,q.elapsed),base=path.point(d);
      const blend=clamp(Math.max(-d,d-route.length)/110,0,1);
      const normal=mix(base.offset*.64+Math.sin(driver.number)*.63,path.edge,smooth(blend));
      let car=vehicles.get(driver.code);
      if(car?.run!==run){
        car={run,driver,side:normal,pass:0};
        vehicles.set(driver.code,car);
      }
      car.d=d;car.normal=normal;
      car.progress=(d+route.length)%route.length;
      car.speed=(path.progress(run,q.elapsed+.01)-d)*100;
      active.push(car);
    }
    // Hold the chosen passing side until clear; don't swerve back across
    // the player. Qualifying traffic is non-contact, never a moving wall.
    for(const car of active){
      let target=car.normal;
      for(const other of active){
        if(other===car)continue;
        const gap=separation(other.progress,car.progress,route.length);
        if(gap>0&&gap<32&&Math.abs(other.normal-target)<2.3){
          target=mix(target,other.normal>0?-path.edge*.76:path.edge*.76,smooth(clamp((32-gap)/23,0,1)));
        }
      }
      const gap=separation(car.progress,player.progress,route.length);
      if(Math.abs(gap)<64){
        if(!car.pass)car.pass=player.side>.7?-1:player.side<-.7?1:car.normal>0?1:-1;
        const lane=clamp(player.side+car.pass*3.25,-path.edge,path.edge);
        target=mix(target,lane,smooth(clamp((64-Math.abs(gap))/50,0,1)));
      }else car.pass=0;
      const prev=car.side;
      car.side+=clamp(target-prev,-6*dt,6*dt);
      const pose=path.locate(car.d,car.side);
      const steering=dt>0?Math.atan2(car.side-prev,Math.max(16,car.speed)*dt):0;
      Object.assign(car,pose);
      car.yaw+=steering;
      car.gap=gap;
      car.distance=Math.hypot(player.x-car.x,player.z-car.z);
      car.overlap=Math.abs(gap)<6&&Math.abs(car.side-player.side)<2.2;
    }
    return active;
  }
  return {sample};
}
