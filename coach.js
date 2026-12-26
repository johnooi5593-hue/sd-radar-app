/* Look twice before a trade: trade check, next chances, my habits, signal proof.
   All personal numbers are counted here on the phone from the encrypted data. Nothing here can send an order. */
'use strict';
const co=()=>D?.co||{},nowS=()=>Date.now()/1000,hhmm=t=>{const d=new Date(t*1000);return two(d.getHours())+':'+two(d.getMinutes())};
const rec=L=>({n:L.length,w:L.filter(t=>t.p>0).length,sum:L.reduce((a,t)=>a+t.p,0)}),wp=r=>r.n?Math.round(r.w/r.n*100):0;
const MK={XAUUSD:'gold',XAGUSD:'silver'},mk=s=>MK[s]||s,cap=s=>s[0].toUpperCase()+s.slice(1),usd0=v=>(v<0?'\u2212':'')+'$'+Math.abs(v).toLocaleString('en-US',{maximumFractionDigits:0});
const usual=L=>{const m={};for(const t of L)m[t.v]=(m[t.v]||0)+1;return+(Object.entries(m).sort((a,b)=>b[1]-a[1])[0]?.[0]||0)};
const inOne=L=>{const x=L.filter(t=>t.p<=0&&t.a);return[x.filter(t=>Math.abs(t.o-t.c)<t.a).length,x.length]};
// a distance in the words of that market: points for gold, pips for currencies
const far=(s,v)=>{const dg=D.spec?.mt5?.[s]?.dg??D.dg?.[s]??2,u=/JPY/.test(s)?.01:dg>=4?.0001:0;return u?(v/u).toFixed(1)+' pips':v.toFixed(v<1?3:1)+' pts'};

