/* SD Radar phone app. Data is encrypted: it opens only with the private code saved on this phone. */
'use strict';
const VERSION='2.1';
const $=(q,r=document)=>r.querySelector(q),calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const standalone=matchMedia('(display-mode:standalone)').matches||navigator.standalone===true;
const iOS=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const store={get(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};

/* ---------- private code and encryption ---------- */
const clean=s=>(s||'').toUpperCase().replace(/[^A-Z2-9]/g,'');
let code='',aes=null,topic='';
async function useCode(c){
  const dig=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
  aes=await crypto.subtle.importKey('raw',await dig('sdradar|'+c),'AES-GCM',false,['encrypt','decrypt']);
  topic='sdr'+[...await dig('topic|'+c)].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,28);
  code=c;
}
const from64=s=>Uint8Array.from(atob(s.trim()),c=>c.charCodeAt(0));
async function unseal(text){
  const b=from64(text),z=await crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(0,12)},aes,b.slice(12));
  return JSON.parse(await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
}
async function seal(obj){
  const n=crypto.getRandomValues(new Uint8Array(12)),p=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:n},aes,new TextEncoder().encode(JSON.stringify({...obj,t:Math.floor(Date.now()/1000)}))));
  let s='';for(const x of n)s+=String.fromCharCode(x);for(const x of p)s+=String.fromCharCode(x);return btoa(s);
}

/* ---------- live channel to your PC (MQTT, only encrypted messages) ---------- */
const BROKERS=['wss://broker.hivemq.com:8884/mqtt','wss://broker.emqx.io:8084/mqtt'];
const Live={ws:null,ok:false,n:0,heard:0,since:0,want:false,
  str(s){const b=new TextEncoder().encode(s);return[b.length>>8,b.length&255,...b]},
  pack(k,body){let n=body.length;const h=[k];do{let d=n%128;n=Math.floor(n/128);h.push(n?d|128:d)}while(n);return new Uint8Array([...h,...body])},
  open(){
    if(this.ws||!aes||document.hidden)return;
    const ws=this.ws=new WebSocket(BROKERS[this.n%BROKERS.length],'mqtt');ws.binaryType='arraybuffer';let buf=new Uint8Array(0);
    const dead=setTimeout(()=>ws.close(),9000);
    ws.onopen=()=>ws.send(this.pack(0x10,[...this.str('MQTT'),4,2,0,60,...this.str('sd'+[...crypto.getRandomValues(new Uint8Array(9))].map(b=>b.toString(16).padStart(2,'0')).join(''))]));
    ws.onmessage=e=>{
      const a=new Uint8Array(e.data),m=new Uint8Array(buf.length+a.length);m.set(buf);m.set(a,buf.length);buf=m;
      for(;;){
        let n=0,sh=0,i=1;for(;;){if(i>=buf.length)return;const d=buf[i++];n|=(d&127)<<sh;sh+=7;if(!(d&128))break}
        if(buf.length<i+n)return;const k=buf[0]&0xf0,b=buf.slice(i,i+n);buf=buf.slice(i+n);
        if(k===0x20){if(b[1]){ws.close();return}clearTimeout(dead);ws.send(this.pack(0x82,[0,1,...this.str(topic+'/d'),0]));this.ok=true;this.since=Date.now();this.send({type:'wake',new:1})}
        else if(k===0x30){const q=(b[0]<<8)+b[1];unseal(new TextDecoder().decode(b.slice(2+q))).then(onLive).catch(()=>{})}
      }
    };
    ws.onclose=()=>{clearTimeout(dead);if(this.ws===ws){this.ws=null;this.ok=false;this.n++;setTimeout(()=>this.open(),2500)}};
  },
  close(){const w=this.ws;this.ws=null;this.ok=false;w?.close()},
  async send(obj){const b=await seal(obj);if(!this.ok)throw new Error('No live connection');this.ws.send(this.pack(0x30,[...this.str(topic+'/u'),...new TextEncoder().encode(b)]))}
};
let answer=null;
async function onLive(m){
  Live.heard=Date.now();queueMicrotask(()=>tradeMessage(m));
  if(m.look)gotLook(m.look);
  if(m.ok&&answer){answer(m.ok);answer=null}
  if(!D)return;
  if(m.ev){const old=structuredClone(D);const e={ev:m.ev,kind:m.kind,t:m.at};heard.push(e);if(heard.length>30)heard.shift();add(e);render(old,false);setTimeout(()=>load(),6000);return}
  if(m.live){const b=shownBal(),ct=m.live.ct&&D.ct?{...D.ct,...m.live.ct}:D.ct;D={...D,...m.live,seen:m.at};if(ct)D.ct=ct;else delete D.ct;view();liveNumbers(b);if(m.pub>D.at+2&&Date.now()-lastLoad>5000)load()}
}
// send a message and, for a subscription, wait until your PC says it has it
async function tell(obj){
  for(let i=0;i<24&&!Live.ok;i++){Live.open();await new Promise(r=>setTimeout(r,500))}
  if(obj.type!=='sub')return Live.send(obj);
  const got=new Promise((ok,no)=>{answer=ok;setTimeout(()=>no(new Error('Your PC did not answer. Is it on')),12000)});
  await Live.send({type:'wake'});await Live.send(obj);return got;
}

