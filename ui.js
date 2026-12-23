/* The frame of the app: taps on rows and buttons, the wide-screen pane, the keyboard and the search menu.
   Nothing here can send an order: an order still needs the slide on the trade check page. */
'use strict';
const wide=()=>innerWidth>=900;
const paneOn=()=>$('#sheet').classList.contains('on');

/* which row is open in the pane */
function mark(){
  document.querySelectorAll('.r.sel').forEach(e=>e.classList.remove('sel'));
  if(paneKey&&paneOn())document.querySelectorAll('.r[data-key]').forEach(e=>{if(e.dataset.key===paneKey)e.classList.add('sel')});
}
/* the small numbers beside the titles */
function counts(){
  if(!D||!W)return;const now=Date.now()/1000,n=(D.ready||[]).filter(r=>r.end>now).length+D.sigs.filter(s=>s.r==null).length;
  $('#nN').textContent=n;$('#nP').textContent=W.pos.length;$('#needE').hidden=!!n;
  document.querySelectorAll('.needN').forEach(e=>{e.textContent=n;e.hidden=!n});
  const K=$('#kinds').children;$('i',K[0]).textContent=D.sigs.length;$('i',K[1]).textContent=(D.alerts||[]).length;
}
const rowsNow=()=>[...document.querySelectorAll('.scr.on .r[data-key]')].filter(e=>e.offsetParent);

/* wide screen: the pane is never empty when the page has rows. The first row is shown until you pick one. */
let autoT=0;
function queueAuto(pageChanged){
  clearTimeout(autoT);if(!wide())return;
  autoT=setTimeout(async()=>{
    if(!wide()||!D||opening||$('#gate').classList.contains('on')||$('#res.on'))return;
    const on=paneOn();
    if(on&&!(pageChanged&&!TR.open&&!TR.busy))return;
    const el=$('#app').dataset.page==='stats'?null:rowsNow()[0];if($('#app').dataset.page==='bt'&&BT.tab!==3)return;
    if(!el){if(on)closeSheet(true);return}
    if(on&&el.dataset.key===paneKey)return;
    if(await openKey(el.dataset.key)&&paneOn()){paneAuto=true;mark()}
  },90);
}
addEventListener('resize',()=>{if(!wide()&&paneAuto&&paneOn())closeSheet(true);queueAuto()});       // a pane the app opened by itself must not cover a small screen

/* ---------- taps ---------- */
document.addEventListener('click',e=>{
  const t=e.target;if(!t.closest||t.closest('[data-bell]'))return;
  const g=t.closest('[data-g]');if(g){go(g.dataset.g);return}
  if(t.closest('[data-cmdx]')){cmdClose();return}
  if(t.closest('[data-cmd]')){if(D)cmdShow();return}
  if(!D)return;
  if(t.closest('[data-new]')){enterTrade();return}
  if(t.closest('[data-set]')){settings();return}
  const m=t.closest('[data-mk]');if(m){const s=m.dataset.mk,x=W.trades.find(t=>t.s===s&&t.m)||W.trades.find(t=>t.s===s);if(x)openKey('t:'+x.k);return}
  const r=t.closest('[data-key]');if(r)openKey(r.dataset.key);
});

