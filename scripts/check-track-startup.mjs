// External Chrome only; disposable contexts and synthetic GPS data.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const endpoint=await(await fetch(`${process.env.CHROME_CDP_URL||'http://127.0.0.1:9260'}/json/version`)).json();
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
 const fix=(accuracy=5,speed=2.8)=>({coords:{latitude:40+distance/111194.92664455873,longitude:-74+(window.__east||0)/(111194.92664455873*Math.cos(40*Math.PI/180)),accuracy,speed,heading:0},timestamp:now});
 Object.defineProperty(navigator,'geolocation',{configurable:true,value:{watchPosition(success){watches.set(++watch,success);const first=fix();first.coords.longitude+=40/(111194.92664455873*Math.cos(40*Math.PI/180));if(window.__staleFirst)first.timestamp-=20000;record(first);success(first);return watch;},clearWatch(id){watches.delete(id);}}});
 window.__push=(meters,seconds=1,accuracy=5,speed=2.8)=>{window.__advance(seconds);distance+=meters;for(const fn of watches.values()){const point=fix(accuracy,speed);record(point);fn(point);}};
 window.__weak=()=>{for(const fn of watches.values())fn(fix(80,12));};
 window.__watches=()=>watches.size;
 const fetchReal=window.fetch;window.fetch=(url,...args)=>String(url).includes('api.open-meteo.com')?Promise.resolve(new Response(JSON.stringify({current:{temperature_2m:10,relative_humidity_2m:50,weather_code:0,is_day:1,wind_speed_10m:0,wind_direction_10m:0}}),{headers:{'Content-Type':'application/json'}})):String(url).includes('photon.komoot.io')?Promise.reject(Error('Mock location provider')):fetchReal(url,...args);
 const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...args){if(window.__failSave)throw Error('Simulated write failure');return put.apply(this,args);};
 const set=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(window.__failSave&&/^t4l:\\d{4}-/.test(key))throw Error('Simulated fallback failure');return set.call(this,key,value);};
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
 await ev(`window.__staleFirst=${width===393}`);
 await tap('.gps-card>summary');await tap('.gps-lap-mode input');await tap('.gps-start');await tap('.gps-view-toggle button');
 await writeFile(`/private/tmp/t4l-startup-${width}-waiting.png`,Buffer.from((await cdp('Page.captureScreenshot',{format:'png'})).data,'base64'));
 for(let i=0;i<20;i++)await push(3,1,5,3);
 assert.equal((await draft()).seconds,20,'timer includes GPS acquisition time');
 assert.equal(await pace(),'8:55');
 await writeFile(`/private/tmp/t4l-startup-${width}-live.png`,Buffer.from((await cdp('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await tap('.gps-pause');const first=await draft();assert.equal(first.laps.length,1);assert.ok(first.meters>50&&first.meters<=60,'offset start adds no false 40m');
 await ev('window.__advance(30)');assert.equal((await draft()).meters,first.meters);assert.equal(await ev('window.__watches()'),0);
 await tap('.gps-start');assert.equal(await pace(),'—');
 for(let i=0;i<8;i++)await push(3,1,5,3);
 // One displaced fix followed by return to the genuine trajectory.
 await ev('window.__east=31');await push(9,3,5,3);await ev('window.__east=0');await push(9,3,5,3);
 for(let i=0;i<6;i++)await push(3,1,5,3);
 // A final uncorroborated excursion must not be counted by Stop.
 await ev('window.__east=31');await push(9,3,5,3);
 await ev('window.__failSave=true');await tap('.gps-stop');await wait("Boolean(document.querySelector('.gps-stop:not(:disabled)'))");
 const stopped=await draft();assert.ok(stopped.meters>100&&stopped.meters<=120);assert.equal(stopped.seconds,43);assert.equal(stopped.laps.length,2);assert.equal(stopped.recoveries.length,1);
 const points=stopped.route.segments.flat();assert.ok(points.every(p=>Math.abs((p[0]+74)*111194.92664455873*Math.cos(40*Math.PI/180))<0.01),'no displaced point enters saved route');
 await ev('window.__failSave=false');await tap('.gps-stop');await wait("Boolean(document.querySelector('.gps-recordings'))&&!localStorage.getItem('t4l:gps-draft')");
 const saved=await ev("JSON.parse(localStorage.getItem('t4l:2026-12-07')).gpsWorkouts[0]");assert.equal(saved.meters,stopped.meters);assert.equal(saved.seconds,43);assert.equal(saved.id,stopped.recordingId);
 await tap('.finish-button');await wait('Boolean(window.__backup)');const backup=await ev("window.__backup.sessions.find(s=>s.date==='2026-12-07').gpsWorkouts[0]");assert.deepEqual(backup,saved);
 assert.equal(await ev('document.documentElement.scrollWidth<=innerWidth'),true);
 console.log(`PASS ${width}x${height}: ${width===393?'stale':'offset'} first fix on Start/Resume, 31m excursion and return, bad final point; timer 43s; no displaced route coordinates; normal pace; single-ID save failure/retry and exact backup.`);

 }finally{await call('Target.disposeBrowserContext',{browserContextId});}
}
socket.close();
