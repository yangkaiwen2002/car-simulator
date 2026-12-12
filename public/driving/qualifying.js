// 2026 format. Opponents are a simulated timing feed, not cars on the track.
export const STAGES=[
  {name:'Q1',seconds:18*60,field:22,cut:16},
  {name:'Q2',seconds:15*60,field:16,cut:10},
  {name:'Q3',seconds:13*60,field:10,cut:0},
];
const codes='ALV KIM RUS DAV KOV MAR RAY SIL VIN ARA LEI LIN LIU DUB ROY BAI ITO KAI ROM VAN ZEN'.split(' ');
const colors=['#ff802d','#4be0d0','#e94c5d','#508aff','#25c6ff','#85df53','#ad9afa','#52bd90','#e7e9f1','#f49bbb','#efc068'];
const player='YOU';
const ms=n=>Math.round(n*1000)/1000;
export function remainingClock(seconds) {
  const s=Math.max(0,Math.ceil(seconds-1e-7));
  return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
}
export function splitColor(value,personal,fastest,valid) {
  if(!valid)return 'invalid';
  if(!Number.isFinite(value))return '';
  if(value<=fastest)return 'purple';
  if(value<personal)return 'green';
  return 'yellow';
}

export function createQualifying(target){
  if(!Number.isFinite(target)||target<=0)throw new RangeError('Invalid qualifying target');
  const drivers=[...codes,player].map((code,i)=>({
    code,color:colors[Math.floor(i/2)],pace:target*(.9+.014*((i*13)%21)),
  }));
  const q={index:0,eliminated:[],entries:drivers};
  let events,sequence;
  function reset(){
    q.stage=STAGES[q.index];
    q.elapsed=0;q.remaining=q.stage.seconds;q.flag=false;q.finished=false;
    q.bestSectors=[Infinity,Infinity,Infinity];q.last=null;
    sequence=0;events=[];
    q.rows=q.entries.map((driver,i)=>({
      ...driver,best:null,order:i,attempts:0,sectors:[Infinity,Infinity,Infinity],out:0,
    }));
    q.you=q.rows.find(r=>r.code===player);
    q.rows.forEach((r,i)=>{
      if(r===q.you)return;
      // Seeded per driver and stage. Retrying keeps exactly the same opposition.
      const seed=drivers.findIndex(d=>d.code===r.code)*37+q.index*23;
      const first=r.pace+5+seed%51;
      const last=Math.max(first,q.stage.seconds-24+seed%46);
      r.out=first-r.pace;
      const runs=last-first>r.pace*3?[first,(first+last)/2,last]:
        last-first>r.pace+40?[first,last]:[first];
      runs.forEach((at,n)=>{
        const variation=((seed*(n+1)*17)%31-15)*.0015;
        const time=ms(r.pace*(1+variation+.017*(runs.length-n-1)-q.index*.009));
        const a=ms(time*(.326+(seed%7-3)*.003)),b=ms(time*(.347+(seed%5-2)*.003));
        events.push({at,r,time,sectors:[a,b,ms(time-a-b)]});
      });
    });
    events.sort((a,b)=>a.at-b.at);
    q.revision=(q.revision||0)+1;
  }
  function post(row,time,sectors){
    row.attempts++;
    if(row.best===null||time<row.best){
      row.best=time;row.order=sequence++;
    }
    row.sectors=sectors.map((v,i)=>Math.min(v,row.sectors[i]));
    q.bestSectors=sectors.map((v,i)=>Math.min(v,q.bestSectors[i]));
    q.rows.sort((a,b)=>((a.best??Infinity)-(b.best??Infinity))||a.order-b.order);
    q.revision++;
  }
  function advanceFeed(until){
    while(events.length&&events[0].at<=until){
      const {r,time,sectors}=events.shift();
      post(r,time,sectors);
    }
  }
  function finish(){
    // Simulate outstanding flying laps even when the player skips the wait.
    advanceFeed(Infinity);
    q.flag=true;q.finished=true;q.remaining=0;
    q.position=q.rows.indexOf(q.you)+1;
    q.through=q.you.best!==null&&q.position<=q.stage.cut;
    q.revision++;
  }
  function lap(record){
    if(q.finished)return;
    const legal=record.valid&&record.sectors.length===3&&record.sectors.every(v=>v>0&&Number.isFinite(v))
      &&record.time>0&&Number.isFinite(record.time);
    q.last={valid:legal,time:record.time,prior:[...q.you.sectors],sectors:record.sectors.map(ms)};
    if(legal)post(q.you,ms(record.time),q.last.sectors);
  }
  // Called from the same fixed-step clock as physics. A lap in progress at zero
  // may finish. Crossing the line after the flag never starts another attempt.
  function tick(dt,timer){
    if(q.finished)return;
    q.elapsed+=dt;
    q.remaining=Math.max(0,q.stage.seconds-q.elapsed);
    advanceFeed(q.elapsed);
    if(q.remaining<1e-7){
      q.remaining=0;q.flag=true;
      if(timer.start===null||timer.start>=q.stage.seconds-1e-7||!timer.valid)finish();
    }
  }
  function next(){
    if(!q.finished||!q.through)return false;
    q.entries=q.rows.slice(0,q.stage.cut).map(r=>drivers.find(d=>d.code===r.code));
    q.eliminated=[...q.rows.slice(q.stage.cut),...q.eliminated];
    q.index++;
    reset();
    return true;
  }
  reset();
  return Object.assign(q,{tick,lap,finish,next,reset});
}