/* ---------- search menu (Ctrl K or /) ---------- */
let cmdL=[],cmdI=0;
function cmdItems(){
  const L=[['Go to Inbox',()=>go('home'),'1'],['Go to Signals',()=>go('signals'),'2'],['Go to Trades',()=>go('trades'),'3'],['Go to Stats',()=>go('stats'),'4'],['Go to Backtest',()=>go('bt'),'5'],['Backtest: new session',()=>btNew()],['New trade check',()=>enterTrade(),'N'],['Settings and notifications',()=>settings()],
    ['Signals: entries',()=>{go('signals');kinds(0)}],['Signals: SNR and breaks',()=>{go('signals');kinds(1)}],['Signals: next levels',()=>{go('signals');kinds(2)}],['Signals: markets',()=>{go('signals');kinds(3)}],
    ['Stats: results',()=>{go('stats');statTab(0)}],['Stats: my habits',()=>{go('stats');statTab(1)}],['Stats: signal proof',()=>{go('stats');statTab(2)}]];
  if(D.ct)for(const k of Object.keys(SRC))if(k!=='all'||D.all)L.push([k==='all'?'Show all accounts':`Show ${SRC[k]} only`,()=>setSrc(k)]);
  for(const p of [...D.pos,...(D.ct?.pos||[])])L.push([`Open trade: ${p.s} ${p.d>0?'buy':'sell'}`,()=>openKey('p:'+p.k,true),'',money(p.p,1)]);
  for(const m of MKT?.L||[])L.push([`Market: ${m.s}${m.name!==m.s?' · '+m.name:''}`,()=>openKey('m:'+m.s,true),'',pcTx(mkPct(mkNow(m),m.pc))]);
  for(const s of D.sigs.slice(0,40))L.push([`Signal: ${s.sym} ${s.dir>0?'buy':'sell'} \u00B7 ${sigWhat(s)} \u00B7 ${s.tf}`,()=>openKey('s:'+s.id,true),'',when(s.t0)]);
  for(const t of allTrades(D).slice(0,80))L.push([`Trade: ${t.s} ${t.d>0?'buy':'sell'} ${money(t.p,1)}`,()=>openKey('t:'+t.k,true),'',when(t.t1)]);
  return L;
}
const cmdOpen=()=>!$('#cmd').hidden;
function cmdDraw(){
  const q=$('#cq').value.trim().toLowerCase().split(/\s+/).filter(Boolean),L=cmdL.map((c,i)=>[c,i]).filter(([c])=>q.every(w=>c[0].toLowerCase().includes(w))).slice(0,50);
  cmdI=Math.max(0,Math.min(cmdI,L.length-1));
  $('#cl').innerHTML=L.map(([c,i],n)=>`<button data-ci="${i}" class="${n===cmdI?'act':''}"><span>${esc(c[0])}</span>${c[2]?`<kbd>${c[2]}</kbd>`:c[3]?`<small class="num">${esc(c[3])}</small>`:''}</button>`).join('')||'<p>Nothing found. Try a market, like XAUUSD.</p>';
  $('#cl .act')?.scrollIntoView({block:'nearest'});
}
function cmdShow(){cmdL=cmdItems();cmdI=0;$('#cq').value='';$('#cmd').hidden=false;cmdDraw();$('#cq').focus()}
function cmdClose(){$('#cmd').hidden=true;$('#cq').blur()}
function cmdRun(i){const c=cmdL[i];cmdClose();if(c)c[1]()}
$('#cq').addEventListener('input',()=>{cmdI=0;cmdDraw()});
$('#cl').addEventListener('click',e=>{const b=e.target.closest('[data-ci]');if(b)cmdRun(+b.dataset.ci)});

/* ---------- keyboard ---------- */
document.addEventListener('keydown',e=>{
  const key=e.key.length===1?e.key.toLowerCase():e.key;
  if((e.ctrlKey||e.metaKey)&&key==='k'){e.preventDefault();if(cmdOpen())cmdClose();else if(D&&!$('#gate').classList.contains('on')&&!$('#res.on'))cmdShow();return}
  if(cmdOpen()){
    if(key==='Escape')cmdClose();
    else if(key==='ArrowDown'||key==='ArrowUp'){e.preventDefault();cmdI+=key==='ArrowDown'?1:-1;cmdDraw()}
    else if(key==='Enter'){e.preventDefault();const b=$('#cl .act');if(b)cmdRun(+b.dataset.ci)}
    return;
  }
  if(key==='Escape'){if(!$('#res.on'))closeSheet();return}
  if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||e.ctrlKey||e.metaKey||e.altKey||!D||$('#gate').classList.contains('on')||$('#res.on'))return;
  if((key==='Enter'||key===' ')&&e.target.matches?.('div.r[data-key]')){e.preventDefault();openKey(e.target.dataset.key);return}
  if(key==='/'){e.preventDefault();cmdShow();return}
  if($('#app').dataset.page==='bt'&&btKey(key)){e.preventDefault();return}
  if('12345'.includes(key)){go(O[+key-1]);return}
  if(key==='n'){enterTrade();return}
  if(['j','k','ArrowDown','ArrowUp'].includes(key)){
    if(/^Arrow/.test(key)&&!wide())return;                 // on a phone the arrows keep scrolling the page
    const L=rowsNow();if(!L.length)return;e.preventDefault();
    const cur=L.findIndex(r=>r.classList.contains('sel')),el=L[Math.max(0,Math.min(L.length-1,cur+(key==='j'||key==='ArrowDown'?1:cur<0?0:-1)))];
    openKey(el.dataset.key);el.scrollIntoView({block:'nearest'});
  }
});
