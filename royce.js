/* Royce setups in the app: the name of the setup, its 3 steps, EMA 25 and the gold line of the setup. */
'use strict';
const isRy=s=>s.src==='Royce'&&!!RYN[s.zone||s.name];
const RYN={'S&D':'S&D A-B-C','INSIDE BAR':'Inside bar','TRENDLINE':'Trendline break','DOUBLE TOP':'Double top','DOUBLE BOTTOM':'Double bottom'};
const RYS={
  'S&D':d=>['Strong trend '+(d>0?'up':'down'),'Short pullback','Break of the pullback'],
  'INSIDE BAR':d=>['Inside bar closed',(d>0?'Above':'Below')+' EMA 25','Break '+(d>0?'up':'down')],
  'TRENDLINE':d=>['Clean trend line','Candle closed through','Next open stays '+(d>0?'above':'below')],
  'DOUBLE TOP':()=>['First top','Touched again','Next open below it'],
  'DOUBLE BOTTOM':()=>['First bottom','Touched again','Next open above it']};
const flip=(d,s)=>`<g${d<0?' transform="matrix(1 0 0 -1 0 100)"':''}>${s}</g>`,vio='stroke="#b092ff" stroke-width="6" fill="none"',gold='stroke="#f4c862" stroke-width="6" fill="none"';
const RYG={
  'S&D':d=>flip(d,`<path d="M12 86 44 34 58 54 88 14" ${vio}/><path d="M34 34H76" ${gold}/>`),
  'INSIDE BAR':d=>flip(d,`<path d="M34 16V86M60 32V70" stroke="#b092ff" stroke-width="5"/><path d="M25 26h18v50H25zM51 40h18v22H51z" fill="#b092ff"/><path d="M74 32h16" ${gold}/><path d="M82 42V14M74 23l8-10 8 10" stroke="${d>0?'#35e0a1':'#ff5c6c'}" stroke-width="6" fill="none"/>`),
  'TRENDLINE':d=>flip(d,`<path d="M12 20 86 56" ${gold}/><path d="M14 38 28 28 42 62 56 42 66 66 86 16" ${vio}/>`),
  'DOUBLE TOP':()=>`<path d="M10 78 30 20 48 56 68 20 88 76" ${vio}/><path d="M20 17h60" ${gold}/>`,
  'DOUBLE BOTTOM':()=>`<path d="M10 22 30 80 48 44 68 80 88 24" ${vio}/><path d="M20 83h60" ${gold}/>`};
const ryPts=(s,r=1)=>String(Math.round(Math.abs(s.entry-s.stop)*Math.abs(r)*10)/10);
const ryGlyph=(z,d)=>`<svg class="gl" viewBox="0 0 100 100" aria-hidden="true">${RYG[z](d)}</svg>`;
const rySteps=(z,d,wait)=>`<div class="st">${RYS[z](d).map((t,i)=>`<div class="${wait&&i===2?'w':''}"><i>${i+1}</i>${esc(t)}</div>`).join('')}</div>`;
const ryHead=(z,d,big,small,c)=>`<div class="hd">${ryGlyph(z,d)}<div><div class="by">ROYCE <span>SETUP</span></div><h3>${esc(RYN[z])}</h3></div>${big?`<div class="val"><b class="${c}">${big}</b><small>${small}</small></div>`:''}</div>`;
const ryMeta=(s,tag,t)=>`<div class="meta"><span class="tag ${s.dir>0?'b':'s'}">${tag}</span>${esc(s.sym)} \u00B7 ${esc(s.tf)} \u00B7 ${t}</div>`;
function ryCard(s,i){
  const done=s.r!=null,big=done?(s.r>=0?'+':'\u2212')+ryPts(s,s.r)+' pts':ryPts(s)+' pts',how=!done?'stop and target':s.r===1?'target hit':s.r===-1?'stop hit':'closed by time';
  return`<div class="ry in" style="--n:${Math.min(i,6)*2}"><button class="ryb" data-s="${esc(s.id)}">${ryHead(s.zone,s.dir,big,how,done?cls(s.r):'')}${ryMeta(s,esc(s.name),when(s.t0))}<canvas class="cv" data-c="${esc(s.id)}"></canvas>${!done&&D.q?.[s.sym]!=null?meter(s.entry,s.stop,s.target,D.q[s.sym],s.dir):''}${rySteps(s.zone,s.dir)}</button>${done?'':`<button class="btn" data-enter="${esc(s.id)}">Enter this trade</button>`}</div>`;
}
const ryWait=r=>`<div class="ry in" style="--n:0">${ryHead(r.name,r.dir,px(r.sym,r.entry),'waiting for this price','')}${ryMeta(r,r.dir>0?'BUY soon?':'SELL soon?','until '+when(r.end).split(' ').pop())}<canvas class="cv" data-w="${esc(r.id)}"></canvas>${rySteps(r.name,r.dir,true)}<p class="left">No trade yet. SL ${px(r.sym,r.stop)} \u00B7 TP ${px(r.sym,r.target)}</p></div>`;
/* on Home: a short card with a countdown */
const ryReady=r=>`<button class="ready ryr" data-r="${esc(r.id)}" data-ry><div class="ring"><svg viewBox="0 0 78 78"><circle cx="39" cy="39" r="32"/><circle class="v" cx="39" cy="39" r="32"/></svg><b></b></div><div><div class="by">ROYCE <span>${esc(RYN[r.name])}</span></div><strong>Get ready to ${r.dir>0?'BUY':'SELL'}</strong><p>${esc(r.sym)} \u00B7 ${esc(r.tf)} \u00B7 only if price reaches <b>${px(r.sym,r.entry)}</b></p><p>No trade yet. SL ${px(r.sym,r.stop)} \u00B7 TP ${px(r.sym,r.target)}</p></div></button>`;
/* All / SD Radar / Royce */
const sf=()=>store.get('sf',''),sfOk=s=>!sf()||(sf()==='ry')===(s.src==='Royce');
let ryW={};
function drawWait(){
  document.querySelectorAll('#ryWait canvas').forEach(c=>{const r=(D.ready||[]).find(r=>r.id===c.dataset.w),w=ryW[c.dataset.w];
    if(r&&w){c.style.display='';chart(c,{s:r.sym,d:r.dir,o:r.entry,sl:r.stop,tp:r.target,c:null,...w,j:null},1e9,180)}else c.style.display='none'});
}
let ryKey='';
function ryWaiting(L){
  const R=L.filter(r=>isRy(r)&&sfOk(r)),k=R.map(r=>r.id).join();
  if(k===ryKey)return;ryKey=k;$('#ryWait').innerHTML=R.map(ryWait).join('');drawWait();
}
$('#sf').onclick=e=>{const b=e.target.closest('button');if(!b)return;store.set('sf',b.dataset.f);shownSigs='';ryKey=null;render(D,false);drawSignals(true)};
document.addEventListener('click',e=>{const b=e.target.closest('[data-enter]');if(b){const s=D.sigs.find(s=>s.id===b.dataset.enter);if(s)enterTrade({sym:s.sym,dir:s.dir,sl:s.stop,tp:s.target,from:s.id})}else if(e.target.closest('[data-ry]')){go('signals');kinds(0)}});
