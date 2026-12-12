// 2026 format. Opponents are a simulated timing feed, not cars on the track.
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

export function createQualifying(target,seat='NOR'){
  if(!Number.isFinite(target)||target<=0)throw new RangeError('Invalid qualifying target');
  if(!GRID.some(r=>r.code===seat))throw new RangeError('Unknown qualifying seat');
  const drivers=GRID.map(driver=>({
    ...driver,player:driver.code===seat,pace:target*(1+teamPace[driver.team]/1000),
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
    q.you=q.rows.find(r=>r.player);
    q.rows.forEach(r=>{
      if(r===q.you)return;
      // Seeded per driver and stage. Retrying keeps exactly the same opposition.
      const seed=drivers.findIndex(d=>d.code===r.code)*37+q.index*23;
      r.out=1+seed%51;
      r.flying=r.out+12;
      const first=r.flying+r.pace;
      const last=Math.max(first,q.stage.seconds-24+seed%46);
      const runs=last-first>r.pace*3?[first,(first+last)/2,last]:
        last-first>r.pace+40?[first,last]:[first];
      runs.forEach((at,n)=>{
        const variation=((seed*(n+1)*17+target*7)%31-15)*.00032;
        const time=ms(r.pace*(1+variation+.0025*(runs.length-n-1)-q.index*.003));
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
