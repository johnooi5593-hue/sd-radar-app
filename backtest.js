/* Backtest: replay old candles one by one and practise trades on them.
   Nothing on this page can reach MT5 or cTrader. It has no way to send an order: it only counts on old candles.
   Sessions are saved on this device. The candles come encrypted from your PC, one file per month. */
'use strict';
const BTF={M5:300,M15:900,H1:3600,H4:14400,D1:86400},BTMAX={M5:45,M15:180,H1:730,H4:1460,D1:3650},BTSP=[1,2,5,10,30];
const BTWHY={tp:'Target',sl:'Stop',ts:'Moved stop',hand:'By hand',end:'Session end'};
const BTR={sig:'SD Radar signals',rej:'Zone rejections',touch:'Zone touch',royce:'Royce setups'};
const BTRT={sig:'The BUY and SELL signals of your SD Radar: zone rejection, candle pattern and wick. Entry and stop as on the signal.',rej:'Every clean rejection of a zone, without the trend filters. Good for comparing.',touch:'A limit order at the edge of a zone when price comes back to it. Good for comparing.',royce:'The Royce setups on gold M5. Stop and target are 5 points from the entry, 1:1.'};
const BTG={RJ:'Zone rejection',CZ:'Candle pattern at a zone',CL:'Candle pattern at a level',CW:'Candle pattern at a wick',WK:'Wick signal',SD:'S&D A-B-C',IB:'Inside bar',TL:'Trendline break',DT:'Double top',DB:'Double bottom',RBR:'Rally, base, rally',DBR:'Drop, base, rally',RBD:'Rally, base, drop',DBD:'Drop, base, drop',BASE:'Base only'};
const BTK=['d','o','c','sl','tp','v','t0','t1','p','r','why','g','note','lm'];
function btUnpack(s){if(s&&s.T&&Array.isArray(s.T[0]))s.T=s.T.map(a=>{const t={k:'a'};BTK.forEach((k,i)=>{if(a[i]!=null&&a[i]!==0||i<10)t[k]=a[i]});return t});return s}
const btPack=({i,...s})=>s.auto?{...s,T:s.T.map(t=>BTK.map(k=>t[k]??0))}:s;      // an auto session has many trades: they are saved short
const BT={L:store.get('bt',[]).map(btUnpack),S:null,B:null,E:{},H:{},tab:0,run:0,tm:0,jn:100,sp:store.get('btsp',1),zoom:store.get('btz',64),pan:0,D:null,ema:store.get('btema',[50]),g:null,err:'',shell:'',W:{},ack:0,load:null};
const BTI={play:'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5l12 7-12 7z" fill="currentColor"/></svg>',pause:'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14" stroke-width="3"/></svg>',next:'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5l9 7-9 7zM18 5v14"/></svg>'};

/* ---------- small helpers ---------- */
let btSaveT=0;
const btSaveNow=()=>{clearTimeout(btSaveT);btSaveT=0;try{localStorage.setItem('bt',JSON.stringify(BT.L.map(btPack)));BT.full=0}catch{if(!BT.full){BT.full=1;toast('<span class="m"><b>This device is full</b><br><small>The last session could not be saved. Delete old sessions on the Sessions tab.</small></span>',null,7000)}}};
const btSave=()=>{if(!btSaveT)btSaveT=setTimeout(btSaveNow,900)};
const btRd=(S,v)=>+Number(v).toFixed(S.dg),btPx=(S,v)=>Number(v).toFixed(S.dg);
const btIdx=t=>{const B=BT.B;let a=0,b=B.length-1;while(a<b){const m=(a+b+1)>>1;if(B[m][0]<=t)a=m;else b=m-1}return a};
const btFloat=(S,p,c)=>((c-p.o)*p.d-p.sp)*p.v*S.pv;
const btEquity=S=>S.bal+(BT.B?S.P.filter(p=>p.on).reduce((a,p)=>a+btFloat(S,p,BT.B[S.i][4]),0):0);
const btRisk=S=>S.rm==='%'?Math.max(0,S.bal)*S.rv/100:S.rv;
const btLot=v=>(+v.toFixed(2))+' lot';
const btDate=t=>{const d=new Date(t*1000);return d.getUTCDate()+' '+MON[d.getUTCMonth()]+' '+d.getUTCFullYear()};
const btIso=t=>{const d=new Date(t*1000);return d.getUTCFullYear()+'-'+two(d.getUTCMonth()+1)+'-'+two(d.getUTCDate())};
const DOW=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
function btStats(S){
  const T=S.T,W=T.filter(t=>t.p>0),L=T.filter(t=>t.p<0),sum=A=>A.reduce((a,t)=>a+t.p,0),gw=sum(W),gl=-sum(L);
  let b=S.bal0,pk=b,dd=0;const c=[b];for(const t of T){b+=t.p;c.push(b);pk=Math.max(pk,b);dd=Math.max(dd,pk-b)}
  return{n:T.length,w:W.length,l:L.length,net:b-S.bal0,wr:T.length?Math.round(W.length/T.length*100):0,pf:gl?gw/gl:null,aw:W.length?gw/W.length:0,al:L.length?gl/L.length:0,best:Math.max(0,...T.map(t=>t.p)),worst:Math.min(0,...T.map(t=>t.p)),dd,c,r:T.reduce((a,t)=>a+t.r,0)};
}

/* ---------- candles: one encrypted file per month. Your PC makes a month the first time it is needed; after that it stays on this device ---------- */
const btMonths=(a,b)=>{const L=[],d=new Date(a*1000);d.setUTCDate(1);d.setUTCHours(0,0,0,0);while(d/1000<b){L.push(d.getUTCFullYear()+two(d.getUTCMonth()+1));d.setUTCMonth(d.getUTCMonth()+1)}return L};
const btName=(s,tf,m)=>'h'+s.replace(/[^A-Za-z0-9]/g,'_')+'_'+tf+'_'+m+'.txt';
const btWait=ms=>new Promise(r=>setTimeout(r,ms));
async function btRead(name,c){        // -> {B,full,day,kept} from this device or from the web. null when the web does not have this month yet
  const today=btIso(Date.now()/1000),u='/hist/'+name+'?';
  for(const v of['1',today]){const hit=c&&await c.match(u+v);if(hit)try{return{...(await unseal(await hit.text())),kept:1}}catch{c.delete(u+v)}}
  let text;try{text=await raw(name,'r='+Date.now().toString(36))}catch(e){if(/ 404$/.test(e.message))return null;throw e}
  const d=await unseal(text);
  if(c&&(d.full||d.day===today)){try{for(const k of await c.keys())if(k.url.includes(u))c.delete(k);c.put(u+(d.full?'1':today),new Response(text)).catch(()=>{})}catch{}}
  return d;
}
function btGot(m){        // your PC answers: these months are on the web now
  BT.ack=Date.now();
  for(const n of m.ok||[])BT.W[n]?.(1);
  for(const n of m.no||[])BT.W[n]?.(0);
}
const btLoad=(n,of,pc)=>{BT.load={n,of,pc};const el=$('#bload');if(el)el.textContent=btLoadText()};
const btLoadText=()=>{const l=BT.load;return!l?'':l.pc===2?'Your PC is working out your signals. This takes a few seconds.':l.pc?`Your PC is getting the candles (${l.n} of ${l.of} months). The first time can take a minute.`:`Opening the candles (${l.n} of ${l.of} months)`};
async function btBars(S){        // the candles of the session, and some before it so the chart is not empty at the start
  const ps=BTF[S.tf],have=D.bt?.[S.s]?.[S.tf];if(!have)throw new Error('no candles');
  const M=btMonths(S.a-Math.max(5*86400,300*ps*1.5),S.b).filter(m=>m>=have[0]&&m<=have[1]),today=btIso(Date.now()/1000),out={},miss=[];
  let c=null;try{c=await caches.open('sd-hist')}catch{}
  const fresh=d=>d&&(d.full||d.day===today||d.kept),got=()=>M.length-miss.length-M.filter(m=>!out[m]&&!miss.includes(m)).length;
  btLoad(0,M.length,0);
  for(const m of M){
    const k=S.s+S.tf+m;
    if(BT.H[k])out[m]=BT.H[k];
    else{const d=await btRead(btName(S.s,S.tf,m),c);if(fresh(d))out[m]=BT.H[k]=d.B;else{miss.push(m);if(d)out[m]=d.B}}      // an older copy is used only when your PC does not answer
    btLoad(got(),M.length,0);
  }
  if(miss.length){
    btLoad(got(),M.length,1);BT.ack=0;
    const names=miss.map(m=>btName(S.s,S.tf,m)),res={},all=Promise.all(names.map(n=>new Promise(r=>{BT.W[n]=v=>{res[n]=v;r()}})));
    const ask=()=>tell({type:'hist',s:S.s,tf:S.tf,m:miss}).catch(()=>{});
    ask();setTimeout(ask,4000);const again=setInterval(ask,10000);
    const lost=(async()=>{await btWait(28000);if(BT.ack)await btWait(160000)})();      // no answer at all: your PC is off
    let left=miss.length;
    const each=names.map(async(n,i)=>{
      await Promise.race([new Promise(r=>{const w=BT.W[n];BT.W[n]=v=>{w(v);r()}}),lost]);
      if(res[n]===1)for(let k=0;k<5;k++){const d=await btRead(n,c).catch(()=>null);if(fresh(d)||d&&k===4){out[miss[i]]=d.B;if(fresh(d))BT.H[S.s+S.tf+miss[i]]=d.B;break}await btWait(2500)}
      else if(res[n]===0)out[miss[i]]=out[miss[i]]||[];
      left--;btLoad(M.length-left,M.length,1);
    });
    await Promise.all(each);clearInterval(again);all.catch(()=>{});
    for(const n of names)delete BT.W[n];
    if(miss.some(m=>!out[m]))throw new Error(BT.ack?'slow':'pc');
  }
  let B=[];for(const m of M)B=B.concat(out[m]);
  return B.filter(b=>b[0]<S.b);
}
function btEma(n){
  if(BT.E[n])return BT.E[n];const B=BT.B,k=2/(n+1),E=new Float64Array(B.length);let e=B[0][4];
  for(let i=0;i<B.length;i++){e=i<n?(e*i+B[i][4])/(i+1):B[i][4]*k+e*(1-k);E[i]=e}
  return BT.E[n]=E;
}
function btAtr(i){const B=BT.B;let s=0,n=0;for(let k=Math.max(1,i-13);k<=i;k++){s+=Math.max(B[k][2]-B[k][3],Math.abs(B[k][2]-B[k-1][4]),Math.abs(B[k][3]-B[k-1][4]));n++}return n?s/n:0}