/* ---------- 1. trade check: called by the order page with the numbers on the screen ---------- */
function newsFor(s){
  const N=co().news,c=/^XA[UG]|^[A-Z]{3}(USD|EUR|GBP|JPY|AUD|CAD|CHF|NZD)$/.test(s)?[s.slice(0,3),s.slice(3,6)]:['USD'];
  return!N?.at||nowS()-N.at>86400?null:N.L.filter(x=>c.includes(x.c)&&x.t>nowS()-900).sort((a,b)=>a.t-b.t);
}
const inTime=s=>{const m=Math.max(0,Math.round(s/60));return m<60?m+' min':m<1440?Math.floor(m/60)+' h '+two(m%60):Math.floor(m/1440)+(m<2880?' day':' days')};
function checks({s,dist,lot,acc,from,lose,bal}){
  const out=[],add=(k,t,e,x)=>out.push({k,t,e,x}),sig=from&&D.sigs.find(q=>q.id===from),H=D.all?allTrades(D):acc==='ct'?D.ct.trades:D.trades;
  const tf=sig&&TR.n?.[sig.tf]?sig.tf:'M15',a=TR.n?.[tf],[one,lost]=inOne(H);
  if(a){const n=`A normal ${tf} candle now is ${far(s,a)}.`;
    if(dist<a)add('w','Stop is very close',far(s,dist),n+(lost>=10?` ${one} of your ${lost} checked losses closed inside one candle.`:''));else add('','Stop is outside one candle',far(s,dist),n)}
  const u=usual(H),big=rec(H.filter(t=>t.v>u+1e-9)),share=H.length?Math.round(H.filter(t=>t.v===u).length/H.length*100):0;
  if(H.length>=10){
    if(lot>u+1e-9)add(big.n>=10&&big.sum<0?'w':'n','Bigger lot than usual',String(lot),big.n?`Above ${u} lot you won ${big.w} of ${big.n} trades: ${usd0(big.sum)}.`:`You never traded more than ${u} lot before.`);
    else add('',lot<u-1e-9?'Smaller than your usual lot':'Your usual lot',String(lot),`${share}% of your trades were ${u} lot.`)}
  if(lose>bal*.05)add('w','Big part of this account',Math.round(lose/bal*100)+'%',`If the stop is hit, you lose about ${money(lose)}. This account has ${money(bal)}.`);
  if(!sig)add('n','No signal behind this trade','','The robot checked no SOP rules here. Check them yourself.');
  else if(sig.mask<0)add('','SOP: robot checks','3 of 3',`Royce setup: ${RYN[sig.zone]||sig.zone}.`);
  else{const n=bits(sig.mask),miss=RULES(sig).filter((_,i)=>!(sig.mask>>i&1));add(n<5?'w':'','SOP: robot checks',n+' of 6',miss.length?'Missing: '+miss.join(', ').toLowerCase()+'.':'All rules of the robot are there.')}
  const N=newsFor(s),x=N?.[0];
  if(!N)add('n','Big news not known','','The news calendar of MT5 did not arrive.');
  else if(x&&x.t-nowS()<1800)add('w','Big news very close',x.t>nowS()?'in '+inTime(x.t-nowS()):'just now',`${x.n} (${x.c}) at ${hhmm(x.t)}. Price can jump over a stop.`);
  else add('','No big news close by',x?inTime(x.t-nowS()):'',x?`Next: ${x.n} (${x.c}) ${x.t-nowS()>43200?when(x.t):'at '+hhmm(x.t)}.`:'Nothing big in the next days.');
  for(const b of sameBet(s,TR.d))add(b.same?'w':'n',`${b.same?'Same bet as':'Against'} your open ${mk(b.s)} ${b.d>0?'buy':'sell'}`,coTx(b.c),`${mk(s)} and ${mk(b.s)} ran ${b.c>0?'the same':'opposite'} in the last ${MKT.n} hours. ${b.same?'Both trades can lose together.':'One can lose what the other wins.'}`);
  const m=rec(H.filter(t=>t.s===s)),all=rec(H);
  add('n',`Your ${mk(s)} record`,m.n?wp(m)+'% won':'',m.n?`${m.n} trades, ${usd0(m.sum)}.${all.sum<0&&m.sum<all.sum*.5?` Most of your loss came from ${mk(s)}.`:''}`:'You have no closed trades in this market yet.');
  return out;
}
const markSvg=n=>`<svg viewBox="0 0 46 46" fill="none" stroke="${n?'#e6b450':'#3fcf8e'}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><circle cx="23" cy="23" r="20"/><path d="${n?'M23 13v12M23 32v.5':'M14 24l6 6 12-13'}"/></svg>`;
const put=(el,html)=>{if(el&&el._h!==html){el._h=html;el.innerHTML=html}};
function drawCheck(L,lose){          // returns the number of warnings
  const w=L.filter(c=>c.k==='w'),n=w.length,own=w.some(c=>/Stop|lot/.test(c.t)),v=$('#tv');
  v.className='verdict '+(n?'w':'o');
  put(v,`${markSvg(n)}<span><b>${n?n+(n>1?' warnings':' warning'):'No warnings'}</b><small>${own?'This looks like trades you lost before.':n?'Look at the yellow point first.':'Your checks are fine. It can still lose.'} Risk ${money(lose)}.</small></span>`);
  put($('#ck'),L.map(c=>`<div class="${c.k}"><i>${c.k==='w'?'!':c.k==='n'?'i':'\u2713'}</i><b>${esc(c.t)}</b><em>${esc(c.e)}</em><small>${esc(c.x)}</small></div>`).join(''));
  return n;
}
async function skipIt(id){
  TR.open=false;closeSheet();
  if(!id||!D.sigs.some(s=>s.id===id)){toast('<span class="m"><b>Skipped</b><br><small>No order was sent.</small></span>',null,2500);return}
  toast('<span class="m"><b>Skipped</b><br><small>The signal is still counted in Signal proof.</small></span>',()=>{go('stats');statTab(2)},3500);
  try{await tell({type:'skip',id})}catch{toast('<span class="m"><b>Skip was not saved</b><br><small>Could not reach your PC. No order was sent.</small></span>')}
}