/* ---------- small helpers ---------- */
const money=(v,sg)=>(v<0?'\u2212':sg?'+':'')+'$'+Math.abs(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const rr=v=>(v>=0?'+':'\u2212')+Math.abs(v).toFixed(1)+'R';
const cls=v=>v>=0?'win':'loss',two=n=>String(n).padStart(2,'0');
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const dayName=s=>+s.slice(8)+' '+MON[+s.slice(5,7)-1];
const when=t=>{const d=new Date(t*1000);return d.getDate()+' '+MON[d.getMonth()]+' '+two(d.getHours())+':'+two(d.getMinutes())};
const px=(s,v)=>Number(v).toFixed(D.dg?.[s]??2);
const arrow=d=>`<span class="dir ${d>0?'b':'s'}">${d>0?'\u25B2':'\u25BC'}</span>`;
function count(el,to,f,ms=1200,from=0){
  const id=el._run=(el._run||0)+1;if(calm){el.textContent=f(to);return}
  const t0=performance.now();
  (function s(t){if(el._run!==id)return;const k=Math.max(0,Math.min(1,(t-t0)/ms)),e=1-Math.pow(1-k,4);el.textContent=f(from+(to-from)*e);if(k<1)requestAnimationFrame(s)})(t0);
}
function toast(html,go,ms=6000){
  const o=$('#toast');o.innerHTML=html;o.classList.add('on');o.onclick=()=>{o.classList.remove('on');go&&go()};
  clearTimeout(toast.t);toast.t=setTimeout(()=>o.classList.remove('on'),ms);
}

/* ---------- candles ---------- */
function chart(cv,T,upto,h){
  if(T.al)return snrChart(cv,T,upto,h);
  const w=cv.clientWidth,r=Math.min(3,devicePixelRatio||1);if(!w)return T.o;
  cv.style.height=h+'px';
  if(cv.width!==Math.round(w*r)||cv.height!==Math.round(h*r)){cv.width=Math.round(w*r);cv.height=Math.round(h*r)}
  const g=cv.getContext('2d');g.setTransform(r,0,0,r,0,0);g.clearRect(0,0,w,h);
  const B=T.b,plan=!!(T.sl&&T.tp),open=T.j==null,J=open?B.length-1:T.j;let hi=-1e9,lo=1e9;
  for(const b of B){hi=Math.max(hi,b[1]);lo=Math.min(lo,b[2])}
  for(const p of[T.o,T.sl,T.tp,open?null:T.c])if(p){hi=Math.max(hi,p);lo=Math.min(lo,p)}
  const y=p=>12+(hi-p)/((hi-lo)||1)*(h-24),R=70,slots=B.length+(open?12:0),bw=(w-R)/slots,x=i=>(i+.5)*bw;
  const shown=Math.min(B.length-1,Math.floor(upto)),end=Math.min(J,shown),xs=x(T.i),last=B[shown][3];
  const xe=open&&shown===J?w-R:Math.max(xs+3,x(end)+bw/2),cur=!open&&shown>=J?T.c:last;
  const area=(a,b,c)=>{g.fillStyle=c;g.fillRect(xs,Math.min(y(a),y(b)),xe-xs,Math.abs(y(a)-y(b)))};
  if(T.zhi>0){g.fillStyle=T.d>0?'#22d3c51f':'#af78ff24';g.fillRect(Math.max(0,xs-bw*16),y(T.zhi),w-R-Math.max(0,xs-bw*16),Math.max(2,y(T.zlo)-y(T.zhi)))}
  if(shown>=T.i){if(plan){area(T.o,T.tp,'#35e0a11f');area(T.o,T.sl,'#ff5c6c29')}else area(T.o,cur,(cur-T.o)*T.d>=0?'#35e0a126':'#ff5c6c26')}
  for(let i=0;i<=shown;i++){
    const b=B[i],q=Math.max(1.5,Math.min(14,bw*.62));
    g.fillStyle=b[3]>=b[0]?'#26a69a':'#ef5350';g.globalAlpha=i<T.i||i>J?.5:1;
    g.fillRect(x(i)-.6,y(b[1]),1.2,Math.max(1,y(b[2])-y(b[1])));
    g.fillRect(x(i)-q/2,y(Math.max(b[0],b[3])),q,Math.max(1.4,Math.abs(y(b[0])-y(b[3]))));
  }
  g.globalAlpha=1;
  if(T.ema){g.strokeStyle='#b092ffcc';g.lineWidth=1.5;g.beginPath();for(let i=0;i<=shown&&i<T.ema.length;i++)g[i?'lineTo':'moveTo'](x(i),Math.max(2,Math.min(h-2,y(T.ema[i]))));g.stroke()}
  if(T.line&&shown>=T.line[0]){const [a,b,p,q]=T.line,e=Math.min(b,shown),m=b>a?p+(q-p)*(e-a)/(b-a):q;g.strokeStyle='#f4c862';g.lineWidth=2.6;g.beginPath();g.moveTo(x(a)-(a===b?bw:0),y(p));g.lineTo(x(e),y(m));g.stroke()}
  if(shown>=T.i){
    const L=[[T.o,'#eaf3f4']];
    if(plan)L.push([T.sl,'#ff5c6c'],[T.tp,'#35e0a1']);else if(!open&&shown>=J)L.push([T.c,(T.c-T.o)*T.d>=0?'#35e0a1':'#ff5c6c']);
    const P=L.map(l=>({v:l[0],c:l[1],y:y(l[0]),t:y(l[0])})).sort((a,b)=>a.y-b.y);
    for(let i=1;i<P.length;i++)if(P[i].t-P[i-1].t<15)P[i].t=P[i-1].t+15;
    for(const l of P){
      g.strokeStyle=l.c;g.setLineDash([4,4]);g.lineWidth=1.2;g.beginPath();g.moveTo(xs,l.y);g.lineTo(w-R,l.y);g.stroke();g.setLineDash([]);
      g.fillStyle=l.c;g.font='700 12px -apple-system,"Segoe UI",sans-serif';g.textAlign='left';g.fillText(px(T.s,l.v),w-R+7,Math.max(12,Math.min(h-4,l.t+4)));
    }
    g.fillStyle='#eaf3f4';g.beginPath();g.arc(xs,y(T.o),4,0,7);g.fill();
  }
  if(!open&&shown>=J){g.strokeStyle='#f5b942';g.lineWidth=3;g.beginPath();g.arc(x(J),y(T.c),6,0,7);g.stroke()}
  return cur;
}
let raf=0;
function replay(cv,T,h,tick,done){
  cancelAnimationFrame(raf);
  if(calm){chart(cv,T,1e9,h);done();return}
  const n=T.b.length,J=T.j==null?n-1:T.j,start=Math.max(0,T.i-14),t0=performance.now(),ms=Math.max(1800,Math.min(5200,(n-start)*95));let fin=false;
  (function s(t){
    const k=Math.max(0,Math.min(1,(t-t0)/ms)),u=start+k*(n-start),cur=chart(cv,T,u,h);
    if(u>=T.i&&u<J)tick(cur);
    if((u>=J||k>=1)&&!fin){fin=true;done()}
    if(k<1)raf=requestAnimationFrame(s);
  })(t0);
}

/* ---------- data ---------- */
let D=null,W=null,BARS={},stale=false,lastLoad=0;
const SRC={all:'All',mt5:'MT5',ct:'cTrader'};
const srcNow=()=>{const s=store.get('src','all');return!D?.ct?'mt5':s==='all'&&!D.all?'mt5':s};
const allTrades=d=>d?.ct?[...d.trades,...d.ct.trades].sort((a,b)=>b.t1-a.t1):d?.trades||[];
function view(){
  const s=srcNow();
  if(s==='mt5')W=D;
  else if(s==='ct')W=D.ct;
  else W={...D.all,acc:{balance:D.acc.balance+D.ct.acc.balance,equity:D.acc.equity+D.ct.acc.equity,currency:D.acc.currency},pos:[...D.pos,...D.ct.pos],trades:allTrades(D)};
}
function switches(){
  const L=Object.keys(SRC).filter(k=>k!=='all'||D.all),s=srcNow();
  document.querySelectorAll('.src').forEach(e=>{
    e.hidden=!D.ct;if(!D.ct)return;
    if(e.children.length!==L.length+1){e.style.setProperty('--c',L.length);e.innerHTML='<i></i>'+L.map(k=>`<button data-src="${k}">${SRC[k]}</button>`).join('')}
    e.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.src===s));
    e.firstChild.style.transform=`translateX(${L.indexOf(s)*100}%)`;
  });
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-src]');if(!b||!D)return;store.set('src',b.dataset.src);const b0=shownBal();render(null,false);count($('#bal'),shownBal(),v=>money(v),700,b0)});
const raw=(f,q)=>fetch(CFG.data+f+'?'+q,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'}).then(r=>{if(!r.ok)throw new Error(f+' '+r.status);return r.text()});
async function barsFile(name){
  const v=D.ver?.[name];if(!v)return{};
  if(BARS[name]?.v!==v)BARS[name]={v,d:await unseal(await raw(name+'.txt','v='+v))};
  return BARS[name].d;
}
async function pushed(){       // events that came with a notification, in case the upload is a few seconds behind
  try{const c=await caches.open('sd-events'),r=await c.match('/events');return r?await r.json():[]}catch{return[]}
}
function add(e){
  if(!e.ev)return;
  if(e.kind==='ready'){D.ready=[...(D.ready||[]).filter(r=>r.id!==e.ev.id&&!(e.ev.src==='Royce'&&r.src==='Royce'&&r.name===e.ev.name&&r.sym===e.ev.sym&&r.tf===e.ev.tf)),e.ev];return}
  if(e.kind==='signal')D.ready=(D.ready||[]).filter(r=>r.sym!==e.ev.sym||r.tf!==e.ev.tf||r.dir!==e.ev.dir||(r.src==='Royce')!==(e.ev.src==='Royce')||(r.src==='Royce'&&r.name!==e.ev.zone));
  if(e.kind==='touch'||e.kind==='break'){addAlert(e.ev);return}
  if(e.kind==='trade'){const L=e.ev.src==='ct'?D.ct?.trades:D.trades;if(L&&!L.some(t=>t.k===e.ev.k))L.unshift(e.ev)}
  if(e.kind==='signal'&&!D.sigs.some(s=>s.id===e.ev.id))D.sigs.unshift(e.ev);
  if(e.kind==='result'){const i=D.sigs.findIndex(s=>s.id===e.ev.id);if(i<0)D.sigs.unshift(e.ev);else if(D.sigs[i].r==null)D.sigs[i]=e.ev}
}
const heard=[];       // events from the live channel: kept until the upload has them too
function addAlert(a){D.alerts=D.alerts||[];if(!D.alerts.some(x=>x.id===a.id))D.alerts.unshift(a)}
async function merge(){for(const e of[...await pushed(),...heard])if(e.t>D.at-60)add(e)}
async function load(first){
  lastLoad=Date.now();
  try{
    const text=await raw('state.txt','t='+Date.now());
    const d=await unseal(text);stale=false;
    if(!D||d.at>=D.at){const old=D;D=old?.seen>d.at?{...d,mt5:old.mt5,acc:old.acc,pos:old.pos,q:{...d.q,...old.q},seen:old.seen,...(d.ct&&old.ct?{ct:{...d.ct,on:old.ct.on,acc:old.ct.acc,pos:old.ct.pos}}:{})}:d;await merge();store.set('last',text);render(old,first)}
  }catch(e){
    if(e.name==='OperationError'){askCode('That code does not open the data. Check it and try again.');return false}
    stale=true;if(!D){const t=store.get('last');if(t)try{D=await unseal(t);render(null,first)}catch{}}
    status();
  }
  return !!D;
}
/* ---------- drawing the pages ---------- */
function status(){
  const e=$('#live');if(!D)return;const live=Date.now()-Live.heard<25000,old=live?0:Date.now()/1000-D.at;
  const s=srcNow(),two=s==='all',up=(s==='ct'||D.mt5)&&(s==='mt5'||D.ct.on),ok=(live||!stale)&&up&&old<1200;
  e.className='live '+(ok?'ok':'off');
  e.lastChild.textContent=stale&&!live?'No internet, last data '+when(D.at):s!=='ct'&&!D.mt5?'MT5 is closed':s!=='mt5'&&!D.ct.on?'cTrader robot is off':old>=1200?'PC is off, last data '+when(D.at):live?'Live from '+(two?'MT5 and cTrader':SRC[s]):'Updated '+when(D.at);
}
const shownBal=()=>W.pos.length?W.acc.equity:W.acc.balance;
// new prices: move the numbers and markers without drawing the lists again
function liveNumbers(before){
  status();alertPrices();liveSheet();nextPage();pageTick?.();$('#balName').textContent=W.pos.length?'Equity':'Balance';
  if(before!==shownBal())count($('#bal'),shownBal(),v=>money(v),600,before);
  const key=openKeyList();if(key!==shownOpen){openBox();return}
  const set=(el,o,sl,tp,c,d)=>{const m=$('.meter b',el);if(m&&sl&&tp){m.style.left=Math.max(0,Math.min(100,(c-sl)/(tp-sl)*100))+'%';m.className=(c-o)*d>=0?'g':'r'}};
  for(const p of W.pos){const el=$(`#openBox [data-p="${CSS.escape(p.k)}"]`);if(!el)continue;const q=$('.p',el);q.className='p '+cls(p.p);q.innerHTML=money(p.p,1)+`<small>${posR(p)!=null?rr(posR(p)):''}</small>`;set(el,p.o,p.sl0||p.sl,p.tp,p.c,p.d)}
  for(const s of D.sigs)if(s.r==null&&sigNow(s)!=null)document.querySelectorAll(`[data-s="${CSS.escape(s.id)}"]`).forEach(el=>{const v=sigNow(s),q=$('.p',el),r=$('.res',el);if(q){q.className='p '+cls(v);q.textContent=rr(v)}if(r)r.firstChild.nodeValue=rr(v);set(el,s.entry,s.stop,s.target,D.q[s.sym],s.dir)});
}
let shownOpen='';
const openKeyList=()=>JSON.stringify([srcNow(),W.pos.map(p=>[p.k,p.sl,p.tp]),D.sigs.filter(s=>s.r==null).map(s=>[s.id,D.q?.[s.sym]!=null])]);
function openBox(){
  shownOpen=openKeyList();const live=D.sigs.filter(s=>s.r==null);
  $('#openBox').innerHTML=(W.pos.length?'<h2>Open trades</h2>'+W.pos.map(posRow).join(''):'')
    +(live.length?'<h2>Open signals</h2>'+live.map(s=>`<button class="pos" data-s="${esc(s.id)}"><div class="sh">${arrow(s.dir)}<span class="m"><b>${esc(s.sym)}</b><small>${esc(s.src)} \u00B7 ${esc(s.tf)} \u00B7 ${when(s.t0)}</small></span><span class="p ${sigNow(s)==null?'':cls(sigNow(s))}">${sigNow(s)==null?'Open':rr(sigNow(s))}</span></div>${D.q?.[s.sym]!=null?meter(s.entry,s.stop,s.target,D.q[s.sym],s.dir):''}</button>`).join(''):'');
}
const from=t=>D.ct&&srcNow()==='all'?' \u00B7 '+(t.src==='ct'?'cTrader':'MT5'):'';
const row=(t,n)=>`<button class="row in" style="--n:${n}" data-t="${esc(t.k)}">${arrow(t.d)}<span class="m"><b>${esc(t.s)}</b><small>${t.d>0?'Buy':'Sell'} ${t.v} \u00B7 ${when(t.t1)}${from(t)}</small></span><span class="p ${cls(t.p)}">${money(t.p,1)}<small>${t.r!=null?rr(t.r):(t.pips>0?'+':t.pips<0?'\u2212':'')+Math.abs(t.pips)+' pips'}</small></span></button>`;
const posR=p=>p.sl0?((p.c-p.o)*p.d)/Math.abs(p.o-p.sl0):null;
function meter(o,sl,tp,c,d){       // where the price is now between stop and target
  if(!sl||!tp)return'';const k=v=>Math.max(0,Math.min(100,(v-sl)/(tp-sl)*100));
  return`<div class="meter"><i style="left:${k(o)}%"></i><b style="left:${k(c)}%" class="${(c-o)*d>=0?'g':'r'}"></b></div>`;
}
const posRow=p=>`<div class="pos" data-p="${esc(p.k)}"><div class="sh">${arrow(p.d)}<span class="m"><b>${esc(p.s)}</b><small>${p.d>0?'Buy':'Sell'} ${p.v} at ${px(p.s,p.o)}${from(p)}</small></span><span class="p ${cls(p.p)}">${money(p.p,1)}<small>${posR(p)!=null?rr(posR(p)):''}</small></span></div>${meter(p.o,p.sl0||p.sl,p.tp,p.c,p.d)}</div>`;
const bits=m=>[0,1,2,3,4,5].filter(i=>m>>i&1).length,pct=s=>Math.round(bits(s.mask)/6*100);
const snr=s=>/Support|Resistance|KEY|MAJOR|MINOR/i.test(s.zone);
const RULES=s=>[snr(s)?`Fresh ${s.zone.toLowerCase()} (first visit)`:`Fresh ${s.zone.toLowerCase()} zone`,'Rejection candle closed',`Bigger trend is ${s.dir>0?'up':'down'}`,'Strong trend (ADX)',`SL ${s.dir>0?'below':'above'} the ${snr(s)?'level':'zone'}`,'RR 1:2'];
const rules=s=>isRy(s)?rySteps(s.zone,s.dir):s.mask<0?`<p class="dim" style="margin-top:8px">Royce setup: ${esc(s.zone)}</p>`:`<div class="rules"><div class="ring"><svg viewBox="0 0 78 78"><circle cx="39" cy="39" r="32"/><circle class="v" data-p="${pct(s)}" cx="39" cy="39" r="32"/></svg><b>${pct(s)}%</b></div><ul>${RULES(s).map((q,i)=>`<li class="${s.mask>>i&1?'':'no'}">${esc(q)}</li>`).join('')}</ul></div>`;
const sigNow=s=>{const q=D.q?.[s.sym];return q==null?null:(q-s.entry)*s.dir/Math.abs(s.entry-s.stop)};
const sigRes=s=>s.r!=null?`<div class="res ${cls(s.r)}">${rr(s.r)}</div>`:`<div class="res open">${sigNow(s)==null?'OPEN':rr(sigNow(s))}<small>open now</small></div>`;
const sigCard=(s,i)=>`<button class="sig in" style="--n:${Math.min(i,6)*2}" data-s="${esc(s.id)}"><div class="sh2"><div><b>${esc(s.sym)}</b><div style="margin-top:6px"><span class="tag ${s.dir>0?'b':'s'}">${esc(s.name)}</span><span class="dim">${esc(s.tf)} \u00B7 ${when(s.t0)}</span></div><div class="dim" style="margin-top:5px;font-size:13px">${s.mask<0?'Royce':snr(s)?'SNR: '+esc(s.zone):esc(s.zone)+' zone'}</div></div>${sigRes(s)}</div><canvas class="cv" data-c="${esc(s.id)}"></canvas>${s.r==null&&D.q?.[s.sym]!=null?meter(s.entry,s.stop,s.target,D.q[s.sym],s.dir):''}${rules(s)}${s.old?'<p class="dim" style="margin-top:10px">Example from before the app started</p>':''}</button>`;
const rings=el=>el.querySelectorAll('.ring .v').forEach(c=>{c.style.transition='none';c.style.strokeDashoffset=201;c.getBoundingClientRect();c.style.transition='';c.style.strokeDashoffset=201*(1-c.dataset.p/100)});
const sigT=(s,w)=>({s:s.sym,d:s.dir,o:s.entry,sl:s.stop,tp:s.target,zlo:s.zlo,zhi:s.zhi,t0:s.t0,t1:s.t1,r:s.r,c:s.r==null?null:s.r<0?(s.r===-1?s.stop:s.entry+s.r*Math.abs(s.entry-s.stop)*s.dir):s.entry+s.r*Math.abs(s.entry-s.stop)*s.dir,...(w||{}),sig:s});
async function drawSignals(anim){
  let W={};try{W=await barsFile('bsig')}catch{}
  document.querySelectorAll('#sigs canvas[data-c]').forEach(c=>{const s=D.sigs.find(s=>s.id===c.dataset.c),w=W[c.dataset.c];if(s&&w)chart(c,sigT(s,w),1e9,180);else c.style.display='none'});
  ryW=W;drawWait();
  if(anim)rings($('#sigs'));else $('#sigs').querySelectorAll('.ring .v').forEach(c=>{c.style.transition='none';c.style.strokeDashoffset=201*(1-c.dataset.p/100)});
}
let shownSigs='',F=0,shownTrades='';
function render(old,first){
  const before=W;view();switches();
  const S=W.stats,fresh=!old;
  status();
  $('#balName').textContent=W.pos.length?'Equity':'Balance';
  if(first)count($('#bal'),shownBal(),v=>money(v),1300);else if(old&&before&&(before.pos.length?before.acc.equity:before.acc.balance)!==shownBal())count($('#bal'),shownBal(),v=>money(v),700,before.acc.equity);else if(!$('#bal')._run)$('#bal').textContent=money(shownBal());
  $('#tot').className=cls(S.total||0);$('#tot').textContent=money(S.total||0,1)+' in '+S.count+' trades';
  $('#hs').innerHTML=`<div><b>${S.win_rate??0}%</b><small>Win rate</small></div><div><b>${S.count}</b><small>Trades</small></div><div><b>${S.profit_factor??'\u2013'}</b><small>Profit factor</small></div>`;
  const live=D.sigs.filter(s=>s.r==null);openBox();
  if(fresh||before?.trades[0]?.k!==W.trades[0]?.k||before?.trades.length!==W.trades.length){
    curve();$('#last').innerHTML=W.trades.slice(0,4).map(row).join('')||'<p class="dim">No closed trades yet.</p>';
    const open=new Set(W.pos.map(p=>p.s)),big=[...W.symbols].sort((a,b)=>open.has(b.name)-open.has(a.name)||Math.abs(b.pnl)-Math.abs(a.pnl)).slice(0,10).sort((a,b)=>b.pnl-a.pnl);   // the 10 biggest markets
    blips=big.map((s,i)=>({...s,a:i/big.length*6.2832+.35,r:i%2?.68:.9}));if(calm)requestAnimationFrame(radar);
    shownTrades='';
    $('#ss').innerHTML=`<div><b class="win">${money(S.wins?S.gross_win/S.wins:0,1)}</b><small>Average win</small></div><div><b class="loss">${money(S.losses?S.gross_loss/S.losses:0)}</b><small>Average loss</small></div><div><b>${S.wins} / ${S.losses}</b><small>Wins / losses</small></div>`;
    $('#cal').innerHTML=W.days.slice(-30).map((d,i)=>{const k=.14+Math.min(1,Math.abs(d.pnl)/40)*.34;return`<div class="in" style="--n:${i};background:rgba(${d.pnl>=0?'53,224,161':'255,92,108'},${k})">${dayName(d.day)}<b>${d.pnl>=0?'+':'\u2212'}$${Math.abs(d.pnl).toFixed(0)}</b></div>`}).join('');
    $('#mk').innerHTML=barList(W.symbols);$('#se').innerHTML=barList(W.sessions);
  }
  tradeList();
  alertCards();
  const key=JSON.stringify([D.sigs,D.ver?.bsig]);
  if(key!==shownSigs){
    shownSigs=key;
    document.querySelectorAll('#sf button').forEach(b=>b.classList.toggle('on',b.dataset.f===sf()));
    const own=D.sigs.filter(s=>!s.old&&s.r!=null&&sfOk(s)),sum=own.reduce((a,s)=>a+s.r,0);
    $('#sigSum').innerHTML=own.length?`${own.filter(s=>s.r>0).length} won, ${own.filter(s=>s.r<=0).length} lost, total <b class="${cls(sum)}">${rr(sum)}</b>`:'New signals appear here at once.';
    $('#sigs').innerHTML=D.sigs.filter(sfOk).slice(0,40).map((s,i)=>isRy(s)?ryCard(s,i):sigCard(s,i)).join('');
    if($('#signals').classList.contains('on'))drawSignals(false);
  }
  if(old){       // something new came in while the app is open
    const a=D.sigs.find(s=>!s.old&&!old.sigs.some(o=>o.id===s.id)),had=new Set(allTrades(old).map(o=>o.k)),t=!!old.ct===!!D.ct&&allTrades(D).find(t=>!had.has(t.k));
    const n=(D.alerts||[]).find(x=>x.type==='break'&&!(old.alerts||[]).some(o=>o.id===x.id));
    if(a)toast(`${arrow(a.dir)}<span class="m"><b>${esc(a.name)} ${esc(a.sym)} \u00B7 ${esc(a.tf)}</b><br><small>${isRy(a)?'Royce: '+esc(RYN[a.zone]):'New signal'}. Tap to open.</small></span>`,()=>openKey('s:'+a.id));
    else if(t)toast(`${arrow(t.d)}<span class="m"><b>${esc(t.s)} closed ${money(t.p,1)}</b><br><small>Tap to watch the replay.</small></span>`,()=>openKey('t:'+t.k));
    else if(n&&old.alerts)toast(`<span class="dir b">\u26A1</span><span class="m"><b>${esc(n.sym)} \u00B7 ${esc(n.tf)}</b><br><small>${esc(n.text)}</small></span>`,()=>openKey('a:'+n.id));
  }
  noteCard();readyCards();liveSheet();coachDraw();pageTick?.();
}
// "get ready" cards with a countdown to the candle close
let readyKey='';
function readyCards(){
  const now=Date.now()/1000,L=(D?.ready||[]).filter(r=>r.end>now),key=L.map(r=>r.id).join();
  if(key!==readyKey){readyKey=key;
    $('#readyBox').innerHTML=L.map(r=>isRy(r)?ryReady(r):`<div class="ready ${r.dir>0?'b':'s'}" data-r="${esc(r.id)}" data-sop="${esc(r.id)}"><div class="ring"><svg viewBox="0 0 78 78"><circle cx="39" cy="39" r="32"/><circle class="v" cx="39" cy="39" r="32"/></svg><b></b></div><div><strong>Get ready to ${r.dir>0?'BUY':'SELL'}</strong><p>${esc(r.sym)} \u00B7 ${esc(r.tf)} \u00B7 ${esc(r.name)} ${px(r.sym,r.lo)} \u2013 ${px(r.sym,r.hi)}</p><ul><li>Price is at the level</li><li>Bigger trend agrees</li><li class="w">Wait for the reversal candle to close</li></ul><p>If it comes, the stop goes near ${px(r.sym,r.stop)}</p></div></div>`).join('')}
  ryWaiting(L);
  for(const r of L){
    const el=$(`[data-r="${CSS.escape(r.id)}"]`);let c=r.close;if(isRy(r))c=r.end;while(c<now)c+=r.ps;const s=Math.max(0,Math.round(c-now));
    $('.ring b',el).textContent=s>=3600?Math.floor(s/3600)+'h '+two(Math.floor(s%3600/60)):Math.floor(s/60)+':'+two(s%60);$('.v',el).style.strokeDashoffset=201*(1-Math.min(1,s/(isRy(r)?r.end-r.t0:r.ps)));
  }
}
setInterval(()=>{if(D&&!document.hidden)readyCards()},1000);
function curve(){
  const c=[0,...W.curve],hi=Math.max(...c),lo=Math.min(...c),Y=v=>8+(hi-v)/((hi-lo)||1)*104,n=Math.max(1,c.length-1);
  const d='M'+c.map((v,i)=>(i/n*340).toFixed(1)+' '+Y(v).toFixed(1)).join('L');
  $('#growth').innerHTML=`<svg class="curve" viewBox="0 0 340 120" preserveAspectRatio="none"><defs><linearGradient id="gr" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#22d3c5" stop-opacity=".3"/><stop offset="1" stop-color="#22d3c5" stop-opacity="0"/></linearGradient><clipPath id="cp"><rect x="0" y="-5" width="340" height="130"/></clipPath></defs><line x1="0" x2="340" y1="${Y(0)}" y2="${Y(0)}" stroke="#2a424b" stroke-dasharray="4 5"/><g clip-path="url(#cp)"><path d="${d}L340 120L0 120Z" fill="url(#gr)"/><path class="l" vector-effect="non-scaling-stroke" d="${d}"/></g></svg><p class="dim" style="margin-top:10px;font-size:13px">Biggest drop from a high: <b class="loss">${money(W.stats.max_dd_usd||0)}</b></p>`;
}
const barList=A=>{const m=Math.max(1,...A.map(a=>Math.abs(a.pnl)));return A.map((a,i)=>`<div class="bar" style="--n:${i}"><p><span>${esc(a.name)} <small class="dim">${a.w} of ${a.n} won</small></span><b class="${cls(a.pnl)}">${money(a.pnl,1)}</b></p><i style="--w:${Math.max(1.5,Math.abs(a.pnl)/m*100)}%;background:var(--${cls(a.pnl)})"></i></div>`).join('')};
let maxRows=200;
function tradeList(){
  const L=W.trades.filter(t=>F===0||(F===1?t.p>0:t.p<0)),key=maxRows+srcNow()+F+'|'+W.trades.length+'|'+W.trades[0]?.k;if(key===shownTrades)return;shownTrades=key;
  $('#list').innerHTML=L.slice(0,maxRows).map((t,i)=>row(t,Math.min(i,10))).join('')+(L.length>maxRows?`<button class="btn g" id="more">Show ${Math.min(200,L.length-maxRows)} more of ${L.length}</button>`:'')||'<p class="note">Nothing here yet.</p>';if($('#more'))$('#more').onclick=()=>{maxRows+=200;tradeList()};
}

/* ---------- radar: one dot per market. Green = profit, red = loss, bigger = more money ---------- */
let blips=[],hits=[];
function radar(t){
  const cv=$('#radar');
  if($('#home').classList.contains('on')&&!$('#sheet').classList.contains('on')&&!document.hidden&&cv.clientWidth){
    const w=cv.clientWidth,h=cv.clientHeight,r=Math.min(2,devicePixelRatio||1);
    if(cv.width!==Math.round(w*r)){cv.width=Math.round(w*r);cv.height=Math.round(h*r)}
    const g=cv.getContext('2d'),X=w/2,Y=h/2,M=Math.min(w,h)/2-4;
    g.setTransform(r,0,0,r,0,0);g.clearRect(0,0,w,h);g.lineWidth=1;g.strokeStyle='#1d3038';
    for(const q of[.54,.77,1]){g.beginPath();g.arc(X,Y,M*q,0,7);g.stroke()}
    const sw=(t/3800*6.2832)%6.2832;
    if(!calm&&g.createConicGradient){
      const cg=g.createConicGradient(sw-1.1,X,Y),e=1.1/6.2832;
      cg.addColorStop(0,'#22d3c500');cg.addColorStop(e,'#22d3c555');cg.addColorStop(e+.001,'#22d3c500');cg.addColorStop(1,'#22d3c500');
      g.fillStyle=cg;g.beginPath();g.arc(X,Y,M,0,6.2832);g.moveTo(X+M*.54,Y);g.arc(X,Y,M*.54,0,6.2832,true);g.fill();
    }
    hits=[];
    for(const b of blips){
      const open=W?.pos.some(p=>p.s===b.name),x=X+Math.cos(b.a)*M*b.r,y=Y+Math.sin(b.a)*M*b.r-4,ago=calm?0:((sw-b.a)%6.2832+6.2832)%6.2832,l=open?1:Math.max(.5,1-ago/4),c=b.pnl>=0?'53,224,161':'255,92,108',z=4+Math.min(6,Math.abs(b.pnl)/14);
      g.fillStyle=`rgba(${c},${l*.22})`;g.beginPath();g.arc(x,y,z+7*l+(open&&!calm?4*Math.sin(t/260)+4:0),0,7);g.fill();
      g.fillStyle=`rgba(${c},${l})`;g.beginPath();g.arc(x,y,z,0,7);g.fill();
      g.fillStyle=`rgba(234,243,244,${.35+l*.65})`;g.font='600 11px -apple-system,"Segoe UI",sans-serif';g.textAlign='center';g.fillText(b.name,x,y+z+13);
      hits.push([x,y,b.name]);
    }
  }
  if(!calm)requestAnimationFrame(radar);
}

/* ---------- replay sheet ---------- */
let shown=null;       // the signal or trade on the open page
function sheet(html){shown=null;pageTick=null;look=null;const s=$('#sheet');s.innerHTML=html;s.classList.add('on');s.scrollTop=0;$('.x',s).onclick=closeSheet;return s}
function closeSheet(){cancelAnimationFrame(raf);shown=null;pageTick=null;look=null;$('#sheet').classList.remove('on');setTimeout(newer,600)}
const TABS={s:'signals',r:'signals',l:'signals',a:'signals',t:'trades',p:'home'};
async function openKey(k,tap){       // true = the page is open. tap: it comes from a notification
  if(!D||!k)return false;
  if(tap&&k[1]===':'){go(TABS[k[0]]||'home');if(k[0]==='a')kinds(1);else if(k[0]==='l')kinds(2);else if(k[0]!=='t'&&k[0]!=='p')kinds(0)}
  if(k==='home'){closeSheet();go('home');return true}
  if(k==='ry'){closeSheet();go('signals');kinds(0);return true}
  if(k==='alerts'){closeSheet();go('signals');kinds(1);return true}
  if(k==='next'){closeSheet();go('signals');kinds(2);return true}
  const id=k.slice(2);
  if(k[0]==='p')return openPos(id);
  if(k[0]==='l')return openLevel(id);
  if(k[0]==='r')return openReady(id);
  if(k[0]==='a'){if(tap&&!(D.alerts||[]).some(a=>a.id===id)){if(!tapEv[k])return false;addAlert(tapEv[k])}await openAlert(id);return true}
  if(k[0]==='s'){const s=D.sigs.find(s=>s.id===id);if(s){let w;try{w=(await barsFile('bsig'))[id]}catch{}show(sigT(s,w));return true}}
  else{const t=allTrades(D).find(t=>t.k===id);if(t){let w;try{if(t.m)w=(await barsFile('b'+t.m.replace('-','')))[id]}catch{}show({...t,...(w||{}),m0:t.m,m:w?.m,d:t.d,c:t.c});return true}}
  return false;
}
function show(T){
  const s=T.sig,open=!!s&&s.r==null,wait=!T.b&&(T.w||Date.now()/1000-(T.t1||T.t0)<900);
  const sh=sheet(`<div class="top"><button class="x" aria-label="Close">\u2715</button><span class="dim">${s?esc(s.src)+' signal':T.src==='ct'?'cTrader trade':'Trade'}${T.b?' \u00B7 '+esc(T.tf):''}</span><span style="width:44px"></span></div>
  ${s&&isRy(s)?`<div class="ryh" style="margin:14px 0">${ryHead(s.zone,s.dir)}</div>`:''}<h1 style="margin-bottom:4px">${esc(T.s)}</h1><span class="tag ${T.d>0?'b':'s'}">${s?esc(s.name):T.d>0?'BUY':'SELL'}</span><span class="dim">${when(T.t0)}</span><div class="big" id="pn">&nbsp;</div>
  ${T.b?'<canvas class="cv" id="rc"></canvas>':`<p class="note" style="margin:10px 0">${wait?'The candles are on the way from your PC. They appear here by themselves.':'MT5 and cTrader have no candles for this market at that time.'}</p>`}${s?rules(s):''}
  ${s?'<p class="dim" style="margin-top:14px;font-size:13px">Tap a price to copy it.</p>':''}<div class="kv"${s?' data-copy style="margin-top:6px"':''}><div><small>Entry</small><b>${px(T.s,T.o)}</b></div><div><small>${s?'Stop':'Exit'}</small><b>${px(T.s,s?T.sl:T.c)}</b></div><div><small>${s?'Target':'Size'}</small><b>${s?px(T.s,T.tp):T.v+' lot'}</b></div><div><small>${open?'Status':'Closed'}</small><b>${open?'Open now':when(T.t1)}</b></div></div>
  ${s?sopSig(s):''}${open?'<button class="btn" id="enter">Check this trade</button>':''}${T.b?`<button class="btn${open?' g':''}" id="again">Play again</button>`:''}${T.m&&T.src==='ct'?'<p class="note">Candles from MT5. Your cTrader prices can be a little different.</p>':''}${s?'<p class="note">Result is on chart prices, spread not included. Trading is risky.</p>':''}`);
  shown={k:s?'s:'+s.id:'t:'+T.k,open,b:!!T.b,m:T.m0,at:Date.now(),done:false};const me=shown;
  if(s)rings(sh);
  if(open)$('#enter').onclick=()=>enterTrade({sym:s.sym,dir:s.dir,sl:s.stop,tp:s.target,from:s.id});
  const pn=$('#pn'),v=open?sigNow(s)??0:s?T.r:T.p,move=(T.c-T.o)*T.d,fmt=q=>s?rr(v<0?-Math.abs(q):q):money(q,1);
  const done=()=>{me.done=true;pn.className='big '+cls(v)+(v>0&&!open?' pop':'');count(pn,v,fmt,700)};
  const tick=c=>{const m=(c-T.o)*T.d;pn.className='big '+cls(m);pn.textContent=s?rr(m/Math.abs(T.o-T.sl)):money(move?m/move*T.p:0,1)};
  const play=()=>{me.done=false;pn._run=(pn._run||0)+1;pn.className='big dim';pn.textContent='Waiting\u2026';replay($('#rc'),T,270,tick,done)};
  if(T.b){requestAnimationFrame(()=>$('#rc')&&chart($('#rc'),T,Math.max(0,T.i-14),270));setTimeout(()=>$('#rc')&&play(),calm?0:420);$('#again').onclick=play}else done();
}

/* ---------- navigation ---------- */
const O=['home','signals','trades','stats'];
function go(id){
  const n=O.indexOf(id);
  O.forEach((o,i)=>{const e=$('#'+o);e.classList.toggle('on',o===id);e.classList.toggle('left',i<n)});
  document.querySelectorAll('#nav button').forEach(b=>b.classList.toggle('on',b.dataset.g===id));
  $('#'+id).scrollTop=0;if(id==='signals'&&D){drawSignals(true);nextPage()}
}
$('#nav').onclick=e=>{const b=e.target.closest('button');if(b)go(b.dataset.g)};
function kinds(i){[...$('#kinds').querySelectorAll('button')].forEach((b,j)=>b.classList.toggle('on',i===j));$('#kinds i').style.transform=`translateX(${i*100}%)`;$('#alerts').hidden=i!==1;$('#entries').hidden=i!==0;$('#next').hidden=i!==2;if(D)i===2?nextPage():i?drawAlerts():drawSignals(true)}
[...$('#kinds').querySelectorAll('button')].forEach((b,i)=>b.onclick=()=>kinds(i));
[...$('#seg').querySelectorAll('button')].forEach((b,i,A)=>b.onclick=()=>{F=i;A.forEach(q=>q.classList.toggle('on',q===b));$('#seg i').style.transform=`translateX(${i*100}%)`;D&&tradeList()});
document.addEventListener('click',e=>{const a=e.target.closest('[data-t]'),b=e.target.closest('[data-s]');if(a)openKey('t:'+a.dataset.t);else if(b)openKey('s:'+b.dataset.s)});
document.addEventListener('click',e=>{const b=e.target.closest('[data-copy]>div:nth-child(-n+3)');if(!b)return;const v=$('b',b).textContent;navigator.clipboard.writeText(v).then(()=>toast(`<span class="m"><b>Copied ${esc(v)}</b></span>`,null,1500)).catch(()=>{})});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeSheet()});
$('#radarBox').onclick=e=>{
  const q=$('#radar').getBoundingClientRect(),x=e.clientX-q.left,y=e.clientY-q.top,m=hits.map(h=>[Math.hypot(h[0]-x,h[1]-y),h[2]]).sort((a,b)=>a[0]-b[0])[0];
  if(m&&m[0]<34){const t=W.trades.find(t=>t.s===m[1]&&t.m)||W.trades.find(t=>t.s===m[1]);if(t)openKey('t:'+t.k)}
};

