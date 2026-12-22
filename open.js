/* A tap on a notification goes straight to that trade, signal or level.
   iPhone can open the app on its first page and lose the address, so the tapped message is kept on the phone and read here. */
'use strict';
const nap=ms=>new Promise(r=>setTimeout(r,ms)),noteBox=()=>caches.open('sd-events');
const kept=async n=>{try{const r=await (await noteBox()).match(n);return r?await r.json():null}catch{return null}};
const drop=async n=>{try{await (await noteBox()).delete(n)}catch{}};
const tapEv={};               // what came with the tapped message, in case the upload does not have it (yet or any more)
let looking=false,tapNo=0,lastTap={k:'',at:0},pageTick=null;

async function tapped(q){     // called when the app opens or comes back to the front
  if(looking)return;looking=true;
  try{
    for(let i=0;i<14&&!document.hidden;i++){
      const o=await kept('/open');
      if(o){await drop('/open');if(Date.now()-o.at<120000){await seenAll();openTap(o);return}}
      else if(q&&i>1){openTap({key:q});return}
      await nap(250);
    }
    if(!document.hidden)await guess();
  }finally{looking=false}
}
const seenAll=()=>drop('/shown');
// some iPhones do not tell the app about the tap at all: then exactly one fresh message has left the notification list
async function guess(){
  const L=await kept('/shown');if(!L?.length||$('#sheet').classList.contains('on'))return;
  let left=[];try{left=(await (await navigator.serviceWorker.getRegistration()).getNotifications()).map(n=>n.data?.id)}catch{return}
  const gone=L.filter(n=>!left.includes(n.id));if(!gone.length)return;
  await seenAll();const n=gone.at(-1);
  if(gone.length===1&&Date.now()/1000-n.t<600)openTap(n);
  else toast(`<span class="m"><b>${esc(n.title)}</b><br><small>Tap to open this message.</small></span>`,()=>openTap(n),9000);
}
function msgPage(o,wait){     // never an empty Home: at once the message itself, then the real page
  sheet(`<div class="top"><button class="x" aria-label="Close">\u2715</button><span class="dim">Notification</span><span style="width:44px"></span></div><h1 style="font-size:25px">${esc(o.title||'Opening\u2026')}</h1><p style="font-size:16px;margin-top:8px">${esc(o.body||'')}</p>${wait?'<p class="note" id="tapWait">Opening the details\u2026</p>':o.key&&!/^(home|m)$/.test(o.key)?'<p class="note">The details did not arrive. Check the internet and that your PC is on.</p><button class="btn" id="tapMore">Try again</button>':''}`);
  if($('#tapMore'))$('#tapMore').onclick=()=>{lastTap.k='';openTap(o)};
}
async function openTap(o){
  const k=o.key||'home';if(k===lastTap.k&&Date.now()-lastTap.at<8000)return;
  if($('#gate').classList.contains('on')&&!D)return;
  lastTap={k,at:Date.now()};const me=++tapNo;
  while(TR.busy)await nap(300);                 // an order is on its way: first its answer
  if(me!==tapNo)return;
  TR.open=false;if($('#res'))$('#res').className='';$('#toast').classList.remove('on');
  if(o.ev){tapEv[k]=o.ev;if(D)add({ev:o.ev,kind:o.kind,t:o.t})}
  if(k==='home'||k==='m'){if(o.title)msgPage(o,false);else{closeSheet();go('home')}return}
  msgPage(o,true);
  for(let i=0;i<9;i++){
    if(D){try{if(await openKey(k,true))return}catch(e){console.warn(e)}}
    if(me!==tapNo||!$('#tapWait'))return;       // the user closed it or tapped something else
    if(i)await nap(1500);
    await load();if(o.ev&&D)add({ev:o.ev,kind:o.kind,t:o.t});
    if(me!==tapNo||!$('#tapWait'))return;
  }
  msgPage(o,false);
}

/* ---------- fresh candles from the PC for the open page ---------- */
let look=null;
function askLook(k,sym,tf,draw){
  const me=look={k,b:null,draw,at:0};
  const ask=()=>{if(look!==me||!$('#sheet').classList.contains('on'))return clearInterval(me.t);if(document.hidden)return;if(!me.busy&&(!me.b||Date.now()-me.at>30000)){me.busy=true;tell({type:'look',k,sym,tf}).catch(()=>{}).finally(()=>{me.busy=false})}};
  me.t=setInterval(ask,5000);ask();
}
function gotLook(m){if(look&&m.k===look.k){Object.assign(look,m,{at:Date.now()});look.draw()}}
// the newest candle moves with the live price
const withPrice=(b,q)=>{if(q==null||!b?.length)return b;const L=b.at(-1);return[...b.slice(0,-1),[L[0],Math.max(L[1],q),Math.min(L[2],q),q]]};
const topBar=t=>`<div class="top"><button class="x" aria-label="Close">\u2715</button><span class="dim">${t}</span><span style="width:44px"></span></div>`;
const WAITC='<p class="note" id="lkw" style="margin:10px 0">The candles are on the way from your PC.</p><canvas class="cv" id="rc" style="display:none"></canvas>';
const showC=()=>{const c=$('#rc');if($('#lkw'))$('#lkw').remove();c.style.display='';return c};

