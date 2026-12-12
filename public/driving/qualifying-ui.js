import {formatLap} from './circuit-data.js?v=0.10.1';
import {GRID,remainingClock,splitColor} from './qualifying.js?v=0.15.0';

const $=id=>document.getElementById(id);
const signed=n=>(n>0?'+':'')+n.toFixed(3);
const lap=t=>t===null?'—':formatLap(t);
function timeGap(r,leader){
  if(r.best===null)return '—';
  return r===leader?'LEADER':signed(r.best-leader.best);
}

export function setupSeats(car){
  const select=$('q-seat');
  if(!select.options.length){
    let group;
    for(const r of GRID){
      if(group?.label!==r.team){
        group=document.createElement('optgroup');group.label=r.team;select.append(group);
      }
      group.append(new Option(`#${r.number} ${r.zh} · ${r.name}`,r.code));
    }
    select.onchange=()=>{
      select.style.borderLeftColor=GRID.find(r=>r.code===select.value).color;
      try{localStorage.setItem('myracing-seat-2026-'+select.dataset.car,select.value);}catch{}
    };
  }
  if(select.dataset.car===car)return;
  select.dataset.car=car;
  let saved;
  try{saved=localStorage.getItem('myracing-seat-2026-'+car);}catch{}
  select.value=GRID.some(r=>r.code===saved)?saved:({RB19:'VER',W33:'RUS'}[car]||'NOR');
  select.style.borderLeftColor=GRID.find(r=>r.code===select.value).color;
}

function status(r,elapsed,timer){
  if(r.player)return timer.start===null?'OUT':timer.valid?'PUSH':'DEL';
  return elapsed<r.out?'PIT':elapsed<r.flying?'OUT':'PUSH';
}
const statusText={PIT:'维修区',OUT:'出场圈',PUSH:'飞驰圈',DEL:'无效圈'};
function element(tag,text,cls){
  const el=document.createElement(tag);el.textContent=text;
  if(cls)el.className=cls;
  return el;
}
function row(r,pos,value,extra){
  const full=extra!==undefined;
  const el=document.createElement('div');
  el.className='q-row'+(r.player?' q-me':'');
  el.style.setProperty('--team',r.color);
  const driver=element('strong',full?r.name:r.code,'q-name');
  if(r.player)driver.append(element('em','你'));
  if(full)driver.append(element('small',`#${r.number}  ${r.code} · ${r.team}`));
  el.append(element('span',r.best===null?(r.player&&!full?'你':'–'):pos,'q-rank'),driver);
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
  document.querySelectorAll('.q-splits div').forEach((cell,i)=>{
    const personal=hold?q.last.prior[i]:you.sectors[i];
    cell.className=splitColor(values[i],personal,q.bestSectors[i],hold?q.last.valid:timer.valid);
    cell.querySelector('b').textContent=Number.isFinite(values[i])?values[i].toFixed(3):'—';
    cell.classList.toggle('active',!hold&&timer.start!==null&&timer.sectors.length===i);
  });
  const small=innerWidth<760||innerHeight<670;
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
  $(finished?'q-next':'q-return').focus();
  list.scrollTop=0;
  list.querySelector('.q-me').scrollIntoView({block:'nearest'});
}
