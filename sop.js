/* SOP when a signal is opened. The texts come with the encrypted data (D.sop). */
'use strict';
const sopTx=(t,d)=>esc(t).replace(/\{([^|}]*)\|([^}]*)\}/g,(m,a,b)=>d>0?a:b);
const myt=t=>{const m=Math.floor(t/60+480)%1440;return m/60};          // hour of the day in Malaysia
// o: {d, mask, wait: still "get ready", live: the setup is running now, t0, ps, sym, hw: high win rate setting (near target)}
function sopBox(key,o){
  const S=D.sop?.[key],A=D.sop?.all;if(!S)return'';const d=o.d;
  const li=(k,n,t)=>`<li class="${k}"><i>${k==='ok'?'\u2713':k==='bad'?'\u2715':n}</i><span>${t}</span></li>`;
  let n=0;const steps=S.steps.map(([k,t])=>{n++;const c=typeof k==='number'?(o.wait?(k===2?'ok':'me'):o.mask==null?'me':o.mask>>k&1?'ok':'bad'):k==='r'?'ok':k==='w'?(o.wait?'me':'ok'):'me';return li(c,n,sopTx(k===5&&o.hw&&S.hw||t,d))}).join('');
  let now='';
  if(o.live&&A){
    const L=[],h=myt(Date.now()/1000),day=x=>Math.floor((x+28800)/86400),lost=allTrades(D).filter(t=>t.p<0&&day(t.t1)===day(Date.now()/1000)).length;
    if(key in RYN){const late=!o.wait&&Date.now()/1000>=o.t0+2*o.ps;if(!o.wait)L.push([late?'bad':'ok',late?'Too late: this is the 3rd candle or later. The chance is gone.':esc(A.bar2)])}
    L.push(h>=20&&h<22?['bad','8pm to 10pm is US news time: big moves.']:h>=7&&h<11||h>=14&&h<18||h>=23||h<3?['ok','Good trading hours in your course.']:['me','Outside the good hours of your course (7\u201311am, 2\u20136pm, 11pm\u20133am).']);
    L.push([lost>=2?'bad':'ok',`${lost===0?'No loss':lost===1?'1 loss':lost+' losses'} today. ${esc(A.loss)}`],['me',esc(A.news)],['me',esc(A.plan)]);
    now='<h4>Before you enter</h4><ul>'+L.map(l=>li(l[0],'!',l[1])).join('')+'</ul>';
  }
  return`<div class="sop${key in RYN?' rs':''}"><h3><span>SOP: ${sopTx(S.title,d)}</span><small>${esc(S.from)}</small></h3><div class="key"><span><b>\u2713</b> robot checked</span><span class="m">\u25CB you check</span></div><h4>Steps</h4><ol>${steps}</ol><h4>Do not enter if</h4><ul>${S.no.map(t=>li('bad','',sopTx(t,d)).replace('class="bad"','class="dont"')).join('')}</ul>${now}${S.after?`<p class="aft">${esc(D.trade?.hw&&S.after_hw||D.spec?.mt5?.[o.sym]?.fx&&S.after_fx||S.after)}</p>`:''}</div>`;
}
const sopPs=tf=>({M1:60,M5:300,M15:900,M30:1800,H1:3600,H4:14400,D1:86400})[tf]||300;
const sopSig=s=>sopBox(isRy(s)?s.zone:s.mask<0?'':'SD',{d:s.dir,mask:s.mask,live:s.r==null,t0:s.t0,ps:sopPs(s.tf),sym:s.sym,hw:s.hw});
const sopAlert=(a,I)=>sopBox(a.type==='touch'?'TOUCH':I.zone?'BREAKZONE':I.tag==='RETEST'?'RETEST':I.tag==='TARGET 1'?'T1':'BREAKCH',{d:I.side});
/* "get ready" cards open too */
async function openReady(id){
  const r=(D.ready||[]).find(r=>r.id===id)||tapEv['r:'+id];if(!r)return false;
  const over=r.end<Date.now()/1000,sg=D.sigs.find(s=>(s.src==='Royce')===isRy(r)&&s.sym===r.sym&&s.tf===r.tf&&s.dir===r.dir&&(!isRy(r)||s.zone===r.name)&&s.t0>=r.t0-r.ps&&s.t0<=r.end+r.ps);
  if(sg)return openKey('s:'+sg.id);              // the signal came: that is the page to see
  const R=isRy(r),e=R?r.entry:null;
  let w;if(R)try{w=(await barsFile('bsig'))[id]}catch{}
  sheet(`<div class="top"><button class="x" aria-label="Close">\u2715</button><span class="dim">Get ready \u00B7 ${esc(r.tf)}</span><span style="width:44px"></span></div>${R?`<div class="ryh" style="margin:14px 0">${ryHead(r.name,r.dir)}</div>`:''}<h1 style="margin-bottom:4px">${esc(r.sym)}</h1><span class="tag ${r.dir>0?'b':'s'}">${over?'Time is over':r.dir>0?'BUY soon?':'SELL soon?'}</span><span class="dim">${over?'it was open until':'until'} ${when(R?r.end:r.close).split(' ').pop()}</span>
  ${w?'<canvas class="cv" id="rc"></canvas>':R?'':WAITC}<div class="kv"><div><small>${R?(r.dir>0?'Buy only at':'Sell only at'):'Level'}</small><b>${R?px(r.sym,e):px(r.sym,r.lo)+' \u2013 '+px(r.sym,r.hi)}</b></div><div><small>Stop${R?'':' near'}</small><b>${px(r.sym,r.stop)}</b></div>${R?`<div><small>Target</small><b>${px(r.sym,r.target)}</b></div><div><small>Status</small><b>No trade yet</b></div>`:''}</div>${R&&r.hw?`<p class="dim" style="margin-top:10px;font-size:13px">${hwNote(r)}</p>`:''}${over?'':tlBox({sym:r.sym,dir:r.dir,open:true})}${sopBox(R?r.name:'SD',{d:r.dir,wait:true,live:!over,mask:null,sym:r.sym,hw:D.trade?.hw})}<p class="note">${over?'No signal came from this one. Do not enter it now.':'There is no signal yet.'} Trading is risky.</p>`);
  if(w)requestAnimationFrame(()=>$('#rc')&&chart($('#rc'),{s:r.sym,d:r.dir,o:r.entry,sl:r.stop,tp:r.target,c:null,...w,j:null},1e9,230));
  if(R)pageTick=()=>tlDraw({sym:r.sym,dir:r.dir,open:true});
  else{const draw=()=>{tlDraw({sym:r.sym,dir:r.dir,open:true});if(!look?.b)return;const q=D.q?.[r.sym]??look.b.at(-1)[3];snrChart(showC(),{al:{zone:[r.lo,r.hi],side:r.dir,lines:[]},s:r.sym,o:q,b:withPrice(look.b,q),i:look.b.length-1,j:null},1e9,240)};pageTick=draw;askLook('r:'+id,r.sym,r.tf,draw)}
  return true;
}
