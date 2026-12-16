import {formatLap} from './circuit-data.js?v=0.10.1';
import {GRID,remainingClock,splitColor,trackStatus} from './qualifying.js?v=0.16.0';
import {formatRaceGap,raceSplits} from './race-timing.js';

const $=id=>document.getElementById(id);
const compactTower=()=>innerWidth<760||innerHeight<670||$('drive-ui').classList.contains('compact-hud');
const signed=n=>(n>0?'+':'')+n.toFixed(3);
const lap=t=>t===null?'—':formatLap(t);
function timeGap(r,leader){
  if(r.best===null)return '—';
  return r===leader?'LEADER':signed(r.best-leader.best);
}

export function setupSeats(car,design){
  const select=$('q-seat');
  if(select.dataset.car===car)return;
  select.replaceChildren();
  let group;
  for(const r of GRID){
    if(design&&r.team!==design.team)continue;
    if(group?.label!==r.team){
      group=document.createElement('optgroup');group.label=r.team;select.append(group);
    }
    group.append(new Option(`#${r.number} ${r.zh} · ${r.name}`,r.code));
  }
  select.onchange=()=>{
    select.style.borderLeftColor=GRID.find(r=>r.code===select.value).color;
    try{localStorage.setItem('myracing-seat-2026-'+select.dataset.car,select.value);}catch{}
  };
  select.dataset.car=car;
  let saved;
  try{saved=localStorage.getItem('myracing-seat-2026-'+car);}catch{}
  select.value=[...select.options].some(o=>o.value===saved)?saved:design?.seat||({RB19:'VER',W33:'RUS'}[car]||'NOR');
  select.style.borderLeftColor=GRID.find(r=>r.code===select.value).color;
}

function status(r,elapsed,timer){
  if(r.player)return timer.start===null?'OUT':timer.valid?'PUSH':'DEL';
  return trackStatus(r,elapsed);
}
const statusText={PIT:'维修区',OUT:'出场圈',PUSH:'飞驰圈',DEL:'无效圈',IN:'回站圈'};
function element(tag,text,cls){
  const el=document.createElement(tag);el.textContent=text;
  if(cls)el.className=cls;
  return el;
}
function row(r,pos,value,extra,racing=false){
  const full=extra!==undefined;
  const el=document.createElement('div');
  el.className='q-row'+(r.player?' q-me':'');
  el.style.setProperty('--team',r.color);
  const driver=element('strong',full?r.name:r.code,'q-name');
  if(r.player)driver.append(element('em','你'));
  if(full)driver.append(element('small',`#${r.number}  ${r.code} · ${r.team}`));
  el.append(element('span',!racing&&r.best===null?(r.player&&!full?'你':'–'):pos,'q-rank'),driver);
  if(!full){
    const detail=element('span',r.zh,'q-detail');
    detail.append(element('small',r.team));el.append(detail);
  }
  const mark=element('span',value,'q-mark');
  if(statusText[value]){mark.dataset.state=value;mark.setAttribute('aria-label',statusText[value]);}
  if(pos===1&&r.best!==null)el.classList.add('q-leader');
  el.append(mark);
  if(full)el.append(element('span',extra,'q-gap'));
  return el;
}

// Until a valid lap is posted there is no position. Show the first cars leaving
// the pits, then replace them with the leaders, the cut battle and the player.
export function towerRows(q,small){
  const {rows,you,stage}=q;
  const timed=rows.filter(r=>r.best!==null);
  const visible=new Set(timed.slice(0,small?1:3));
  if(stage.cut&&timed.length>=stage.cut){
    visible.add(timed[stage.cut-1]);
    if(timed.length>stage.cut)visible.add(timed[stage.cut]);
  }
  if(you.best!==null){
    const i=timed.indexOf(you);
    visible.add(you);
    if(!small&&i>0)visible.add(timed[i-1]);
    if(!small&&i+1<timed.length)visible.add(timed[i+1]);
  }
  const result=timed.filter(r=>visible.has(r));
  const pending=rows.filter(r=>!r.player&&r.best===null).sort((a,b)=>a.out-b.out);
  result.push(...pending.slice(0,Math.max(0,(small?2:4)-result.length)));
  if(you.best===null)result.push(you);
  return result;
}

