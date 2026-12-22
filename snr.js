/* SNR touches and breaks in the app: same cards as the signals, with the level on the chart. They have no entry. */
'use strict';
// what the message of the indicator says: kind, side (1 = green, -1 = red), level or zone, targets
function alertInfo(a){
  const t=a.text,n=s=>(s.match(/\d+(?:\.\d+)?/g)||[]).map(Number),up=/break UP|above|top line/.test(t),z=t.match(/^(SUPPLY|DEMAND)\b.*?(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)/),r={lines:[],tag:'',side:up?1:-1,what:t,res:a.type==='touch'?'TOUCH':up?'BREAK \u25B2':'BREAK \u25BC',sub:a.type==='touch'?'price is there':up?'broke up':'broke down'};
  if(z){
    r.zone=[+z[2],+z[3]].sort((x,y)=>x-y);r.tag=z[1];const s=z[1]==='SUPPLY';
    if(a.type==='touch'){r.side=s?-1:1;r.what=(s?'Supply':'Demand')+' zone touched'}
    else{r.side=s?1:-1;r.what=(s?'Supply':'Demand')+' zone broken';r.res='BREAK '+(s?'\u25B2':'\u25BC');r.sub=s?'price went above it':'price went below it'}
  }else if(/SUPPORT|RESIST/.test(t)&&a.type==='touch'){
    const s=/SUPPORT/.test(t),q=t.replace(/\s*\d+(?:\.\d+)?\s*$/,'');r.level=n(t).pop();r.side=s?1:-1;r.tag=s?'SUPPORT':'RESISTANCE';
    const w=q.replace(/RESIST$/,'resistance').replace(/SUPPORT$/,'support').replace(/^KEY/,'Key').replace(/^MAJOR/,'Major').replace(/^MINOR/,'Minor');r.what=w+' touched';
  }else if(/RETEST/.test(t)){r.tag='RETEST';r.res='RETEST';r.sub='back at the line';r.what=t.split(' RETEST')[0]+': price came back to the broken line'}
  else if(/^T1 /.test(t)){r.level=n(t.slice(3))[0];r.tag='TARGET 1';r.what='Target 1 of the channel is broken'}
  else{const q=t.split(' (')[0],T1=t.match(/ T1 (\d+(?:\.\d+)?)/),T2=t.match(/ T2 (\d+(?:\.\d+)?)/);r.tag=/FLAG/i.test(q)?'FLAG':'CHANNEL';r.what=q+' broke '+(up?'up':'down');if(T1)r.lines.push([+T1[1],'T1']);if(T2)r.lines.push([+T2[1],'T2'])}
  return r;
}
const alT=(a,w)=>({al:alertInfo(a),s:a.sym,o:a.price,...w,j:null});
function snrChart(cv,T,upto,h){
  const w=cv.clientWidth,r=Math.min(3,devicePixelRatio||1);if(!w)return T.o;
  cv.style.height=h+'px';cv.width=Math.round(w*r);cv.height=Math.round(h*r);
  const g=cv.getContext('2d'),B=T.b,I=T.al;g.setTransform(r,0,0,r,0,0);
  let hi=T.o,lo=T.o;for(const b of B){hi=Math.max(hi,b[1]);lo=Math.min(lo,b[2])}
  for(const v of[...(I.zone||[]),I.level])if(v){hi=Math.max(hi,v);lo=Math.min(lo,v)}
  const room=(hi-lo)*.8,L=I.lines.filter(l=>l[0]<hi+room&&l[0]>lo-room);for(const l of L){hi=Math.max(hi,l[0]);lo=Math.min(lo,l[0])}
  const y=v=>12+(hi-v)/((hi-lo)||1)*(h-24),R=70,bw=(w-R)/Math.max(B.length,T.i+13),x=i=>(i+.5)*bw,c=I.side>0?'#35e0a1':'#ff5c6c',shown=Math.min(B.length-1,Math.floor(upto));
  if(I.zone){g.fillStyle=I.side>0?'#35e0a126':'#ff5c6c26';const a=y(I.zone[1]),b=y(I.zone[0]);g.fillRect(0,a,w-R,Math.max(3,b-a))}
  for(let i=0;i<=shown;i++){const b=B[i],q=Math.max(1.5,Math.min(14,bw*.62));g.fillStyle=b[3]>=b[0]?'#26a69a':'#ef5350';g.globalAlpha=i<T.i?.55:1;
    g.fillRect(x(i)-.6,y(b[1]),1.2,Math.max(1,y(b[2])-y(b[1])));g.fillRect(x(i)-q/2,y(Math.max(b[0],b[3])),q,Math.max(1.4,Math.abs(y(b[0])-y(b[3]))))}
  g.globalAlpha=1;
  const P=[];if(I.zone)P.push([I.zone[1],c],[I.zone[0],c]);if(I.level)P.push([I.level,c]);for(const l of L)P.push([l[0],'#f5b942',l[1]]);
  if(!I.zone&&!I.level)P.push([T.o,'#eaf3f4']);
  const Q=P.map(p=>({v:p[0],c:p[1],n:p[2],y:y(p[0]),t:y(p[0])})).sort((a,b)=>a.y-b.y);for(let i=1;i<Q.length;i++)if(Q[i].t-Q[i-1].t<15)Q[i].t=Q[i-1].t+15;
  for(const l of Q){g.strokeStyle=l.c;g.lineWidth=I.level===l.v?1.8:1.1;g.setLineDash(I.level===l.v?[]:[4,4]);g.beginPath();g.moveTo(0,l.y);g.lineTo(w-R,l.y);g.stroke();g.setLineDash([]);
    g.fillStyle=l.c;g.font=`700 ${l.n?11:12}px -apple-system,"Segoe UI",sans-serif`;g.textAlign='left';g.fillText((l.n?l.n+' ':'')+px(T.s,l.v),w-R+7,Math.max(12,Math.min(h-4,l.t+4)))}
  if(shown>=T.i){g.fillStyle='#f5b942';g.strokeStyle='#081014';g.lineWidth=2;g.beginPath();g.arc(x(T.i),y(T.o),5.5,0,7);g.fill();g.stroke()}
  return B[Math.max(0,shown)][3];
}
const alNow=a=>D.q?.[a.sym]!=null?px(a.sym,D.q[a.sym]):'\u2013';
const alLevel=(a,I)=>I.zone?['Zone',px(a.sym,I.zone[0])+'\u2013'+px(a.sym,I.zone[1])]:I.level?['Level',px(a.sym,I.level)]:I.lines[0]?['Target 1',px(a.sym,I.lines[0][0])]:['Broken line',I.side>0?'Top':'Bottom'];
const alTiles=(a,I)=>{const l=alLevel(a,I);return`<div class="tl${I.zone?' z':''}"><div><small>${l[0]}</small><b>${esc(l[1])}</b></div><div><small>Price then</small><b>${px(a.sym,a.price)}</b></div><div><small>Price now</small><b data-q="${esc(a.sym)}">${alNow(a)}</b></div></div>`};
const alHead=(a,I)=>`<div class="sh2"><div><b>${esc(a.sym)}</b><div style="margin-top:6px"><span class="tag ${I.side>0?'b':'s'}">${I.tag}</span><span class="dim">${esc(a.tf)} \u00B7 ${when(a.t0)}</span></div><div class="what">${esc(I.what)}</div></div><div class="res ${a.type==='touch'||I.tag==='RETEST'?'open':I.side>0?'win':'loss'}">${I.res}<small>${I.sub}</small></div></div>`;
const alCard=(a,i)=>{const I=alertInfo(a);return`<button class="sig al in" style="--n:${Math.min(i,6)*2}" data-a="${esc(a.id)}">${alHead(a,I)}<canvas class="cv" data-ac="${esc(a.id)}"></canvas>${alTiles(a,I)}<p class="no">Not an entry signal</p></button>`};
const af=()=>store.get('af','');
let alKey=null,AW={};
function alertCards(){
  const k=JSON.stringify([af(),(D.alerts||[]).map(a=>a.id),D.ver?.balr]);if(k===alKey)return;alKey=k;
  document.querySelectorAll('#af button').forEach(b=>b.classList.toggle('on',b.dataset.f===af()));
  const L=(D.alerts||[]).filter(a=>!af()||a.type===af()).slice(0,40);
  $('#alist').innerHTML=L.map(alCard).join('')+(L.length?'<p class="note">These only say where price is. They are not entry signals.</p>':'<p class="note">Nothing yet. Support and resistance touches and breaks appear here at once.</p>');
  if($('#signals').classList.contains('on')&&!$('#alerts').hidden)drawAlerts();
}
async function drawAlerts(){
  try{AW=await barsFile('balr')}catch{}
  document.querySelectorAll('#alist canvas').forEach(c=>{const a=D.alerts.find(a=>a.id===c.dataset.ac),w=AW[c.dataset.ac];if(a&&w){c.style.display='';snrChart(c,alT(a,w),1e9,180)}else c.style.display='none'});
}
const alertPrices=()=>document.querySelectorAll('[data-q]').forEach(b=>{const s=b.dataset.q;if(D.q?.[s]!=null)b.textContent=px(s,D.q[s])});
async function openAlert(id){
  const a=(D.alerts||[]).find(a=>a.id===id);if(!a){closeSheet();go('signals');kinds(1);return}
  try{AW=await barsFile('balr')}catch{}
  const I=alertInfo(a),w=AW[id],T=w&&alT(a,w);
  const sh=sheet(`<div class="top"><button class="x" aria-label="Close">\u2715</button><span class="dim">${a.type==='touch'?'SNR touch':'Break'} \u00B7 ${esc(a.tf)}</span><span style="width:44px"></span></div><div class="al" style="margin-top:14px">${alHead(a,I)}</div>${T?'<canvas class="cv" id="rc"></canvas>':'<p class="note">No candles for this one, so there is no replay.</p>'}${alTiles(a,I)}${I.lines[1]?`<p class="dim" style="margin-top:10px">Target 2: ${px(a.sym,I.lines[1][0])}</p>`:''}${sopAlert(a,I)}<button class="btn" id="alT">Enter a trade</button>${T?'<button class="btn g" id="again">Play again</button>':''}<p class="note">This only says where price is. It is not an entry signal: you choose the side, stop and target yourself.</p>`);
  $('#alT').onclick=()=>enterTrade({sym:a.sym});
  if(T){const play=()=>$('#rc')&&replay($('#rc'),T,270,()=>{},()=>{});requestAnimationFrame(()=>$('#rc')&&snrChart($('#rc'),T,T.i,270));setTimeout(play,calm?0:420);$('#again').onclick=play}
}
$('#af').onclick=e=>{const b=e.target.closest('button');if(b){store.set('af',b.dataset.f);alertCards()}};
document.addEventListener('click',e=>{const b=e.target.closest('[data-a].al');if(b)openKey('a:'+b.dataset.a)});
