// External Chrome; synthetic records only, in disposable browser contexts.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const endpoint=await(await fetch(`${process.env.CHROME_CDP_URL||'http://127.0.0.1:9258'}/json/version`)).json();
const socket=new WebSocket(endpoint.webSocketDebuggerUrl);await new Promise(r=>socket.addEventListener('open',r,{once:true}));
let id=0;const pending=new Map();socket.addEventListener('message',e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}});
const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{pending.set(++id,{resolve,reject});socket.send(JSON.stringify({id,method,params,sessionId}));});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
for(const [width,height] of [[375,667],[393,852],[440,956]]){
 const {browserContextId}=await call('Target.createBrowserContext');
 try{
 const {targetId}=await call('Target.createTarget',{url:'about:blank',browserContextId});const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true});
 const cdp=(m,p={})=>call(m,p,sessionId);
 const ev=async expression=>{const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
 const wait=async expression=>{for(let i=0;i<150;i++){if(await ev(expression))return;await delay(50);}throw Error('Timeout: '+expression);};
 const click=async selector=>{await ev(`document.querySelector(${JSON.stringify(selector)}).click()`);await delay(120);};
 await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Emulation.setTimezoneOverride',{timezoneId:'America/New_York'});await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
 await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`
 sessionStorage.setItem('t4l:entered-app','1');
 const RealDate=Date;let now=Number(localStorage.getItem('__clock'))||RealDate.parse('2026-11-28T15:00:00Z');
 window.Date=class extends RealDate{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};
 window.__setDay=iso=>{now=RealDate.parse(iso);localStorage.setItem('__clock',String(now));};
 if(!localStorage.getItem('__seeded')){
 localStorage.setItem('__seeded','1');
 localStorage.setItem('t4l:schedule',JSON.stringify(['rest','speed','strength','aerobic','strength','strength','endurance']));
 localStorage.setItem('t4l:2026-11-28',JSON.stringify({id:'2026-11-28',date:'2026-11-28',plannedKey:'endurance',plannedTheme:'Endurance',activity:'Bike',activities:['Bike'],notes:'Saturday bike stays Saturday',status:'partial',mobilityExercises:[],completedExercises:[],videos:[],duration:'',distance:'',effort:'moderate'}));
 localStorage.setItem('t4l:gps-draft',JSON.stringify({date:'2026-11-28',activity:'Bike',startedAt:'2026-11-28T14:00:00Z',seconds:2700,meters:16000,maxSpeed:8,gaps:0,ready:false}));
 }
 Object.defineProperty(navigator,'geolocation',{configurable:true,value:{watchPosition(success){success({coords:{latitude:38.9,longitude:-77.3,accuracy:5,speed:0},timestamp:now});return 1;},clearWatch(){}}});
 const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...args){if(window.__failSave)throw Error('Simulated write failure');return put.apply(this,args);};
 const set=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(window.__failSave&&/^t4l:\\d{4}-/.test(key))throw Error('Simulated fallback failure');return set.call(this,key,value);};
 window.showSaveFilePicker=async()=>({createWritable:async()=>({write:async blob=>window.__backup=JSON.parse(await blob.text()),close:async()=>{}})});
 `});
 await cdp('Page.navigate',{url:process.env.APP_URL||'http://127.0.0.1:5174/training-for-life/app/'});
 await wait("document.querySelector('.today-save-state')?.textContent==='Saved on this device'");
 await wait("Boolean(document.querySelector('.gps-start'))");
 if(width===375)await click('.gps-view-toggle button');
 // Simulate returning Monday after browser timers were suspended over the weekend.
 const wake=width===375?"window.dispatchEvent(new Event('focus'))":width===393?"document.dispatchEvent(new Event('visibilitychange'))":"window.dispatchEvent(new Event('pageshow'))";
 await ev(`window.__setDay('2026-11-30T13:00:00Z');${wake}`);
 await wait("Boolean(document.querySelector('.gps-other-day'))");
 await wait("document.querySelector('.today-save-state')?.textContent==='Saved on this device'");
 assert.equal(await ev("document.documentElement.classList.contains('gps-fullscreen-open')"),false);
 assert.match(await ev("document.querySelector('.gps-other-day').textContent"),/Unfinished Bike · 2026-11-28/);
 assert.equal(await ev("document.querySelector('.gps-other-day .gps-start')"),null);
 assert.equal(await ev("document.querySelector('textarea')?.value||''"),'');
 await delay(600);
 assert.equal(await ev("JSON.parse(localStorage.getItem('t4l:gps-draft')).date"),'2026-11-28');
 assert.equal(await ev("JSON.parse(localStorage.getItem('t4l:2026-11-28')).notes"),'Saturday bike stays Saturday');
 // The older workout can still be viewed without being moved to Monday.
 await click('.gps-other-day .gps-unlock-edit');
 await wait("Boolean(document.querySelector('.gps-start'))");
 assert.equal(await ev("document.querySelector('.gps-other-day')"),null);
 await ev("[...document.querySelectorAll('.bottom-nav button')].find(e=>e.textContent.trim()==='Today').click()");
 await wait("Boolean(document.querySelector('.gps-other-day'))");
 await ev("document.querySelector('.gps-other-day').scrollIntoView({block:'center'})");await delay(150);
 await writeFile(`/private/tmp/t4l-day-${width}-unfinished.png`,Buffer.from((await cdp('Page.captureScreenshot',{format:'png'})).data,'base64'));
 assert.equal(await ev('document.documentElement.scrollWidth<=innerWidth'),true);
 // A cold reload also keeps the prior draft apart from Monday.
 await cdp('Page.reload',{ignoreCache:true});
 await delay(250);await wait("Boolean(document.querySelector('.gps-other-day'))");
 // Saving the old recording must not complete either day or add it to Monday.
 await ev('window.__failSave=true');
 await click('.gps-other-day .gps-stop');
 await wait("Boolean(document.querySelector('.gps-other-day .gps-stop:not(:disabled)'))");
 assert.equal(await ev("JSON.parse(localStorage.getItem('t4l:gps-draft')).meters"),16000);
 assert.equal(await ev("JSON.parse(localStorage.getItem('t4l:gps-draft')).date"),'2026-11-28');
 await ev('window.__failSave=false');
 await click('.gps-other-day .gps-stop');
 await wait("!document.querySelector('.gps-other-day')&&Boolean(document.querySelector('.gps-record-another'))");
 const old=await ev("JSON.parse(localStorage.getItem('t4l:2026-11-28'))");assert.equal(old.gpsWorkouts.length,1);assert.equal(old.gpsWorkouts[0].meters,16000);assert.equal(old.status,'partial');assert.equal(old.notes,'Saturday bike stays Saturday');
 assert.equal(await ev("JSON.parse(localStorage.getItem('t4l:2026-11-30')||'null')?.gpsWorkouts?.length||0"),0);
 await click('.gps-record-another');await wait("Boolean(document.querySelector('.gps-start'))");
 await ev("document.querySelector('[aria-label=Activity]').value='Run';document.querySelector('[aria-label=Activity]').dispatchEvent(new Event('change',{bubbles:true}))");
 await click('.gps-start');
 const draft=await ev("JSON.parse(localStorage.getItem('t4l:gps-draft'))");assert.equal(draft.date,'2026-11-30');assert.equal(draft.activity,'Run');
 await click('.gps-pause');await click('.gps-stop');await wait("Boolean(document.querySelector('.gps-recordings'))&&!localStorage.getItem('t4l:gps-draft')");
 await click('.finish-button');await wait('Boolean(window.__backup)');
 const backup=await ev('window.__backup');assert.equal(backup.sessions.find(s=>s.date==='2026-11-28').gpsWorkouts[0].meters,16000);assert.equal(backup.sessions.find(s=>s.date==='2026-11-30').gpsWorkouts[0].activity,'Run');
 assert.equal(backup.sessions.find(s=>s.date==='2026-11-30').plannedKey,'speed');
 assert.equal(backup.sessions.find(s=>s.date==='2026-11-28').notes,'Saturday bike stays Saturday');
 for(const name of ['Plan','History','Progress','Settings','Today']){
  await ev(`[...document.querySelectorAll('.bottom-nav button')].find(e=>e.textContent.trim()===${JSON.stringify(name)}).click()`);await delay(200);
 }
 await wait("Boolean(document.querySelector('.workout-lock-banner'))");
 console.log(`PASS ${width}x${height}: wake-up Saturday→Monday, dated old draft, old-day navigation/save, separate new Run, backup date ownership`);
 }finally{await call('Target.disposeBrowserContext',{browserContextId});}
}
socket.close();