let lastSession,stamp;
export function updateQualifying(q,timer){
  const {stage,rows,you}=q;
  const position=rows.indexOf(you)+1,limit=stage.cut||1;
  const cutoff=rows[limit-1],clock=remainingClock(q.remaining);
  $('q-clock').textContent=clock;
  $('q-flag').textContent=q.flag?'方格旗':'排位赛';
  $('q-live').classList.toggle('flag',q.flag);
  $('q-round').textContent=stage.name;
  $('q-live').style.setProperty('--driver-color',you.color);
  $('q-code').textContent=you.code+' · '+you.number;
  $('q-position').textContent=you.best===null?'—':'P'+position;
  $('q-state').textContent=timer.start===null?'出场圈 · 驶过计时线':!timer.valid?'无效 · '+timer.reason:
    timer.trackWarning?'立即返回赛道':q.flag?'最后飞驰圈':'FLYING LAP　'+String(timer.lap).padStart(2,'0');
  $('q-live').classList.toggle('deleted',!timer.valid);
  $('q-time').textContent=formatLap(timer.time);
  $('q-best').textContent=lap(you.best);
  const delta=timer.delta;
  $('q-delta').textContent=Number.isFinite(delta)?signed(delta):'—';
  $('q-delta').className=Number.isFinite(delta)?delta<=0?'gain':'loss':'';
  const hold=q.last&&timer.time<6;
  const values=hold?q.last.sectors:timer.sectors;
  document.querySelectorAll('#q-live .q-splits div').forEach((cell,i)=>{
    const personal=hold?q.last.prior[i]:you.sectors[i];
    cell.className=splitColor(values[i],personal,q.bestSectors[i],hold?q.last.valid:timer.valid);
    cell.querySelector('b').textContent=Number.isFinite(values[i])?values[i].toFixed(3):'—';
    cell.classList.toggle('active',!hold&&timer.start!==null&&timer.sectors.length===i);
  });
  const small=compactTower();
  const key=[q.revision,clock,small,status(you,q.elapsed,timer)].join('/');
  if(lastSession===q&&stamp===key)return;
  stamp=key;lastSession=q;
  const count=rows.filter(r=>r.best!==null).length;
  $('q-progress').style.transform=`scaleX(${q.remaining/stage.seconds})`;
  $('q-count').textContent=cutoff.best===null?'车手  /  车队':`已计时  ${count} / ${rows.length}`;
  $('q-column').textContent=count?'最快圈 / 差距':'车手状态';
  const items=[];
  let previous=0;
  for(const r of towerRows(q,small)){
    const p=rows.indexOf(r)+1;
    const value=r.best===null?status(r,q.elapsed,timer):p===1?lap(r.best):timeGap(r,rows[0]);
    const item=row(r,p,value);
    if(r.best!==null&&p>previous+1)item.classList.add('q-jump');
    if(stage.cut&&p===limit+1&&r.best!==null)item.classList.add('q-out');
    items.push(item);previous=p;
  }
  $('q-rows').replaceChildren(...items);
  const pending=cutoff.best===null;
  $('q-line').textContent=stage.cut?(pending?`前 ${limit} 晋级`:`P${limit} 晋级线`):'杆位';
  $('q-cutoff').textContent=pending?`已计时 ${count}/${rows.length}`:lap(cutoff.best);
  $('q-live').classList.toggle('pending',pending);
  $('q-live').classList.toggle('outside',!!stage.cut&&!pending&&position>limit);
}

export function showClassification(q,track,timer){
  const {rows,stage,you,finished}=q;
  $('board-time').textContent='最快圈';$('board-gap').textContent='差距';
  $('q-race').hidden=!finished;
  $('q-repeat').textContent='重试本节';
  $('q-next').hidden=false;
  const result=q.through?'晋级 Q'+(q.index+2):you.best===null?'无有效圈':stage.cut?'未晋级':q.position===1?'杆位':'排位完成';
  $('q-location').textContent=track+'　/　'+stage.name+'　/　模拟计时';
  $('q-result-title').textContent=finished?((you.best===null?'':'P'+q.position+'　')+result):`全场排名　${remainingClock(q.remaining)}`;
  $('q-summary').textContent=`${you.zh} · ${you.team}　最佳 ${lap(you.best)}　`+(stage.cut?'P'+stage.cut+' 晋级线 '+lap(rows[stage.cut-1].best):'杆位 '+lap(rows[0].best));
  const list=$('q-standings');list.replaceChildren();
  rows.forEach((r,i)=>{
    const value=!finished&&r.best===null?statusText[status(r,q.elapsed,timer)]:lap(r.best);
    const item=row(r,i+1,value,timeGap(r,rows[0]));
    if(stage.cut&&i===stage.cut&&rows[i-1].best!==null)item.classList.add('q-out');
    list.append(item);
  });
  q.eliminated.forEach((r,i)=>list.append(row(r,rows.length+i+1,lap(r.best),rows.length+i>=16?'Q1 OUT':'Q2 OUT')));
  $('q-return').hidden=finished;
  $('q-next').parentElement.hidden=!finished;
  $('q-next').textContent=q.through?'进入 Q'+(q.index+2)+' →':'重开排位赛';
  $('q-results').showModal();
  $(finished?'q-race':'q-return').focus();
  list.scrollTop=0;
  list.querySelector('.q-me').scrollIntoView({block:'nearest'});
}

