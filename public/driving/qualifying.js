// Race qualifying, FIA 2026 Section B, B2.4.2. All clocks use session seconds.
export const INTERVAL=7*60;
export const STAGES=[
  {name:'Q1',seconds:18*60,field:22,cut:16},
  {name:'Q2',seconds:15*60,field:16,cut:10},
  {name:'Q3',seconds:13*60,field:10,cut:0},
];
// FIA 2026 Abu Dhabi GP, Doc 13, race entries only (not FP1 substitutes).
// Names and numbers identify timing slots. Pace and run plans are game data.
export const GRID=[
  ['McLaren',        '#ff8700',[81,'PIA','Oscar Piastri','皮亚斯特里'],[1,'NOR','Lando Norris','诺里斯']],
  ['Mercedes',       '#29e1c2',[63,'RUS','George Russell','拉塞尔'],[12,'ANT','Kimi Antonelli','安东内利']],
  ['Red Bull Racing','#5086ff',[3,'VER','Max Verstappen','维斯塔潘'],[6,'HAD','Isack Hadjar','哈贾尔']],
  ['Ferrari',        '#ff3545',[16,'LEC','Charles Leclerc','勒克莱尔'],[44,'HAM','Lewis Hamilton','汉密尔顿']],
  ['Williams',       '#19baff',[23,'ALB','Alexander Albon','阿尔本'],[55,'SAI','Carlos Sainz','塞恩斯']],
  ['Racing Bulls',   '#a6b9ff',[41,'LIN','Arvid Lindblad','林德布拉德'],[30,'LAW','Liam Lawson','劳森']],
  ['Aston Martin',   '#16b18c',[18,'STR','Lance Stroll','斯特罗尔'],[14,'ALO','Fernando Alonso','阿隆索']],
  ['Haas F1 Team',   '#e4e9f3',[51,'CAM','Rafael Câmara','卡马拉'],[87,'BEA','Oliver Bearman','比尔曼']],
  ['Audi',           '#ff6944',[27,'HUL','Nico Hülkenberg','霍肯伯格'],[5,'BOR','Gabriel Bortoleto','博托莱托']],
  ['Alpine',         '#ff9ed0',[10,'GAS','Pierre Gasly','加斯利'],[43,'COL','Franco Colapinto','科拉平托']],
  ['Cadillac',       '#cdb58e',[11,'PER','Sergio Pérez','佩雷兹'],[77,'BOT','Valtteri Bottas','博塔斯']],
].flatMap(([team,color,...pair])=>pair.map(([number,code,name,zh])=>({team,color,number,code,name,zh})));
// Simulated offset in thousandths of a lap relative to the chosen pace.
// Partners share a base, with small changes per driver, session and run.
const teamPace={
  Mercedes:-10,'Red Bull Racing':-9,McLaren:-8,Ferrari:-7,'Racing Bulls':-3,
  Alpine:0,Audi:2,Williams:3,'Haas F1 Team':4,'Aston Martin':10,Cadillac:16,
};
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

// A single run plan drives the timing feed, traffic, tower and pit wall.
// As for the player, the approach to the line and return are compressed.
export function stintAt(driver,elapsed){
  for(const run of driver.runs){
    if(elapsed<run.out)break;
    if(elapsed<run.inEnd)return run;
  }
  return null;
}
export function trackStatus(driver,elapsed){
  const run=stintAt(driver,elapsed);
  return !run?'PIT':elapsed<run.start?'OUT':elapsed<run.at?'PUSH':'IN';
}

