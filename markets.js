/* Markets: the whole movement of every market MT5 watches, and which markets run the same.
   The numbers come from closed one-hour candles on the PC. They say how markets moved, not what comes next. */
'use strict';
let MKT=null,mkBusy=false,mkRange='h';
const SAME=.7;        // from here two markets "run the same" (or opposite, below minus this)
const mkGet=s=>MKT?.L?.find(m=>m.s===s);
const mkNow=m=>D.q?.[m.s]??m.h.v.at(-1);
const mkPct=(a,b)=>b?(a/b-1)*100:0;
const pcTx=v=>(v>0?'+':v<0?'\u2212':'')+Math.abs(v).toFixed(2)+'%';
const coTx=v=>(v>0?'+':v<0?'\u2212':'')+Math.abs(v).toFixed(2);
const mkSame=m=>Object.entries(m.c).filter(([,v])=>v>=SAME).sort((a,b)=>b[1]-a[1]);
const mkOpp=m=>Object.entries(m.c).filter(([,v])=>v<=-SAME).sort((a,b)=>a[1]-b[1]);
const mkLike=m=>{const S=mkSame(m),O=mkOpp(m);return[S.length?'Same: '+S.slice(0,2).map(x=>x[0]).join(', '):'',O.length?'Opposite: '+O.slice(0,2).map(x=>x[0]).join(', '):''].filter(Boolean).join(' \u00B7 ')||'Runs on its own'};
async function marketsLoad(){
  if(mkBusy||!D?.ver?.bmk||MKT?.v===D.ver.bmk)return;mkBusy=true;
  try{const v=D.ver.bmk,d=await barsFile('bmk');if(d?.L){MKT={...d,v};marketsPage()}}catch{}finally{mkBusy=false}
}
const mkSpark=a=>{const hi=Math.max(...a),lo=Math.min(...a),n=Math.max(1,a.length-1);return`<svg class="mks ${a.at(-1)>=a[0]?'up':'down'}" viewBox="0 0 120 24" preserveAspectRatio="none" aria-hidden="true"><path d="M${a.map((v,i)=>(i/n*120).toFixed(1)+' '+(2+(hi-v)/((hi-lo)||1)*20).toFixed(1)).join('L')}" vector-effect="non-scaling-stroke"/></svg>`};
const mkRow=m=>{const q=mkNow(m),t=mkPct(q,m.pc),w=mkPct(q,m.h.v[0]),like=esc(mkLike(m));
  return R({c:'mk',k:'m:'+m.s,tag:`<span class="tag ${t>=0?'buy':'sell'}">${pcTx(t)}</span>`,t:esc(m.s),sub:like,ph:like,c3:mkSpark([...m.h.v,q]),at:esc(m.g),res:px(m.s,q),note:`5 days ${pcTx(w)}`})};