/* ---------- the engine: what one new candle does ---------- */
function btClose(S,p,c,t,why){
  const pnl=btFloat(S,p,c);S.bal+=pnl;S.P.splice(S.P.indexOf(p),1);
  const x={d:p.d,o:p.o,c,sl:p.sl0,tp:p.tp,v:p.v,t0:p.t0,t1:t,p:pnl,r:p.risk?pnl/p.risk:0,why:why==='sl'&&p.sl!==p.sl0?'ts':why,k:p.k};if(p.g)x.g=p.g;if(p.lm)x.lm=1;S.T.push(x);return x;
}
/* Rules, the same every time: a stop is checked before a target. When one candle touches both, it counts as the stop.
   A limit order does not reach its target in the candle that filled it. A candle that opens past the stop closes at its open. */
function btCandle(S,b){
  let news=null;
  for(const p of[...S.P]){
    let fresh=false;
    if(!p.on){
      if(!(p.up?b[2]>=p.o:b[3]<=p.o))continue;
      p.on=true;p.t0=b[0];p.sp=b[5]||0;fresh=true;news={fill:p};
    }
    const sl=p.d>0?b[3]<=p.sl:b[2]>=p.sl,tp=!fresh&&p.tp&&(p.d>0?b[2]>=p.tp:b[3]<=p.tp);
    if(sl){const gap=!fresh&&(p.d>0?b[1]<p.sl:b[1]>p.sl);news={shut:btClose(S,p,gap?b[1]:p.sl,b[0],'sl')}}
    else if(tp){const gap=p.d>0?b[1]>p.tp:b[1]<p.tp;news={shut:btClose(S,p,gap?b[1]:p.tp,b[0],'tp')}}
  }
  return news;
}
function btStep(n=1){
  const S=BT.S,B=BT.B;if(!S||!B||S.done)return false;let news=null;
  for(let k=0;k<n&&!news;k++){
    if(S.i>=B.length-1){btEnd();return false}
    S.i++;const b=B[S.i];S.t=b[0];
    if(BT.D&&BT.D.k==='m'){const m=b[4]-BT.D.o;BT.D.o=b[4];BT.D.sl=btRd(S,BT.D.sl+m);if(!BT.D.rr)BT.D.tp=btRd(S,BT.D.tp+m);btFix()}
    news=btCandle(S,b);
  }
  BT.pan=0;btSave();btTick();
  if(news?.shut){const t=news.shut;toast(`${arrow(t.d)}<span class="m"><b>${BTWHY[t.why]}: ${money(t.p,1)}</b><br><small>${S.s} ${t.d>0?'buy':'sell'} closed at ${btPx(S,t.c)} \u00B7 ${rr(t.r)}</small></span>`,null,3500)}
  else if(news?.fill)toast(`${arrow(news.fill.d)}<span class="m"><b>Order filled at ${btPx(S,news.fill.o)}</b><br><small>The practice trade is open now.</small></span>`,null,3000);
  if(S.bal<=0&&!S.P.length){btEnd('The practice account is empty.')}
  return !news;
}
function btEnd(text){
  const S=BT.S,B=BT.B;if(!S||S.done)return;btStop();
  for(const p of[...S.P])if(p.on)btClose(S,p,B[S.i][4],B[S.i][0],'end');S.P=[];S.done=true;BT.D=null;btSaveNow();
  toast(`<span class="m"><b>Session finished</b><br><small>${text||'You reached the last candle.'} Tap for the overview.</small></span>`,()=>btTab(2));btTick();
}
function btStop(){clearTimeout(BT.tm);BT.run=0}
function btPlay(on=!BT.run){
  btStop();if(!on||!BT.S||BT.S.done||!BT.B){btTick();return}
  BT.run=1;const loop=()=>{if(!BT.run)return;if($('#app').dataset.page!=='bt'||BT.tab!==1||document.hidden||!btStep(1)){btStop();btTick();return}BT.tm=setTimeout(loop,1000/BTSP[BT.sp])};
  BT.tm=setTimeout(loop,160);btTick();
}

/* ---------- auto backtest: your PC works out the entries of your signal rules, this page takes each one as a practice trade ---------- */
async function btSignals(S){
  const n='a'+S.id+'.txt',q={type:'auto',id:S.id,s:S.s,tf:S.tf,a:S.a,b:S.b,rule:S.auto.rule,rr:S.rr};let res,end=0;
  BT.ack=0;btLoad(0,0,2);
  const got=new Promise(r=>{BT.W[n]=v=>{res=v;r()}}),ask=()=>{if(!end)tell(q).catch(()=>{})};
  ask();setTimeout(ask,4000);const again=setInterval(ask,10000);
  await Promise.race([got,(async()=>{await btWait(28000);if(BT.ack)await btWait(90000)})()]);
  end=1;clearInterval(again);delete BT.W[n];
  if(res===0)throw new Error('none');if(res!==1)throw new Error(BT.ack?'slow':'pc');
  for(let k=0;;k++){try{return await unseal(await raw(n,'r='+Date.now().toString(36)))}catch(e){if(k>=5)throw new Error('slow');await btWait(2500)}}
}
function btAutoRun(S,B,O){        // every entry becomes a practice trade. The same rules of the count as in the replay.
  const A=S.auto,E=O.filter(e=>(!A.sets||A.sets.includes(e[6]==='DB'?'DT':e[6]))&&(!A.trend||e[7]));let k=0;
  S.T=[];S.P=[];S.bal=S.bal0;A.v=2;A.n=0;A.miss=0;A.small=0;A.broke=0;A.both=0;
  for(let i=Math.max(0,B.findIndex(b=>b[0]>=S.a));i<B.length;i++){
    const b=B[i];
    for(;k<E.length&&E[k][0]<b[0];k++)A.miss++;
    for(;k<E.length&&E[k][0]===b[0];k++){
      const e=E[k],sp=b[5]||0,per=(Math.abs(e[3]-e[4])+sp)*S.pv;if(A.broke||!(per>0))continue;
      let v=Math.floor(btRisk(S)/per/S.st+1e-9)*S.st;if(v<S.st){v=S.st;A.small++}v=+v.toFixed(4);
      const p={d:e[1],o:e[3],sl:e[4],sl0:e[4],tp:e[5],v,risk:v*per,sp,k:'a',g:e[6],on:e[2]!=='l',t0:b[0]};if(!p.on){p.up=e[1]<0;p.lm=1}
      S.P.push(p);A.n++;
    }
    const n0=S.T.length;btCandle(S,b);S.i=i;S.t=b[0];
    for(let j=n0;j<S.T.length;j++){const t=S.T[j];if(t.why==='sl'&&((t.tp&&(t.d>0?b[2]>=t.tp:b[3]<=t.tp))||(t.t0===b[0]&&Math.abs(t.o-b[1])>1e-9)))A.both++}      // the candle does not show what came first
    for(const p of[...S.P])if(!p.on){S.P.splice(S.P.indexOf(p),1);A.n--}      // a limit order this candle did not fill is gone
    if(S.bal<=0)A.broke=1;
    if(A.broke&&!S.P.length)break;
  }
  if(!A.broke)A.miss+=E.length-k;
  for(const p of[...S.P])btClose(S,p,B[S.i][4],B[S.i][0],'end');
  S.P=[];S.done=true;S.bal=+S.bal.toFixed(2);
  for(const t of S.T){t.p=+t.p.toFixed(2);t.r=+t.r.toFixed(3)}
}
const btR2=v=>(v>=0?'+':'\u2212')+Math.abs(v).toFixed(2)+'R';
function btSetups(S){        // the result of each setup of an auto session
  const G={};for(const t of S.T){const g=G[t.g]||(G[t.g]={g:t.g,n:0,w:0,r:0,p:0});g.n++;if(t.p>0)g.w++;g.r+=t.r;g.p+=t.p}
  return Object.values(G).sort((a,b)=>b.n-a.n);
}