let pitStamp,previousPit;
export function updatePitWall(q,rate,paused){
  const {rows,you,stage,latest,flag,finished,through}=q;
  const pos=rows.indexOf(you)+1,next='Q'+(q.index+2);
  const clock=remainingClock(finished?q.breakRemaining:q.remaining);
  const key=[q.revision,clock,q.outstanding,rate,paused].join('/');
  if(previousPit===q&&pitStamp===key)return;
  pitStamp=key;previousPit=q;
  const cutoff=rows[(stage.cut||1)-1].best;
  $('pit-stage').textContent=stage.name;
  $('pit-title').textContent=finished?(through?'晋级 '+next:stage.cut?'未能晋级':'排位完成'):
    flag?'等待最后一批车手收圈':you.best===null?'准备出站':'等待其他车手成绩';
  $('pit-clock').textContent=clock;
  $('pit-label').textContent=paused?'已暂停':finished?(through?'节间休息 · 自动进入 '+next:'最终成绩'):
    flag?'方格旗 · '+q.outstanding+' 辆仍在飞驰':'本节剩余时间';
  $('pit-pos').textContent=you.best===null?'—':'P'+pos;
  $('pit-pos').className=stage.cut&&pos>stage.cut&&cutoff!==null?'danger':'';
  $('pit-best').textContent=lap(you.best);
  $('pit-target').textContent=stage.cut?'P'+stage.cut+' 晋级线':'杆位';
  $('pit-cut').textContent=lap(cutoff);
  $('pit-news').textContent=latest?latest.row.zh+'  /  '+lap(latest.time)+(latest.improved?'  ·  个人最快':'  ·  未提升'):'尚无车手完成计时圈';
  $('pit-count').textContent='已计时 '+rows.filter(r=>r.best!==null).length+' / '+rows.length;
  const table=$('pit-rows');
  const scroll=table.scrollTop;
  table.replaceChildren(...rows.map((r,i)=>{
    const text=finished?timeGap(r,rows[0]):r.player?'P 房':statusText[trackStatus(r,q.elapsed)];
    const item=row(r,i+1,lap(r.best),text);
    if(stage.cut&&i===stage.cut)item.classList.add('q-out');
    return item;
  }));
  table.scrollTop=scroll;
  $('pit-pause').textContent=paused?'继续 ▷':'暂停 Ⅱ';
  $('pit-go').hidden=flag&&!through;
  $('pit-go').textContent=finished?'进入 '+next+' →':'再次出站 →';
  $('pit-go').disabled=paused||(!finished&&q.remaining<1);
  $('pit-skip').hidden=finished;
  $('pit-skip').disabled=paused;
  $('pit-skip').textContent=flag?'跳至最终成绩':'快进至方格旗';
  for(const b of $('pit-rates').children)b.setAttribute('aria-pressed',String(+b.dataset.rate===rate));
}

const raceRow=(car,pos,time,gap)=>row({...car.driver,player:car.player,best:car.best},pos,time,gap,true);
const metres=d=>Math.round(Math.abs(d))+' m';
export function raceTowerPositions(position,total,compact){
  const leaders=compact?1:3,around=compact?1:2;
  const positions=[];
  for(let p=1;p<=total;p++){
    if(p<=leaders||Math.abs(p-position)<=around)positions.push(p);
  }
  return positions;
}
export const gapModes={interval:'前车间隔',leader:'距榜首',distance:'距你米数'};
export function raceMark(r,position,mode){
  const car=r.rows[position-1];
  if(mode==='distance')return car===r.you?'你':car.finish!==null?'完赛':metres(car.d-r.you.d);
  if(position===1)return '领跑';
  if(car.finish!==null)return '完赛';
  const ahead=r.rows[mode==='leader'?0:position-2];
  return formatRaceGap(r.timing.gap(ahead,car));
}

// Reuse the driver elements while the order holds. Most frames only the
// gap changes, and swapping places should not rebuild the entire tower.
const liveRows=new WeakMap();
function updateStandings(r,mode){
  const container=$('r-rows');
  const list=[];
  let prev=0,changed=false;
  for(const p of raceTowerPositions(r.position,r.rows.length,compactTower())){
    const car=r.rows[p-1];
    if(!liveRows.has(car)){
      const el=raceRow(car,p,'');
      liveRows.set(car,{el,rank:el.querySelector('.q-rank'),mark:el.querySelector('.q-mark')});
    }
    const {el,rank,mark}=liveRows.get(car);
    if(rank.textContent!==String(p))rank.textContent=p;
    const text=raceMark(r,p,mode);
    if(mark.textContent!==text)mark.textContent=text;
    el.classList.toggle('q-jump',p>prev+1);
    el.classList.toggle('q-leader',p===1);
    if(container.children[list.length]!==el)changed=true;
    list.push(el);prev=p;
  }
  if(changed||container.childElementCount!==list.length)container.replaceChildren(...list);
}

