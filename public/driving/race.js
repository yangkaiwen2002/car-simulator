import {GRID} from './qualifying.js?v=0.16.0';
import {createTrafficPath} from './traffic.js';
import {createBody} from './collision.js';
import {createRaceTiming} from './race-timing.js';

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const mod=(x,n)=>(x%n+n)%n;
const signedGap=(a,b,n)=>mod(a-b+n/2,n)-n/2;

export function startingGrid(seat,position){
  if(!Number.isInteger(position)||position<1||position>GRID.length||!GRID.some(d=>d.code===seat))
    throw new RangeError('Invalid starting slot');
  const grid=GRID.filter(d=>d.code!==seat);
  grid.splice(position-1,0,GRID.find(d=>d.code===seat));
  return grid;
}

// Each AI car owns its distance, velocity and lane. No finish times are seeded.
// The circuit profile provides braking targets; a slower car in front causes
// a pass on the open side or a lift if there isn't a safe gap.
export function createRace(route,halfWidth,grid,seat,laps,target,world){
  if(grid.length!==22||!grid.some(d=>d.code===seat)||new Set(grid.map(d=>d.code)).size!==22)
    throw new RangeError('Invalid starting grid');
  if(!Number.isInteger(laps)||laps<1||!(target>0))throw new RangeError('Invalid race settings');
  const path=createTrafficPath(route,halfWidth),L=route.length;
  const race={laps,grid,route,seat};
  const factor=clamp(path.referenceTime/target,.28,1.15);
  const closeCars=[],closeGaps=[];
  function pose(car){
    Object.assign(car,path.locate(car.d,car.side));
    car.yaw+=Math.atan2(car.lateral,Math.max(car.speed,15));
    car.progress=mod(car.d,L);
  }
  function reset(){
    closeCars.length=closeGaps.length=0;
    race.timing=createRaceTiming(L);
    race.elapsed=0;race.countdown=6.15;race.finished=false;race.flag=false;race.classified=false;
    race.rows=grid.map((driver,i)=>{
      const car={driver,slot:i+1,player:driver.code===seat,d:-10-i*8,side:i%2?2.5:-2.5,
        speed:0,lateral:0,pass:0,completed:0,finish:null,lastCross:0,best:null,last:null,timing:race.timing.driver(),
        reaction:.14+(driver.number%13)*.018,pace:factor*(1.02-i*.0028+Math.sin(driver.number*4)*.023)};
      pose(car);
      return car;
    });
    race.you=race.rows.find(r=>r.player);
    race.cars=race.rows.filter(r=>!r.player);
    race.lastProgress=race.you.progress;
    race.position=race.you.slot;
  }
  function lights(dt){
    race.countdown=Math.max(0,race.countdown-dt);
  }
  // Lane changes, side clearance and emergency braking use the same
  // neighbours. Reuse scratch storage across sequential driver updates.
  function drive(car,dt){
    if(car.finish!==null||race.elapsed<car.reaction)return;
    let goal=path.targetSpeed(car.d)*car.pace;
    let lane=path.point(car.d+Math.min(20,car.speed*.32)).offset*.7;
    let ahead=null,gap=60,closeCount=0;
    for(const other of race.rows){
      if(other===car||other.finish!==null)continue;
      const distance=signedGap(other.d,car.d,L);
      if(Math.abs(distance)<8){
        closeCars[closeCount]=other;
        closeGaps[closeCount++]=distance;
      }
      if(distance>0&&distance<gap&&Math.abs(other.side-car.side)<3.1){
        ahead=other;gap=distance;
      }
    }
    if(car.d<30)lane=car.slot%2===0?2.5:-2.5;
    if(ahead&&gap<40&&(car.speed>ahead.speed-2||gap<10)){
      if(!car.pass)car.pass=ahead.side>0?-1:1;
      const proposed=clamp(ahead.side+car.pass*3.05,-path.edge,path.edge);
      let blocked=false;
      for(let i=0;i<closeCount;i++){
        if(Math.abs(closeCars[i].side-proposed)<2.25){blocked=true;break;}
      }
      if(!blocked&&(car.d>0||ahead.speed<2&&race.elapsed>1))lane=proposed;
      if(Math.abs(ahead.side-car.side)<2.25){
        const following=ahead.speed+Math.max(0,gap-7)*.8;
        goal=Math.min(goal,gap<6.8?Math.max(0,ahead.speed-3):following);
      }
    }else car.pass=0;
    for(let i=0;i<closeCount;i++){
      if(Math.abs(closeGaps[i])>5.5)continue;
      const other=closeCars[i];
      const left=car.side===other.side?car.slot<other.slot:car.side<other.side;
      lane=left?Math.min(lane,other.side-2.28):Math.max(lane,other.side+2.28);
    }
    car.lateral=clamp((clamp(lane,-path.edge,path.edge)-car.side)*2.1,-4.3,4.3);
    const proposed=car.side+car.lateral*dt;
    for(let i=0;i<closeCount;i++){
      const other=closeCars[i],clearance=Math.abs(proposed-other.side);
      if(Math.abs(closeGaps[i])<5.5&&clearance<2.12&&clearance<Math.abs(car.side-other.side)){
        car.lateral=0;break;
      }
    }
    car.side+=car.lateral*dt;
    const acceleration=Math.max(3,11.5-car.speed*.112);
    car.speed+=clamp(goal-car.speed,-21*dt,acceleration*dt);
    for(let i=0;i<closeCount;i++){
      if(Math.abs(closeCars[i].side-car.side)>2.08)continue;
      const room=closeGaps[i];
      if(room>0&&room<7)car.speed=Math.min(car.speed,Math.max(0,(room-5.65)/dt));
    }
    car.d+=car.speed*dt;
    pose(car);
  }
  // Add only nearby rivals to the existing rigid-body solver for one physics
  // step. Transfer the impulse back to their lane / speed controller, then
  // remove the temporary bodies even if the player leaves the circuit.
  const contacts={
    advance(body,dt){
      const count=world.dynamic.length,near=[];
      for(const car of race.cars){
        if(car.finish!==null||Math.abs(body.x-car.x)>9||Math.abs(body.z-car.z)>9)continue;
        const sin=Math.sin(car.yaw),cos=Math.cos(car.yaw);
        const b=createBody({x:car.x,z:car.z,yaw:car.yaw,vx:-sin*car.speed,vz:-cos*car.speed,
          mass:800,hx:.97,hz:2.58,friction:.32,kind:car.driver.code});
        world.dynamic.push(b);near.push({b,car,sin,cos});
      }
      try{
        const impact=world.advance(body,dt);
        if(impact)for(const {b,car,sin,cos} of near){
          car.speed=clamp(-(b.vx*sin+b.vz*cos)*Math.exp(dt*1.3),0,96);
          car.side=clamp(car.side-(b.x-car.x)*cos+(b.z-car.z)*sin,-path.edge,path.edge);
        }
        return impact;
      }finally{world.dynamic.length=count;}
    },
  };
  function tick(dt,player,progress){
    if(race.finished||race.countdown>0)return;
    const you=race.you,prev=you.d;
    // Measure from the last accepted projection. A transient switch to a
    // parallel straight mustn't shift the finish line for the rest of the race.
    // Allow the same projection tolerance at hairpins as the circuit timer.
    const change=signedGap(progress,race.lastProgress,L);
    if(Math.abs(change)<=Math.max(4,dt*110)+2*(halfWidth+6)){
      you.d+=change;
      race.lastProgress=progress;
    }
    const centre=path.locate(progress,0);
    you.side=-(player.x-centre.x)*Math.cos(centre.yaw)+(player.z-centre.z)*Math.sin(centre.yaw);
    you.speed=Math.max(0,player.speed);
    you.progress=progress;
    advanceField(dt,prev);
  }
  function advanceField(dt,prev){
    race.elapsed+=dt;
    const crossings=[];
    for(const car of race.rows){
      if(car.finish!==null){
        // Keep the classified distance fixed while rivals clear the line.
        if(!race.finished&&!car.retired){
          car.rollout+=dt*Math.max(20,car.speed);
          car.speed=Math.max(20,car.speed-3*dt);
          Object.assign(car,path.locate(car.d+car.rollout,car.side));
          car.retired=car.rollout>500;
        }
        continue;
      }
      const old=car.player?prev:car.d;
      if(!car.player)drive(car,dt);
      race.timing.record(car,old,race.elapsed,dt);
      const line=(car.completed+1)*L;
      if(old<line&&car.d>=line)crossings.push({car,time:race.elapsed-dt*(car.d-line)/(car.d-old)});
    }
    crossings.sort((a,b)=>a.time-b.time);
    for(const {car,time} of crossings){
      car.completed++;car.last=time-car.lastCross;car.lastCross=time;
      car.best=Math.min(car.best??Infinity,car.last);
      if(car.last<(race.timing.fastest?.time??Infinity)){
        race.timing.fastest={driver:car.driver,time:car.last};
      }
      if(car.completed>=laps)race.flag=true;
      if(race.flag){car.finish=time;car.rollout=0;}
    }
    // A running car already on the last lap is ahead of a lapped finisher
    // even if the two have completed the same number of laps.
    race.rows.sort((a,b)=>b.completed-a.completed||
      (a.finish!==null&&b.finish!==null?a.finish-b.finish:b.d-a.d));
    race.position=race.rows.indexOf(race.you)+1;
    race.finished=race.you.finish!==null;
  }
  // Continue the race in small batches after the player takes the flag.
  // Bound the wait in case a rival can't make it back to the finish line.
  function settle(){
    if(!race.finished||race.classified)return;
    for(let step=0;step<150;step++){
      if(race.cars.every(c=>c.finish!==null)||race.elapsed-race.you.finish>2*target+60){
        race.classified=true;
        break;
      }
      advanceField(1/30,race.you.d);
    }
  }
  reset();
  return Object.assign(race,{tick,reset,lights,contacts,settle});
}