/* ---------- 2. next chances ---------- */
function session(){       // same hours as the statistics (UTC)
  const d=new Date(),h=d.getUTCHours(),w=d.getUTCDay();
  if(w===6||(w===5&&h>=22)||(w===0&&h<22))return['Closed','weekend'];
  const [n,e]=h>=21||h<7?['Asia',7]:h<12?['London',12]:h<16?['London + NY',16]:['New York',21],t=new Date(d);t.setUTCMinutes(0,0,0);if(h>=21)t.setUTCDate(t.getUTCDate()+1);t.setUTCHours(e);
  return[n,'until '+hhmm(t/1000)];
}
function dayStrip(){
  const [a,b]=session(),N=co().news,x=N?.at&&nowS()-N.at<86400?N.L.filter(x=>x.c==='USD'&&x.t>nowS()).sort((p,q)=>p.t-q.t)[0]:null,d=new Date();d.setHours(0,0,0,0);
  const day=new Date((x?.t||0)*1000).getDate()===new Date().getDate()&&x?.t-nowS()<86400;
  return`${ICO.clock}<span><b>${a}</b> ${b}</span><span class="dot"></span><span>${x?`<b class="amber">US news, big</b> ${(day?'':['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][new Date(x.t*1000).getDay()]+' ')+hhmm(x.t)}`:N?.at&&nowS()-N.at<86400?'No big US news':'News not known'}</span>`;
}
function autoStrip(){      // Royce auto entry and the high win rate setting are switched only in the PC window; here they are only shown
  const a=D.trade?.auto,h=D.trade?.hw,hw=h?`<span><b class="amber">High win rate ON</b> stop ${h.k} \u00D7 target</span>`:'';
  if(!a?.on)return hw;
  return(a.stop?`<span><b class="amber">Royce auto entry stopped for today</b> ${a.loss} losing trades</span>`
    :`<span><b class="amber">Royce auto entry ON</b> MT5, ${a.lot} lot</span><span class="dot"></span><span>today ${a.n} placed, ${a.loss} of ${a.losses} losses</span>`)+(hw&&'<span class="dot"></span>'+hw);
}
const pend=[];            // bells just tapped: shown at once, until the PC sends them back
const mid=l=>(l.lo+l.hi)/2,same=(a,b,n)=>a.s===b.s&&Math.abs(mid(a)-mid(b))<(n||1e-9);
const bells=()=>{let L=[...(co().bells||[])];for(const p of pend)if(Date.now()-p.at<20000){L=L.filter(b=>!same(b,p,p.n*.5));if(p.on)L.push(p)}return L};
function chances(){
  const B=bells(),L=(co().lv||[]).map(l=>({...l,bell:B.find(b=>same(b,l,l.n*.5))}));
  for(const b of B)if(!L.some(l=>l.bell===b)){const n=(co().lv||[]).find(l=>l.s===b.s)?.n||b.n;if(n)L.push({...b,n,bell:b})}      // a bell on a level that is no longer drawn
  for(const l of L){const q=D.q?.[l.s];l.q=q;l.k=q==null?99:Math.max(l.lo-q,q-l.hi,0)/l.n;l.up=q!=null&&q<mid(l)}
  const C=L.filter(l=>l.q!=null).sort((a,b)=>a.k-b.k);
  return C.filter((l,i)=>l.bell||(i<8&&l.k<30));
}
const awayText=l=>l.k<=0?'Price is there now':l.k<1?'Very close: less than 1 candle away':`About ${l.k<10?l.k.toFixed(1):Math.round(l.k)} candles away (M15)`;
const lvKey=l=>`${l.s}|${l.lo}|${l.hi}`,BELL='<svg viewBox="0 0 24 24"><path d="M6 10a6 6 0 1 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7M10 20a2 2 0 0 0 4 0"/></svg>';
let lvShown=null;
const awayShort=l=>l.k<=0?'There now':l.k<1?'< 1 candle':`${l.k<10?l.k.toFixed(1):Math.round(l.k)} candles`;
function nextPage(){
  if(!D||!W)return;const strip=dayStrip();put($('#dayHome'),strip);put($('#autoHome'),autoStrip());
  const L=chances();$('i',$('#kinds').children[2]).textContent=L.length;
  if(!$('#signals').classList.contains('on')||$('#next').hidden)return;
  put($('#dayNext'),strip);const key=L.map(l=>lvKey(l)+!!l.bell+l.up+(l.k<=0)).join();
  if(key!==lvShown){lvShown=key;
    $('#lvs').innerHTML=L.map(l=>`<div class="r lv" role="button" tabindex="0" data-key="l:${esc(lvKey(l))}|${esc(String(l.name||'').replace(/\|/g,' '))}|${l.zone?1:''}" data-lv="${esc(lvKey(l))}"><span class="c1"><span class="tag ${l.up?'sell':'buy'}">${l.up?'Resist':'Supp'}</span></span><span class="c2"><b>${l.s==='XAUUSD'?'Gold':l.s==='XAGUSD'?'Silver':esc(l.s)}</b><span class="m d"></span><span class="m ph"></span></span><span class="c3"><span class="tr"><i></i></span></span><span class="c4">${l.k>0||l.bell?`<button class="bell${l.bell?' on':''}" data-bell="${esc(lvKey(l))}" aria-label="Ring when price is close" aria-pressed="${!!l.bell}">${BELL}</button>`:''}</span><span class="c5 num"><b class="aw"></b><small>away (M15)</small></span></div>`).join('')||emptyBox(D.mt5?'No level is close':'MT5 is closed',D.mt5?'SD Radar has to be on a chart in MT5. Levels show here when price comes near.':'There are no levels now. They come back when MT5 is open.');mark()}
  for(const l of L){const e=$(`[data-lv="${CSS.escape(lvKey(l))}"]`);if(!e)continue;e.classList.toggle('hot',l.k<1);
    const t=`${l.zone?px(l.s,l.lo)+' \u2013 '+px(l.s,l.hi):px(l.s,mid(l))} \u00B7 ${l.name} \u00B7 price ${px(l.s,l.q)}`;$('.d',e).textContent=$('.ph',e).textContent=t;$('.tr i',e).style.width=Math.max(5,100-l.k*20)+'%';$('.aw',e).textContent=awayShort(l);e.title=awayText(l)}
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-bell]');if(!b)return;const l=chances().find(l=>lvKey(l)===b.dataset.bell);if(!l)return;
  const on=!l.bell,p={s:l.s,lo:l.bell?.lo??l.lo,hi:l.bell?.hi??l.hi,name:l.name,zone:l.zone,n:l.n,on,at:Date.now()};pend.push(p);nextPage();
  try{
    await tell({type:'bell',s:p.s,lo:p.lo,hi:p.hi,name:p.name,zone:!!p.zone,on});
    const ok=canPush()&&Notification.permission==='granted'&&store.get('sid');
    if(on)toast(ok?`<span class="m"><b>Bell is on</b><br><small>${l.k<1?'It rings when price is at the level.':'It rings once, when price is 1 candle away.'}</small></span>`:'<span class="m"><b>Notifications are off</b><br><small>Tap here to turn them on, or the bell cannot ring.</small></span>',ok?null:settings,3500);
  }catch{pend.splice(pend.indexOf(p),1);nextPage();toast('<span class="m"><b>Bell was not saved</b><br><small>Could not reach your PC.</small></span>')}
});

/* ---------- 3. my habits ---------- */
const need=(name,L)=>{const r=rec(L),g=L.filter(t=>t.p>0).reduce((a,t)=>a+t.p,0)/(r.w||1),l=-L.filter(t=>t.p<=0).reduce((a,t)=>a+t.p,0)/((r.n-r.w)||1);if(!r.w||r.w===r.n||g+l<=0)return'';const won=r.w/r.n*100,nd=l/(g+l)*100;
  return`<p class="lg"><span>${name}</span><span>won ${won.toFixed(0)}%</span></p><div class="need${won<nd?' r':''}"><i style="width:${won}%"></i><u style="left:${nd}%"><span>need ${nd.toFixed(0)}%</span></u></div>`};
function habits(){
  const L=W.trades,all=rec(L);if(L.length<30)return'<p class="note">Your habits appear after 30 closed trades.</p>';
  const u=usual(L),M={};for(const t of L)(M[t.s]=M[t.s]||[]).push(t);
  const bad=Object.entries(M).map(([s,x])=>({s,...rec(x)})).filter(m=>m.n>=20&&m.n<L.length*.5&&m.sum<0).sort((a,b)=>a.sum/a.n-b.sum/b.n)[0];
  const big=L.filter(t=>t.v>u+1e-9),B=rec(big),useBig=B.n>=10&&B.sum<0,G=rec(L.filter(t=>(useBig&&t.v>u+1e-9)||(bad&&t.s===bad.s))),rest={n:all.n-G.n,sum:all.sum-G.sum};
  const what=[bad&&mk(bad.s),useBig&&`bigger than ${u} lot`].filter(Boolean).join(', or '),share=Math.round(G.sum/all.sum*100);
  const hero=!G.n?'<b class="win">No market or lot size stands out</b><p>None of them lost clearly more than the rest.</p>'
    :all.sum<0&&share<100?`<b>${G.n} trades</b><p>made <b>${share}%</b> of your whole loss: ${esc(what)}.</p><div class="split"><i style="width:${share}%"></i><i style="width:${100-share}%"></i></div><div class="lg"><span>${G.n} trades: ${usd0(G.sum)}</span><span>other ${rest.n}: ${usd0(rest.sum)}</span></div>`
    :`<b>${G.n} trades</b><p>lost <b>${usd0(-G.sum)}</b>: ${esc(what)}. The other ${rest.n} trades made ${usd0(rest.sum)}.</p>`;
  const line=(n,r)=>r.n>=5?`<div class="ln"><span>${n}<small>${r.n} trades, ${wp(r)}% won</small></span><b class="${cls(r.sum)}">${usd0(r.sum)}</b></div>`:'',s60=L.filter(t=>t.t0>nowS()-60*86400);
  return`<div class="panel hero">${hero}</div><h2>Where the money went</h2><div class="panel" style="padding:2px 14px">${line(`Bigger than ${u} lot`,B)}${bad?line(esc(cap(mk(bad.s))),bad):''}${line('Closed in under 5 minutes',rec(L.filter(t=>t.t1-t.t0<300)))}${line('Kept 5 minutes or longer',rec(L.filter(t=>t.t1-t.t0>=300)))}</div>
  <h2>Do you win often enough?</h2><div class="panel">${need(`${W.stats.count>L.length?'Last':'All'} ${all.n} trades`,L)}${s60.length>=20?'<div style="height:12px"></div>'+need(`Last 60 days, ${s60.length} trades`,s60):''}</div><p class="note" style="margin-top:12px">\u201CNeed\u201D is the win rate where your average win pays for your average loss. A trade that hits its stop fast is always a short trade. Groups can overlap. This is the past, not a promise.</p>`;
}

/* ---------- 4. signal proof ---------- */
function proof(){
  const P=co().proof;if(!P)return'<p class="note">The count comes from your PC. It is not here yet.</p>';
  const say=(r,name)=>{if(r.n<30)return`${r.n} of 30 results. ${r.n?'Too early to say.':name==='Royce'?'Royce has to be on the gold M5 chart.':'New signals are counted at once.'}`;
    const m=r.sum/r.n,se=Math.sqrt(Math.max(0,r.sq/r.n-m*m)/r.n);return`${r.n} results, ${r.w} won. ${Math.abs(m)<=2*se?'Not clear yet: this can still be luck.':m>0?'Above zero so far, spread not included. No promise for the next one.':'It loses so far.'}`};
  const old=D.sigs.filter(s=>s.old&&s.r!=null&&s.src!=='Royce').length;
  const box=(name,r)=>`<div class="pf"><p><b>${name}</b><b class="${r.n?cls(r.sum):'dim'}">${r.n?rr(r.sum):'0R'}</b></p><div class="dots">${Array.from({length:30},(_,i)=>{const v=r.last[i];return`<i class="${v==null?'':v>0?'w':'l'}"></i>`}).join('')}</div><small>${say(r,name)}${name!=='Royce'&&old&&r.n<60?` ${old} ${old>1?'are':'is'} from before the app started.`:''}</small></div>`;
  const cell=(t,r)=>`<div><small class="dim">${t}</small><b class="${r.n?cls(r.sum):'dim'}">${r.n?rr(r.sum):'0R'}</b><small class="dim">${r.n} result${r.n===1?'':'s'}${r.open?`, ${r.open} open`:''}</small></div>`,k=P.skip;
  return`<p class="dim" style="margin:0 0 12px">Every signal is counted, also the ones you did not take. No opinion before 30 results.</p>${box('SD Radar',P['SD Radar'])}${box('Royce',P.Royce)}
  <h2>Trades you skipped</h2><div class="panel"><div class="cp">${cell('You took',P.took)}${cell('You skipped',k)}</div><p class="dim" style="margin-top:12px">${!k.n&&!P.took.n?'Open a signal and tap Skip it or Enter. Then its result is counted here.':k.n&&k.sum<0?`Skipping saved you ${rr(-k.sum).slice(1)} so far.`:k.n&&k.sum>0?`Skipping cost you ${rr(k.sum).slice(1)} so far.`:'Skipped trades made no difference so far.'}</p></div>
  <p class="note" style="margin-top:12px">1R = the money you risk on one trade. The result is the result of the signal, on chart prices, spread not included. \u201CTook\u201D means entered from this app.</p>`;
}

/* ---------- tabs in Stats, and drawing ---------- */
let sTab=0;
function statTab(i){sTab=i;[...$('#stk').children].forEach((b,j)=>b.setAttribute('aria-selected',i===j));
  $('#sum').hidden=i!==0;$('#habits').hidden=i!==1;$('#proof').hidden=i!==2;$('#stats').scrollTop=0;coachDraw()}
[...$('#stk').children].forEach((b,i)=>b.onclick=()=>statTab(i));
$('#dayHome').onclick=()=>openKey('next');
function coachDraw(){if(!D||!W)return;nextPage();if(sTab===1)put($('#habits'),habits());if(sTab===2)put($('#proof'),proof())}
setInterval(()=>{if(D&&!document.hidden)nextPage()},20000);