function marketsPage(){
  if(!D)return;marketsLoad();
  $('i',$('#kinds').children[3]).textContent=MKT?.L.length||'';
  if(!$('#signals').classList.contains('on')||$('#markets').hidden)return;
  const el=$('#mkl'),h=MKT?MKT.L.map(mkRow).join(''):D.ver?.bmk?'<div class="sk sk-row"></div>'.repeat(6):emptyBox('No market data yet','It comes when MT5 is open on your PC and the app on the PC has its new version.');
  if(el._h!==h){put(el,h);mark();if(MKT)queueAuto()}
}
/* one line per market, in percent from the first candle both markets have */
function mkLines(m,o,r){
  const A=m[r],q=mkNow(m),ax=[...A.x,A.x.at(-1)+1],av=[...A.v,q],out=[{s:m.s,p:av.map((v,i)=>[i,mkPct(v,av[0])])}];
  if(o){const B=o[r],step=r==='h'?3600:86400,at=new Map(ax.map((x,i)=>[A.t0+x*step,i])),bv=[...B.v,mkNow(o)],bt=[...B.x.map(x=>B.t0+x*step),A.t0+ax.at(-1)*step],P=[];let base=null;
    bt.forEach((t,i)=>{const k=at.get(t);if(k==null)return;if(base==null)base=bv[i]/(1+out[0].p[k][1]/100);P.push([k,mkPct(bv[i],base)])});
    if(P.length>5)out.push({s:o.s,p:P})}
  return out;
}
function mkChart(cv,L,h=210){
  const w=cv.clientWidth,r=Math.min(3,devicePixelRatio||1);if(!w)return;cv.style.height=h+'px';
  if(cv.width!==Math.round(w*r)||cv.height!==Math.round(h*r)){cv.width=Math.round(w*r);cv.height=Math.round(h*r)}
  const g=cv.getContext('2d');g.setTransform(r,0,0,r,0,0);g.clearRect(0,0,w,h);
  const all=L.flatMap(l=>l.p.map(p=>p[1])),hi=Math.max(0,...all),lo=Math.min(0,...all),pad=14,RM=62,n=Math.max(1,L[0].p.length-1);
  const X=i=>6+i/n*(w-RM-6),Y=v=>pad+(hi-v)/((hi-lo)||1)*(h-2*pad);
  g.strokeStyle='#24272c';g.lineWidth=1;g.setLineDash([3,4]);g.beginPath();g.moveTo(6,Y(0));g.lineTo(w-RM,Y(0));g.stroke();g.setLineDash([]);
  g.font='500 11px ui-monospace,"SF Mono","Cascadia Mono",Consolas,monospace';g.textBaseline='middle';g.textAlign='left';
  const C=['#e9eaec','#45cfc0'],ends=[];
  [...L].reverse().forEach((l,j)=>{const i=L.length-1-j;g.strokeStyle=C[i];g.lineWidth=i?1.2:1.6;g.lineJoin='round';g.beginPath();l.p.forEach(([x,v],k)=>k?g.lineTo(X(x),Y(v)):g.moveTo(X(x),Y(v)));g.stroke();const e=l.p.at(-1);ends.push({y:Y(e[1]),t:pcTx(e[1]),c:C[i]})});
  ends.sort((a,b)=>a.y-b.y);if(ends[1]&&ends[1].y-ends[0].y<14)ends[1].y=ends[0].y+14;
  for(const e of ends){g.fillStyle=e.c;g.fillText(e.t,w-RM+6,Math.max(8,Math.min(h-8,e.y)))}
}
function openMarket(s){
  const m=mkGet(s);if(!m)return false;
  const S=Object.entries(m.c).sort((a,b)=>b[1]-a[1]),same=mkSame(m),opp=mkOpp(m),best=mkGet((same[0]||opp[0]||S[0]||[])[0]);
  const bar=([k,v])=>`<button class="br co" data-key="m:${esc(k)}"><span class="n">${esc(k)}</span><span class="w">${v>=SAME?'same':v<=-SAME?'opposite':Math.abs(v)<.3?'no link':'weak'}</span><span class="t"><i class="${v>=0?'up':'down'}" style="--w:${Math.max(1.5,Math.abs(v)*100).toFixed(0)}%"></i></span><b class="${v>=SAME?'win':v<=-SAME?'loss':''}">${coTx(v)}</b></button>`;
  const can=Object.values(D.trade?.syms||{}).some(L=>L.includes(s));
  sheet(`${topBar('Market \u00B7 '+esc(m.g))}<h1 style="margin-bottom:4px">${esc(m.name)}${m.name!==m.s?` <span class="dim" style="font-weight:400">${esc(m.s)}</span>`:''}</h1><span class="tag" id="mtag"></span><span class="dim" id="msub"></span><div class="big num" id="mbig"></div>
  <div class="chips" id="mrg"><button data-r="h">5 days</button><button data-r="d">3 months</button></div><canvas class="cv" id="mc"></canvas><p class="lg" id="mlg"></p>
  <div class="kv"><div><small>Today</small><b id="mt1"></b></div><div><small>5 days</small><b id="mt2"></b></div><div><small>3 months</small><b id="mt3"></b></div><div><small>Yesterday close</small><b>${px(s,m.pc)}</b></div></div>
  <h2>${same.length||opp.length?'Runs the same or opposite':'Runs on its own'}</h2><p class="dim">${same.length?`${esc(s)} ran the same as ${same.map(x=>esc(x[0])).join(', ')}. `:''}${opp.length?`It ran opposite to ${opp.map(x=>esc(x[0])).join(', ')}. `:''}${same.length||opp.length?'Two trades in such markets are almost one bet.':'No other market here moved like it.'}</p>
  <div class="bars" style="margin-top:8px">${S.map(bar).join('')}</div>
  ${can?'<button class="btn" id="mgo">Check a trade</button>':''}<p class="note">+1 = the two markets moved the same in every hour, \u22121 = always opposite, 0 = no link. Counted on the last ${MKT.n} closed one-hour candles on your PC. This changes over time and says nothing about the next move.</p>`);
  const draw=()=>{if(!$('#mc'))return;const q=mkNow(m),t=mkPct(q,m.pc),L=mkLines(m,best,mkRange);
    $('#mtag').className='tag '+(t>=0?'buy':'sell');$('#mtag').textContent=t>=0?'UP TODAY':'DOWN TODAY';$('#msub').textContent=D.q?.[s]!=null?'price now':'last close';
    put($('#mbig'),`${px(s,q)} <span class="${cls(t)}">\u00B7 ${pcTx(t)}</span>`);
    const set=(id,v)=>{$(id).textContent=pcTx(v);$(id).className=cls(v)};set('#mt1',t);set('#mt2',mkPct(q,m.h.v[0]));set('#mt3',mkPct(q,m.d.v[0]));
    document.querySelectorAll('#mrg button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.r===mkRange));
    put($('#mlg'),`<span><i class="lgd"></i>${esc(s)}${L[1]?` <i class="lgd t"></i>${esc(L[1].s)} (${coTx(m.c[L[1].s])})`:''}</span><span>change in % \u00B7 ${mkRange==='h'?'1-hour candles':'daily candles'}</span>`);
    mkChart($('#mc'),L)};
  $('#mrg').onclick=e=>{const b=e.target.closest('button');if(b){mkRange=b.dataset.r;draw()}};
  if($('#mgo'))$('#mgo').onclick=()=>enterTrade({sym:s});
  pageTick=draw;requestAnimationFrame(draw);
  return true;
}
/* trade check: an open trade in a market that runs the same (or opposite) is almost the same bet */
function sameBet(s,d){
  const m=mkGet(s);if(!m)return[];
  return[...D.pos,...(D.ct?.pos||[])].filter(p=>p.s!==s&&Math.abs(m.c[p.s]||0)>=SAME).map(p=>({s:p.s,d:p.d,c:m.c[p.s],same:m.c[p.s]*p.d*d>0}));
}
