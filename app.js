/* SD Radar phone app. Data is encrypted: it opens only with the private code saved on this phone. */
'use strict';
const VERSION='4.3';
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
  if(m.bt)btGot(m.bt);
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
function glow(g,x,y,c){const q=g.createRadialGradient(x,y,0,x,y,18);q.addColorStop(0,c+'b3');q.addColorStop(.3,c+'4d');q.addColorStop(1,c+'00');g.fillStyle=q;g.beginPath();g.arc(x,y,18,0,7);g.fill()}
function chart(cv,T,upto,h){
  if(T.al)return snrChart(cv,T,upto,h);
  const w=cv.clientWidth,r=Math.min(3,devicePixelRatio||1);if(!w)return T.o;
  cv.style.height=h+'px';
  if(cv.width!==Math.round(w*r)||cv.height!==Math.round(h*r)){cv.width=Math.round(w*r);cv.height=Math.round(h*r)}
  const g=cv.getContext('2d');g.setTransform(r,0,0,r,0,0);g.clearRect(0,0,w,h);cv._ep=null;
  const B=T.b,plan=!!(T.sl&&T.tp),open=T.j==null,J=open?B.length-1:T.j;let hi=-1e9,lo=1e9;
  for(const b of B){hi=Math.max(hi,b[1]);lo=Math.min(lo,b[2])}
  for(const p of[T.o,T.sl,T.tp,open?null:T.c])if(p){hi=Math.max(hi,p);lo=Math.min(lo,p)}
  const y=p=>12+(hi-p)/((hi-lo)||1)*(h-24),R=70,slots=B.length+(open?12:0),bw=(w-R)/slots,x=i=>(i+.5)*bw;
  const shown=Math.min(B.length-1,Math.floor(upto)),end=Math.min(J,shown),xs=x(T.i),last=B[shown][3];
  const xe=open&&shown===J?w-R:Math.max(xs+3,x(end)+bw/2),cur=!open&&shown>=J?T.c:last;
  const area=(a,b,c)=>{g.fillStyle=c;g.fillRect(xs,Math.min(y(a),y(b)),xe-xs,Math.abs(y(a)-y(b)))};
  if(T.zhi>0){g.fillStyle=T.d>0?'#45cfc01f':'#af78ff24';g.fillRect(Math.max(0,xs-bw*16),y(T.zhi),w-R-Math.max(0,xs-bw*16),Math.max(2,y(T.zlo)-y(T.zhi)))}
  if(shown>=T.i){if(plan){area(T.o,T.tp,'#3fcf8e1f');area(T.o,T.sl,'#f2646f29')}else area(T.o,cur,(cur-T.o)*T.d>=0?'#3fcf8e26':'#f2646f26')}
  for(let i=0;i<=shown;i++){
    const b=B[i],q=Math.max(1.5,Math.min(14,bw*.62));
    g.fillStyle=b[3]>=b[0]?'#3fcf8e':'#f2646f';g.globalAlpha=i<T.i||i>J?.5:1;
    g.fillRect(x(i)-.6,y(b[1]),1.2,Math.max(1,y(b[2])-y(b[1])));
    g.fillRect(x(i)-q/2,y(Math.max(b[0],b[3])),q,Math.max(1.4,Math.abs(y(b[0])-y(b[3]))));
  }
  g.globalAlpha=1;
  if(T.ema){g.strokeStyle='#b092ffcc';g.lineWidth=1.5;g.beginPath();for(let i=0;i<=shown&&i<T.ema.length;i++)g[i?'lineTo':'moveTo'](x(i),Math.max(2,Math.min(h-2,y(T.ema[i]))));g.stroke()}
  if(T.line&&shown>=T.line[0]){const [a,b,p,q]=T.line,e=Math.min(b,shown),m=b>a?p+(q-p)*(e-a)/(b-a):q;g.strokeStyle='#f4c862';g.lineWidth=2.6;g.beginPath();g.moveTo(x(a)-(a===b?bw:0),y(p));g.lineTo(x(e),y(m));g.stroke()}
  if(shown>=T.i){
    const L=[[T.o,'#e9eaec']];
    if(plan)L.push([T.sl,'#f2646f'],[T.tp,'#3fcf8e']);else if(!open&&shown>=J)L.push([T.c,(T.c-T.o)*T.d>=0?'#3fcf8e':'#f2646f']);
    const P=L.map(l=>({v:l[0],c:l[1],y:y(l[0]),t:y(l[0])})).sort((a,b)=>a.y-b.y);
    for(let i=1;i<P.length;i++)if(P[i].t-P[i-1].t<15)P[i].t=P[i-1].t+15;
    for(const l of P){
      g.strokeStyle=l.c;g.setLineDash([4,4]);g.lineWidth=1.2;g.beginPath();g.moveTo(xs,l.y);g.lineTo(w-R,l.y);g.stroke();g.setLineDash([]);
      g.fillStyle=l.c;g.font='500 11px ui-monospace,"SF Mono","Cascadia Mono",Consolas,monospace';g.textAlign='left';g.fillText(px(T.s,l.v),w-R+7,Math.max(12,Math.min(h-4,l.t+4)));
    }
    glow(g,xs,y(T.o),'#e9eaec');g.fillStyle='#fff';g.beginPath();g.arc(xs,y(T.o),4,0,7);g.fill();cv._ep=[xs,y(T.o),'#e9eaec'];
  }
  if(!open&&shown>=J){g.strokeStyle='#e6b450';g.lineWidth=3;g.beginPath();g.arc(x(J),y(T.c),6,0,7);g.stroke()}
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
  const L=Object.keys(SRC).filter(k=>k!=='all'||D.all),s=srcNow(),b=$('#accBtn'),eq=k=>k==='mt5'?D.acc.equity:k==='ct'?D.ct.acc.equity:D.acc.equity+D.ct.acc.equity;
  b.hidden=!D.ct;b.textContent=SRC[s];b.dataset.src=L[(L.indexOf(s)+1)%L.length];b.setAttribute('aria-label',`Account: ${SRC[s]}. Tap to change`);
  put($('#accs'),(D.ct?L:['mt5']).map(k=>`<button role="radio" aria-checked="${k===s}" data-src="${k}"><span>${SRC[k]}</span><span class="num">${money(eq(k))}</span></button>`).join(''));
  $('#accName').textContent=!D.ct?'MT5':s==='all'?'All accounts':SRC[s];
}
function setSrc(k){if(!D)return;store.set('src',k);const b0=shownBal();render(null,false);count($('#bal'),shownBal(),v=>money(v),700,b0)}
document.addEventListener('click',e=>{const b=e.target.closest('[data-src]');if(b)setSrc(b.dataset.src)});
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
const ICO={off:'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 4-2.4M19 12.5a10 10 0 0 0-5-2.8M12 20h.01"/></svg>',clock:'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>'};
const emptyBox=(b,t,x='')=>`<div class="empty"><b>${b}</b><p>${t}</p>${x}</div>`;
const tagOf=(d,t)=>`<span class="tag ${d>0?'buy':'sell'}">${t||(d>0?'Buy':'Sell')}</span>`;
const accOf=t=>t.src==='ct'?'cTrader':'MT5';
// one row of a list. On a phone it has two lines, on a wide screen one line with columns.
const R=o=>{const el=o.el||'button';return`<${el} class="r ${o.c||''}" data-key="${esc(o.k)}"${o.a||''}><span class="c1">${o.tag}</span><span class="c2"><b>${o.t}</b><span class="m d">${o.sub}</span><span class="m ph">${o.ph}</span></span><span class="c3">${o.c3}</span><span class="c4 m num">${o.at}</span><span class="c5 num"><b class="${o.rc||''}">${o.res}</b><small>${o.note||''}</small></span></${el}>`};
function status(){
  if(!D)return;const live=Date.now()-Live.heard<25000,old=live?0:Date.now()/1000-D.at;
  const s=srcNow(),two=s==='all',up=(s==='ct'||D.mt5)&&(s==='mt5'||D.ct.on),ok=(live||!stale)&&up&&old<1200;
  const [short,full]=stale&&!live?['No internet','No internet. Last data '+when(D.at)+'.']:s!=='ct'&&!D.mt5?['MT5 closed','MT5 is closed.']:s!=='mt5'&&!D.ct.on?['cTrader off','The cTrader robot is off.']:old>=1200?['PC off','Your PC is off. Last data '+when(D.at)+'.']:live?['Live','Live from '+(two?'MT5 and cTrader':SRC[s])]:['Updated '+when(D.at).split(' ').pop(),'Updated '+when(D.at)];
  document.querySelectorAll('.live').forEach(e=>{e.className='live '+(ok?'ok':'off');e.lastChild.textContent=short;e.title=full});
  const b=$('#offb');b.hidden=ok;if(!ok)put(b,`${ICO.off}<span><b>${esc(full)}</b> Prices and open trades are not live.</span>`);
  $('#app').classList.toggle('stale',!ok);$('#ver').textContent=`App ${VERSION} \u00B7 last data ${when(D.at)}`;
}
const shownBal=()=>W.pos.length?W.acc.equity:W.acc.balance;
// new prices: move the numbers and markers without drawing the lists again
function liveNumbers(before){
  status();switches();alertPrices();liveSheet();nextPage();marketsPage();pageTick?.();$('#balName').textContent=W.pos.length?'Equity':'Balance';
  if(before!==shownBal())count($('#bal'),shownBal(),v=>money(v),600,before);
  const key=openKeyList();if(key!==shownOpen){openBox();return}
  const set=(el,o,sl,tp,c,d)=>{const m=$('.meter b',el);if(m&&sl&&tp){m.style.left=Math.max(0,Math.min(100,(c-sl)/(tp-sl)*100))+'%';m.className=(c-o)*d>=0?'mg':'mr'}};
  for(const p of W.pos){const el=$(`#openBox [data-p="${CSS.escape(p.k)}"]`);if(!el)continue;const q=$('.c5',el);q.firstChild.className=cls(p.p);q.firstChild.textContent=money(p.p,1);q.lastChild.textContent=posR(p)!=null?rr(posR(p)):'';set(el,p.o,p.sl0||p.sl,p.tp,p.c,p.d)}
  inBar();
  for(const s of D.sigs)if(s.r==null&&sigNow(s)!=null)document.querySelectorAll(`[data-s="${CSS.escape(s.id)}"]`).forEach(el=>{const v=sigNow(s),q=$('.c5 b',el);if(q){q.className=cls(v);q.textContent=rr(v)}set(el,s.entry,s.stop,s.target,D.q[s.sym],s.dir)});
}
let shownOpen='';
const openKeyList=()=>JSON.stringify([srcNow(),W.pos.map(p=>[p.k,p.sl,p.tp]),D.sigs.filter(s=>s.r==null).map(s=>[s.id,D.q?.[s.sym]!=null])]);
function openBox(){
  shownOpen=openKeyList();
  $('#openBox').innerHTML=W.pos.map((p,i)=>i<6?`<div class="rdc">${posHead(p)}${posRow(p)}${posView(p)}</div>`:posRow(p)).join('')||emptyBox('No open trades','Trades you place from the app, MT5 or cTrader show here live.','<button class="b2" data-new>Check a trade</button>');
  $('#sigOpen').innerHTML=D.sigs.filter(s=>s.r==null).map((s,i)=>i<6?`<div class="rdc">${sigRow(s)}${sigView(s)}</div>`:sigRow(s)).join('');
  const M=mine();document.querySelectorAll('#sigs .r.hot').forEach(e=>{const my=!!M[e.dataset.s];if(e.classList.contains('mine')!==my){e.classList.toggle('mine',my);$('.c5 small',e).textContent=my?'you are in':'open now'}});
  counts();mark();posCards();sigCards();inBar();$('#nP').classList.toggle('on',W.pos.length>0);
}
const pipsOf=t=>t.r!=null?rr(t.r):t.pips==null?'':(t.pips>0?'+':t.pips<0?'\u2212':'')+Math.abs(t.pips)+' pips';
const row=t=>{const s=`${t.d>0?'Buy':'Sell'} ${t.v}`;return R({k:'t:'+t.k,tag:tagOf(t.d),t:esc(t.s),sub:s,ph:`${s} \u00B7 ${accOf(t)} \u00B7 ${when(t.t1)}`,c3:`<span class="m">${accOf(t)}</span>`,at:when(t.t1),res:money(t.p,1),rc:cls(t.p),note:pipsOf(t)})};
const posR=p=>p.sl0?((p.c-p.o)*p.d)/Math.abs(p.o-p.sl0):null;
function meter(o,sl,tp,c,d){       // where the price is now between stop and target
  if(!sl||!tp)return'';const k=v=>Math.max(0,Math.min(100,(v-sl)/(tp-sl)*100));
  return`<span class="meter" role="img" aria-label="Price between stop and target"><u class="lo" style="left:0;width:${k(o)}%"></u><u class="hi" style="left:${k(o)}%;right:0"></u><i style="left:${k(o)}%"></i><b style="left:${k(c)}%" class="${(c-o)*d>=0?'mg':'mr'}"></b></span>`;
}
// open trades must be seen at once: a blue bar at the top of the home page and a band on each trade card
const posHead=p=>`<div class="oph"><span class="inp">In trade</span><span class="m">${accOf(p)}${p.t0?' \u00B7 since '+when(p.t0):''}</span></div>`;
function inBar(){
  const el=$('#inHome');if(!el||!W)return;const L=W.pos,n=L.length;el.hidden=!n;if(!n){el._k='';return}
  const one=n===1?L[0]:null,k=one?'1:'+one.k+one.v:'n:'+n,sum=L.reduce((a,p)=>a+(+p.p||0),0);
  if(el._k!==k){el._k=k;el.innerHTML=`<span class="inp">In trade</span><span class="w">${one?`${esc(one.s)} \u00B7 ${one.d>0?'Buy':'Sell'} ${one.v}`:n+' open trades'}</span><b class="num"></b><span class="go" aria-hidden="true">\u203A</span>`;
    if(one)el.dataset.key='p:'+one.k;else delete el.dataset.key;el.setAttribute('aria-label',one?'Open trade '+one.s:n+' open trades')}
  const b=$('b',el);b.className='num '+cls(sum);b.textContent=money(sum,1);
}
document.addEventListener('click',e=>{const b=e.target.closest('#inHome');if(b&&!b.dataset.key)$('#openBox').closest('.sec').scrollIntoView({behavior:'smooth',block:'start'})});
const posRow=p=>{const s=`${p.d>0?'Buy':'Sell'} ${p.v} at ${px(p.s,p.o)}`,m=meter(p.o,p.sl0||p.sl,p.tp,p.c,p.d);return R({c:'pos',k:'p:'+p.k,a:` data-p="${esc(p.k)}"`,tag:tagOf(p.d),t:esc(p.s),sub:s,ph:`${s} \u00B7 ${accOf(p)}`,c3:m||`<span class="m">${accOf(p)}</span>`,at:accOf(p),res:money(p.p,1),rc:cls(p.p),note:posR(p)!=null?rr(posR(p)):''})};
const bits=m=>[0,1,2,3,4,5].filter(i=>m>>i&1).length,pct=s=>Math.round(bits(s.mask)/6*100);
const snr=s=>/Support|Resistance|KEY|MAJOR|MINOR/i.test(s.zone);
const RULES=s=>[snr(s)?`Fresh ${s.zone.toLowerCase()} (first visit)`:`Fresh ${s.zone.toLowerCase()} zone`,'Rejection candle closed',`Bigger trend is ${s.dir>0?'up':'down'}`,'Strong trend (ADX)',`SL ${s.dir>0?'below':'above'} the ${snr(s)?'level':'zone'}`,s.hw?'Room for 1:2':'RR 1:2'];
// high win rate setting of the PC window: the signal comes with a far stop and a near target (s.hw)
const hwNote=s=>{const g=Math.abs(s.target-s.entry),n=g?Math.abs(s.entry-s.stop)/g:0;return n?`<b class="amber">High win rate setting.</b> Far stop, near target: one loss is as big as ${+n.toFixed(1)} wins. `:''};
const rules=s=>isRy(s)?rySteps(s.zone,s.dir):s.mask<0?`<p class="dim" style="margin-top:8px">Royce setup: ${esc(s.zone)}</p>`:`<div class="rules"><div class="ring"><svg viewBox="0 0 78 78"><circle cx="39" cy="39" r="32"/><circle class="v" data-p="${pct(s)}" cx="39" cy="39" r="32"/></svg><b>${bits(s.mask)}/6</b></div><ul>${RULES(s).map((q,i)=>`<li class="${s.mask>>i&1?'':'no'}">${esc(q)}</li>`).join('')}</ul></div>`;
/* trend lights: which way five timeframes point (up = last closed candle above its 50 average). Information only */
const TLT=['M5','M15','M30','H1','H4'],TLA={u:['up','Up','M12 19V6M6 12l6-6 6 6'],d:['down','Down','M12 5v13M6 12l6 6 6-6']};
function tlIn(o){          // o: {sym, dir, tl: the lights when the signal came, open}
  const L=o.open?D.tl?.[o.sym]:o.tl?[o.tl]:null;if(!L||!/^[ud-]{5}$/.test(L[0]))return'';
  const c=[...L[0]],n=c.filter(x=>x===(o.dir>0?'u':'d')).length,k=c.filter(x=>x!=='-').length,old=o.open&&Date.now()/1000-L[1]>900;
  return`<h3><span>${!o.open?'Trend when the signal came':old?'Trend at the last candle':'Trend now'}</span><small>${old?when(L[1])+' \u00B7 ':''}${n} of ${k} point ${o.dir>0?'up':'down'}</small></h3><div class="trlr">${c.map((x,i)=>{const a=TLA[x];return`<div><small>${TLT[i]}</small><b>${a?`<svg class="${a[0]}" viewBox="0 0 24 24" aria-hidden="true"><path d="${a[2]}"/></svg>${a[1]}`:'\u2013'}</b></div>`}).join('')}</div><p>Up means above the 50 average. For information only: in a past test it did not reliably pick better trades.</p>`;
}
const tlBox=o=>`<div class="trl" id="trl">${tlIn(o)}</div>`;
const tlDraw=o=>{const e=$('#trl');if(e){const h=tlIn(o);if(e._h!==h){e._h=h;e.innerHTML=h}}};
const sigNow=s=>{const q=D.q?.[s.sym];return q==null?null:(q-s.entry)*s.dir/Math.abs(s.entry-s.stop)};
const sigWhat=s=>isRy(s)?RYN[s.zone]:s.mask<0?'Royce':snr(s)?'SNR: '+s.zone:s.zone+' zone';
const srcOf=x=>x.src==='Royce'?'<i class="src ry">Royce</i>':`<i class="src sd">${esc(x.src||'SD Radar')}</i>`;      // Royce gold, SD Radar teal
let mineK='',mineM={};
function mine(){        // signal id -> your open trade on it: same market and side, opened after the signal came (not more than 12 hours later)
  const k=openKeyList();if(k===mineK)return mineM;mineK=k;mineM={};
  for(const p of W.pos){let b=null;for(const s of D.sigs)if(s.r==null&&s.sym===p.s&&s.dir===p.d&&s.t0<=p.t0+180&&p.t0-s.t0<43200&&(!b||s.t0>b.t0))b=s;if(b)mineM[b.id]=p.k}
  return mineM;
}
function sigRow(s){
  const open=s.r==null,my=open&&mine()[s.id],v=open?sigNow(s):s.r,w=`${esc(sigWhat(s))} \u00B7 ${esc(s.tf)}`;
  return R({k:'s:'+s.id,a:` data-s="${esc(s.id)}"`,c:(open?'hot':'')+(s.src==='Royce'?' ry':'')+(my?' mine':''),tag:tagOf(s.dir,esc(s.name)),t:esc(s.sym),sub:w,ph:`${srcOf(s)} \u00B7 ${w} \u00B7 ${when(s.t0)}`,c3:open&&D.q?.[s.sym]!=null?meter(s.entry,s.stop,s.target,D.q[s.sym],s.dir):`<span class="m">${srcOf(s)}</span>`,at:when(s.t0),res:v==null?'Open':rr(v),rc:v==null?'amber':cls(v),note:open?(my?'you are in':'open now'):isRy(s)?(s.r===1||s.hw&&s.r>0?'target hit':s.r===-1?'stop hit':'closed by time'):s.old?'example':''});
}
const readyRow=r=>{const ry=isRy(r),src=ry?'Royce':esc(r.src||'SD Radar'),w=`${r.dir>0?'Buy':'Sell'} soon? \u00B7 ${esc(ry?RYN[r.name]:r.name)} \u00B7 ${esc(r.tf)}`;
  return R({c:'hot'+(ry?' ry':''),k:'r:'+r.id,a:` data-r="${esc(r.id)}"`,tag:'<span class="tag rdy">Ready</span>',t:esc(r.sym),sub:w,ph:`${srcOf(r)} \u00B7 ${w}`,c3:`<span class="m">${srcOf(r)}</span>`,at:ry?'at '+px(r.sym,r.entry):px(r.sym,r.lo)+' \u2013 '+px(r.sym,r.hi),res:'<span class="cd">\u2013</span>',rc:'amber',note:ry?'left':'to close'})};