/* ---------- an open trade ---------- */
const findPos=k=>[...(D.pos||[]),...(D.ct?.pos||[])].find(p=>p.k===k);
const closedOf=k=>allTrades(D).find(t=>t.n===k||(t.src!=='ct'&&t.k.startsWith(k+'_')));
function openPos(k){
  const p=findPos(k);if(!p){const t=closedOf(k);return t?openKey('t:'+t.k,true):false}
  sheet(`${topBar(`Open trade \u00B7 ${p.src==='ct'?'cTrader':'MT5'}`)}<h1 style="margin-bottom:4px">${esc(p.s)}</h1><span class="tag ${p.d>0?'b':'s'}">${p.d>0?'BUY':'SELL'}</span><span class="dim">since ${when(p.t0)}</span><div class="big" id="pn"></div>${WAITC}<div id="pmeter"></div>
  <div class="kv" data-copy style="margin-top:12px"><div><small>Entry</small><b>${px(p.s,p.o)}</b></div><div><small>Stop now</small><b id="psl"></b></div><div><small>Target now</small><b id="ptp"></b></div><div><small>Size</small><b>${p.v} lot</b></div></div><p class="note">Your robot moves the stop and target. Trading is risky.</p>`);
  const draw=()=>{
    const p=findPos(k);if(!p){const t=closedOf(k);if(t)openKey('t:'+t.k);return}
    const r=posR(p);$('#pn').className='big '+cls(p.p);$('#pn').textContent=money(p.p,1)+(r!=null?` \u00B7 ${rr(r)}`:'');$('#psl').textContent=p.sl?px(p.s,p.sl):'none';$('#ptp').textContent=p.tp?px(p.s,p.tp):'none';put($('#pmeter'),meter(p.o,p.sl0||p.sl,p.tp,p.c,p.d));
    if(look?.b)chart(showC(),{s:p.s,d:p.d,o:p.o,sl:p.sl,tp:p.tp,c:null,b:withPrice(look.b,p.c),i:look.i,j:null},1e9,270);
  };
  pageTick=draw;askLook('p:'+k,'','',draw);draw();return true;
}
/* ---------- a level (from a bell) ---------- */
function openLevel(k){
  const [s,a,b,name='',z='']=k.split('|'),lo=+a,hi=+b;if(!s||!(lo>0)||!(hi>=lo))return false;const zone=z==='1',m=(lo+hi)/2;
  sheet(`${topBar('Level \u00B7 '+esc(name))}<h1 style="margin-bottom:4px">${s==='XAUUSD'?'Gold':s==='XAGUSD'?'Silver':esc(s)}</h1><span class="tag" id="ltag"></span><span class="dim" id="laway"></span>${WAITC}<div class="tl"><div><small>${zone?'Zone':'Level'}</small><b${zone?' style="font-size:12.5px"':''}>${zone?px(s,lo)+'\u2013'+px(s,hi):px(s,m)}</b></div><div><small>Price now</small><b data-q="${esc(s)}">\u2013</b></div><div><small>From</small><b>${esc(name)}</b></div></div>${sopBox('TOUCH',{d:1})?'<div id="lsop"></div>':''}<button class="btn" id="lgo">Check and enter a trade</button><p class="note">A level is not an entry signal. You choose the side, stop and target yourself.</p>`);
  $('#lgo').onclick=()=>enterTrade({sym:s});
  const draw=()=>{const q=D.q?.[s]??look?.b?.at(-1)?.[3],up=q!=null&&q<m,n=(D.co?.lv||[]).find(l=>l.s===s)?.n,t=$('#ltag');if(q==null)return;
    t.className='tag '+(up?'s':'b');t.textContent=up?'Resistance':'Support';$('[data-q]',$('#sheet')).textContent=px(s,q);if(n)$('#laway').textContent=awayText({k:Math.max(lo-q,q-hi,0)/n});put($('#lsop'),sopBox('TOUCH',{d:up?-1:1}));
    if(look?.b)snrChart(showC(),{al:{...(zone?{zone:[lo,hi]}:{level:m}),side:up?-1:1,lines:[]},s,o:q,b:withPrice(look.b,q),i:look.b.length-1,j:null},1e9,270)};
  pageTick=draw;askLook('l:'+k,s,'M15',draw);draw();return true;
}
document.addEventListener('click',e=>{const b=e.target.closest('.pos[data-p]');if(b)openPos(b.dataset.p)});
