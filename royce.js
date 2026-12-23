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
const flip=(d,s)=>`<g${d<0?' transform="matrix(1 0 0 -1 0 100)"':''}>${s}</g>`,vio='stroke="#b6bac2" stroke-width="6" fill="none"',gold='stroke="#f4c862" stroke-width="6" fill="none"';
const RYG={
  'S&D':d=>flip(d,`<path d="M12 86 44 34 58 54 88 14" ${vio}/><path d="M34 34H76" ${gold}/>`),
  'INSIDE BAR':d=>flip(d,`<path d="M34 16V86M60 32V70" stroke="#b6bac2" stroke-width="5"/><path d="M25 26h18v50H25zM51 40h18v22H51z" fill="#b6bac2"/><path d="M74 32h16" ${gold}/><path d="M82 42V14M74 23l8-10 8 10" stroke="${d>0?'#3fcf8e':'#f2646f'}" stroke-width="6" fill="none"/>`),
  'TRENDLINE':d=>flip(d,`<path d="M12 20 86 56" ${gold}/><path d="M14 38 28 28 42 62 56 42 66 66 86 16" ${vio}/>`),
  'DOUBLE TOP':()=>`<path d="M10 78 30 20 48 56 68 20 88 76" ${vio}/><path d="M20 17h60" ${gold}/>`,
  'DOUBLE BOTTOM':()=>`<path d="M10 22 30 80 48 44 68 80 88 24" ${vio}/><path d="M20 83h60" ${gold}/>`};
const ryPts=(s,r=1)=>String(Math.round(Math.abs(s.entry-s.stop)*Math.abs(r)*10)/10);
const ryGlyph=(z,d)=>`<svg class="gl" viewBox="0 0 100 100" aria-hidden="true">${RYG[z](d)}</svg>`;
const rySteps=(z,d,wait)=>`<div class="st">${RYS[z](d).map((t,i)=>`<div class="${wait&&i===2?'w':''}"><i>${i+1}</i>${esc(t)}</div>`).join('')}</div>`;
const ryHead=(z,d,big,small,c)=>`<div class="hd">${ryGlyph(z,d)}<div><div class="by">ROYCE <span>SETUP</span></div><h3>${esc(RYN[z])}</h3></div>${big?`<div class="val"><b class="${c}">${big}</b><small>${small}</small></div>`:''}</div>`;
/* a Royce setup that waits for its price: a row in Signals */
const ryWait=r=>R({c:'hot ry',k:'r:'+r.id,tag:'<span class="tag rdy">Wait</span>',t:esc(r.sym),sub:`${esc(RYN[r.name])} \u00B7 ${r.dir>0?'buy':'sell'} only at ${px(r.sym,r.entry)} \u00B7 ${esc(r.tf)}`,ph:`${srcOf(r)} \u00B7 ${esc(RYN[r.name])} \u00B7 ${r.dir>0?'buy':'sell'} only at ${px(r.sym,r.entry)}`,c3:`<span class="m">${srcOf(r)}</span>`,at:'until '+when(r.end).split(' ').pop(),res:px(r.sym,r.entry),rc:'amber',note:'no trade yet'});
/* All / SD Radar / Royce */
const sf=()=>store.get('sf',''),sfOk=s=>!sf()||(sf()==='ry')===(s.src==='Royce');
let ryKey='';
function ryWaiting(L){
  const k=sf()+L.filter(r=>isRy(r)&&sfOk(r)).map(r=>r.id).join();
  if(k===ryKey)return;ryKey=k;$('#ryWait').innerHTML=L.filter(r=>isRy(r)&&sfOk(r)).map(ryWait).join('');mark();
}
$('#sf').onclick=e=>{const b=e.target.closest('button');if(!b)return;store.set('sf',b.dataset.f);shownSigs='';ryKey=null;render(D,false);queueAuto(true)};
document.addEventListener('click',e=>{const b=e.target.closest('[data-enter]');if(b){const s=D.sigs.find(s=>s.id===b.dataset.enter);if(s)enterTrade({sym:s.sym,dir:s.dir,sl:s.stop,tp:s.target,from:s.id})}});