function btRecount(rv){        // the same signals with another risk a trade: only the sizes and the money change
  const S=BT.S,A=S&&S.auto;if(!A||!S.done||(S.rm==='%'&&S.rv===rv))return;
  if(!BT.B){toast('<span class="m"><b>One moment</b><br><small>The candles are still loading.</small></span>',null,2500);return}
  S.rm='%';S.rv=rv;
  if(!BT.O||BT.O.id!==S.id){
    if(A.v!==2||A.broke){S.done=false;btSaveNow();btOpen(S.id);return}      // that run stopped early: the PC gives all signals again
    BT.O={id:S.id,keep:A.miss,E:S.T.map(t=>[t.t0,t.d,t.lm?'l':'m',t.o,t.sl,t.tp,t.g,1]).sort((a,b)=>a[0]-b[0])};
  }
  const N={},key=t=>t.t0+'|'+t.g+'|'+t.d;for(const t of S.T)if(t.note)N[key(t)]=t.note;
  btAutoRun(S,BT.B,BT.O.E);if(BT.O.keep!=null)S.auto.miss=BT.O.keep;
  for(const t of S.T)if(N[key(t)])t.note=N[key(t)];
  btSaveNow();btPage();
}

/* ---------- a practice order ---------- */
function btSize(S,o,sl){const sp=BT.B[S.i][5]||0,per=(Math.abs(o-sl)+sp)*S.pv,v=Math.max(S.st,Math.floor(btRisk(S)/per/S.st+1e-9)*S.st);return{v:+v.toFixed(4),risk:v*per,sp}}
function btFix(){
  const X=BT.D,S=BT.S;if(!X)return;const min=10**-S.dg*3;
  if((X.o-X.sl)*X.d<min)X.sl=btRd(S,X.o-X.d*min);
  if(X.rr)X.tp=btRd(S,X.o+X.d*Math.abs(X.o-X.sl)*X.rr);else if((X.tp-X.o)*X.d<min)X.tp=btRd(S,X.o+X.d*min);
}
function btDraft(d){
  const S=BT.S;if(!S||S.done||!BT.B)return;btStop();BT.pan=0;
  const c=BT.B[S.i][4],k=Math.max(btAtr(S.i)*1.5,10**-S.dg*10);BT.D={d,k:'m',o:c,sl:btRd(S,c-d*k),tp:0,rr:S.rr};btFix();btTick();
}
function btPlace(){
  const S=BT.S,X=BT.D,B=BT.B;if(!X||!S||S.done)return;const z=btSize(S,X.o,X.sl),c=B[S.i][4];
  if(X.k==='l'&&Math.abs(X.o-c)<10**-S.dg*2){toast('<span class="m"><b>Move the entry line first</b><br><small>A limit order needs a price away from the price now.</small></span>',null,3000);return}
  const p={d:X.d,o:X.o,sl:X.sl,sl0:X.sl,tp:X.tp,v:z.v,risk:Math.max(btRisk(S),1e-9),sp:z.sp,k:X.k,on:X.k==='m',t0:B[S.i][0]};if(!p.on)p.up=X.o>c;
  S.P.push(p);BT.D=null;btSaveNow();btTick();
}
function btShut(n,how){
  const S=BT.S,p=S?.P[n];if(!p)return;const b=BT.B[S.i];
  if(how==='be'){if(p.on&&(b[4]-p.o)*p.d>0)p.sl=p.o;else toast('<span class="m"><b>Not yet</b><br><small>The stop can go to the entry when the trade is in profit.</small></span>',null,2600)}
  else if(p.on)btClose(S,p,b[4],b[0],'hand');else S.P.splice(n,1);
  btSaveNow();btTick();
}