/* ---------- notifications ---------- */
const PREF={ready:'Get ready: price is at a level, trend agrees',signal:'New BUY and SELL signals',result:'Signal results (win or loss)',trade:'My trades: opened and closed',royce:'Royce signals (gold M5, many each day)',break:'Channel, flag and zone breaks',touch:'Price touches SNR or a zone (many)'};
const canPush=()=>'serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window;
const sid=async u=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(u)))].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,12);
const bin=s=>from64(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4));
async function subscribe(){
  const reg=await navigator.serviceWorker.ready;
  const sub=await reg.pushManager.getSubscription()||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bin(CFG.push)});
  await tell({type:'sub',sub:sub.toJSON(),prefs:store.get('prefs',{})});
  store.set('sid',await sid(sub.endpoint));store.set('subAt',Date.now());
}
async function turnOn(btn){
  btn.disabled=true;btn.textContent='Please wait\u2026';
  try{
    if(await Notification.requestPermission()!=='granted'){toast('<span class="m"><b>Notifications are blocked</b><br><small>iPhone: Settings, Notifications, SD Radar, then Allow.</small></span>');return}
    await subscribe();toast('<span class="m"><b>Notifications are on</b><br><small>The first one comes in a few seconds.</small></span>');
  }catch(e){toast(`<span class="m"><b>That did not work</b><br><small>${esc(e.message)}. Check the internet and try again.</small></span>`)}
  finally{btn.disabled=false;btn.textContent='Turn on notifications';noteCard()}
}
function noteCard(){
  const box=$('#noteBox');if(!canPush()||(iOS&&!standalone)){box.innerHTML='';return}
  if(Notification.permission==='granted'&&store.get('sid')){box.innerHTML='';
    // your PC forgot this phone (for example after a reset): tell it again
    if(D?.devs&&!D.devs.includes(store.get('sid'))&&Date.now()-store.get('subAt',0)>1800000)subscribe().catch(()=>{});return}
  if(box.firstChild)return;
  box.innerHTML='<div class="ask"><b>Get new signals at once</b><p>Your phone rings when a signal or a trade comes.</p><button class="btn" id="on">Turn on notifications</button></div>';
  $('#on').onclick=e=>turnOn(e.target);
}
function settings(){
  const p=store.get('prefs',{}),on=canPush()&&Notification.permission==='granted'&&store.get('sid');
  sheet(`<div class="top"><button class="x" aria-label="Close">\u2715</button><span class="dim">Settings</span><span style="width:44px"></span></div><h1>Notifications</h1>
  ${on?`<div class="panel">${Object.entries(PREF).map(([k,t])=>`<label class="sw"><span>${t}</span><input type="checkbox" data-k="${k}" ${(p[k]??k!=='touch')?'checked':''}><i></i></label>`).join('')}</div><button class="btn g" id="try">Send me a test notification</button>`
  :iOS&&!standalone?'<p class="dim">First add this app to your Home Screen. Notifications work only in the installed app.</p><button class="btn" id="how">Show me how</button>'
  :canPush()?'<button class="btn" id="on2">Turn on notifications</button>':'<p class="dim">This browser cannot receive notifications.</p>'}
  <h2>Private code</h2><p class="dim">This code opens your data. Do not share it.</p><button class="btn g" id="cp">Copy my code</button>
  <p class="note">${D?'Last data: '+when(D.at)+'. ':''}App version ${VERSION}.<br>Your PC, MT5 and the cTrader robot must be on to get new data.</p>`);
  document.querySelectorAll('#sheet .sw input').forEach(i=>i.onchange=()=>{const q=store.get('prefs',{});q[i.dataset.k]=i.checked;store.set('prefs',q);subscribe().then(()=>toast('<span class="m"><b>Saved</b></span>',null,1800)).catch(()=>toast('<span class="m"><b>Not saved</b><br><small>Check the internet and try again.</small></span>'))});
  if($('#try'))$('#try').onclick=()=>tell({type:'test',id:store.get('sid')}).then(()=>toast('<span class="m"><b>Asked your PC</b><br><small>The test comes in a few seconds.</small></span>')).catch(()=>toast('<span class="m"><b>Could not reach your PC</b></span>'));
  if($('#on2'))$('#on2').onclick=e=>turnOn(e.target).then(settings);
  if($('#how'))$('#how').onclick=()=>{closeSheet();guide()};
  $('#cp').onclick=()=>copyCode($('#cp'));
}
$('#gear').onclick=settings;
$('#newTrade').onclick=()=>enterTrade();
const copyCode=b=>navigator.clipboard.writeText(code).then(()=>{b.textContent='Copied'}).catch(()=>{b.textContent=code});