export function updateRace(r,mode='interval'){
  const {rows,you,position,laps,countdown,elapsed}=r;
  $('start-lights').hidden=countdown<=0;
  if(countdown>0)Array.from($('start-lights').children).forEach((light,i)=>{
    light.classList.toggle('lit',countdown<=5.65-i);
  });
  $('r-laps').textContent=Math.min(laps,you.completed+1)+' / '+laps+' 圈';
  $('r-position').textContent='P'+position;
  $('r-code').textContent=you.driver.code+' · '+you.driver.number;
  $('race-live').style.setProperty('--driver-color',you.driver.color);
  $('r-clock').textContent=remainingClock(Math.floor(elapsed));
  $('r-time').textContent=formatLap(elapsed-you.lastCross);
  $('r-status').textContent=countdown>0?'熄灯发车':r.flag?'方格旗':you.completed===laps-1?'最后一圈':'正赛';
  $('r-best').textContent=lap(you.best);
  $('r-last').textContent=lap(you.last);
  const splits=raceSplits(r);
  for(const [i,cell] of Array.from($('r-splits').children).entries()){
    const {time,color}=splits[i];
    const text=time===null?'—':time.toFixed(3);
    if(cell.className!==color)cell.className=color;
    if(cell.lastElementChild.textContent!==text)cell.lastElementChild.textContent=text;
  }
  const fastest=r.timing.fastest;
  const band=$('r-fastest');
  band.hidden=!fastest;
  if(fastest){
    band.querySelector('strong').textContent=fastest.driver.code;
    band.querySelector('b').textContent=lap(fastest.time);
  }
  const gain=you.slot-position;
  $('r-change').textContent=gain>0?'▲ '+gain:gain<0?'▼ '+(-gain):'—';
  $('r-change').className=gain>0?'up':gain<0?'danger':'';
  $('r-count').textContent='P'+position+' / '+rows.length;
  $('r-gap-label').textContent=gapModes[mode];
  updateStandings(r,mode);
}
function raceResults(r,track){
  const {rows,you,position,finished}=r;
  const count=rows.filter(car=>car.finish!==null).length;
  const label=r.classified?'最终成绩':'已冲线 '+count+' / '+rows.length;
  $('q-location').textContent=track+'　/　正赛　/　'+r.laps+' 圈'+(finished?'　/　'+label:'');
  $('q-result-title').textContent=finished?(position===1?'比赛胜利':'P'+position+'　正赛完赛'):'正赛排名';
  $('q-summary').textContent=you.driver.zh+'　P'+you.slot+' 起步　·　'+(finished?'完赛时间 ':'比赛时间 ')+formatLap(you.finish??r.elapsed);
  $('board-time').textContent='最快圈';$('board-gap').textContent='距榜首';
  const leader=rows[0],list=$('q-standings');
  const scroll=list.scrollTop;
  list.replaceChildren(...rows.map((car,i)=>{
    let gap=i===0?'LEADER':formatRaceGap(r.timing.gap(leader,car));
    if(finished&&car.finish===null)gap=r.classified?'未完赛':'在赛道';
    const el=raceRow(car,i+1,lap(car.best),gap);
    el.classList.toggle('r-fastest',car.driver===r.timing.fastest?.driver);
    return el;
  }));
  list.scrollTop=scroll;
}
export function showRaceBoard(r,track){
  const {finished}=r;
  raceResults(r,track);
  $('q-return').hidden=finished;
  $('q-next').parentElement.hidden=!finished;
  $('q-race').hidden=true;$('q-next').hidden=true;
  $('q-repeat').textContent='再赛一场';
  $('q-results').showModal();
  $(finished?'q-repeat':'q-return').focus();
  $('q-standings').querySelector('.q-me').scrollIntoView({block:'nearest'});
  if(finished)requestAnimationFrame(function classify(){
    if(!$('q-results').open||!r.finished)return;
    const remaining=r.cars.filter(c=>c.finish===null).length;
    r.settle();
    if(r.classified||remaining!==r.cars.filter(c=>c.finish===null).length)raceResults(r,track);
    if(!r.classified)requestAnimationFrame(classify);
  });
}