/* ---------- the chart ---------- */
function btDraw(){
  const cv=$('#btcv'),S=BT.S,B=BT.B;if(!cv||!S||!B)return;
  const w=cv.clientWidth,h=cv.clientHeight,r=Math.min(3,devicePixelRatio||1);if(!w||!h)return;
  if(cv.width!==Math.round(w*r)||cv.height!==Math.round(h*r)){cv.width=Math.round(w*r);cv.height=Math.round(h*r)}
  const g=cv.getContext('2d');g.setTransform(r,0,0,r,0,0);g.clearRect(0,0,w,h);
  const RM=64,BM=18,e=Math.max(0,S.i-BT.pan),n=Math.max(12,Math.min(BT.zoom,e+1)),a=Math.max(0,e-n+1),gap=BT.pan?1:Math.max(4,Math.round(n*.1)),bw=(w-RM)/(n+gap),x=i=>(i-a+.5)*bw,now=B[S.i][4];
  let hi=-1e9,lo=1e9;for(let i=a;i<=e;i++){hi=Math.max(hi,B[i][2]);lo=Math.min(lo,B[i][3])}
  // every price line: the draft order, open trades and waiting orders
  const L=[],X=BT.D,span=hi-lo||1;
  const add=(v,c,t,set,must)=>{if(!v)return;if(must||(v<hi+span&&v>lo-span)){hi=Math.max(hi,v);lo=Math.min(lo,v)}L.push({v,c,t,set})};
  S.P.forEach(p=>{add(p.o,p.on?'#e9eaec':'#e6b450',p.on?'':'order',p.on?null:v=>{p.o=btRd(S,v);p.up=p.o>now});add(p.sl,'#f2646f','SL',v=>{if((p.on?now:p.o)*p.d-v*p.d>0)p.sl=btRd(S,v)});add(p.tp,'#3fcf8e','TP',v=>{if(v*p.d-(p.on?now:p.o)*p.d>0)p.tp=btRd(S,v)})});
  if(X){add(X.o,'#e9eaec',X.k==='l'?'entry':'',X.k==='l'?v=>{const m=btRd(S,v)-X.o;X.o=btRd(S,v);X.sl=btRd(S,X.sl+m);if(!X.rr)X.tp=btRd(S,X.tp+m);btFix()}:null,1);add(X.sl,'#f2646f','SL',v=>{if((X.o-v)*X.d>0){X.sl=btRd(S,v);btFix()}},1);add(X.tp,'#3fcf8e','TP',v=>{if((v-X.o)*X.d>0){X.tp=btRd(S,v);X.rr=0;btFix()}},1)}
  const pad=(hi-lo)*.07||1;hi+=pad;lo-=pad;
  const H=h-BM-8,y=v=>8+(hi-v)/(hi-lo)*H,val=q=>hi-(q-8)/H*(hi-lo);
  g.font='500 10.5px ui-monospace,"SF Mono","Cascadia Mono",Consolas,monospace';g.textBaseline='middle';
  // price grid
  const raw0=(hi-lo)/5,mag=10**Math.floor(Math.log10(raw0)),st=[1,2,2.5,5,10].map(k=>k*mag).find(k=>k>=raw0)||raw0;
  g.strokeStyle='#1c1e22';g.fillStyle='#8e939c';g.lineWidth=1;g.textAlign='left';
  const GV=[],used=[];for(let v=Math.ceil(lo/st)*st;v<hi;v+=st){const q=Math.round(y(v))+.5;g.beginPath();g.moveTo(0,q);g.lineTo(w-RM,q);g.stroke();GV.push([v,q])}
  // a line at each new day (week or month on big candles)
  const part=t=>{const d=new Date(t*1000);return S.tf==='D1'?d.getMonth():S.tf==='H4'?Math.floor((d.getTime()/864e5+4)/7):d.getDate()};let lastX=-99;
  g.textAlign='center';
  for(let i=Math.max(1,a);i<=e;i++)if(part(B[i][0])!==part(B[i-1][0])){const q=Math.round(x(i)-bw/2)+.5;g.strokeStyle='#1c1e22';g.setLineDash([2,4]);g.beginPath();g.moveTo(q,0);g.lineTo(q,h-BM);g.stroke();g.setLineDash([]);
    if(q-lastX>54&&q>24&&q<w-RM-20){const d=new Date(B[i][0]*1000);g.fillStyle='#8e939c';g.fillText(S.tf==='D1'?MON[d.getMonth()]+' '+String(d.getFullYear()).slice(2):d.getDate()+' '+MON[d.getMonth()],q,h-BM/2);lastX=q}}
  // closed trades in view
  for(const t of S.T){if(t.t1<B[a][0]||t.t0>B[e][0])continue;const i=btIdx(t.t0),j=btIdx(t.t1),c=t.p>=0?'#3fcf8e':'#f2646f';
    g.fillStyle=c+'1c';g.fillRect(x(i),Math.min(y(t.o),y(t.c)),Math.max(2,x(j)-x(i)),Math.abs(y(t.o)-y(t.c)));
    g.strokeStyle=c;g.lineWidth=1.3;g.setLineDash([3,3]);g.beginPath();g.moveTo(x(i),y(t.o));g.lineTo(x(j),y(t.c));g.stroke();g.setLineDash([]);
    g.fillStyle='#e9eaec';g.beginPath();g.arc(x(i),y(t.o),3,0,7);g.fill();g.strokeStyle=c;g.lineWidth=2;g.beginPath();g.arc(x(j),y(t.c),4,0,7);g.stroke()}
  // open trades and the draft: green and red areas
  const zone=(x0,o,sl,tp)=>{const q=Math.max(0,x0),ww=w-RM-q;if(tp){g.fillStyle='#3fcf8e1c';g.fillRect(q,Math.min(y(o),y(tp)),ww,Math.abs(y(o)-y(tp)))}g.fillStyle='#f2646f24';g.fillRect(q,Math.min(y(o),y(sl)),ww,Math.abs(y(o)-y(sl)))};
  for(const p of S.P)zone(p.on?x(btIdx(p.t0)):x(e)+bw/2,p.o,p.sl,p.tp);
  if(X)zone(x(e)+bw/2,X.o,X.sl,X.tp);
  // candles
  const q=Math.max(1.5,Math.min(13,bw*.64));
  for(let i=a;i<=e;i++){const b=B[i];g.fillStyle=b[4]>=b[1]?'#3fcf8e':'#f2646f';g.globalAlpha=B[i][0]<S.a?.45:1;g.fillRect(x(i)-.6,y(b[2]),1.2,Math.max(1,y(b[3])-y(b[2])));g.fillRect(x(i)-q/2,y(Math.max(b[1],b[4])),q,Math.max(1.3,Math.abs(y(b[1])-y(b[4]))))}
  g.globalAlpha=1;
  BT.ema.forEach((n,k)=>{const E=btEma(n);g.strokeStyle=k?'#e6b450cc':'#b092ffcc';g.lineWidth=1.4;g.beginPath();let on=false;for(let i=Math.max(a,n);i<=e;i++){g[on?'lineTo':'moveTo'](x(i),y(E[i]));on=true}g.stroke()});
  // lines and their labels on the right
  const P=L.map(l=>({...l,y:y(l.v)})).filter(l=>l.y>-20&&l.y<h).sort((p,q)=>p.y-q.y);let ly=-99;
  BT.g={val,bw,hand:P.filter(l=>l.set),w,RM};
  for(const l of P){
    g.strokeStyle=l.c;g.setLineDash([4,4]);g.lineWidth=1.2;g.beginPath();g.moveTo(0,l.y);g.lineTo(w-RM,l.y);g.stroke();g.setLineDash([]);
    const t=Math.max(ly+15,Math.max(8,Math.min(h-BM-6,l.y)));ly=t;used.push(t);
    g.fillStyle=l.c;g.fillRect(w-RM+1,t-7.5,RM-2,15);g.fillStyle='#0c0d0f';g.textAlign='left';g.fillText(btPx(S,l.v),w-RM+7,t+.5);
    if(l.set){const hx=w-RM-46;g.fillStyle=l.c;g.beginPath();if(g.roundRect)g.roundRect(hx,l.y-9,40,18,5);else g.rect(hx,l.y-9,40,18);g.fill();g.fillStyle='#0c0d0f';g.textAlign='center';g.fillText(l.t.toUpperCase().slice(0,5),hx+20,l.y+.5)}
  }
  // the price now
  if(!BT.pan){const t=y(now);g.strokeStyle='#8e939c';g.setLineDash([1,3]);g.lineWidth=1;g.beginPath();g.moveTo(x(e)+bw/2,t);g.lineTo(w-RM,t);g.stroke();g.setLineDash([]);
    if(!P.some(l=>Math.abs(l.y-t)<8)){used.push(t);g.fillStyle='#1c1e22';g.fillRect(w-RM+1,t-7.5,RM-2,15);g.fillStyle='#e9eaec';g.textAlign='left';g.fillText(btPx(S,now),w-RM+7,t+.5)}}
  g.fillStyle='#8e939c';g.textAlign='left';for(const[v,q]of GV)if(!used.some(u=>Math.abs(u-q)<14))g.fillText(btPx(S,v),w-RM+7,q);
}
function btTouch(cv){
  let st=null;const at=e=>{const r=cv.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
  cv.onpointerdown=e=>{const G=BT.g;if(!G)return;const[x,y]=at(e);let best=null;for(const l of G.hand){const d=Math.abs(l.y-y);if(d<20&&(!best||d<best.d))best={l,d}}
    st=best?{l:best.l}:{x,pan:BT.pan};try{cv.setPointerCapture(e.pointerId)}catch{}if(best)btStop()};
  cv.onpointermove=e=>{if(!st)return;const G=BT.g,[x,y]=at(e);
    if(st.l){st.l.set(G.val(y));btDraw();btOrder();btPos()}
    else{const p=Math.max(0,Math.min(BT.S.i-12,st.pan+Math.round((x-st.x)/G.bw)));if(p!==BT.pan){BT.pan=p;if(p)btStop();btDraw();$('#bnow').hidden=!p}}};
  cv.onpointerup=cv.onpointercancel=()=>{if(st?.l)btSaveNow();st=null};
  cv.onwheel=e=>{e.preventDefault();btZoom(e.deltaY>0?1.2:1/1.2)};
}
function btZoom(k){BT.zoom=Math.max(24,Math.min(400,Math.round(BT.zoom*k)));store.set('btz',BT.zoom);btDraw()}

/* ---------- the replay tab ---------- */
function btOrder(){
  const S=BT.S,X=BT.D,el=$('#bord');if(!el||!S)return;
  if(S.done){put(el,`<div class="panel bod"><b>This session is finished.</b><p class="dim">Its result is on the Overview tab. Its trades are on the Journal tab.</p></div>`);return}
  if(!X){put(el,`<div class="bbs"><button class="s" data-bd="-1">Sell</button><button class="b" data-bd="1">Buy</button></div><p class="fine bri">Risk ${S.rm==='%'?S.rv+'% = ':''}${money(btRisk(S))} a trade \u00B7 target 1:${S.rr} \u00B7 practice only, no real order</p>`);return}
  const z=btSize(S,X.o,X.sl),lose=-z.risk,win=((X.tp-X.o)*X.d-z.sp)*z.v*S.pv,over=z.risk>btRisk(S)*1.25;
  put(el,`<div class="panel bod"><div class="bodh"><span class="tag ${X.d>0?'b':'s'}">${X.d>0?'Buy':'Sell'}</span><div class="chips"><button data-bk="m" aria-pressed="${X.k==='m'}">At this price</button><button data-bk="l" aria-pressed="${X.k==='l'}">Limit order</button></div></div>
  <div class="kv k3"><div><small>Entry</small><b>${btPx(S,X.o)}</b></div><div><small>Stop</small><b>${btPx(S,X.sl)}</b></div><div><small>Target</small><b>${btPx(S,X.tp)}</b></div><div><small>Size</small><b>${btLot(z.v)}</b></div><div><small>If stop</small><b class="loss">${money(lose)}</b></div><div><small>If target</small><b class="win">${money(win,1)}</b></div></div>
  <div class="chips" id="brr"><span class="m" style="margin:0 2px 0 0;padding:0">Target</span>${[1,2,3].map(k=>`<button data-rr="${k}" aria-pressed="${X.rr===k}">1:${k}</button>`).join('')}<button data-rr="0" aria-pressed="${!X.rr}">Free</button></div>
  <p class="fine">${over?`The smallest size (${btLot(S.st)}) risks more than your ${money(btRisk(S))}. `:''}Drag the red SL${X.k==='l'?', the white entry':''} and the green TP on the chart.${X.k==='l'?' The order waits until price comes to the entry.':''}</p>
  <div class="bb2"><button class="btn g" data-bx>Cancel</button><button class="btn" data-bp>Place practice ${X.d>0?'buy':'sell'}</button></div></div>`);
}
function btPos(){
  const S=BT.S,el=$('#bpos');if(!el||!S||!BT.B)return;const c=BT.B[S.i][4];
  put(el,S.P.length?`<section class="sec"><h3>Open in this session<i>${S.P.length}</i></h3>${S.P.map((p,n)=>{const f=p.on?btFloat(S,p,c):0;
    return`<div class="bps"><span class="tag ${p.d>0?'buy':'sell'}">${p.d>0?'Buy':'Sell'}</span><span class="bpm"><b>${btLot(p.v)} at ${btPx(S,p.o)}</b><small class="m">${p.on?'':'waiting \u00B7 '}stop ${btPx(S,p.sl)} \u00B7 target ${btPx(S,p.tp)}</small></span><span class="bpr num">${p.on?`<b class="${cls(f)}">${money(f,1)}</b><small class="m">${rr(f/p.risk)}</small>`:'<b class="amber">Waiting</b>'}</span><span class="a">${p.on?`<button data-be="${n}">Stop to entry</button>`:''}<button data-bc="${n}">${p.on?'Close now':'Cancel order'}</button></span></div>`}).join('')}</section>`:'');
}
function btTick(){
  const S=BT.S,B=BT.B;if(!S||!B||!$('#btcv'))return;
  const b=B[S.i],d=new Date(b[0]*1000),eq=btEquity(S),open=S.P.some(p=>p.on),i0=BT.i0,all=Math.max(1,B.length-1-i0);
  $('#btt').textContent=`${DOW[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`+(BTF[S.tf]<86400?` \u00B7 ${two(d.getHours())}:${two(d.getMinutes())}`:'');
  $('#btbn').textContent=open?'Equity':'Balance';const be=$('#btb');be.textContent=money(open?eq:S.bal);be.className=eq>S.bal0?'win':eq<S.bal0?'loss':'';
  $('#btpg').style.width=Math.max(0,Math.min(100,(S.i-i0)/all*100)).toFixed(1)+'%';
  $('#btleft').innerHTML=S.done?'finished':`${Math.max(0,B.length-1-S.i)}<span class="wd"> candles left</span>`;
  const pl=$('#bplay');pl.innerHTML=(BT.run?BTI.pause+'Pause':BTI.play+'Play');pl.disabled=$('#bnext').disabled=$('#bskip').disabled=!!S.done;
  $('#bspd').textContent=BTSP[BT.sp]+'\u00D7';$('#bnow').hidden=!BT.pan;
  btOrder();btPos();btDraw();btCount();
}
function btCount(){const K=$('#btk').children;$('i',K[0]).textContent=BT.L.length||'';$('i',K[3]).textContent=BT.S?.T.length||''}
function btReplay(){
  const el=$('#btr'),S=BT.S;
  if(!S){BT.shell='';el.innerHTML=emptyBox('No session is open','Start a new session, or open one from the Sessions tab.','<button class="b2" data-bnew>New session</button>');return}
  if(!BT.B){BT.shell='';el.innerHTML=BT.err?emptyBox(S.auto&&!S.done?'The auto backtest did not run':'The candles did not come',esc(BT.err),'<button class="b2" data-bopen="'+esc(S.id)+'">Try again</button>'):'<div class="sk sk-sum" style="height:280px;margin-top:14px"></div><p class="fine" id="bload" style="margin-top:12px" aria-live="polite">'+esc(btLoadText())+'</p>';return}
  if(BT.shell!==S.id||!$('#btcv')){
    BT.shell=S.id;
    el.innerHTML=`<div class="bth"><div><b>${esc(S.s)} \u00B7 ${S.tf}</b><span class="tag brk">Practice</span><small class="m num" id="btt"></small></div><div class="num"><small class="m" id="btbn">Balance</small><b id="btb"></b></div></div>
    <div class="btp"><i id="btpg"></i></div>
    <div class="btw"><div><div class="btc"><canvas id="btcv" aria-label="Replay chart"></canvas></div>
    <div class="btx"><button class="pl" id="bplay"></button><button id="bnext" aria-label="Next candle">${BTI.next}<span class="wd">Next</span></button><button id="bskip" class="q" aria-label="Ten candles">+10</button><button id="bspd" class="q" aria-label="Speed"></button><span class="m num" id="btleft"></span><button id="bnow" class="q" hidden>Now</button><button id="bzo" class="q" aria-label="Show more candles">\u2212</button><button id="bzi" class="q" aria-label="Show fewer candles">+</button></div>
    <div class="chips" id="bem"><span class="m" style="margin:0 2px 0 0;padding:0">Lines</span>${[20,50,200].map(n=>`<button data-em="${n}">EMA ${n}</button>`).join('')}</div></div>
    <div><div id="bord"></div><div id="bpos"></div></div></div>
    <p class="fine foot">Practice on old candles. The spread of each candle is counted. When one candle touches the stop and the target, it counts as the stop. A result here does not promise a future result.</p>`;
    btTouch($('#btcv'));
    $('#bplay').onclick=()=>btPlay();$('#bnext').onclick=()=>{btStop();btStep(1)};$('#bskip').onclick=()=>{btStop();btStep(10)};
    $('#bspd').onclick=()=>{BT.sp=(BT.sp+1)%BTSP.length;store.set('btsp',BT.sp);btTick()};
    $('#bzo').onclick=()=>btZoom(1.3);$('#bzi').onclick=()=>btZoom(1/1.3);$('#bnow').onclick=()=>{BT.pan=0;btTick()};
  }
  document.querySelectorAll('#bem button').forEach(b=>b.setAttribute('aria-pressed',BT.ema.includes(+b.dataset.em)));
  btTick();
}

/* ---------- sessions, overview, journal ---------- */
const btLine=(c,w,h,pad)=>{const hi=Math.max(...c),lo=Math.min(...c),Y=v=>pad+(hi-v)/((hi-lo)||1)*(h-2*pad),n=Math.max(1,c.length-1),z=Y(c[0]).toFixed(1);
  return`<svg class="curve" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Balance of the session"><line x1="0" x2="${w}" y1="${z}" y2="${z}" vector-effect="non-scaling-stroke"/><path d="M${c.map((v,i)=>(i/n*w).toFixed(1)+' '+Y(v).toFixed(1)).join('L')}" vector-effect="non-scaling-stroke"/></svg>`};
const btRange=S=>{const a=new Date(S.a*1000),b=new Date((S.b-86400)*1000),y=a.getUTCFullYear()===b.getUTCFullYear(),m=y&&a.getUTCMonth()===b.getUTCMonth();return`${a.getUTCDate()}${m?'':' '+MON[a.getUTCMonth()]}${y?'':' '+a.getUTCFullYear()} \u2013 ${b.getUTCDate()} ${MON[b.getUTCMonth()]} ${b.getUTCFullYear()}`};
function btSessions(){
  const el=$('#btl');
  if(!D.bt||!Object.keys(D.bt).length){el.innerHTML=emptyBox('No candles for the backtest yet','They come from your PC when MT5 is open and the app on the PC has its new version.');return}
  const rows=BT.L.map(S=>{const X=btStats(S),sub=`${S.tf} \u00B7 ${btRange(S)}`,st=S.auto&&!S.done?'not run yet':X.n?`${X.n} trade${X.n>1?'s':''} \u00B7 ${X.wr}% won`:'no trades yet';
    return`<button class="r bs${BT.S===S?' sel':''}" data-bopen="${esc(S.id)}"><span class="c1"><span class="tag ${S.done?'brk':'rdy'}">${S.auto?'Auto':S.done?'Done':'Open'}</span></span><span class="c2"><b>${esc(S.name)}</b><span class="m d">${esc(S.s)} \u00B7 ${sub}</span><span class="m ph">${esc(S.s)} \u00B7 ${sub}</span></span><span class="c3 m">${st}</span><span class="c4 m num">${X.pf==null?'\u2013':X.pf.toFixed(2)}</span><span class="c5 num"><b class="${X.n?cls(X.net):'dim'}">${money(X.net,1)}</b><small>${st}</small></span></button>`}).join('');
  el.innerHTML=`<div class="bnh"><p class="dim">Replay old candles and practise your plan, or let your own signals trade them. No real order is sent from here. <button class="lk" data-bhow>How to use</button></p><button class="b1" data-bnew><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>New session</button></div>
  ${rows?`<div class="th"><span></span><span>Session</span><span>Trades</span><span>Profit factor</span><span>Result</span></div>${rows}`:emptyBox('No sessions yet','Pick a market and a past time. Then play the candles and trade them like live.','<button class="b2" data-bhow>How to use</button>')}
  <p class="fine foot">Sessions are saved on this device only.</p>`;
}
function btOverview(){
  const el=$('#bto'),S=BT.S;if(!S){el.innerHTML=emptyBox('No session is open','Open a session on the Sessions tab.');return}
  const X=btStats(S),eq=BT.B?btEquity(S):S.bal,A=S.auto;
  if(A&&!S.done){el.innerHTML=emptyBox('This auto backtest has not run yet','Your PC must be on to work out the signals.','<button class="b2" data-bopen="'+esc(S.id)+'">Run it now</button>')+`<div class="bb2" style="margin-top:18px"><button class="btn g" data-bdel="${esc(S.id)}">Delete session</button></div>`;return}
  const RK=[.5,1,2,3,5],G=A?btSetups(S):[],notes=A?[X.n?`On average one trade made ${btR2(X.r/X.n)}.`:'Your signals gave no trade in this time.',A.broke?`The practice account was empty after ${X.n} trades, so the run stopped there.`:'',A.small?`${A.small} trade${A.small>1?'s':''} used the smallest size (${btLot(S.st)}). That risked more than your ${S.rm==='%'?S.rv+'%':money(S.rv)}.`:'',A.both?`${A.both} trade${A.both>1?'s':''} were stopped in a candle that does not show what came first: the entry or the stop, the stop or the target. They count as losses, so the true result can be better.`:'',A.miss?`${A.miss} signal${A.miss>1?'s':''} had no candle on this device and were left out.`:''].filter(Boolean).join(' '):'';
  el.innerHTML=`<div class="bth"><div><b>${esc(S.name)}</b>${A?'<span class="tag brk">Auto</span>':''}<small class="m">${esc(S.s)} \u00B7 ${S.tf} \u00B7 ${btRange(S)}${A?' \u00B7 '+BTR[A.rule]+(A.rule==='royce'?'':' \u00B7 target 1:'+S.rr)+(A.trend?' \u00B7 with the trend':''):''}</small></div><div class="num"><small class="m">Net result</small><b class="${X.n?cls(X.net):''}" style="font-size:18px">${money(X.net,1)}</b>${X.n?`<small class="${cls(X.net)}">${(X.net>=0?'+':'\u2212')+Math.abs(X.net/S.bal0*100).toFixed(1)}% of the start</small>`:''}</div></div>
  ${A?`<div class="chips" id="brc"><span class="m" style="margin:0 2px 0 0;padding:0">Risk a trade</span>${S.rm==='%'&&RK.includes(S.rv)?'':`<button type="button" aria-pressed="true">${S.rm==='%'?S.rv+'%':money(S.rv)}</button>`}${RK.map(k=>`<button type="button" data-brisk="${k}" aria-pressed="${S.rm==='%'&&S.rv===k}">${k}%</button>`).join('')}</div>`:''}
  <dl class="kpis"><div><dt>Win rate</dt><dd>${X.wr}%</dd></div><div><dt>Profit factor</dt><dd>${X.pf==null?'\u2013':X.pf.toFixed(2)}</dd></div><div><dt>Wins / losses</dt><dd>${X.w} / ${X.l}</dd></div><div><dt>Balance</dt><dd>${money(S.bal)}</dd></div>
  <div><dt>Average win</dt><dd class="win">${money(X.aw,1)}</dd></div><div><dt>Average loss</dt><dd class="loss">${money(-X.al)}</dd></div><div><dt>Biggest drop</dt><dd class="loss">${money(-X.dd)}</dd></div><div><dt>Sum in R</dt><dd class="${X.n?cls(X.r):''}">${rr(X.r)}</dd></div></dl>
  ${A?`<p class="fine">${notes}</p>`:''}${G.length?`<section class="sec"><h3>By setup<i>${G.length}</i></h3><div class="bsu"><div class="h"><span>Setup</span><span>Trades</span><span>Won</span><span>Sum in R</span><span>Result</span></div>${G.map(g=>`<div><span>${esc(BTG[g.g]||g.g)}</span><span>${g.n}</span><span>${Math.round(g.w/g.n*100)}%</span><span class="${cls(g.r)}">${rr(g.r)}</span><span class="${cls(g.p)}">${money(g.p,1)}</span></div>`).join('')}</div></section>`:''}
  <section class="sec"><h3>Balance<span></span><small class="m">start ${money(S.bal0)}${S.P.some(p=>p.on)?' \u00B7 equity now '+money(eq):''}</small></h3>${X.n?btLine(X.c,600,120,6):'<p class="fine">After the first closed practice trade the line shows here.</p>'}</section>
  ${X.n?`<section class="sec"><h3>Wins and losses<i>${X.n}</i></h3><div class="bwl" role="img" aria-label="${X.w} wins, ${X.l} losses"><i class="up" style="flex:${X.w||.001}"></i><i class="down" style="flex:${X.l||.001}"></i></div><div class="daysx"><span>${X.w} won \u00B7 best ${money(X.best,1)}</span><span>${X.l} lost \u00B7 worst ${money(X.worst)}</span></div></section>`:''}
  <div class="bb2" style="margin-top:18px"><button class="btn g" data-bdel="${esc(S.id)}">Delete session</button><button class="btn" data-btab="1">${S.done?'Look at the chart':'Go on with the replay'}</button></div>
  <p class="fine foot">${A?'Auto backtest: your signal rules, rebuilt on your PC on old candles. It can differ a little from the chart':'Practice result on old candles'}${X.n<30?`. ${X.n} trades are too few to judge a plan`:''}. It does not promise a future result.</p>`;
}
function btJournal(){
  const el=$('#btj'),S=BT.S;if(!S){el.innerHTML=emptyBox('No session is open','Open a session on the Sessions tab.');return}
  const N=S.T.length,from=Math.max(0,N-BT.jn),h=S.T.slice(from).map((t,m)=>{const n=from+m,s=`${t.g?BTG[t.g]||t.g:btLot(t.v)} \u00B7 ${BTWHY[t.why]}`;return R({k:'b:'+n,tag:tagOf(t.d),t:esc(S.s),sub:s,ph:`${s} \u00B7 ${when(t.t1)}`,c3:`<span class="m num">${btPx(S,t.o)} \u2192 ${btPx(S,t.c)}</span>`,at:when(t.t1),res:money(t.p,1),rc:cls(t.p),note:rr(t.r)})}).reverse().join('');
  el.innerHTML=h?`<div class="th"><span></span><span>Market</span><span>Entry \u2192 exit</span><span>Closed</span><span>Result</span></div>${h}${from?`<div class="bmr"><button class="b2" data-bmore>Show 100 more (${from} left)</button></div>`:''}`:emptyBox('No practice trades yet',S.auto?'Your signals gave no trade in this time.':'Each trade you close in the replay is listed here with its chart.');
}
function btTrade(n){
  const S=BT.S,t=S?.T[n];if(!t||!BT.B)return false;
  const i=btIdx(t.t0),j=Math.max(i,btIdx(t.t1)),a=Math.max(0,i-34),z=Math.min(BT.B.length-1,j+6),T={s:S.s,d:t.d,o:t.o,c:t.c,sl:t.sl,tp:t.tp,b:BT.B.slice(a,z+1).map(b=>b.slice(1,5)),i:i-a,j:j-a};
  sheet(`${topBar('Practice trade \u00B7 '+S.tf)}<h1 style="margin-bottom:4px">${esc(S.s)}</h1><span class="tag ${t.d>0?'b':'s'}">${t.d>0?'BUY':'SELL'}</span><span class="dim">${when(t.t0)}${t.g?' \u00B7 '+esc(BTG[t.g]||t.g):''}</span><div class="big" id="pn">&nbsp;</div><canvas class="cv" id="rc"></canvas>
  <div class="kv"><div><small>Entry</small><b>${btPx(S,t.o)}</b></div><div><small>Exit</small><b>${btPx(S,t.c)}</b></div><div><small>Stop</small><b>${btPx(S,t.sl)}</b></div><div><small>Target</small><b>${btPx(S,t.tp)}</b></div><div><small>Size</small><b>${btLot(t.v)}</b></div><div><small>Result</small><b class="${cls(t.p)}">${rr(t.r)}</b></div><div><small>Closed by</small><b>${BTWHY[t.why]}</b></div><div><small>Closed</small><b>${when(t.t1)}</b></div></div>
  <label class="bnt"><span>My note</span><textarea id="bnote" rows="3" maxlength="400" placeholder="Why did I take it? What did I learn?">${esc(t.note||'')}</textarea></label>
  <button class="btn g" id="again">Play again</button><p class="note">Practice trade on old candles. The spread is counted in the result.</p>`);
  const pn=$('#pn'),done=()=>{pn.className='big '+cls(t.p);count(pn,t.p,v=>money(v,1),600)},tick=c=>{const m=((c-t.o)*t.d)*t.v*S.pv;pn.className='big '+cls(m);pn.textContent=money(m,1)};
  const play=()=>{pn._run=(pn._run||0)+1;replay($('#rc'),T,270,tick,done)};
  requestAnimationFrame(()=>$('#rc')&&chart($('#rc'),T,Math.max(0,T.i-14),270));setTimeout(()=>$('#rc')&&play(),calm?0:380);$('#again').onclick=play;
  $('#bnote').onchange=e=>{t.note=e.target.value.slice(0,400);btSaveNow()};
  return true;
}

/* ---------- a new session ---------- */
function btHow(){
  sheet(`${topBar('Backtest')}<h1>How to use</h1><p class="dim">You replay old candles and practise your plan. It is practice only: nothing here reaches MT5 or cTrader.</p>
  <ol class="steps bhw">
  <li><b>Start a session.</b> Tap New session. Give the plan a name, pick the market, the candle size and the dates. Set the starting balance, the risk a trade and the target. Tap Start session.</li>
  <li><b>Move the candles.</b> Play runs them by itself. The next button gives one candle. +10 jumps ten candles. 1\u00D7 changes the speed. \u2212 and + show more or fewer candles. Drag the chart to look back.</li>
  <li><b>Plan a trade.</b> When you see your setup, tap Buy or Sell. Drag the red SL line and the green TP line on the chart. The page shows the lot size and the money at the stop and at the target.</li>
  <li><b>Pick how to enter.</b> At this price enters now. Limit order waits: drag the white entry line to your price, and the trade starts only when a candle reaches it.</li>
  <li><b>Place it and go on.</b> Tap Place practice buy or sell, then play the candles. The trade closes by itself at the stop or at the target. Stop to entry moves the stop to your entry price. Close now closes it by hand.</li>
  <li><b>Read the result.</b> Overview shows the win rate, the profit factor and the balance line. Journal lists every trade: tap one to see it again and write a note.</li>
  <li><b>Compare plans.</b> Make one session for each plan, with the same market and dates. The Sessions list shows them side by side.</li>
  </ol>
  <h2 style="margin-top:22px">Auto backtest</h2><p class="dim" style="margin-top:6px">Your own signals trade the old candles. You do not have to click each trade.</p>
  <ol class="steps bhw"><li><b>Let your signals trade.</b> In New session, tap My signals trade. Pick the signal rules, the market, the candle size and the dates. Tap Run auto backtest.</li>
  <li><b>Your PC does the work.</b> It rebuilds your signals on the old candles. The app takes every signal as a practice trade, with the same strict count.</li>
  <li><b>Read the result.</b> Overview shows the result of all trades and of each setup. Journal lists every trade: tap one to see it on the chart.</li></ol>
  <p class="fine">On the Overview you can change the risk a trade, for example from 1% to 2%. The trades stay the same. Only the size and the money change, wins and losses both.</p>
  <p class="fine">It needs your PC on. It uses the candles saved on your PC.</p>
  <h2 style="margin-top:22px">The rules of the count</h2>
  <ul class="steps bhw"><li>The spread of each candle is counted in every trade.</li><li>When one candle touches the stop and the target, it counts as the stop.</li><li>A limit order cannot reach its target in the candle that fills it.</li><li>The clock on the page is the time of this device. The From and To days are counted in UTC.</li></ul>
  <p class="note">A result on old candles does not promise a future result. Take many trades before you judge a plan: 20 trades say very little.</p>
  <button class="btn g" data-bnew2>New session</button>`);
  $('[data-bnew2]').onclick=btNew;
}
function btNew(){
  if(!D?.bt||!Object.keys(D.bt).length){go('bt');btTab(0);return}
  btStop();const last=store.get('btlast',{}),lastA=store.get('btlastA',{}),M=Object.keys(D.bt),MA=M.filter(m=>D.bt[m].sv);
  let s=M.includes(last.s)?last.s:M.includes('XAUUSD')?'XAUUSD':M[0],tf=last.tf||'M15',rm=last.rm||'$',rrv=last.rr||2;
  let who=0,rule=BTR[lastA.rule]?lastA.rule:'sig',sets=Array.isArray(lastA.sets)?lastA.sets:['SD','IB','TL','DT'],trend=lastA.trend?1:0;
  const chip=(k,t)=>`<button type="button" data-k="${k}">${t}</button>`;
  sheet(`${topBar('Backtest')}<h1>New session</h1><p class="dim" id="bsub"></p>
  <div class="fm">${MA.length?`<div class="lb w"><span>Who trades?</span><div class="chips" id="bwho">${chip(0,'I trade')}${chip(1,'My signals trade')}</div></div>
  <div class="lb w" id="bru" hidden><span>Signal rules</span><div class="chips wr" id="brl">${Object.keys(BTR).map(k=>chip(k,BTR[k])).join('')}</div><p class="fine" id="brx"></p></div>
  <div class="lb w" id="bse" hidden><span>Setups to trade</span><div class="chips wr" id="bsl">${['SD','IB','TL','DT'].map(k=>chip(k,k==='DT'?'Double top / bottom':BTG[k])).join('')}</div></div>
  <div class="lb w" id="bwt" hidden><span>Which signals</span><div class="chips" id="bwl">${chip(0,'All of them')}${chip(1,'With the trend only')}</div></div>`:''}
  <label class="w"><span>Name of the plan</span><input id="bn" maxlength="40" autocomplete="off" value="${esc(last.name||'')}"></label>
  <label><span>Market</span><select id="bs"></select></label>
  <div class="lb"><span>Candles</span><div class="chips" id="btf"></div></div>
  <label><span>From</span><input type="date" id="ba"></label><label><span>To</span><input type="date" id="bb"></label>
  <label><span>Starting balance ($)</span><input id="b0" inputmode="decimal" value="${esc(last.bal0||100)}"></label>
  <label><span>Risk a trade</span><span class="seg"><input id="brv" inputmode="decimal" value="${esc(last.rv||20)}"><button type="button" id="brm"></button></span></label>
  <div class="lb w" id="brw"><span id="brn"></span><div class="chips" id="brr0">${[1,2,3].map(k=>chip(k,'1:'+k)).join('')}</div></div></div>
  <p class="fine" id="bhint" style="margin-top:12px"></p><button class="btn" id="bgo">Start session</button><p class="note">Practice only. Nothing here reaches MT5 or cTrader.</p>`);
  const day=86400,have=()=>D.bt[s]?.[tf],iso=v=>Date.parse(v+'T00:00:00Z')/1000,ym=m=>Date.UTC(+m.slice(0,4),+m.slice(4)-1,1)/1000,ry=()=>who&&rule==='royce';
  const lim=()=>{const h=have();if(!h)return null;let z=h[1]===btIso(Date.now()/1000).replace(/-/g,'').slice(0,6)?Math.floor(Date.now()/1000/day)*day:Date.UTC(+h[1].slice(0,4),+h[1].slice(4),1)/1000;if(D.bt[s].end)z=Math.min(z,D.bt[s].end);if(who)z=Math.min(z,Math.floor(D.bt[s].sv/day)*day);return[ym(h[0]),z]};
  const press=(q,v)=>document.querySelectorAll(q+' button').forEach(b=>b.setAttribute('aria-pressed',Array.isArray(v)?v.includes(b.dataset.k):b.dataset.k===String(v)));
  const draw=first=>{
    const Ms=ry()?MA.filter(m=>m==='XAUUSD'&&D.bt[m].M5):who?MA:M;if(!Ms.includes(s)){s=Ms.includes('XAUUSD')?'XAUUSD':Ms[0];first=true}
    $('#bs').innerHTML=Ms.map(m=>`<option${m===s?' selected':''}>${esc(m)}</option>`).join('');
    const T=ry()?['M5']:Object.keys(BTF).filter(k=>D.bt[s]?.[k]);if(!T.includes(tf)){tf=T.includes('M15')?'M15':T[0];first=true}
    $('#btf').innerHTML=T.map(k=>`<button type="button" data-k="${k}" aria-pressed="${k===tf}">${k}</button>`).join('');
    press('#brr0',rrv);$('#brm').textContent=rm;
    if(MA.length){press('#bwho',who);press('#brl',rule);press('#bsl',sets);press('#bwl',trend);$('#bru').hidden=!who;$('#bse').hidden=!ry();$('#bwt').hidden=!(who&&(rule==='rej'||rule==='touch'));$('#brx').textContent=BTRT[rule]}
    $('#bsub').textContent=who?'Your PC works out your signals on the old candles. The app takes every signal as a practice trade and counts the result.':'Pick a market and a past time. Then you play it candle by candle.';
    $('#bn').placeholder=who?BTR[rule]:'S&D with the trend';$('#bgo').textContent=who?'Run auto backtest':'Start session';
    $('#brw').hidden=!!ry();$('#brn').textContent=who?'Target for each trade':'Target for each trade (you can change it on the chart)';
    const L=lim();if(!L||!(L[1]>L[0])){$('#bhint').textContent='No candles for this market yet.';return}
    const A=$('#ba'),Bq=$('#bb');A.min=Bq.min=btIso(L[0]);A.max=Bq.max=btIso(L[1]-day);
    if(first||!A.value||iso(A.value)<L[0]||iso(Bq.value)+day>L[1]){const b=L[1],a=Math.max(L[0],b-Math.min(BTMAX[tf],who?BTMAX[tf]:tf==='M5'?10:tf==='M15'?30:tf==='H1'?90:365)*day);A.value=btIso(a);Bq.value=btIso(b-day)}
    $('#bhint').textContent=`${tf} candles: one session can be up to ${BTMAX[tf]} days. ${who?'Candles saved on your PC':'Candles here'}: ${btDate(L[0])} \u2013 ${btDate(L[1]-day)}.`;
  };
  draw(true);
  $('#bs').onchange=e=>{s=e.target.value;draw()};$('#btf').onclick=e=>{const b=e.target.closest('button');if(b){tf=b.dataset.k;draw(true)}};
  $('#brr0').onclick=e=>{const b=e.target.closest('button');if(b){rrv=+b.dataset.k;draw()}};$('#brm').onclick=()=>{rm=rm==='$'?'%':'$';if(rm==='%'&&+$('#brv').value>10)$('#brv').value=1;draw()};
  if(MA.length){
    $('#bwho').onclick=e=>{const b=e.target.closest('button');if(!b||+b.dataset.k===who)return;who=+b.dataset.k;const o=who?{bal0:10000,rv:1,rm:'%',...lastA}:{bal0:100,rv:20,rm:'$',...last};$('#b0').value=o.bal0;$('#brv').value=o.rv;rm=o.rm;draw(true)};
    $('#brl').onclick=e=>{const b=e.target.closest('button');if(b){rule=b.dataset.k;draw(true)}};
    $('#bsl').onclick=e=>{const b=e.target.closest('button');if(b){const k=b.dataset.k;sets=sets.includes(k)?sets.filter(x=>x!==k):[...sets,k];draw()}};
    $('#bwl').onclick=e=>{const b=e.target.closest('button');if(b){trend=+b.dataset.k;draw()}};
  }
  $('#bgo').onclick=()=>{
    const L=lim(),a=iso($('#ba').value),b=iso($('#bb').value)+day,bal0=+$('#b0').value,rv=+$('#brv').value,bad=t=>{$('#bhint').innerHTML=`<b class="amber">${t}</b>`};
    if(!L)return;if(!(a>=L[0])||!(b<=L[1])||!(b>a))return bad(who?'Pick a From and a To date inside the candles saved on your PC.':'Pick a From and a To date inside the candles that are here.');
    if(b-a>BTMAX[tf]*day)return bad(`That is too long for ${tf} candles. Pick ${BTMAX[tf]} days or less.`);
    if(!(bal0>=10&&bal0<=1e8))return bad('The starting balance must be $10 or more.');if(!(rv>0)||(rm==='%'&&rv>20)||(rm==='$'&&rv>bal0))return bad(rm==='%'?'The risk must be between 0 and 20%.':'The risk must be more than 0 and not more than the balance.');
    if(ry()&&!sets.length)return bad('Pick at least one setup.');
    const name=$('#bn').value.trim()||(who?`${BTR[rule]} \u00B7 ${s} ${tf}`:`${s} ${tf}`),m=D.bt[s],S={id:Date.now().toString(36),name,s,tf,a,b,bal0,bal:bal0,rm,rv,rr:ry()?1:rrv,dg:m.dg??D.dg?.[s]??2,pv:m.pv||1,st:m.st||.01,T:[],P:[],made:Math.floor(Date.now()/1000),done:false};
    if(who){S.auto={rule,sets:ry()?['SD','IB','TL','DT'].filter(k=>sets.includes(k)):null,trend:rule==='rej'||rule==='touch'?trend:0};store.set('btlastA',{rule,sets,trend,rm,rv,bal0})}
    else store.set('btlast',{s,tf,rm,rv,rr:rrv,bal0,name:$('#bn').value.trim()});
    BT.L.unshift(S);btSaveNow();closeSheet(true);go('bt');btOpen(S.id);
  };
}
async function btOpen(id,tab=1){
  const S=BT.L.find(s=>s.id===id);if(!S)return;btStop();BT.S=S;BT.B=null;BT.D=null;BT.pan=0;BT.err='';BT.E={};BT.jn=100;const run=S.auto&&!S.done;btTab(run?1:tab);
  try{
    const B=await btBars(S);if(BT.S!==S)return;const first=B.findIndex(b=>b[0]>=S.a);if(first<0||B.length-first<20)throw new Error('There are not enough candles for this time.');
    if(run){
      const R=await btSignals(S);if(BT.S!==S)return;BT.O={id:S.id,E:R.O||[]};btAutoRun(S,B,BT.O.E);btSaveNow();
      BT.B=B;BT.i0=Math.max(0,first-1);btTab(2);const X=btStats(S);
      toast(`<span class="m"><b>Auto backtest finished</b><br><small>${X.n} trade${X.n===1?'':'s'} \u00B7 ${X.wr}% won \u00B7 ${rr(X.r)}</small></span>`,null,4500);return;
    }
    BT.B=B;BT.i0=Math.max(0,first-1);S.i=S.t==null?BT.i0:Math.max(BT.i0,btIdx(S.t));S.t=B[S.i][0];
  }catch(e){if(BT.S!==S)return;BT.B=null;BT.err=e.name==='OperationError'?'The candles could not be opened with your code.':/enough/.test(e.message)?e.message:e.message==='none'?'Your PC could not work out the signals for this time. Pick dates inside the candles saved on your PC.':run&&e.message==='pc'?'Your PC did not answer. An auto backtest needs your PC on with MT5 open.':run&&e.message==='slow'?'Your PC is still working. Try again in a minute.':e.message==='pc'?'Your PC did not answer. The first time a month is used, your PC must be on with MT5 open. After that the month stays on this device.':e.message==='slow'?'Your PC is still getting these candles. Try again in a minute.':'Check the internet and that your PC is on, then try again.'}
  btPage();
}
function btTab(i){BT.tab=i;if(i!==1)btStop();[...$('#btk').children].forEach((b,j)=>b.setAttribute('aria-selected',i===j));['#btl','#btr','#bto','#btj'].forEach((q,j)=>$(q).hidden=i!==j);btPage();if(D){mark();queueAuto(true)}}
function btPage(){
  if(!D)return;btCount();if($('#app').dataset.page!=='bt')return;
  [btSessions,btReplay,btOverview,btJournal][BT.tab]();
}
function btKey(key){        // keys on a wide screen: they only move the replay. An order needs a click.
  if(BT.tab!==1||!BT.S||!BT.B||paneOn())return false;
  if(key==='ArrowRight'){btStop();btStep(1);return true}
  if(key===' '){btPlay();return true}
  return false;
}
[...$('#btk').children].forEach((b,i)=>b.onclick=()=>btTab(i));
$('#bt').addEventListener('click',e=>{
  const t=e.target.closest('button');if(!t||!D)return;const d=t.dataset;
  if('bnew'in d)btNew();
  else if('bhow'in d)btHow();
  else if('bmore'in d){BT.jn+=100;btJournal()}
  else if('brisk'in d)btRecount(+d.brisk);
  else if(d.bopen)btOpen(d.bopen);
  else if(d.btab)btTab(+d.btab);
  else if(d.bd)btDraft(+d.bd);
  else if('bx'in d){BT.D=null;btTick()}
  else if('bp'in d)btPlace();
  else if(d.bk&&BT.D){BT.D.k=d.bk;if(d.bk==='m'){const m=BT.B[BT.S.i][4]-BT.D.o;BT.D.o+=m;BT.D.sl=btRd(BT.S,BT.D.sl+m);BT.D.tp=btRd(BT.S,BT.D.tp+m)}btFix();btTick()}
  else if(d.rr!=null&&BT.D){BT.D.rr=+d.rr;btFix();btTick()}
  else if(d.be)btShut(+d.be,'be');
  else if(d.bc)btShut(+d.bc);
  else if(d.em){const n=+d.em;BT.ema=BT.ema.includes(n)?BT.ema.filter(x=>x!==n):[...BT.ema,n].sort((a,b)=>a-b).slice(-2);store.set('btema',BT.ema);btReplay()}
  else if(d.bdel){if(t.dataset.sure){BT.L=BT.L.filter(s=>s.id!==d.bdel);if(BT.S?.id===d.bdel){BT.S=null;BT.B=null}btSaveNow();btTab(0)}else{t.dataset.sure=1;t.textContent='Tap again to delete';t.classList.add('a');setTimeout(()=>{if(t.isConnected){delete t.dataset.sure;t.textContent='Delete session';t.classList.remove('a')}},3500)}}
});
addEventListener('resize',()=>{if(BT.tab===1&&$('#app').dataset.page==='bt')btDraw()});
document.addEventListener('visibilitychange',()=>{if(document.hidden){btStop();if(btSaveT)btSaveNow()}});