export function createQualifying(target,seat='NOR',autoPit=true){
  if(!Number.isFinite(target)||target<=0)throw new RangeError('Invalid qualifying target');
  if(!GRID.some(r=>r.code===seat))throw new RangeError('Unknown qualifying seat');
  const drivers=GRID.map(driver=>({
    ...driver,player:driver.code===seat,pace:target*(1+teamPace[driver.team]/1000),
  }));
  const q={index:0,eliminated:[],entries:drivers,autoPit};
  let events,sequence;
  function planRuns(field,index){
    const stage=STAGES[index];
    field.forEach((r,i)=>{
      // Seeded per driver and stage. Retrying keeps exactly the same opposition.
      const seed=drivers.findIndex(d=>d.code===r.code)*37+index*23;
      // Spread departures and the last attempts across the field. The first
      // driver is already approaching the line when the player takes control.
      const slot=(i+index*3)%field.length;
      const first=.56+slot*4.1;
      const last=stage.seconds-r.pace-24+slot*44/(field.length-1);
      const count=Math.max(1,Math.min(5,1+Math.floor((last-first)/(r.pace+46))));
      for(let n=0;n<count;n++){
        const fraction=n/Math.max(1,count-1);
        const stagger=n&&n<count-1?Math.sin(seed+n*7)*Math.min(38,(last-first)/(count-1)*.08):0;
        const start=first+fraction*(last-first)+stagger;
        if(start>=stage.seconds)break;
        const variation=((seed*(n+1)*17+target*7)%31-15)*.00032;
        const time=ms(r.pace*(1+variation+.0014*(count-n-1)-index*.003));
        const a=ms(time*(.326+(seed%7-3)*.003)),b=ms(time*(.347+(seed%5-2)*.003));
        const at=start+time;
        const run={out:start-7,start,at,inEnd:at+7,time,sectors:[a,b,ms(time-a-b)]};
        r.runs.push(run);
      }
      r.out=r.runs[0].out;
      r.flying=r.runs[0].start;
    });
  }
  // When the player is knocked out early, let the remaining drivers contest
  // the later sessions. Keep the player's own result screen intact for retries.
  function raceGrid(){
    if(!q.finished||q.through)throw new Error('Qualifying still in progress');
    const grid=[...q.rows,...q.eliminated];
    for(let index=q.index+1;index<STAGES.length;index++){
      const count=STAGES[index].field;
      const field=grid.slice(0,count).map(r=>({...r,runs:[]}));
      planRuns(field,index);
      for(const r of field){
        const fastest=r.runs.reduce((a,b)=>b.time<a.time?b:a);
        r.best=fastest.time;
        r.order=fastest.at;
      }
      field.sort((a,b)=>a.best-b.best||a.order-b.order);
      grid.splice(0,count,...field);
    }
    return grid.map(r=>GRID.find(d=>d.code===r.code));
  }
  function reset(){
    q.stage=STAGES[q.index];
    q.elapsed=0;q.remaining=q.stage.seconds;q.flag=false;q.finished=false;
    q.inPit=false;q.position=null;q.through=false;q.breakRemaining=0;
    q.latest=null;q.reference=null;
    q.bestSectors=[Infinity,Infinity,Infinity];q.last=null;
    sequence=0;
    q.rows=q.entries.map((driver,i)=>({
      ...driver,best:null,order:i,attempts:0,sectors:[Infinity,Infinity,Infinity],runs:[],
    }));
    q.you=q.rows.find(r=>r.player);
    const field=q.rows.filter(r=>!r.player);
    planRuns(field,q.index);
    events=field.flatMap(r=>r.runs.map(run=>({r,run})));
    events.sort((a,b)=>a.run.at-b.run.at);
    q.outstanding=events.length;
    q.revision=(q.revision||0)+1;
  }
  function post(row,time,sectors){
    row.attempts++;
    q.latest={row,time,improved:row.best===null||time<row.best};
    if(row.best===null||time<row.best){
      row.best=time;row.order=sequence++;
    }
    row.sectors=sectors.map((v,i)=>Math.min(v,row.sectors[i]));
    q.bestSectors=sectors.map((v,i)=>Math.min(v,q.bestSectors[i]));
    q.rows.sort((a,b)=>((a.best??Infinity)-(b.best??Infinity))||a.order-b.order);
    q.revision++;
  }
  function advanceFeed(until){
    while(events.length&&events[0].run.at<=until){
      const {r,run:{time,sectors}}=events.shift();
      post(r,time,sectors);
    }
    q.outstanding=events.length;
  }
  function finish(){
    if(q.finished)return;
    // Explicit skip only. The regular clock waits for the last flying lap.
    q.elapsed=Math.max(q.elapsed,q.stage.seconds,events.at(-1)?.run.at??0);
    advanceFeed(q.elapsed);
    q.flag=true;q.finished=true;q.remaining=0;
    q.inPit=true;
    q.position=q.rows.indexOf(q.you)+1;
    q.through=q.you.best!==null&&q.position<=q.stage.cut;
    q.breakRemaining=q.through?Math.max(0,q.stage.seconds+INTERVAL-q.elapsed):0;
    q.revision++;
  }
  function lap(record){
    if(q.finished||q.inPit)return;
    const legal=record.valid&&record.sectors.length===3&&record.sectors.every(v=>v>0&&Number.isFinite(v))
      &&record.time>0&&Number.isFinite(record.time);
    q.last={valid:legal,time:record.time,prior:[...q.you.sectors],sectors:record.sectors.map(ms)};
    if(legal){
      if(q.you.best===null||ms(record.time)<q.you.best)q.reference=record;
      post(q.you,ms(record.time),q.last.sectors);
    }
    if((legal&&q.autoPit)||q.flag)q.inPit=true;
  }
  // Called from the same fixed-step clock as physics. A lap in progress at zero
  // may finish. Crossing the line after the flag never starts another attempt.
  function tick(dt,timer=null){
    if(q.finished)return;
    q.elapsed+=dt;
    q.remaining=Math.max(0,q.stage.seconds-q.elapsed);
    advanceFeed(q.elapsed);
    if(q.remaining<1e-7){
      q.remaining=0;q.flag=true;
      if(!timer?.valid||timer.start===null||timer.start>=q.stage.seconds-1e-7)q.inPit=true;
      if(q.inPit&&!events.length)finish();
    }
  }
  function release(){
    if(!q.inPit||q.flag)return false;
    q.inPit=false;
    return true;
  }
  function wait(dt,rate){
    if(!q.inPit)return;
    if(q.finished){
      q.breakRemaining=Math.max(0,q.breakRemaining-dt*rate);
    }else if(q.flag){
      // Keep the final changes to the order readable even at high speed.
      tick(dt*Math.min(rate,4));
    }else tick(Math.min(q.remaining,dt*rate));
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
  return Object.assign(q,{tick,lap,finish,release,wait,next,reset,raceGrid});
}