const rings=el=>el.querySelectorAll('.ring .v').forEach(c=>{c.style.transition='none';c.style.strokeDashoffset=201;c.getBoundingClientRect();c.style.transition='';c.style.strokeDashoffset=201*(1-c.dataset.p/100)});
const sigT=(s,w)=>({s:s.sym,d:s.dir,o:s.entry,sl:s.stop,tp:s.target,zlo:s.zlo,zhi:s.zhi,t0:s.t0,t1:s.t1,r:s.r,c:s.r==null?null:s.r<0?(s.r===-1?s.stop:s.entry+s.r*Math.abs(s.entry-s.stop)*s.dir):s.entry+s.r*Math.abs(s.entry-s.stop)*s.dir,...(w||{}),sig:s});
async function drawSignals(){}        // the lists have no charts any more: a chart is drawn when a row is opened
let shownSigs='',F=0,shownTrades='';
function headNumbers(){
  const S=W.stats,d=new Date();d.setHours(0,0,0,0);const today=W.trades.filter(t=>t.t1>=d/1000).reduce((a,t)=>a+t.p,0);
  put($('#hs'),`<div><dt>Today</dt><dd class="${today?cls(today):''}">${money(today,1)}</dd></div><div><dt>Win rate</dt><dd>${S.win_rate??0}%</dd></div><div><dt>Profit factor</dt><dd>${S.profit_factor??'\u2013'}</dd></div><div><dt>Trades</dt><dd>${S.count}</dd></div><div><dt>All time</dt><dd class="${cls(S.total||0)}">${money(S.total||0,1)}</dd></div>`);
}
function statsPage(){
  const S=W.stats,days=W.days.slice(-30),mx=Math.max(1,...days.map(d=>Math.abs(d.pnl))),best=Math.max(0,...days.map(d=>d.pnl)),worst=Math.min(0,...days.map(d=>d.pnl));
  put($('#ss'),`<div><dt>Average win</dt><dd class="win">${money(S.wins?S.gross_win/S.wins:0,1)}</dd></div><div><dt>Average loss</dt><dd class="loss">${money(S.losses?S.gross_loss/S.losses:0)}</dd></div><div><dt>Wins / losses</dt><dd>${S.wins} / ${S.losses}</dd></div><div><dt>Biggest drop</dt><dd class="loss">${money(S.max_dd_usd||0)}</dd></div>`);
  put($('#cal'),days.length?`<div class="days" role="img" aria-label="Result of the last ${days.length} trading days. Best ${money(best,1)}, worst ${money(worst)}.">${days.map(d=>`<i class="${d.pnl>=0?'up':'down'}" style="--a:${(.3+Math.abs(d.pnl)/mx*.7).toFixed(2)}" title="${dayName(d.day)}: ${money(d.pnl,1)}"></i>`).join('')}</div><div class="daysx"><span>${dayName(days[0].day)}</span><span>Best ${money(best,1)} \u00B7 worst ${money(worst)}</span><span>${dayName(days.at(-1).day)}</span></div>`:'<p class="fine">No trading days yet.</p>');
  put($('#mk'),barList([...W.symbols].sort((a,b)=>b.pnl-a.pnl),true));put($('#se'),barList(W.sessions));
}
function render(old,first){
  const before=W;view();switches();
  const S=W.stats,fresh=!old;
  $('#app').classList.add('ready');status();
  $('#balName').textContent=W.pos.length?'Equity':'Balance';
  if(first)count($('#bal'),shownBal(),v=>money(v),700);else if(old&&before&&(before.pos.length?before.acc.equity:before.acc.balance)!==shownBal())count($('#bal'),shownBal(),v=>money(v),700,before.acc.equity);else if(!$('#bal')._run)$('#bal').textContent=money(shownBal());
  headNumbers();openBox();
  if(fresh||before?.trades[0]?.k!==W.trades[0]?.k||before?.trades.length!==W.trades.length){
    curve();
    $('#last').innerHTML=W.trades.slice(0,5).map(t=>row(t)).join('')||emptyBox('No closed trades yet','Each closed trade gets a replay you can watch.');
    $('#allT').textContent=W.trades.length?`All ${S.count} trades`:'';$('#allT').hidden=!W.trades.length;
    shownTrades='';statsPage();
  }
  tradeList();
  alertCards();
  const key=JSON.stringify([D.sigs,D.ver?.bsig,sf(),mine()]);
  if(key!==shownSigs){
    shownSigs=key;
    document.querySelectorAll('#sf button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.f===sf()));
    const own=D.sigs.filter(s=>!s.old&&s.r!=null&&sfOk(s)),sum=own.reduce((a,s)=>a+s.r,0);
    $('#sigSum').innerHTML=own.length?`${own.filter(s=>s.r>0).length} won, ${own.filter(s=>s.r<=0).length} lost, <b class="num ${cls(sum)}">${rr(sum)}</b>`:'';
    $('#sigs').innerHTML=D.sigs.filter(sfOk).slice(0,100).map(sigRow).join('')||emptyBox('No signals yet','New BUY and SELL signals appear here at once. Losses are shown the same way as wins.');
  }
  if(old){       // something new came in while the app is open
    const a=D.sigs.find(s=>!s.old&&!old.sigs.some(o=>o.id===s.id)),had=new Set(allTrades(old).map(o=>o.k)),t=!!old.ct===!!D.ct&&allTrades(D).find(t=>!had.has(t.k));
    const n=(D.alerts||[]).find(x=>x.type==='break'&&!(old.alerts||[]).some(o=>o.id===x.id));
    if(a)toast(`${arrow(a.dir)}<span class="m"><b>${esc(a.name)} ${esc(a.sym)} \u00B7 ${esc(a.tf)}</b><br><small>${isRy(a)?'Royce: '+esc(RYN[a.zone]):'New signal'}. Tap to open.</small></span>`,()=>openKey('s:'+a.id,true));
    else if(t)toast(`${arrow(t.d)}<span class="m"><b>${esc(t.s)} closed ${money(t.p,1)}</b><br><small>Tap to watch the replay.</small></span>`,()=>openKey('t:'+t.k,true));
    else if(n&&old.alerts)toast(`<span class="dir b">\u26A1</span><span class="m"><b>${esc(n.sym)} \u00B7 ${esc(n.tf)}</b><br><small>${esc(n.text)}</small></span>`,()=>openKey('a:'+n.id,true));
  }
  noteCard();readyCards();liveSheet();coachDraw();marketsPage();pageTick?.();counts();if(fresh||!old?.bt!==!D.bt)btPage();mark();queueAuto();
}
// "get ready": the chart shows at once on the home page, with the level and the stop. The candles come live from the PC.
const RL={};
const readyView=r=>{const ry=isRy(r),v=(t,x)=>`<span>${t}<b>${x}</b></span>`;return`<button class="rdv" data-key="r:${esc(r.id)}" data-rv="${esc(r.id)}" aria-label="Chart of ${esc(r.sym)}"><span class="sk rdw"></span><canvas class="cv" hidden></canvas><span class="rdk">${ry?v(r.dir>0?'Buy only at':'Sell only at',px(r.sym,r.entry))+v('Stop',px(r.sym,r.stop))+v('Target',px(r.sym,r.target)):v('Level',px(r.sym,r.lo)+' \u2013 '+px(r.sym,r.hi))+v('Stop near',px(r.sym,r.stop))}</span></button>`};
function readyAsk(L){
  for(const k in RL)if(k.startsWith('rc:')&&!L.some(r=>'rc:'+r.id===k))delete RL[k];
  if(document.hidden||$('#app').dataset.page!=='home')return;
  for(const r of L){const k='rc:'+r.id,e=RL[k]||(RL[k]={b:null,at:0,ask:0,first:Date.now()});
    if(Date.now()-e.at>30000&&Date.now()-e.ask>6000){e.ask=Date.now();tell({type:'look',k,sym:r.sym,tf:r.tf}).catch(()=>{})}}
}
function readyDraw(L){
  if($('#app').dataset.page!=='home')return;
  for(const r of L){
    const e=RL['rc:'+r.id],el=$(`#readyBox [data-rv="${CSS.escape(r.id)}"]`);if(!e||!el)continue;const cv=$('canvas',el),w=$('.rdw',el);
    if(!e.b){if(w&&Date.now()-e.first>15000)w.remove();continue}
    const q=D.q?.[r.sym]??e.b.at(-1)[3],sg=q+'|'+e.at+'|'+el.clientWidth;if(el._sg===sg||!el.clientWidth)continue;el._sg=sg;
    w?.remove();cv.hidden=false;const b=withPrice(e.b,q),i=b.length-1;
    chart(cv,isRy(r)?{s:r.sym,d:r.dir,o:r.entry,sl:r.stop,tp:r.target,c:null,b,i,j:null}:{al:{zone:[r.lo,r.hi],side:r.dir,lines:[]},s:r.sym,o:q,b,i,j:null},1e9,170);epMark(el,cv);
  }
}
// the pulsing light on the entry point of a home page chart
function epMark(el,cv){let m=$('.epg',el);const p=cv._ep;if(!p){m?.remove();return}if(!m){m=document.createElement('i');m.className='epg';el.append(m)}m.style.left=cv.offsetLeft+p[0]+'px';m.style.top=cv.offsetTop+p[1]+'px';m.style.color=p[2]}
// a running signal keeps its card: the chart from the signal candle until now, with entry, stop and target
const SB={v:0,d:null,at:0,busy:false};
const sigView=s=>{const v=(t,x)=>`<span>${t}<b>${x}</b></span>`;return`<button class="rdv" data-key="s:${esc(s.id)}" data-sv="${esc(s.id)}" aria-label="Chart of ${esc(s.sym)}"><span class="sk rdw"></span><canvas class="cv" hidden></canvas><span class="rdk">${v('Entry',px(s.sym,s.entry))+v('Stop',px(s.sym,s.stop))+v('Target',px(s.sym,s.target))}</span></button>`};
function sigCards(){
  if(!D||document.hidden||$('#app').dataset.page!=='home')return;
  const L=D.sigs.filter(s=>s.r==null).slice(0,6),ver=D.ver?.bsig;if(!L.length)return;
  if(ver&&SB.v!==ver&&!SB.busy&&Date.now()-SB.at>5000){SB.busy=true;SB.at=Date.now();barsFile('bsig').then(d=>{SB.d=d;SB.v=ver}).catch(()=>{}).finally(()=>{SB.busy=false;sigCards()})}
  for(const s of L){
    const el=$(`#sigOpen [data-sv="${CSS.escape(s.id)}"]`);if(!el)continue;const cv=$('canvas',el),w=$('.rdw',el),x=SB.d?.[s.id];
    if(!x?.b){if(w&&Date.now()-(el._t||(el._t=Date.now()))>15000)w.remove();continue}
    const q=D.q?.[s.sym],sg=q+'|'+SB.v+'|'+el.clientWidth;if(el._sg===sg||!el.clientWidth)continue;el._sg=sg;
    w?.remove();cv.hidden=false;chart(cv,{...sigT(s,x),b:withPrice(x.b,q),c:null,j:null},1e9,170);epMark(el,cv);
  }
}
// an open trade: its chart shows at once on the home page, from the candle before the entry until now
const posView=p=>{const v=(t,x)=>`<span>${t}<b>${x}</b></span>`;return`<button class="rdv" data-key="p:${esc(p.k)}" data-pv="${esc(p.k)}" aria-label="Chart of ${esc(p.s)}"><span class="sk rdw"></span><canvas class="cv" hidden></canvas><span class="rdk">${v('Entry',px(p.s,p.o))+v('Stop now',p.sl?px(p.s,p.sl):'none')+v('Target now',p.tp?px(p.s,p.tp):'none')}</span></button>`};
function posCards(){
  if(!D)return;const L=W.pos.slice(0,6);
  for(const k in RL)if(k.startsWith('p:')&&!L.some(p=>'p:'+p.k===k))delete RL[k];
  if(document.hidden||$('#app').dataset.page!=='home')return;
  for(const p of L){
    const k='p:'+p.k,e=RL[k]||(RL[k]={b:null,at:0,ask:0,first:Date.now()});
    if(Date.now()-e.at>30000&&Date.now()-e.ask>6000){e.ask=Date.now();tell({type:'look',k,sym:'',tf:''}).catch(()=>{})}
    const el=$(`#openBox [data-pv="${CSS.escape(p.k)}"]`);if(!el)continue;const cv=$('canvas',el),w=$('.rdw',el);
    if(!e.b){if(w&&Date.now()-e.first>15000)w.remove();continue}
    const sg=p.c+'|'+e.at+'|'+el.clientWidth;if(el._sg===sg||!el.clientWidth)continue;el._sg=sg;
    w?.remove();cv.hidden=false;chart(cv,{s:p.s,d:p.d,o:p.o,sl:p.sl,tp:p.tp,c:null,b:withPrice(e.b,p.c),i:e.i,j:null},1e9,170);epMark(el,cv);
  }
}
// "get ready" rows with a countdown to the candle close
let readyKey='';
function readyCards(){
  const now=Date.now()/1000,L=(D?.ready||[]).filter(r=>r.end>now),key=L.map(r=>r.id).join();
  if(key!==readyKey){readyKey=key;$('#readyBox').innerHTML=L.map((r,i)=>i<6?`<div class="rdc">${readyRow(r)}${readyView(r)}</div>`:readyRow(r)).join('');counts();mark()}
  ryWaiting(L);readyAsk(L.slice(0,6));readyDraw(L.slice(0,6));
  for(const r of L){
    const el=$(`#readyBox [data-r="${CSS.escape(r.id)}"]`);if(!el)continue;let c=r.close;if(isRy(r))c=r.end;while(c<now&&r.ps>0)c+=r.ps;const s=Math.max(0,Math.round(c-now));
    $('.cd',el).textContent=s>=3600?Math.floor(s/3600)+'h '+two(Math.floor(s%3600/60)):Math.floor(s/60)+':'+two(s%60);
  }
}
setInterval(()=>{if(D&&!document.hidden){readyCards();posCards();sigCards()}},1000);
function line(w,h,pad){
  const c=[0,...W.curve],hi=Math.max(...c),lo=Math.min(...c),Y=v=>pad+(hi-v)/((hi-lo)||1)*(h-2*pad),n=Math.max(1,c.length-1),z=Y(0).toFixed(1);
  return`viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Growth of the account"><line x1="0" x2="${w}" y1="${z}" y2="${z}" vector-effect="non-scaling-stroke"/><path d="M${c.map((v,i)=>(i/n*w).toFixed(1)+' '+Y(v).toFixed(1)).join('L')}" vector-effect="non-scaling-stroke"/></svg>`;
}
function curve(){
  put($('#growth'),W.curve.length?'<svg class="spk" '+line(200,34,4):'');
  put($('#growth2'),W.curve.length?'<svg class="curve" '+line(600,110,6):'<p class="fine">After your first closed trades the growth line shows here.</p>');
}
const barList=(A,mk)=>{const m=Math.max(1,...A.map(a=>Math.abs(a.pnl))),el=mk?'button':'div';return A.map(a=>`<${el} class="br"${mk?` data-mk="${esc(a.name)}"`:''} title="${a.w} of ${a.n} won"><span class="n">${esc(a.name)}</span><span class="w">${a.w} of ${a.n} won</span><span class="t"><i class="${a.pnl>=0?'up':'down'}" style="--w:${Math.max(1.5,Math.abs(a.pnl)/m*100).toFixed(1)}%"></i></span><b class="${cls(a.pnl)}">${money(a.pnl,1)}</b></${el}>`).join('')||'<p class="fine">Nothing yet.</p>'};
let maxRows=200;
const dayKey=t=>{const d=new Date(t*1000);return d.getFullYear()+'-'+two(d.getMonth()+1)+'-'+two(d.getDate())};
function tradeList(){
  const A=W.trades,L=A.filter(t=>F===0||(F===1?t.p>0:t.p<0)),key=maxRows+srcNow()+F+'|'+A.length+'|'+A[0]?.k;if(key===shownTrades)return;shownTrades=key;
  [A.length,A.filter(t=>t.p>0).length,A.filter(t=>t.p<0).length].forEach((n,i)=>$('i',$('#seg').children[i]).textContent=n);
  const sums={};for(const t of L){const s=sums[dayKey(t.t1)]??={n:0,p:0};s.n++;s.p+=t.p}
  let h='',day='';
  for(const t of L.slice(0,maxRows)){const k=dayKey(t.t1);if(k!==day){day=k;const s=sums[k];h+=`<div class="dh"><b>${dayName(k)}</b><span>${s.n} trade${s.n>1?'s':''}</span><b class="num ${cls(s.p)}">${money(s.p,1)}</b></div>`}h+=row(t)}
  $('#list').innerHTML=(h+(L.length>maxRows?`<button class="btn g" id="more">Show ${Math.min(200,L.length-maxRows)} more of ${L.length}</button>`:''))||emptyBox('Nothing here yet','Closed trades from MT5 and cTrader are listed here by day.');
  if($('#more'))$('#more').onclick=()=>{maxRows+=200;tradeList();mark()};
}

/* ---------- replay sheet ---------- */
let shown=null;       // the signal or trade on the open page
let paneKey='',paneAuto=false,opening=0,keyNo=0;      // what the detail pane shows, and whether the app chose it by itself (wide screen)
function sheet(html){shown=null;pageTick=null;look=null;paneKey='';paneAuto=false;const s=$('#sheet');s.innerHTML=html;s.classList.add('on');$('#app').classList.add('pane');s.scrollTop=0;if(typeof TR!=='undefined'&&!$('#tr',s))TR.open=false;$('.x',s).onclick=closeSheet;mark();return s}
function closeSheet(quiet){cancelAnimationFrame(raf);shown=null;pageTick=null;look=null;paneKey='';paneAuto=false;if(typeof TR!=='undefined')TR.open=false;$('#sheet').classList.remove('on');$('#app').classList.remove('pane');mark();setTimeout(newer,600);if(quiet!==true)queueAuto()}
const TABS={s:'signals',r:'signals',l:'signals',a:'signals',m:'signals',t:'trades',p:'home',b:'bt'};
async function openKey(k,tap){       // true = the page is open. tap: it comes from a notification
  const me=++keyNo,auto=paneAuto&&k===paneKey;opening++;
  try{const ok=await openKey0(k,tap);if(ok&&me===keyNo&&k&&k[1]===':'&&$('#sheet').classList.contains('on')){paneKey=k;paneAuto=auto;mark()}if(ok)clearTimeout(autoT);return ok}finally{opening--}       // a page you opened yourself is not replaced by the first row
}
async function openKey0(k,tap){
  if(!D||!k)return false;
  if(tap&&k[1]===':'){go(TABS[k[0]]||'home');if(k[0]==='a')kinds(1);else if(k[0]==='l')kinds(2);else if(k[0]==='m')kinds(3);else if(k[0]!=='t'&&k[0]!=='p')kinds(0)}
  if(k==='home'){closeSheet();go('home');return true}
  if(k==='ry'){closeSheet();go('signals');kinds(0);return true}
  if(k==='alerts'){closeSheet();go('signals');kinds(1);return true}
  if(k==='next'){closeSheet();go('signals');kinds(2);return true}
  const id=k.slice(2);
  if(k[0]==='b')return btTrade(+id);
  if(k[0]==='p')return openPos(id);
  if(k[0]==='l')return openLevel(id);
  if(k[0]==='m'){if(!MKT)await marketsLoad();return openMarket(id)}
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
  ${s?`<p class="dim" style="margin-top:14px;font-size:13px">${s.hw?hwNote(s):''}Tap a price to copy it.</p>`:''}<div class="kv"${s?' data-copy style="margin-top:6px"':''}><div><small>Entry</small><b>${px(T.s,T.o)}</b></div><div><small>${s?'Stop':'Exit'}</small><b>${px(T.s,s?T.sl:T.c)}</b></div><div><small>${s?'Target':'Size'}</small><b>${s?px(T.s,T.tp):T.v+' lot'}</b></div><div><small>${open?'Status':'Closed'}</small><b>${open?'Open now':when(T.t1)}</b></div></div>
  ${s?tlBox({...s,open})+sopSig(s):''}${open?'<button class="btn" id="enter">Check this trade</button>':''}${T.b?`<button class="btn${open?' g':''}" id="again">Play again</button>`:''}${T.m&&T.src==='ct'?'<p class="note">Candles from MT5. Your cTrader prices can be a little different.</p>':''}${s?'<p class="note">Result is on chart prices, spread not included. Trading is risky.</p>':''}`);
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
const O=['home','signals','trades','stats','bt'],TTL={home:'Inbox',signals:'Signals',trades:'Trades',stats:'Stats',bt:'Backtest'};
function go(id){
  if(!O.includes(id))return;
  O.forEach(o=>$('#'+o).classList.toggle('on',o===id));
  document.querySelectorAll('[data-g]').forEach(b=>b.setAttribute('aria-current',b.dataset.g===id?'page':'false'));
  $('#app').dataset.page=id;$('#ttl').textContent=TTL[id];
  $('#'+id).scrollTop=0;if(id==='signals'&&D){nextPage();marketsPage()}if(id!=='bt')btStop();else if(D)btPage();
  queueAuto(true);
}
function kinds(i){[...$('#kinds').children].forEach((b,j)=>b.setAttribute('aria-selected',i===j));$('#alerts').hidden=i!==1;$('#entries').hidden=i!==0;$('#next').hidden=i!==2;$('#markets').hidden=i!==3;if(D&&i===2)nextPage();if(D&&i===3)marketsPage();mark();queueAuto(true)}
[...$('#kinds').children].forEach((b,i)=>b.onclick=()=>kinds(i));
[...$('#seg').children].forEach((b,i,A)=>b.onclick=()=>{F=i;A.forEach(q=>q.setAttribute('aria-selected',q===b));if(D){tradeList();mark();queueAuto(true)}});
document.addEventListener('click',e=>{const b=e.target.closest('[data-copy]>div:nth-child(-n+3)');if(!b)return;const v=$('b',b).textContent;navigator.clipboard.writeText(v).then(()=>toast(`<span class="m"><b>Copied ${esc(v)}</b></span>`,null,1500)).catch(()=>{})});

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
  box.innerHTML='<div class="ask"><p><b>Notifications are off.</b> Turn them on to hear a signal or a trade at once.</p><button class="btn" id="on">Turn on notifications</button></div>';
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
const busy=()=>($('#sheet').classList.contains('on')&&!(wide()&&paneAuto))||$('#gate').classList.contains('on')||!!$('#res.on')||(typeof TR!=='undefined'&&(TR.open||TR.busy))||/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||'');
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
    tlDraw({...x,open:true});const v=sigNow(x),pn=$('#pn');if(o.done&&pn&&v!=null){pn._run=(pn._run||0)+1;pn.className='big '+cls(v);pn.textContent=rr(v)}
  }
  if(!o.b&&Date.now()-o.at>(o.m?20000:0)&&(o.k[0]==='t'?x.m:D.ver?.bsig!==o.ver)){const first=o.k[0]==='s'&&!('ver'in o);o.ver=D.ver?.bsig;if(!first){shown=null;openKey(o.k)}}
}
async function start(c){
  await useCode(c);
  const last=store.get('last');
  if(last&&!D)try{D=await unseal(last);render(null,true);$('#splash').classList.add('off');tapped(new URLSearchParams(location.search).get('open'))}catch{}
  const ok=await load(!D);
  if(!ok&&!$('#gate').classList.contains('on'))askCode('No data yet. Check the internet, then try again.');
  $('#splash').classList.add('off');
  if(!ok)return;
  store.set('code',c);Live.open();
  if(begun)return;begun=true;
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
