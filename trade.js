/* SD Radar: enter a trade from the app. Only the owner's slide sends an order, signed with a key that never leaves this phone. */
'use strict';
const TR={key:null,open:false,acc:'mt5',sym:'',d:1,sl:0,tp:0,b:[],grab:null,busy:null,lot:0};
const TH=230;          // height of the chart
const ACC={mt5:'MT5',ct:'cTrader'};
/* ---------- the key of this phone ---------- */
const keyDb=()=>new Promise((ok,no)=>{const r=indexedDB.open('sd-key',1);r.onupgradeneeded=()=>r.result.createObjectStore('k');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
async function keyStore(v){const db=await keyDb();return new Promise((ok,no)=>{const s=db.transaction('k',v?'readwrite':'readonly').objectStore('k'),r=v?s.put(v,'key'):s.get('key');r.onsuccess=()=>ok(v||r.result);r.onerror=()=>no(r.error)})}
const hexOf=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(b=>b.toString(16).padStart(2,'0')).join('');
async function phoneKey(make){
  if(TR.key)return TR.key;
  let k=await keyStore();
  if(!k&&make){
    const p=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']),j=await crypto.subtle.exportKey('jwk',p.publicKey);
    k=await keyStore({priv:p.privateKey,x:j.x,y:j.y});
  }
  if(k){k.id=(await hexOf(k.x+'.'+k.y)).slice(0,12);k.num=String(Number(BigInt('0x'+(await hexOf('num|'+k.x+'.'+k.y)).slice(0,12))%1000000n)).padStart(6,'0')}
  return TR.key=k||null;
}
const allowed=()=>!!TR.key&&(D.trade?.phones||[]).includes(TR.key.id);
const spec=()=>D.spec?.[TR.acc]?.[TR.sym],liveNow=()=>Date.now()-Live.heard<6000;
const price=()=>{const s=spec();return s?(TR.d>0?s.ask:s.bid):null},fx=v=>v.toFixed(spec()?.dg??D.dg?.[TR.sym]??2);
/* ---------- the screen ---------- */
async function enterTrade(o={}){
  if(!D.trade){toast('<span class="m"><b>Not ready yet</b><br><small>Your PC has to be on.</small></span>');return}
  await phoneKey(false).catch(()=>{});
  const A=['mt5','ct'].filter(a=>a==='mt5'||D.ct);
  if(!A.includes(TR.acc)||!D.trade.on[TR.acc])TR.acc=A.find(a=>D.trade.on[a])||'mt5';
  const L=D.trade.syms[TR.acc]||[];
  Object.assign(TR,{open:true,sym:o.sym||L.find(s=>s==='XAUUSD')||L[0]||'XAUUSD',d:o.dir||1,sl:o.sl||0,tp:o.tp||0,b:[],n:null,bAt:0,t0:Date.now(),lots:0,go:false,grab:null,busy:null,from:o.from||''});
  cancelAnimationFrame(raf);sheet('<div id="tr"><button class="x"></button></div>');
  drawTrade();ask();
}
function ask(){if(!TR.open)return;Live.send({type:'wake',w:[TR.sym]}).catch(()=>{});if(!TR.b.length||Date.now()-TR.bAt>60000)Live.send({type:'chart',sym:TR.sym}).catch(()=>{})}
setInterval(()=>{if(TR.open&&!$('#sheet').classList.contains('on')){TR.open=false;return}if(TR.open&&!document.hidden)ask()},12000);
const accTag=a=>a==='ct'&&D.ct?.live?' \u00B7 real money':'';
function drawTrade(){
  const box=$('#tr');if(!box)return;
  const head=`<div class="top"><button class="x" id="tx" aria-label="Close">\u2715</button><b>Trade check</b><span style="width:44px"></span></div>`;
  if(!allowed()){
    const k=TR.key;
    box.innerHTML=head+`<h1>Allow this phone</h1><p class="dim">Before this phone can place a trade, you approve it once on your PC. Nobody else can trade with your link or code.</p>${k?`<div class="num">${k.num.slice(0,3)} ${k.num.slice(3)}</div><ol class="steps"><li>On your PC, open <b>SD Radar Trading</b> on the desktop.</li><li>Check that it shows <b>the same number</b>.</li><li>Press <b>Approve</b>. This page then changes by itself.</li></ol><button class="btn g" id="pair">Ask my PC again</button>`:'<button class="btn" id="pair">Allow this phone to trade</button>'}`;
    $('#pair').onclick=async e=>{e.target.disabled=true;try{const q=await phoneKey(true);await tell({type:'pair',x:q.x,y:q.y,name:iOS?'iPhone':/Android/.test(navigator.userAgent)?'Android phone':'Computer'});drawTrade()}catch(x){toast(`<span class="m"><b>Could not reach your PC</b><br><small>${esc(x.message)}</small></span>`);e.target.disabled=false}};
  }else{
    const A=['mt5','ct'].filter(a=>a==='mt5'||D.ct),L=D.trade.syms[TR.acc]||[],S=TR.from&&D.sigs.find(s=>s.id===TR.from);
    box.innerHTML=head+(S?`<p style="margin:12px 0 12px"><span class="tag ${TR.d>0?'b':'s'}">${TR.d>0?'BUY':'SELL'}</span><b style="font-size:19px">${esc(TR.sym)}</b> <span class="dim">\u00B7 ${esc(S.tf)} \u00B7 ${esc(isRy(S)?'Royce, '+RYN[S.zone]:S.zone)}</span></p>`:'')
    +(A.length>1||!S?`<div class="chips" id="ta">${A.map(a=>`<button data-a="${a}" class="${a===TR.acc?'on':''}">${ACC[a]} \u00B7 ${money(a==='ct'?D.ct.acc.balance:D.acc.balance)}${accTag(a)}</button>`).join('')}</div>`:'')
    +(S?'':`<div class="chips" id="ts">${L.map(s=>`<button data-y="${esc(s)}" class="${s===TR.sym?'on':''}">${esc(s)}</button>`).join('')}</div>
    <div class="two" id="td"><button class="b${TR.d>0?' on':''}" data-d="1">BUY</button><button class="s${TR.d<0?' on':''}" data-d="-1">SELL</button></div>`)
    +`<div class="verdict n" id="tv"><span><b>Checking\u2026</b><small>Waiting for the live price.</small></span></div>
    <canvas id="tc"></canvas><p class="lg" style="margin:8px 4px 0"><span id="th">Drag the TP and SL lines.</span><span id="wv"></span></p>
    <div class="ctl"><div><button id="sm" aria-label="Stop closer">\u2212</button><span><small>Stop</small><b id="sv">\u2013</b></span><button id="sp" aria-label="Stop further away">+</button></div>
    <div><button id="lm" aria-label="Smaller lot">\u2212</button><span><small>Lot</small><b id="lv">\u2013</b></span><button id="lp" aria-label="Bigger lot">+</button></div></div>
    <div class="ck" id="ck"></div><div class="warn" id="tw" hidden></div>
    <div class="slide" id="sl" hidden><span></span><input type="range" min="0" max="100" value="0" aria-label="Slide to place the trade"></div>
    <div class="pair" id="pb"><button class="btn g" id="skip">Skip it</button><button class="btn" id="go2"></button></div>
    <p class="note" id="tn"></p>`;
    box.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>{TR.acc=b.dataset.a;TR.lots=0;TR.go=false;if(!(D.trade.syms[TR.acc]||[]).includes(TR.sym)&&!TR.from)fresh((D.trade.syms[TR.acc]||[])[0]);drawTrade();ask()});
    box.querySelectorAll('[data-y]').forEach(b=>b.onclick=()=>{fresh(b.dataset.y);drawTrade();ask()});
    box.querySelectorAll('[data-d]').forEach(b=>b.onclick=()=>{TR.d=+b.dataset.d;TR.sl=TR.tp=0;TR.go=false;drawTrade()});
    // any change closes the slide again: first look at the new check, then enter
    const stop=k=>{const p=price();if(p==null||!TR.sl||TR.fix)return;const n=TR.n?.M15||Math.abs(p-TR.sl),e=10**Math.floor(Math.log10(n/10)),q=n/10/e,st=e*(q<1.5?1:q<3.5?2:q<7.5?5:10),d=(p-TR.sl)*TR.d;TR.sl=p-TR.d*Math.max(st,(Math.round(d/st)+k)*st);TR.go=false;tradeNumbers()};
    $('#sm').onclick=()=>stop(-1);$('#sp').onclick=()=>stop(1);
    const lots=k=>{const s=spec();if(!s||!TR.lots)return;TR.lots=+Math.max(s.min,TR.lots+k*s.step).toFixed(4);TR.go=false;tradeNumbers()};
    $('#lm').onclick=()=>lots(-1);$('#lp').onclick=()=>lots(1);
    $('#skip').onclick=()=>skipIt(TR.from);$('#go2').onclick=()=>{TR.go=true;tradeNumbers()};
    const cv=$('#tc'),at=e=>e.clientY-cv.getBoundingClientRect().top;
    cv.onpointerdown=e=>{if(!TR.y||TR.fix)return;const q=at(e),k=['sl','tp'].map(k=>[Math.abs(TR.y(TR[k])-q),k]).sort((a,b)=>a[0]-b[0])[0];if(k[0]<40){TR.grab=k[1];TR.go=false;cv.setPointerCapture(e.pointerId)}};
    cv.onpointermove=e=>{if(!TR.grab)return;TR[TR.grab]=TR.v(Math.max(6,Math.min(TH-6,at(e))));tradeNumbers()};
    cv.onpointerup=cv.onpointercancel=()=>{TR.grab=null;tradeNumbers()};
    const r=$('#sl input');let armed=false;      // a tap at the end must not count: only a drag that starts at the left
    r.onpointerdown=e=>{armed=e.clientX-r.getBoundingClientRect().left<80;if(!armed)e.preventDefault()};
    r.oninput=()=>{if(!armed){r.value=0;return}if(+r.value>=96){armed=false;r.value=0;r.blur();placeOrder()}};r.onchange=()=>{armed=false;r.value=0};
    tradeNumbers();
  }
  $('#tx').onclick=()=>{TR.open=false;closeSheet()};
}
function fresh(s){Object.assign(TR,{sym:s,b:[],n:null,bAt:0,t0:Date.now(),sl:0,tp:0,lots:0,go:false,from:''})}
function tradeChart(p){
  const cv=$('#tc'),w=cv.clientWidth,h=TH,r=Math.min(3,devicePixelRatio||1);if(!w)return;
  if(cv.width!==Math.round(w*r)){cv.width=Math.round(w*r);cv.height=h*r}
  const g=cv.getContext('2d');g.setTransform(r,0,0,r,0,0);g.clearRect(0,0,w,h);const B=TR.b;
  if(!TR.grab){let hi=Math.max(p,TR.sl,TR.tp),lo=Math.min(p,TR.sl,TR.tp);for(const b of B){hi=Math.max(hi,b[1]);lo=Math.min(lo,b[2])}const m=(hi-lo)*.09||1;TR.hi=hi+m;TR.lo=lo-m}
  const y=TR.y=v=>(TR.hi-v)/(TR.hi-TR.lo)*h;TR.v=q=>TR.hi-q/h*(TR.hi-TR.lo);const R=106,bw=(w-R-26)/Math.max(48,B.length),x0=B.length?B.length*bw+7:5;
  g.fillStyle='#3fcf8e1f';g.fillRect(x0,Math.min(y(p),y(TR.tp)),w-R-x0,Math.abs(y(p)-y(TR.tp)));g.fillStyle='#f2646f29';g.fillRect(x0,Math.min(y(p),y(TR.sl)),w-R-x0,Math.abs(y(p)-y(TR.sl)));
  B.forEach((b,i)=>{const c=(i+.5)*bw+5,q=Math.max(2,bw*.64);g.fillStyle=b[3]>=b[0]?'#3fcf8e':'#f2646f';g.fillRect(c-.6,y(b[1]),1.2,Math.max(1,y(b[2])-y(b[1])));g.fillRect(c-q/2,y(Math.max(b[0],b[3])),q,Math.max(1.4,Math.abs(y(b[0])-y(b[3]))))});
  const T=[[TR.tp,'TP','#3fcf8e','#17362a','tp'],[p,'Now','#fff','#24272c'],[TR.sl,'SL','#f2646f','#3a1c20','sl']].map(t=>({t,q:y(t[0]),l:y(t[0])})).sort((a,b)=>a.q-b.q);
  for(let i=1;i<3;i++)if(T[i].l-T[i-1].l<30)T[i].l=T[i-1].l+30;
  for(const {t:[v,n,c,bg,k],q,l} of T){g.strokeStyle=c;g.setLineDash([5,4]);g.lineWidth=k&&TR.grab===k?2.6:1.4;g.beginPath();g.moveTo(5,q);g.lineTo(w-R,q);g.stroke();g.setLineDash([]);const m=Math.max(15,Math.min(h-15,l));g.fillStyle=bg;g.beginPath();g.roundRect(w-R,m-12,R-6,24,4);g.fill();g.fillStyle=c;g.font='500 11px ui-monospace,"SF Mono","Cascadia Mono",Consolas,monospace';g.textAlign='center';g.textBaseline='middle';g.fillText(n+' '+fx(v),w-R+(R-6)/2,m)}
  g.textBaseline='alphabetic';
}
function tradeNumbers(){
  if(!$('#sl'))return;const s=spec(),p=price(),S=$('#sl'),W=$('#tw'),G=$('#go2'),warn=t=>{W.hidden=!t;W.textContent=t||''},buy=TR.d>0;
  // the slide appears only after "Enter". Without a lock text the order may go.
  const show=(lock,n)=>{if(lock)TR.lot=0;S.classList.toggle('off',!!lock);S.classList.toggle('s',!buy);S.hidden=!TR.go;G.hidden=TR.go;$('#pb').classList.toggle('one',!!TR.go);
    G.disabled=!!lock;G.className='btn'+(n?' a':'');G.textContent=lock||(n?'Enter anyway':'Enter trade');S.firstChild.textContent=lock||`Slide to ${buy?'BUY':'SELL'} ${+TR.lot.toFixed(3)} lot`};
  const empty=(b,t)=>{const v=$('#tv');v.className='verdict n';put(v,`<span><b>${b}</b><small>${t}</small></span>`);put($('#ck'),'')};
  const bal=TR.acc==='ct'?D.ct.acc.balance:D.acc.balance,max=D.trade.max_loss[TR.acc];
  // high win rate setting (switched only in the PC window). Currency pairs: the PC uses a fixed money stop and a part of it as target, whatever the lines say.
  const H=D.trade.hw,fd=H&&s&&s.fx?H.fx*100*s.ts/s.tv:0;TR.fix=fd>0;
  $('#tn').textContent=`${D.trade.left[TR.acc]} trades left today on ${ACC[TR.acc]}. ${H?`High win rate is ON: the stop and the target stay as you see them here, the robot does not move them.${fd?` Currency pairs: ${money(H.fx)} stop and ${money(H.fx/H.k)} target for each 0.01 lot.`:''}`:'After the trade opens, your robot moves the stop and target as usual.'} Trading is risky.`;
  $('#th').textContent=fd?'Stop and target are fixed for currency pairs.':'Drag the TP and SL lines.';$('#sm').disabled=$('#sp').disabled=fd>0;
  if(!s||p==null){$('#lv').textContent=$('#sv').textContent='\u2013';$('#wv').textContent='';warn('');empty('Checking\u2026','Waiting for the live price.');show((D.trade.syms[TR.acc]||[]).length?(D.trade.syms[TR.acc].includes(TR.sym)?'Waiting for the live price\u2026':`${TR.sym} is not on ${ACC[TR.acc]}`):`${ACC[TR.acc]} robot needs its new version first`);return}
  if(!TR.b.length&&Date.now()-TR.t0<6000){show('Loading the candles\u2026');return}
  if(fd){TR.sl=p-TR.d*fd;TR.tp=p+TR.d*fd/H.k}
  else if(!TR.sl||!TR.tp){const a=TR.b.length?TR.b.slice(-14).reduce((x,b)=>x+b[1]-b[2],0)/Math.min(14,TR.b.length):p*.0015;TR.sl=p-TR.d*a*1.5;TR.tp=p+TR.d*a*(H?1.5/H.k:3)}
  if(!TR.lots){const u=usual(TR.acc==='ct'?D.ct.trades:D.trades)||s.min;TR.lots=+Math.max(s.min,Math.floor(u/s.step+1e-6)*s.step).toFixed(4)}      // start with your usual lot
  tradeChart(p);
  const dist=(p-TR.sl)*TR.d,gain=(TR.tp-p)*TR.d,ok=dist>0&&gain>0,per=dist/s.ts*s.tv,lot=TR.lots,lose=lot*per;
  $('#lv').textContent=+lot.toFixed(3);$('#sv').textContent=dist>0?far(TR.sym,dist):'\u2013';$('#wv').textContent=ok?`Target +${money(gain/s.ts*s.tv*lot)} \u00B7 ${gain>=dist?'1 : '+(gain/dist).toFixed(1):(dist/gain).toFixed(1)+' : 1'}`:'';
  if(!ok){warn(`For a ${buy?'BUY':'SELL'}, the stop must be ${buy?'below':'above'} the price now and the target ${buy?'above':'below'} it.${TR.from?' The price may have left this signal already.':''}`);empty('Too late or wrong side','Check the stop and the target.');show('Check the stop and target');return}
  const n=drawCheck(checks({s:TR.sym,dist,lot,acc:TR.acc,from:TR.from,lose,bal}),lose);
  if(lose>max){warn(`${lot>s.min+1e-9?'This':`The smallest size, ${s.min} lot,`} could lose about ${money(lose)} with this stop. That is ${(lose/bal*100).toFixed(lose/bal<.1?1:0)}% of this account and above your limit of ${money(max)}. ${lot>s.min+1e-9?'Choose a smaller lot or skip':'Skip'} this trade.`);show('Too much risk',n);return}
  warn(H&&dist>gain*H.k*1.5?`The stop is now ${(dist/gain).toFixed(0)} times the target: the price already ran part of the way. ${fd?'':'Move the lines or skip. '}One loss would be as big as ${(dist/gain).toFixed(0)} wins.`:'');
  if(!D.trade.on[TR.acc]){show(`OFF for ${ACC[TR.acc]}`,n);warn(`Trading from the phone is off for ${ACC[TR.acc]}. You can switch it on in the PC window.`);return}
  if(!D.trade.left[TR.acc]){show('No trades left today',n);return}
  if(!liveNow()){show('Waiting for your PC\u2026',n);return}
  if(TR.busy){show('Sending\u2026',n);return}
  TR.lot=lot;TR.p=p;show('',n);
}
/* ---------- send one order ---------- */
async function placeOrder(){
  if(TR.busy||!TR.lot||!TR.go||!allowed()||!liveNow())return;
  const s=spec(),id=[...crypto.getRandomValues(new Uint8Array(12))].map(b=>b.toString(16).padStart(2,'0')).join('');
  const o={id,acc:TR.acc,sym:TR.sym,dir:TR.d,lot:TR.lot,sl:+TR.sl.toFixed(s.dg),tp:+TR.tp.toFixed(s.dg),price:TR.p,ts:Math.floor(Date.now()/1000+(TR.off||0))};
  TR.busy=id;TR.go=false;result('wait',`${o.dir>0?'BUY':'SELL'} ${o.lot} ${o.sym}`,'Sending to your PC\u2026');
  try{
    const body=JSON.stringify(o),sig=new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},TR.key.priv,new TextEncoder().encode(body)));
    let b='';for(const x of sig)b+=String.fromCharCode(x);
    await Live.send({type:'order',from:TR.from,kid:TR.key.id,body,sig:btoa(b).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')});
  }catch(e){TR.busy=null;result('no','Not sent',e.message);return}
  setTimeout(()=>{if(TR.busy===id){TR.busy=null;result('ask','No answer yet',`The trade may be open. Check ${ACC[o.acc]} before you try again.`)}},36000);
}
function result(k,title,text){
  let e=$('#res');if(!e){e=document.createElement('div');e.id='res';e.setAttribute('role','status');$('#app').append(e)}
  e.innerHTML=`<svg viewBox="0 0 112 112"><circle cx="56" cy="56" r="48" transform="rotate(-90 56 56)"/><path d="${k==='ok'?'M34 58l15 15 30-33':k==='no'?'M39 39l34 34M73 39l-34 34':'M56 32v28M56 76v1'}"/></svg><h1>${esc(title)}</h1><p class="dim">${esc(text)}</p>${k==='wait'?'':`<button class="btn">${k==='ok'?'Done':'Close'}</button>`}`;
  e.className='';e.getBoundingClientRect();e.className='on '+k;const b=$('.btn',e);if(b)b.onclick=()=>{e.className='';if(k==='ok'){TR.open=false;closeSheet();go('home')}else tradeNumbers()};
}
function tradeMessage(m){       // called for every live message
  if(m.at)TR.off=m.at-Date.now()/1000;
  if(m.chart&&m.chart.sym===TR.sym){TR.b=m.chart.b;TR.n=m.chart.n||null;TR.bAt=Date.now();if(TR.open&&!TR.grab)tradeNumbers()}
  if(m.ans&&m.ans.id===TR.busy){const a=m.ans;TR.busy=null;
    if(a.ok)result('ok',`${a.dir>0?'BUY':'SELL'} ${a.lot} ${a.sym}`,`Placed on ${ACC[a.acc]} at ${fx(a.price)}`);else result(a.ok===null?'ask':'no',a.ok===null?'No answer':'Not placed',a.text)}
  if(m.live&&TR.open){if(!!$('#sl')!==allowed())drawTrade();else if(!TR.grab)tradeNumbers()}
}
