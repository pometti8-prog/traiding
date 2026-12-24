// Übungs-Bot: nur Spielgeld, keine Börsenverbindung
const fs=require('fs'),DAY=86400,START=10000,LOOK=[5,10,20,30,60,90,150],COST={Bitcoin:.003,Ethereum:.003,Gold:.005};
async function candles(pair){const out=new Map(),now=Math.floor(Date.now()/1000/DAY)*DAY;
 for(let i=0;i<4;i++){const end=now-i*300*DAY,u=`https://api.exchange.coinbase.com/products/${pair}/candles?granularity=86400&start=${new Date((end-299*DAY)*1000).toISOString()}&end=${new Date(end*1000).toISOString()}`;
  const r=await fetch(u,{headers:{'User-Agent':'uebungsbot'}});if(!r.ok)throw new Error(pair+' '+r.status);for(const c of await r.json())if(c[0]<now)out.set(c[0],c[4])}
 return out}
// Anteil der Trendmodelle, die gerade "aufwärts" sagen (0 bis 1)
function signals(p){const sum=p.map(()=>0);for(const L of LOOK){let on=false,stop=0;for(let i=L;i<p.length;i++){const w=p.slice(i-L,i),hi=Math.max(...w),lo=Math.min(...w);
 if(!on&&p[i]>hi){on=true;stop=(hi+lo)/2}else if(on){stop=Math.max(stop,(hi+lo)/2);if(p[i]<stop)on=false}if(on)sum[i]+=1/LOOK.length}}return sum}
const vol=(p,i)=>{const r=[];for(let k=i-59;k<=i;k++)r.push(p[k]/p[k-1]-1);const m=r.reduce((a,b)=>a+b)/r.length;return Math.sqrt(r.reduce((a,b)=>a+(b-m)**2,0)/(r.length-1)*365)};
const value=(acc,price)=>acc.cash+Object.entries(acc.units).reduce((s,[a,u])=>s+u*price[a],0);
function step(acc,price,target,date,log){const eq=value(acc,price),n=Object.keys(price).length;
 const orders=Object.keys(price).map(a=>({a,d:target[a].w*eq-(acc.units[a]||0)*price[a]})).sort((x,y)=>x.d-y.d);
 for(let {a,d} of orders){const held=(acc.units[a]||0)*price[a],out=target[a].w===0&&held>1;if(!out&&Math.abs(d)<eq*.03)continue;
  if(d>0){d=Math.min(d,acc.cash);if(d<10)continue;acc.cash-=d;acc.units[a]=(acc.units[a]||0)+d*(1-COST[a])/price[a]}
  else{const sell=out?held:-d;acc.cash+=sell*(1-COST[a]);acc.units[a]-=sell/price[a]}
  log&&log.push({date,asset:a,type:d>0?'Kauf':'Verkauf',eur:Math.round(Math.abs(d)),price:price[a],why:d>0?`Aufwärtstrend bei ${Math.round(target[a].s*7)} von 7 Prüfungen`:(out?'Kein Aufwärtstrend mehr':'Trend schwächer oder Schwankung größer')})}}
async function main(){
 const [btc,eth,paxg,usd]=await Promise.all(['BTC-EUR','ETH-EUR','PAXG-USD','USDC-EUR'].map(candles));
 const gold=new Map([...paxg].filter(([t])=>usd.has(t)).map(([t,v])=>[t,v*usd.get(t)]));
 const all={Bitcoin:btc,Ethereum:eth,Gold:gold},names=Object.keys(all);
 const days=[...btc.keys()].filter(t=>names.every(a=>all[a].has(t))).sort((a,b)=>a-b);
 if(days.length<250)throw new Error('zu wenige Daten: '+days.length);
 const P=Object.fromEntries(names.map(a=>[a,days.map(t=>all[a].get(t))])),S=Object.fromEntries(names.map(a=>[a,signals(P[a])]));
 const at=i=>{const price={},target={};for(const a of names){const v=vol(P[a],i),s=S[a][i];price[a]=P[a][i];target[a]={s,v,w:s*Math.min(1,.25/v)/names.length}}return{price,target}};
 // Rückblick: dieselben Regeln über die Vergangenheit
 const test={cash:START,units:{}},curve=[],hold=[];let peak=START,dd=0,hpeak=START,hdd=0;const first=at(150).price;
 for(let i=150;i<days.length;i++){const {price,target}=at(i);step(test,price,target);const v=value(test,price),h=names.reduce((s,a)=>s+START/3*(1-COST[a])*price[a]/first[a],0);
  peak=Math.max(peak,v);dd=Math.max(dd,1-v/peak);hpeak=Math.max(hpeak,h);hdd=Math.max(hdd,1-h/hpeak);if(i%7===0||i===days.length-1){curve.push(Math.round(v));hold.push(Math.round(h))}}
 let st;try{st=JSON.parse(fs.readFileSync('data.json'))}catch(e){if(e.code!=='ENOENT')throw e;st={acc:{cash:START,units:{}},history:[],log:[]}}
 const last=days.length-1,{price,target}=at(last),date=new Date(days[last]*1000).toISOString().slice(0,10);
 if(st.lastDay!==date){step(st.acc,price,target,date,st.log);st.lastDay=date;st.base=st.base||price;
  st.history.push({date,bot:Math.round(value(st.acc,price)),hold:Math.round(names.reduce((s,a)=>s+START/3*(1-COST[a])*price[a]/st.base[a],0))})}
 st.log=st.log.slice(-200);st.updated=new Date().toISOString();st.equity=value(st.acc,price);
 st.assets=names.map(a=>({name:a,price:price[a],signal:target[a].s,vol:target[a].v,weight:target[a].w,value:(st.acc.units[a]||0)*price[a],spark:P[a].slice(-90)}));
 st.backtest={days:days.length-150,curve,hold,end:curve.at(-1),holdEnd:hold.at(-1),dd,holdDd:hdd};
 fs.writeFileSync('data.json',JSON.stringify(st));console.log(date,Math.round(st.equity),st.backtest.end,st.backtest.holdEnd)}
main().catch(e=>{console.error(e);process.exit(1)});
