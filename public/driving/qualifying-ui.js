import {formatLap} from './circuit-data.js?v=0.10.1';
import {remainingClock,splitColor} from './qualifying.js';

const $=id=>document.getElementById(id);
const signed=n=>(n>0?'+':'')+n.toFixed(3);
const lap=t=>t===null?'NO TIME':formatLap(t);
function timeGap(r,leader){
  if(r.best===null)return '—';
  return r===leader?'LEADER':signed(r.best-leader.best);
}
function row(r,pos,value,extra){
  const el=document.createElement('div');
  el.className='q-row'+(r.code==='YOU'?' q-me':'');
  el.style.setProperty('--team',r.color);
  for(const [tag,content] of [['span',pos],['strong',r.code],['span',value],['span',extra]]){
    if(content===undefined)continue;
    const item=document.createElement(tag);item.textContent=content;el.append(item);
  }
  return el;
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
  const key=[q.revision,clock,small].join('/');
  if(lastSession===q&&stamp===key)return;
  stamp=key;lastSession=q;
  const list=$('q-rows');
  list.replaceChildren();
  // Always show P1, the cutoff and the player, even on a phone.
  let prev=0;
  rows.forEach((r,i)=>{
    const p=i+1;
    if(p>(small?1:3)&&Math.abs(position-p)>(small?0:1)&&p!==limit&&p!==limit+1)return;
    const value=r.best===null?(r===you?'NO TIME':q.elapsed<r.out?'PIT':'OUT'):
      p===1||p===limit?lap(r.best):timeGap(r,rows[0]);
    const item=row(r,p,value);
    if(p>prev+1)item.classList.add('q-jump');
    if(stage.cut&&p===limit+1)item.classList.add('q-out');
    list.append(item);prev=p;
  });
  $('q-line').textContent=stage.cut?'P'+limit+' 晋级线':'杆位';
  $('q-cutoff').textContent=lap(cutoff.best);
}

export function showClassification(q,track){
  const {rows,stage,you}=q;
  const result=q.through?'晋级 Q'+(q.index+2):you.best===null?'无有效圈':stage.cut?'未晋级':q.position===1?'杆位':'排位完成';
  $('q-location').textContent=track+'　/　'+stage.name+'　/　模拟排名';
  $('q-result-title').textContent='P'+q.position+'　'+result;
  $('q-summary').textContent='本节最佳　'+lap(you.best)+'　 · 　'+(stage.cut?'P'+stage.cut+' 晋级线　'+lap(rows[stage.cut-1].best):'杆位　'+lap(rows[0].best));
  const list=$('q-standings');list.replaceChildren();
  rows.forEach((r,i)=>{
    const item=row(r,i+1,lap(r.best),timeGap(r,rows[0]));
    if(stage.cut&&i===stage.cut)item.classList.add('q-out');
    list.append(item);
  });
  q.eliminated.forEach((r,i)=>list.append(row(r,rows.length+i+1,lap(r.best),rows.length+i>=16?'Q1 OUT':'Q2 OUT')));
  $('q-next').textContent=q.through?'进入 Q'+(q.index+2)+' →':'重开排位赛';
  $('q-results').showModal();
  $('q-next').focus();
  list.querySelector('.q-me').scrollIntoView({block:'nearest'});
}
