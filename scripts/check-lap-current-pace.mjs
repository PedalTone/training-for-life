// External Chrome only; disposable contexts and synthetic GPS data.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {gpsStep} from '../app/gps-math.ts';
const endpoint=await(await fetch(`${process.env.CHROME_CDP_URL||'http://127.0.0.1:9259'}/json/version`)).json();
const socket=new WebSocket(endpoint.webSocketDebuggerUrl);await new Promise(r=>socket.addEventListener('open',r,{once:true}));
let next=0;const pending=new Map();socket.addEventListener('message',e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}});
const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{pending.set(++next,{resolve,reject});socket.send(JSON.stringify({id:next,method,params,sessionId}));});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const mock=`
 sessionStorage.setItem('t4l:entered-app','1');
 const RealDate=Date;let now=RealDate.parse('2026-12-07T12:00:00Z'),distance=0;
 window.Date=class extends RealDate{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};
 const realInterval=window.setInterval,realClear=window.clearInterval,ticks=new Map();let tick=100000;
 window.setInterval=(fn,ms,...args)=>ms===1000?(ticks.set(++tick,()=>fn(...args)),tick):realInterval(fn,ms,...args);
 window.clearInterval=id=>ticks.has(id)?ticks.delete(id):realClear(id);
 window.__advance=seconds=>{now+=seconds*1000;for(const fn of ticks.values())fn();};
 let watch=0;const watches=new Map();window.__samples=[];const record=p=>window.__samples.push({epoch:watch,...p.coords,timestamp:p.timestamp});
 const fix=(accuracy=5,speed=2.8)=>({coords:{latitude:40+distance/111194.92664455873,longitude:-74,accuracy,speed,heading:0},timestamp:now});
 Object.defineProperty(navigator,'geolocation',{configurable:true,value:{watchPosition(success){watches.set(++watch,success);const first=fix();record(first);success(first);return watch;},clearWatch(id){watches.delete(id);}}});
 window.__push=(meters,seconds=1,accuracy=5,speed=2.8)=>{window.__advance(seconds);distance+=meters;for(const fn of watches.values()){const point=fix(accuracy,speed);record(point);fn(point);}};
 window.__weak=()=>{for(const fn of watches.values())fn(fix(80,12));};
 window.__watches=()=>watches.size;
 const fetchReal=window.fetch;window.fetch=(url,...args)=>String(url).includes('api.open-meteo.com')?Promise.resolve(new Response(JSON.stringify({current:{temperature_2m:10,relative_humidity_2m:50,weather_code:0,is_day:1,wind_speed_10m:0,wind_direction_10m:0}}),{headers:{'Content-Type':'application/json'}})):String(url).includes('photon.komoot.io')?Promise.reject(Error('Mock location provider')):fetchReal(url,...args);
 window.showSaveFilePicker=async()=>({createWritable:async()=>({write:async blob=>window.__backup=JSON.parse(await blob.text()),close:async()=>{}})});
`;
for(const [width,height] of [[375,667],[393,852],[440,956]]){
 const {browserContextId}=await call('Target.createBrowserContext');
 try{
 const {targetId}=await call('Target.createTarget',{url:'about:blank',browserContextId});const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true});const cdp=(m,p={})=>call(m,p,sessionId);
 const ev=async expression=>{const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
 const wait=async expression=>{for(let i=0;i<150;i++){if(await ev(expression))return;await delay(50);}throw Error('Timeout '+expression);};
 const tap=async selector=>{const p=await ev(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e||e.disabled)throw Error('Missing/disabled '+${JSON.stringify(selector)});e.scrollIntoView({block:'center',behavior:'instant'});const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;if(!e.contains(document.elementFromPoint(x,y)))throw Error('Obscured control');return{x,y};})()`);await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,radiusX:8,radiusY:8}]});await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await delay(80);};
 const pace=()=>ev("document.querySelector('.gps-lap-pace dd')?.childNodes[0]?.textContent");
 const draft=()=>ev("JSON.parse(localStorage.getItem('t4l:gps-draft')||'null')");
 const push=async(meters,seconds=1,accuracy=5,speed=2.8)=>{await ev(`window.__push(${meters},${seconds},${accuracy},${JSON.stringify(speed)})`);await delay(25);};
 await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Emulation.setTimezoneOverride',{timezoneId:'America/New_York'});await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});await cdp('Emulation.setTouchEmulationEnabled',{enabled:true});await cdp('Page.addScriptToEvaluateOnNewDocument',{source:mock});
 await cdp('Page.navigate',{url:process.env.APP_URL||'http://127.0.0.1:5174/training-for-life/app/'});await wait("document.querySelector('.today-save-state')?.textContent==='Saved on this device'");
 await tap('.gps-card>summary');await tap('.gps-lap-mode input');await tap('.gps-start');await tap('.gps-view-toggle button');
 assert.equal(await pace(),'—');const samples=[];
 for(let i=1;i<=20;i++){
  await push(2.8);if(i<6)assert.equal(await pace(),'—');else{const value=await pace();samples.push(value);assert.equal(value,'9:35',`steady second ${i}`);}
 }
 assert.ok(Math.abs((await draft()).meters-50.4)<1e-6,'confirmed distance excludes the pending fix until corroboration/Stop');
 // Missing/zero native speeds and irregular fix timing must not restore the quantization sawtooth.
 for(const dt of [0.7,1.3,0.9,1.1,0.8,1.2,1,1,1,1]){await push(2.8*dt,dt,5,width===393?null:0);assert.equal(await pace(),'9:35');}
 await ev('window.__weak()');assert.equal(await pace(),'9:35','rejected fix cannot cause a pace spike');
 for(let i=0;i<6;i++){await push(i%2===0?1.5:-1.5,1,5,0);if(i>=4)assert.equal(await pace(),'—','sustained standstill with GPS jitter does not show a residual pace');}
 // After five seconds at a genuinely faster speed the current window must respond.
 for(let i=0;i<8;i++)await push(4,1,5,4);assert.equal(await pace(),'6:40');
 await ev("document.querySelector('.gps-options label:nth-child(2) select').value='km';document.querySelector('.gps-options label:nth-child(2) select').dispatchEvent(new Event('change',{bubbles:true}))");await delay(50);assert.equal(await pace(),'4:10');
 await ev("document.querySelector('.gps-options label:nth-child(2) select').value='mi';document.querySelector('.gps-options label:nth-child(2) select').dispatchEvent(new Event('change',{bubbles:true}))");await delay(50);
 assert.equal(await ev('document.documentElement.scrollWidth<=innerWidth'),true);
 assert.equal(await ev("(()=>{const e=document.querySelector('.gps-lap-pace dd'),r=e.getBoundingClientRect();return parseFloat(getComputedStyle(e).fontSize)>=60&&r.left>=0&&r.right<=innerWidth&&r.bottom<innerHeight})()"),true);
 await writeFile(`/private/tmp/t4l-pace-dec7-${width}-live.png`,Buffer.from((await cdp('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await tap('.gps-pause');const completed=await draft();assert.equal(completed.laps.length,1);await ev('window.__advance(20)');assert.equal((await draft()).meters,completed.meters);
 await tap('.gps-start');assert.equal(await pace(),'—');for(let i=0;i<5;i++){await push(2.8);assert.equal(await pace(),'—');}for(let i=0;i<5;i++)await push(2.8);assert.equal(await pace(),'9:35');
 // A real signal gap needs a new complete window; never bridge missing distance.
 await push(100,40,5,2.8);assert.equal(await pace(),'—');for(let i=0;i<6;i++)await push(2.8);assert.equal(await pace(),'9:35');
 const beforeSave=await draft();await tap('.gps-stop');await wait("Boolean(document.querySelector('.gps-recordings'))&&!localStorage.getItem('t4l:gps-draft')");
 const saved=await ev("JSON.parse(localStorage.getItem('t4l:2026-12-07')).gpsWorkouts[0]");const native=await ev('window.__samples');let reference=0,anchor=null,lastAt,epoch;for(const p of native){if(p.epoch!==epoch){epoch=p.epoch;anchor=null;lastAt=undefined;}const step=gpsStep(anchor,p,'Run',lastAt);if(step.accepted){reference+=step.meters;lastAt=p.timestamp;if(!anchor||step.meters>0||step.gap)anchor=p;}}assert.ok(Math.abs(saved.meters-reference)<1e-6,'Stop flush retains exact original-filter distance for a clean route');assert.equal(saved.laps.length,2);assert.equal(saved.recoveries.length,1);assert.equal(await ev('window.__watches()'),0);
 await tap('.finish-button');await wait('Boolean(window.__backup)');const backup=await ev("window.__backup.sessions.find(s=>s.date==='2026-12-07').gpsWorkouts[0]");assert.deepEqual(backup,saved);
 console.log(`PASS ${width}x${height}: steady 1Hz 2.8m/s gives ${[...new Set(samples)]}; irregular/missing native speed, rejected fix, standstill, faster pace/units, full-window reset after Resume/gap, untouched raw distance/laps and exact backup.`);
 }finally{await call('Target.disposeBrowserContext',{browserContextId});}
}
socket.close();