/* ---------- install guide and code screen ---------- */
let prompt=null;addEventListener('beforeinstallprompt',e=>{e.preventDefault();prompt=e});
function guide(){
  const g=$('#gate');
  const share='<svg viewBox="0 0 24 24"><path d="M12 15V3M8 7l4-4 4 4M6 11H5v10h14V11h-1"/></svg>',plus='<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';
  g.innerHTML=`<img src="icon-192.png" alt="" width="84" height="84"><h1>Install SD Radar</h1>${iOS?`<ol><li>Open this page in <b>Safari</b>.</li><li>Tap ${share} <b>Share</b> (in newer Safari: tap <b>\u22EF</b> first).</li><li>Tap ${plus} <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open <b>SD Radar</b> from your Home Screen.</li></ol><button class="btn g" id="gc">Copy my code</button><p class="note">You only need the code if the installed app asks for it.</p>`:'<p class="dim">Install it like a normal app. It opens full screen and can send notifications.</p><button class="btn" id="gi">Install</button>'}<button class="btn t" id="gl">Just look first</button>`;
  g.classList.add('on');$('#gl').onclick=()=>g.classList.remove('on');
  if($('#gc'))$('#gc').onclick=()=>copyCode($('#gc'));
  if($('#gi'))$('#gi').onclick=async()=>{if(prompt){prompt.prompt();await prompt.userChoice;g.classList.remove('on')}else $('#gi').textContent='Use the browser menu, then Install app'};
}
function askCode(msg){
  const g=$('#gate');$('#splash').classList.add('off');
  g.innerHTML=`<img src="icon-192.png" alt="" width="84" height="84"><h1>Your private code</h1><p class="dim">${esc(msg||'Paste the code to open your data on this phone.')}</p><input id="ci" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="24 letters and numbers" aria-label="Private code"><button class="btn" id="cb">Open</button>`;
  g.classList.add('on');
  $('#cb').onclick=async()=>{const c=clean($('#ci').value);if(c.length!==24){$('#cb').textContent='The code has 24 characters';return}store.set('code',c);g.classList.remove('on');await start(c)};
}

/* ---------- start ---------- */
let begun=false,woke=0;
function awake(){if(Date.now()-woke<1500)return;woke=Date.now();navigator.clearAppBadge?.().catch(()=>{});Live.open();load();checked=0;newer()}
/* ---------- the app updates itself: no restart needed ---------- */
let checked=0,next='';
const busy=()=>$('#sheet').classList.contains('on')||$('#gate').classList.contains('on')||!!$('#res.on')||(typeof TR!=='undefined'&&(TR.open||TR.busy))||/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||'');
async function newer(){
  if(!next&&Date.now()-checked>120000){
    checked=Date.now();
    try{const t=await (await fetch('index.html?n='+Date.now(),{cache:'no-store'})).text(),v=t.match(/app\.js\?v=([\d.]+)/)?.[1];if(v&&v!==VERSION)next=v}catch{}
  }
  if(!next||busy()||!D)return;                    // never while a page, an order or typing is open: it waits until that is closed
  let last={};try{last=JSON.parse(sessionStorage.getItem('upd'))||{}}catch{}
  if(last.v===next&&Date.now()-last.t<300000){next='';return}
  const p=O.find(o=>$('#'+o).classList.contains('on'));
  sessionStorage.setItem('upd',JSON.stringify({v:next,t:Date.now(),p,y:$('#'+p).scrollTop,k:$('#entries').hidden?($('#next').hidden?1:2):0,s:sTab}));
  try{await (await navigator.serviceWorker?.getRegistration())?.update()}catch{}
  if(!busy())location.reload();
}
function backWhere(){      // after an update: the same page as before
  let u=null;try{u=JSON.parse(sessionStorage.getItem('upd'))}catch{}
  if(!u||u.shown||Date.now()-u.t>60000)return;
  sessionStorage.setItem('upd',JSON.stringify({...u,shown:1}));
  if(u.p&&u.p!=='home')go(u.p);if(u.k)kinds(u.k);if(u.s)statTab(u.s);setTimeout(()=>{$('#'+u.p).scrollTop=u.y},300);
  if(u.v===VERSION)toast(`<span class="m"><b>App updated to ${VERSION}</b></span>`,null,3000);
}
// the open page stays right: price of an open signal, its result, and candles that arrive later
function liveSheet(){
  const o=shown;if(!o||!$('#sheet').classList.contains('on'))return;
  const id=o.k.slice(2),x=o.k[0]==='s'?D.sigs.find(s=>s.id===id):allTrades(D).find(t=>t.k===id);if(!x)return;
  if(o.open){
    if(x.r!=null){shown=null;openKey(o.k);return}
    const v=sigNow(x),pn=$('#pn');if(o.done&&pn&&v!=null){pn._run=(pn._run||0)+1;pn.className='big '+cls(v);pn.textContent=rr(v)}
  }
  if(!o.b&&Date.now()-o.at>(o.m?20000:0)&&(o.k[0]==='t'?x.m:D.ver?.bsig!==o.ver)){const first=o.k[0]==='s'&&!('ver'in o);o.ver=D.ver?.bsig;if(!first){shown=null;openKey(o.k)}}
}
async function start(c){
  await useCode(c);
  const last=store.get('last');
  if(last&&!D)try{D=await unseal(last);render(null,true);$('#splash').classList.add('off');tapped(new URLSearchParams(location.search).get('open'))}catch{}
  const ok=await load(!D);
  if(!ok&&!$('#gate').classList.contains('on'))askCode('No data yet. Check the internet, then try again.');
  setTimeout(()=>$('#splash').classList.add('off'),calm?0:500);
  if(!ok)return;
  store.set('code',c);Live.open();
  if(begun)return;begun=true;
  requestAnimationFrame(radar);
  setInterval(()=>{if(document.hidden)return;newer();if(Live.ok&&Date.now()-Math.max(Live.heard,Live.since)>40000)Live.close();if(Live.ok)Live.send({type:'wake'}).catch(()=>{});else Live.open();status();if(Date.now()-lastLoad>(Date.now()-Live.heard<25000?120000:25000))load()},15000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){tapped();awake()}else Live.close()});
  addEventListener('pageshow',e=>{if(e.persisted){tapped();awake()}});
  addEventListener('online',()=>load());
  backWhere();newer();
  const q=new URLSearchParams(location.search).get('open');if(q)history.replaceState(null,'',location.pathname+location.hash);tapped(q);addEventListener('focus',()=>tapped());
  if(!standalone&&!store.get('looked')){store.set('looked',1);if(iOS||/Android/.test(navigator.userAgent))guide()}
}
if('serviceWorker'in navigator){
  navigator.serviceWorker.register('sw.js').catch(()=>{});
  navigator.serviceWorker.addEventListener('message',async e=>{if(e.data?.open)tapped(e.data.open);if(e.data?.event&&D){const old=structuredClone(D);await merge();render(old,false);setTimeout(()=>load(),5000)}});
}
navigator.clearAppBadge?.().catch(()=>{});
addEventListener('DOMContentLoaded',()=>{const h=clean(decodeURIComponent(location.hash.slice(1))),c=h.length===24?h:store.get('code','');if(c)start(c);else askCode()});      // only when all parts of the app are loaded
