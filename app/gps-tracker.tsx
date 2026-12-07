import {filterTrackFix,flushTrackFixes,newTrackFixState} from './track-fix-filter';
import {TrackerWeather} from './tracker-weather';
import {GpsSplitsTable} from './gps-splits-table';
import {beginRepeat,endRepeat,currentRepeat,lapProgress,lapRecoverySeconds,continuedLapDraft,splitTime,trackPaceDistanceMeters,type LapProgress} from './gps-laps';
import {readGpsRecovery,writeGpsRecovery,clearGpsRecovery} from './gps-recovery';
import {appendRoute,cleanRoute,locateRoute,type GpsRoute} from './gps-route';
import {GpsRouteMap} from './gps-route-map';
import {autoPauseStep,newAutoPauseState} from './gps-auto-pause';
import {editGpsWorkout,gpsEditDistance} from './gps-edit';
import {useCallback,useEffect,useRef,useState} from 'react';
import {gpsStep,gpsTime,gpsUnits,gpsPace,gpsResumeStep,newGpsResumeState,rollingWindowSpeed,livePaceDistance,GPS_ACTIVITIES,isGpsActivity,gpsUsesPace,type GpsActivity,type GpsPoint,type GpsWorkout,type GpsLap} from './gps-math';
type Draft={date:string;activity:GpsActivity;startedAt:string;seconds:number;meters:number;maxSpeed:number;gaps:number;route?:GpsRoute;laps?:GpsLap[];lapMode?:boolean;recoveries?:GpsWorkout['recoveries'];lapProgress?:LapProgress;ready?:boolean;recordingId?:string;finishedAt?:string};
const key='t4l:gps-draft';
export function useGpsTracker(onSave:(date:string,workout:GpsWorkout,change?:'edit'|'route'|'delete')=>Promise<GpsWorkout|void>,recoveryReady=true,findSaved?:(date:string,id:string)=>Promise<GpsWorkout|undefined>) {
 const [draft,setDraft]=useState<Draft|null>(null);const ref=useRef<Draft|null>(null);const [running,setRunning]=useState(false);const [pending,setPending]=useState(false);const [saving,setSaving]=useState(false);const savingRef=useRef(false);const [notice,setNotice]=useState('');const [saved,setSaved]=useState<GpsWorkout|null>(null);const [savedDate,setSavedDate]=useState<string|null>(null);const [speed,setSpeed]=useState<number|null>(null);const [held,setHeld]=useState(false);const [unit,setUnit]=useState<'mi'|'km'>('mi');
 const [position,setPosition]=useState<GpsPoint|null>(null);const [smoothedSpeed,setSmoothedSpeed]=useState<number|null>(null);const paceSamples=useRef<Array<{timestamp:number;meters:number}>>([]);const [lapMode,setLapModeState]=useState(false);
 const [autoPaused,setAutoPaused]=useState(false);const motion=useRef(newAutoPauseState());const resumeMotion=useRef(newGpsResumeState());const [autoPauseEnabled,setAutoPauseEnabledState]=useState(()=>{try{return localStorage.getItem('t4l:gps-auto-pause')!=='false';}catch{return true;}});const autoEnabled=useRef(autoPauseEnabled);
 const watch=useRef<number|null>(null);const generation=useRef(0);const stationarySince=useRef<number|null>(null);const routeEdits=useRef(new Map<string,number>());const savedRef=useRef<GpsWorkout|null>(null);const onSaveRef=useRef(onSave);onSaveRef.current=onSave;const last=useRef<GpsPoint|null>(null);const clock=useRef<number|null>(null);const fixAt=useRef(0);const signalTimestamp=useRef<number|undefined>(undefined);
 const flushPoints=useRef<(()=>void)|null>(null);
 const saveQueue=useRef<Promise<unknown>>(Promise.resolve());const pendingFinish=useRef<GpsWorkout|null>(null);
 const [recoverySeconds,setRecoverySeconds]=useState(0);
 const saveWorkout=(date:string,workout:GpsWorkout,change?:'edit'|'route'|'delete')=>{const pending=saveQueue.current.catch(()=>{}).then(()=>onSaveRef.current(date,workout,change));saveQueue.current=pending;return pending;};
 const persist=(d:Draft|null,write=true)=>{ref.current=d;setDraft(d);if(!write)return;try{if(d)localStorage.setItem(key,JSON.stringify(d));else localStorage.removeItem(key);}catch{setNotice('Device storage is unavailable. Keep this page open until you save totals.');}};
 const nowAge=()=>Date.now()-fixAt.current;
 const stop=(at=Date.now())=>{const flush=flushPoints.current;flushPoints.current=null;flush?.();generation.current++;motion.current=newAutoPauseState();resumeMotion.current=newGpsResumeState();setAutoPaused(false);if(watch.current!==null){const id=watch.current;watch.current=null;try{navigator.geolocation.clearWatch(id);}catch{/* Invalidate callbacks even if the native watch cleanup fails. */}}if(clock.current!==null&&ref.current){persist({...ref.current,seconds:ref.current.seconds+Math.max(0,(at-clock.current)/1000)});}clock.current=null;last.current=null;signalTimestamp.current=undefined;setSpeed(null);setSmoothedSpeed(null);paceSamples.current=[];setHeld(false);stationarySince.current=null;setRunning(false);setPending(false);};
 useEffect(()=>{try{const raw=localStorage.getItem(key);if(raw){const d=JSON.parse(raw);if(/^\d{4}-\d{2}-\d{2}$/.test(d.date)&&isGpsActivity(d.activity)&&Number.isFinite(Date.parse(d.startedAt))&&['seconds','meters','maxSpeed','gaps'].every(k=>Number.isFinite(d[k])&&d[k]>=0)){d.route=cleanRoute(d.route);d.lapMode=Boolean(d.lapMode||d.laps?.length);if(d.lapMode)d.lapProgress=lapProgress(d);ref.current=d;setDraft(d);setRecoverySeconds(lapRecoverySeconds(d));setLapModeState(d.lapMode);setNotice('Recovered paused tracking. Resume or save your totals.');}}}catch{};const visibility=()=>{if(document.hidden&&(watch.current!==null||clock.current!==null)){stop();setNotice('Tracking paused while the app was hidden. Resume when ready.');}};document.addEventListener('visibilitychange',visibility);const pagehide=()=>{if(watch.current!==null||clock.current!==null)stop();};window.addEventListener('pagehide',pagehide);const interval=window.setInterval(()=>{if(clock.current!==null&&ref.current){const now=Date.now();persist({...ref.current,seconds:ref.current.seconds+Math.max(0,(now-clock.current)/1000)},Math.floor(now/1000)%5===0);clock.current=now;if(now-fixAt.current>5000)setHeld(true);}else if(watch.current!==null&&nowAge()>5000)setHeld(true);setRecoverySeconds(lapRecoverySeconds(ref.current));},1000);return()=>{stop();clearInterval(interval);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',pagehide);};},[]);
 // Keep the last stopped recording until a subsequent load confirms it exists.
 // This also protects a reload between a completed save and its UI update.
 const recoveryChecked=useRef(false);
 useEffect(()=>{
  if(!recoveryReady||recoveryChecked.current)return;
  recoveryChecked.current=true;
  if(ref.current)return;
  const receipt=readGpsRecovery();if(!receipt)return;
  void (async()=>{
   let confirmed:GpsWorkout|undefined;
   try{confirmed=await findSaved?.(receipt.date,receipt.workout.id);}catch{}
   if(ref.current)return;
   if(confirmed){setSaved(confirmed);savedRef.current=confirmed;setSavedDate(receipt.date);try{clearGpsRecovery(confirmed.id);}catch{}return;}
   const w=receipt.workout;
   persist({date:receipt.date,activity:w.activity,startedAt:w.startedAt,seconds:w.seconds,meters:w.meters,maxSpeed:w.maxSpeed,gaps:w.gaps,route:w.route,laps:w.laps,lapMode:Boolean(w.lapMode||w.laps?.length),recoveries:w.recoveries,lapProgress:{repeatStart:null,recoveryStartedAt:null},recordingId:w.id});
   setLapModeState(Boolean(w.lapMode||w.laps?.length));
   pendingFinish.current=w;
   setNotice('Recovered your stopped recording. Your time, distance and route are kept. Tap Stop & save to try again.');
  })();
 },[recoveryReady]);
 useEffect(()=>{if(!running)return;let cancelled=false;let lock:{release:()=>Promise<void>}|undefined;const wake=navigator as Navigator & {wakeLock?:{request:(type:string)=>Promise<{release:()=>Promise<void>}>}};wake.wakeLock?.request('screen').then(result=>{if(cancelled)void result.release();else lock=result;}).catch(()=>{});return()=>{cancelled=true;void lock?.release();};},[running]);
 function prepare(date:string,activity:GpsActivity) {
  if(clock.current!==null||watch.current!==null||savingRef.current||ref.current)return;
  persist({date,activity,startedAt:new Date().toISOString(),seconds:0,meters:0,maxSpeed:0,gaps:0,laps:[],recoveries:[],lapMode,ready:true});
  setSaved(null);savedRef.current=null;setPosition(null);setSpeed(null);setHeld(false);setNotice('Ready for your next workout. Tap Start timer when you begin.');
 }
 function start(date:string,activity:GpsActivity) {
  if(clock.current!==null||watch.current!==null||savingRef.current)return;
  if(ref.current&&!ref.current.ready&&ref.current.date!==date){setNotice(`Save or open the unfinished recording for ${ref.current.date} before starting another day.`);return;}
  if(!navigator.geolocation){setNotice('Location tracking is unavailable on this device.');return;}
  const now=Date.now();const token=++generation.current;
  if(!ref.current)persist({date,activity,startedAt:new Date(now).toISOString(),seconds:0,meters:0,maxSpeed:0,gaps:0,laps:[],recoveries:[],lapMode});
  else if(ref.current.ready)persist({...ref.current,date,ready:false,startedAt:new Date(now).toISOString()});
  if(ref.current?.finishedAt)persist({...ref.current,finishedAt:undefined});
  if(ref.current?.lapMode)persist(beginRepeat(ref.current,new Date(now).toISOString()));
  setRecoverySeconds(0);
  motion.current=newAutoPauseState();resumeMotion.current=newGpsResumeState();setAutoPaused(false);clock.current=now;fixAt.current=now;setSaved(null);savedRef.current=null;setSpeed(null);setHeld(false);stationarySince.current=null;
  pendingFinish.current=null;setRunning(true);setPending(true);setNotice('Timer started. Waiting for GPS; distance begins with a reliable fix.');last.current=null;signalTimestamp.current=undefined;
  const processPoint=(point:GpsPoint)=>{
   if(token!==generation.current||!ref.current)return;
   const step=gpsStep(last.current,point,ref.current.activity,signalTimestamp.current);
   if(!step.accepted){motion.current={...motion.current,lowSince:null,lastAt:null};resumeMotion.current=newGpsResumeState();setHeld(true);setNotice(motion.current.paused?'Auto-paused. Waiting for reliable GPS before resuming.':'GPS signal is weak. Timer continues; showing the last known pace or speed.');return;}
   setPosition(point);setPending(false);
   const now=Date.now();const nativeSpeed=point.speed!==null&&Number.isFinite(point.speed)&&point.speed>=0&&point.speed<=(ref.current.activity==='Bike'?55:20)?point.speed:null;
   const resume=motion.current.paused?gpsResumeStep(resumeMotion.current,point,now,ref.current.activity):null;
   if(resume)resumeMotion.current=resume.state;
   const decision=autoPauseStep(motion.current,{at:point.timestamp,now,speed:resume?resume.speed:(step.speed!==null&&step.speed>0?step.speed:nativeSpeed??step.speed),reliable:!step.gap&&point.accuracy<=20&&(!resume||resume.reliable),moving:resume?resume.moving:step.meters>0},autoEnabled.current&&!ref.current.lapMode);
   motion.current=decision.state;
   if(decision.transition==='pause'){
    resumeMotion.current=gpsResumeStep(newGpsResumeState(),point,now,ref.current.activity).state;
    if(clock.current!==null)persist({...ref.current,seconds:ref.current.seconds+Math.max(0,(now-clock.current)/1000)});
    clock.current=null;setAutoPaused(true);setSpeed(0);setHeld(false);
   }else if(decision.transition==='resume'){
    resumeMotion.current=newGpsResumeState();clock.current=now;setAutoPaused(false);last.current=null;signalTimestamp.current=undefined;
   }
   const paused=motion.current.paused;
   const route=!paused&&(!last.current||step.meters>0||step.gap)?appendRoute(ref.current.route,[point.longitude,point.latitude],!last.current||step.gap||decision.transition==='resume'):ref.current.route;
   const meters=paused||decision.transition==='resume'?0:step.meters;
   const paceMeters=ref.current.lapMode?livePaceDistance(ref.current.meters,last.current,point,meters,paused||step.gap||decision.transition==='resume'):ref.current.meters+meters;
   signalTimestamp.current=point.timestamp;if(paused||!last.current||step.meters>0||step.gap)last.current=point;fixAt.current=now;
   const detectedSpeed=decision.transition==='resume'?(resume?.speed??step.speed):step.speed;
   if(paused){setSpeed(0);setSmoothedSpeed(0);paceSamples.current=[];setHeld(false);}
   else{
    const cumulative=paceMeters;const sampleAt=point.timestamp;
    if(step.gap||decision.transition==='resume')paceSamples.current=[];
    paceSamples.current=[...paceSamples.current.filter(sample=>sampleAt-sample.timestamp<=12000),{timestamp:sampleAt,meters:cumulative}];
    const windowSeconds=ref.current.lapMode?5:8;
    const rolling=rollingWindowSpeed(paceSamples.current,windowSeconds);
    setSmoothedSpeed(rolling&&rolling>0.15?rolling:null);
    if(detectedSpeed!==null&&detectedSpeed>0){setSpeed(detectedSpeed);setHeld(false);stationarySince.current=null;}
    else if(detectedSpeed===0){stationarySince.current??=ref.current.lapMode?point.timestamp:now;if(now-stationarySince.current>=4000){setSpeed(0);if(ref.current.lapMode)setSmoothedSpeed(null);setHeld(false);}else setHeld(true);}
    else{stationarySince.current=null;setHeld(true);}
   }
   persist({...ref.current,route,meters:ref.current.meters+meters,maxSpeed:Math.max(ref.current.maxSpeed,paused?0:step.speed||0),gaps:ref.current.gaps+(step.gap?1:0)});
   setNotice(paused?'Auto-paused · Waiting for movement.':decision.transition==='resume'?'Movement detected · Recording resumed.':step.gap?'GPS gap detected; the missing route segment was not counted.':'GPS connected');
  };
  const useFilter=Boolean(ref.current?.lapMode&&gpsUsesPace(ref.current.activity));
  let filterState=newTrackFixState();
  flushPoints.current=useFilter?()=>{for(const point of flushTrackFixes(filterState))processPoint(point);filterState=newTrackFixState();}:null;
  try{watch.current=navigator.geolocation.watchPosition(position=>{
   if(token!==generation.current||!ref.current)return;
   const point={latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy,timestamp:position.timestamp,speed:position.coords.speed,heading:position.coords.heading??undefined};
   if(!useFilter){processPoint(point);return;}
   const result=filterTrackFix(filterState,point,now,Date.now());filterState=result.state;
   for(const confirmed of result.points)processPoint(confirmed);
   if(result.gap){paceSamples.current=[];setSmoothedSpeed(null);setHeld(true);}
   if(result.rejected){setHeld(true);setNotice('GPS signal is weak. Timer continues; waiting for a reliable location.');}
  },error=>{
   if(token!==generation.current)return;
   if(error.code===1){stop();setNotice('Location permission denied. Allow location in Safari settings to track.');}
   else{
    // iOS can deliver a transient POSITION_UNAVAILABLE/timeout after returning
    // from Camera or Photos. End that native watch so the action becomes an
    // honest, tappable Resume timer instead of a stuck Pause/Waiting state.
    // stop() preserves the accumulated draft and invalidates late callbacks.
    stop();
    setHeld(true);
    setNotice(motion.current.paused?'Auto-paused. GPS was unavailable; tap Resume timer to try again.':'GPS was unavailable; tap Resume timer to try again.');
   }
  },{enableHighAccuracy:true,maximumAge:0,timeout:15000});}
  catch{stop();setNotice('Could not start GPS. Your totals are paused; try again.');}
 }
 async function finish():Promise<GpsWorkout|null>{
  if(!ref.current||ref.current.ready||savingRef.current)return null;
  const stoppedAt=Date.now();
  savingRef.current=true;setSaving(true);stop(stoppedAt);setNotice('Timer stopped. Saving your workout…');
  try{
   const d=endRepeat(ref.current!,new Date(stoppedAt).toISOString(),false);const result:GpsWorkout=pendingFinish.current||{id:d.recordingId||crypto.randomUUID(),activity:d.activity,startedAt:d.startedAt,endedAt:d.finishedAt||new Date(stoppedAt).toISOString(),seconds:d.seconds,meters:d.meters,maxSpeed:d.maxSpeed,gaps:d.gaps,route:d.route,laps:d.laps,lapMode:d.lapMode,recoveries:d.recoveries};pendingFinish.current=result;persist({...d,recordingId:result.id,finishedAt:result.endedAt});
   try{writeGpsRecovery(d.date,result);}catch{/* The paused draft remains until the session write succeeds. */}
   await saveWorkout(d.date,result);setSaved(result);savedRef.current=result;setSavedDate(d.date);pendingFinish.current=null;persist(null);setNotice(result.laps?.length?'Workout saved. Continue repeats to add to this same session, or record a new workout.':'Workout saved. Record another workout when you are ready.');
   // Place lookup must never delay the stop button or the next interval.
   if(result.route&&!result.route.locationLabel){const revision=routeEdits.current.get(result.id)||0;void locateRoute(result.route).then(async route=>{
    if(!route.locationLabel||(routeEdits.current.get(result.id)||0)!==revision)return;
    const proposed={...result,route};const updated=(await saveWorkout(d.date,proposed,'route'))||proposed;
    if(savedRef.current?.id===result.id){setSaved(updated);savedRef.current=updated;}
   }).catch(()=>{/* Totals and route are already saved; labels can be edited. */});}
   return result;
  }catch{setNotice('Could not save totals. Your timer is stopped and tracking is kept; try again.');return null;}
  finally{savingRef.current=false;setSaving(false);}
 }
 function continueWorkout(date:string,workout:GpsWorkout) {
  if(ref.current||savingRef.current||clock.current!==null||watch.current!==null)return false;
  const continued=continuedLapDraft(workout,date,new Date().toISOString());
  if(!continued)return false;
  persist(continued);setLapModeState(true);start(date,workout.activity);
  return true;
 }
 function setLapMode(enabled:boolean){if(ref.current&&!ref.current.ready)return;setLapModeState(enabled);if(ref.current)persist({...ref.current,lapMode:enabled});}
 function pauseTracker(){const wasRunning=clock.current!==null,at=Date.now();stop(at);const d=ref.current;if(wasRunning&&d?.lapMode&&!d.ready){persist(endRepeat(d,new Date(at).toISOString()));setRecoverySeconds(0);}setNotice(d?.lapMode?'Repeat recorded. Recovery pause started; tap Resume when ready.':'Timer paused. Tap Resume when ready.');}
 const setRouteLabel=useCallback((label:string)=>{if(ref.current?.route)persist({...ref.current,route:{...ref.current.route,locationLabel:label}});},[]);
 const updateSavedLabel=useCallback(async(date:string,workout:GpsWorkout,label:string)=>{routeEdits.current.set(workout.id,(routeEdits.current.get(workout.id)||0)+1);const next={...workout,route:{...workout.route!,locationLabel:label}};try{const updated=(await saveWorkout(date,next,'route'))||next;if(savedRef.current?.id===workout.id){setSaved(updated);savedRef.current=updated;setSavedDate(date);}}catch{setNotice('Could not save map label. Try again.');}},[]);
 const setAutoPauseEnabled=(enabled:boolean)=>{
  autoEnabled.current=enabled;setAutoPauseEnabledState(enabled);try{localStorage.setItem('t4l:gps-auto-pause',String(enabled));}catch{}
  if(!enabled&&motion.current.paused&&watch.current!==null){motion.current=newAutoPauseState();resumeMotion.current=newGpsResumeState();setAutoPaused(false);clock.current=Date.now();last.current=null;signalTimestamp.current=undefined;setHeld(false);setNotice('Auto-pause off · Recording resumed.');}
  else if(!motion.current.paused){motion.current=newAutoPauseState();resumeMotion.current=newGpsResumeState();}
 };
 const changeActivity=(activity:GpsActivity)=>{if(ref.current&&clock.current===null&&!savingRef.current){persist({...ref.current,activity});setNotice('Activity updated. Resume when ready.');}};
 const clearPreparation=(date:string)=>{if(ref.current?.ready&&ref.current.date===date)persist(null);};
 const updateSavedWorkout=async(date:string,workout:GpsWorkout)=>{
  if(savingRef.current||clock.current!==null||watch.current!==null)return false;
  savingRef.current=true;setSaving(true);
  try{const updated=(await saveWorkout(date,workout,'edit'))||workout;if(savedRef.current?.id===workout.id){setSaved(updated);savedRef.current=updated;}if(readGpsRecovery()?.workout.id===workout.id)try{writeGpsRecovery(date,updated);}catch{}setNotice('Recording updated.');return true;}
  catch{setNotice('Could not save changes. Your recording is unchanged. Try again.');return false;}
  finally{savingRef.current=false;setSaving(false);}
 };
 const deleteSavedWorkout=async(date:string,workout:GpsWorkout)=>{
  if(savingRef.current||clock.current!==null||watch.current!==null)return false;
  savingRef.current=true;setSaving(true);
  const receipt=readGpsRecovery();
  try{clearGpsRecovery(workout.id);await saveWorkout(date,workout,'delete');routeEdits.current.set(workout.id,(routeEdits.current.get(workout.id)||0)+1);if(savedRef.current?.id===workout.id){setSaved(null);savedRef.current=null;setSavedDate(null);}setNotice('Recording deleted.');return true;}
  catch{if(receipt?.workout.id===workout.id)try{writeGpsRecovery(receipt.date,receipt.workout);}catch{}setNotice('Could not delete recording. Try again.');return false;}
  finally{savingRef.current=false;setSaving(false);}
 };
 return {continueWorkout,position,lapMode:draft?.lapMode??lapMode,recoverySeconds,autoPaused,smoothedSpeed,autoPauseEnabled,setAutoPauseEnabled,changeActivity,clearPreparation,updateSavedWorkout,deleteSavedWorkout,setRouteLabel,updateSavedLabel,setLapMode,draft,saved,savedDate,running,pending,saving,notice,speed,held,unit,setUnit,prepare,start,pause:pauseTracker,finish,discard:()=>{stop();const id=ref.current?.recordingId;if(id)try{clearGpsRecovery(id);}catch{setNotice('Could not discard tracking. Your totals are kept.');return;}persist(null);setSaved(null);setPosition(null);setNotice("Unsaved GPS tracking discarded. Saved workouts are unchanged.");}};
}
function RecoveryClock({seconds}:{seconds:number}) {
 return <section className="gps-recovery-clock"><dt>Rest time</dt><dd role="timer" aria-label="Rest time" aria-live="off">{splitTime(Math.floor(seconds)).split('.')[0]}</dd><small>Counting until Resume</small></section>;
}
function TrackerIcon({name}:{name:'play'|'pause'|'stop'|'edit'|'plus'|'trash'}) {
 return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{name==='play'?<path d="m8 5 11 7-11 7Z" fill="currentColor" stroke="none"/>:name==='pause'?<><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/></>:name==='stop'?<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" stroke="none"/>:name==='trash'?<><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></>:name==='plus'?<path d="M12 5v14M5 12h14"/>:<><path d="m15 4 5 5M4 20l5-1L21 7a2 2 0 0 0-5-5L4 14Z"/></>}</svg>;
}
function RecordingEditor({workout,unit,onSave,onDelete,onCancel}:{workout:GpsWorkout;unit:'mi'|'km';onSave:(workout:GpsWorkout)=>Promise<boolean>;onDelete:()=>Promise<boolean>;onCancel:()=>void}) {
 const editorRef=useRef<HTMLFormElement>(null);
 useEffect(()=>{const frame=requestAnimationFrame(()=>editorRef.current?.scrollIntoView({block:'start',behavior:'smooth'}));return()=>cancelAnimationFrame(frame);},[]);
 const [activity,setActivity]=useState(workout.activity),[distance,setDistance]=useState(gpsEditDistance(workout,unit)),[duration,setDuration]=useState(gpsTime(workout.seconds)),[saving,setSaving]=useState(false),[error,setError]=useState(''),[confirmDelete,setConfirmDelete]=useState(false);
 return <form ref={editorRef} className="gps-recording-editor" aria-label="Edit saved recording" onSubmit={async event=>{event.preventDefault();if(saving)return;try{const next=editGpsWorkout(workout,{activity,distance,duration},unit);setSaving(true);setError('');if(!await onSave(next))setError('Changes could not be saved. Try again.');}catch(error){setError(error instanceof Error?error.message:'Check the recording details.');}finally{setSaving(false);}}}>
  <fieldset disabled={saving}><legend>Edit recording</legend><label>Activity<select aria-label="Activity" value={activity} onChange={event=>setActivity(event.target.value as GpsActivity)}>{GPS_ACTIVITIES.map(option=><option key={option}>{option}</option>)}</select></label><div className="gps-edit-totals"><label>Distance ({unit})<input inputMode="decimal" value={distance} onChange={event=>setDistance(event.target.value)} required/></label><label>Duration (hh:mm:ss)<input value={duration} onChange={event=>setDuration(event.target.value)} placeholder="00:25:30" required/></label></div><p>Updates this recording’s totals. Your route stays as recorded.</p>{error&&<p role="alert">{error}</p>}<div className="gps-edit-actions"><button type="submit">{saving?'Saving…':'Save changes'}</button><button type="button" onClick={onCancel}>Cancel</button></div><div className="gps-delete-zone">{confirmDelete?<><p>Delete this {workout.activity.toLowerCase()} recording and its route? This cannot be undone.</p><div className="gps-edit-actions"><button type="button" className="gps-delete-recording" onClick={async()=>{if(saving)return;setSaving(true);setError('');try{if(!await onDelete())setError('Recording could not be deleted. Try again.');}catch{setError('Recording could not be deleted. Try again.');}finally{setSaving(false);}}}>Yes, delete</button><button type="button" onClick={()=>setConfirmDelete(false)}>Keep recording</button></div></>:<button type="button" className="gps-delete-recording" onClick={()=>setConfirmDelete(true)}><TrackerIcon name="trash"/>Delete recording</button>}</div></fieldset>
 </form>;
}
function GpsFeatureGraphic() {
 return <svg viewBox="0 0 96 90" fill="none" aria-hidden="true" focusable="false" strokeLinecap="round" strokeLinejoin="round">
  <g stroke="currentColor" strokeWidth="1.8" transform="translate(7 10) scale(1.35)"><circle cx="15" cy="4" r="2"/><path d="m8 10 4-3 4 4 4-2M12 7l-2 7 5 3 1 5M10 14l-4 6H2M8 10l-3 4"/></g>
  <g stroke="currentColor" strokeWidth="2"><circle cx="52" cy="36" r="10"/><circle cx="80" cy="36" r="10"/><path d="m52 36 9-17 9 17H52m9-17h13m-4 17 7-24 3 24M57 18h9m7-6h8l3 5"/></g>
  <path d="M8 59h80M34 49v33m33-32v32" stroke="currentColor" strokeOpacity=".12" strokeWidth="1.5"/>
  <path d="M15 70c10-19 23 12 36-2s23-11 31-4" stroke="#e4ad76" strokeWidth="2.6" strokeDasharray="4 4"/>
  <circle cx="15" cy="70" r="4" fill="#fffaf2" stroke="#203449" strokeWidth="2"/><rect x="78" y="60" width="8" height="8" rx="1" fill="#e4ad76"/>
 </svg>;
}
export function GpsTracker({tracker,date,savedWorkouts=[],readOnly=false,onEditWorkout,onViewSaved}:{tracker:ReturnType<typeof useGpsTracker>;date:string;savedWorkouts?:GpsWorkout[];readOnly?:boolean;onEditWorkout?:()=>void;onViewSaved?:(date:string)=>void}) {
 const [fullscreen,setFullscreen]=useState(false);const triggerRef=useRef<HTMLButtonElement>(null),screenRef=useRef<HTMLDetailsElement>(null);const [screenHeight,setScreenHeight]=useState(()=>typeof window==='undefined'?800:window.visualViewport?.height||window.innerHeight);const [portraitBlocked,setPortraitBlocked]=useState(false);
 const [activity,setActivity]=useState<GpsActivity>('Run'),[editingId,setEditingId]=useState<string|null>(null);const t=tracker;const offDateSaved=t.savedDate&&t.savedDate!==date&&!t.draft?t.saved:null;const completed=(t.savedDate===date?t.saved:null)||savedWorkouts.at(-1);const data=t.draft||completed;const totals=gpsUnits(data?.meters||0,data?.seconds||0,t.unit);const isRun=gpsUsesPace(data?.activity||activity);const metricUnit=isRun?`min/${t.unit==='mi'?'mile':'km'}`:t.unit==='mi'?'mph':'km/h';const average=isRun?gpsPace(data?.seconds?data.meters/data.seconds:null,t.unit):totals.average;const current=isRun?(()=>{const raw=t.draft?.lapMode?t.smoothedSpeed:(t.smoothedSpeed??t.speed); if(!raw||raw<=0)return '—'; const seconds=Math.round((t.unit==='mi'?1609.344:1000)/raw/5)*5; return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;})():t.speed===null?'—':(t.speed*3600/(t.unit==='mi'?1609.344:1000)).toFixed(1);
 const recordings=t.savedDate===date&&t.saved&&!savedWorkouts.some(item=>item.id===t.saved!.id)?[...savedWorkouts,t.saved]:savedWorkouts;
 const resultsRef=useRef<HTMLElement>(null),hadDraft=useRef(Boolean(t.draft));
 useEffect(()=>{const finished=hadDraft.current&&!t.draft&&t.saved;hadDraft.current=Boolean(t.draft);if(!finished)return;setFullscreen(false);requestAnimationFrame(()=>requestAnimationFrame(()=>{resultsRef.current?.focus({preventScroll:true});resultsRef.current?.scrollIntoView({block:'start',behavior:'instant'});}));},[Boolean(t.draft),t.saved?.id]);
 const labelHandler=useCallback((label:string)=>{if(t.draft)t.setRouteLabel(label);else if(completed)void t.updateSavedLabel(date,completed,label);},[Boolean(t.draft),t.setRouteLabel,t.updateSavedLabel,date,completed]);
 useEffect(()=>{setEditingId(null);},[readOnly,date]);
 useEffect(()=>{setFullscreen(false);},[date]);
 useEffect(()=>{if(!fullscreen)return;const resize=()=>setScreenHeight(window.visualViewport?.height||window.innerHeight);resize();document.documentElement.classList.add('gps-fullscreen-open');const frame=requestAnimationFrame(()=>screenRef.current?.querySelector<HTMLButtonElement>('.gps-fullscreen-exit')?.focus());const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();setFullscreen(false);}if(event.key==='Tab'){const items=Array.from(screenRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),summary')||[]).filter(item=>item.getClientRects().length);const first=items[0],last=items.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}}};document.addEventListener('keydown',key);window.visualViewport?.addEventListener('resize',resize);window.addEventListener('resize',resize);return()=>{cancelAnimationFrame(frame);document.documentElement.classList.remove('gps-fullscreen-open');document.removeEventListener('keydown',key);window.visualViewport?.removeEventListener('resize',resize);window.removeEventListener('resize',resize);if(screenRef.current)screenRef.current.open=true;triggerRef.current?.focus({preventScroll:true});};},[fullscreen]);
 const featureState=t.draft?(t.draft.ready?'ready':t.autoPaused?'paused':t.running?(t.pending?'waiting':'recording'):'paused'):recordings.length||offDateSaved?'saved':'idle';
 const featureLabel=t.draft?(t.draft.ready?'Ready to start':t.autoPaused?(t.pending?'Auto-paused · Waiting for GPS':'Auto-paused · Waiting for movement'):t.running?(t.pending?'Recording · Waiting for GPS':`Recording · ${t.draft.activity}`):`${t.draft.activity} paused`):offDateSaved?'Recording saved on another day':recordings.length?`${recordings.length} recording${recordings.length===1?'':'s'} saved`:'Ready to record';
 const featureAction=t.draft?(t.draft.ready?'Open tracker':t.running?'View tracker':'Resume in tracker'):recordings.length||offDateSaved?'View recordings':'Open tracker';
 useEffect(()=>{if(!fullscreen)return;const update=()=>{const height=window.visualViewport?.height||window.innerHeight;const width=window.visualViewport?.width||window.innerWidth;setPortraitBlocked(width>height+20);};update();const orientation=window.screen.orientation as ScreenOrientation & {lock?: (orientation:'portrait')=>Promise<void>;unlock?:()=>void};void orientation.lock?.('portrait').catch(()=>{});window.visualViewport?.addEventListener('resize',update);window.addEventListener('resize',update);return()=>{window.visualViewport?.removeEventListener('resize',update);window.removeEventListener('resize',update);orientation.unlock?.();setPortraitBlocked(false);};},[fullscreen]);
 const another=Boolean((completed||offDateSaved)&&!t.draft); const lapDisplay=Boolean(t.draft?t.draft.lapMode:data?.lapMode||data?.laps?.length||t.lapMode); const split=t.draft?currentRepeat(t.draft):data?.laps?.at(-1)||{seconds:0,meters:0};const recovering=Boolean(t.draft?.lapProgress?.recoveryStartedAt);const completedRepeat=recovering?t.draft?.laps?.at(-1):undefined;const finalizedSplit=Boolean(recovering||(!t.draft&&data?.laps?.length));const paceMeters=isRun&&finalizedSplit?trackPaceDistanceMeters(split.meters):split.meters;const splitAverage=isRun?gpsPace(split.seconds>0&&paceMeters?paceMeters/split.seconds:null,t.unit):totals.average;
 // An unfinished recording is owned by its original day. Do not present its
 // metrics or Resume button as today's workout when reopening on a later day.
 if(t.draft&&!t.draft.ready&&t.draft.date!==date){
  const draftDate=t.draft.date;
  return <details className="gps-card gps-other-day" open><summary>Unfinished {t.draft.activity} · {draftDate}</summary><div className="gps-body"><p>This recording belongs to {draftDate}, not the selected day. Save it to its original day before starting a new recording.</p><p>{gpsUnits(t.draft.meters,t.draft.seconds,t.unit).distance} {t.unit} · {gpsTime(t.draft.seconds)}</p><div className="gps-actions"><button type="button" className="gps-stop" disabled={t.saving} onClick={()=>void t.finish()}>{t.saving?'Saving…':`Save recording for ${draftDate}`}</button>{onViewSaved&&<button type="button" className="gps-unlock-edit" disabled={t.saving} onClick={()=>onViewSaved(draftDate)}>View unfinished workout</button>}</div>{t.notice&&!t.notice.startsWith("Recovered paused tracking")&&<p role="status">{t.notice}</p>}</div></details>;
 }
 return <details ref={screenRef} className={`gps-card${fullscreen?" gps-fullscreen":""}`} open={fullscreen||Boolean(t.draft||completed||offDateSaved)} role={fullscreen?"dialog":undefined} aria-modal={fullscreen?true:undefined} aria-label={fullscreen?"Full-screen GPS tracker":undefined}><summary className="gps-feature-summary"><div className="gps-feature-main"><span className="gps-feature-graphic"><GpsFeatureGraphic/></span><span className="gps-feature-copy"><span className="gps-feature-kicker">iPhone GPS</span><b>Track my run / walk / bike</b><small>Time, distance &amp; route map</small><small>Run & walk pace · Bike speed</small></span></div><div className="gps-feature-footer"><span className={`gps-feature-state gps-state-${featureState}`}><span aria-hidden="true">{featureState==='saved'?'✓':featureState==='paused'?'Ⅱ':featureState==='recording'||featureState==='waiting'?'●':'○'}</span><span>{featureLabel}</span></span><span className="gps-feature-action"><span className="gps-feature-closed">{featureAction}</span><span className="gps-feature-open">Hide tracker</span><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 5 7 7-7 7"/></svg></span></div></summary>
 <div className="gps-body"><div className="gps-view-toggle">{fullscreen?<><strong>{data?.activity||activity} tracker</strong><button type="button" className="gps-fullscreen-exit" onClick={()=>setFullscreen(false)}>Exit full screen</button></>:<button ref={triggerRef} type="button" onClick={()=>setFullscreen(true)}>Full screen</button>}</div>{t.draft&&t.draft.date!==date&&<p>Tracking belongs to {t.draft.date}; totals will save to that day.</p>}
 {t.saved&&t.savedDate&&t.savedDate!==date&&!t.draft&&<section className="gps-recordings" aria-label="Recording saved on another day"><h3>Recording saved</h3><p><strong>{t.saved.activity} · {gpsUnits(t.saved.meters,t.saved.seconds,t.unit).distance} {t.unit} · {gpsTime(t.saved.seconds)}</strong></p><p>Saved for {t.savedDate}. Your recording is kept on that day.</p><GpsSplitsTable workout={t.saved} unit={t.unit}/>{onViewSaved&&<button type="button" className="gps-unlock-edit" onClick={()=>onViewSaved(t.savedDate!)}>View saved workout</button>}</section>}
 <div className={`gps-options${another?' gps-saved-options':''}`}>{!another&&<label>Activity<select aria-label="Activity" disabled={t.running||t.pending||t.saving||readOnly||Boolean(completed&&!t.draft)} value={data?.activity||activity} onChange={event=>{const next=event.target.value as GpsActivity;setActivity(next);if(t.draft)t.changeActivity(next);}}>{GPS_ACTIVITIES.map(option=><option key={option}>{option}</option>)}</select></label>}<label>Units<select disabled={Boolean(editingId)} value={t.unit} onChange={event=>t.setUnit(event.target.value as 'mi'|'km')}><option value="mi">{isRun?'Miles / min/mi':'Miles / mph'}</option><option value="km">{isRun?'Kilometers / min/km':'Kilometers / km/h'}</option></select></label>{!another&&<label className="gps-lap-mode"><input type="checkbox" disabled={t.running||t.pending||t.saving||readOnly||Boolean(t.draft&&!t.draft.ready)} checked={t.lapMode} onChange={event=>t.setLapMode(event.target.checked)}/><span><b>Track laps</b><small>Pause saves each repeat; Resume starts the next one.</small></span></label>}</div>
 {!another&&<>{fullscreen&&lapDisplay?<div className={`gps-lap-live${completedRepeat?" gps-lap-recovery":""}`}><div className="gps-lap-heading"><span>TRACK LAPS</span><b>{recovering?`RESTING · NEXT ${(data?.laps?.length||0)+1}`:`REPEAT ${(data?.laps?.length||0)+1}${t.running?'':' · PAUSED'}`}</b></div><section className={`gps-lap-pace${completedRepeat?" gps-lap-completed":""}`} aria-label={completedRepeat?"Last completed split time":undefined}><dt>{completedRepeat?"Split time":"Current pace"}</dt><dd>{completedRepeat?splitTime(completedRepeat.seconds):current}{!completedRepeat&&<small> {metricUnit}</small>}</dd></section>{!recovering&&<section className="gps-lap-split-time"><dt>Split time</dt><dd>{splitTime(split.seconds)}</dd></section>}<div className={`gps-lap-secondary${recovering?'':' gps-lap-secondary-single'}`}>{recovering&&<RecoveryClock seconds={t.recoverySeconds}/>}<section><dt>{recovering?'Last split distance':'Split distance'}</dt><dd>{Math.round(split.meters)} <small>m</small></dd></section></div><section className="gps-lap-average"><dt>{completedRepeat?"Last split pace":"Split pace"}</dt><dd>{splitAverage}<small> {metricUnit}</small></dd><small className="gps-lap-overall">Overall avg {average} {metricUnit}</small></section></div>:<><dl className="gps-metrics"><div><dt>Elapsed time</dt><dd>{gpsTime(data?.seconds||0)}</dd></div><div><dt>Distance</dt><dd>{totals.distance}<small> {t.unit}</small></dd></div><div><dt>{isRun?'Current pace':'Current speed'}</dt><dd>{current}<small> {metricUnit}</small></dd></div><div className={isRun?'gps-inline-pace':undefined}><dt>{isRun?'Avg Pace:':'Average speed'}</dt><dd>{average}<small> {metricUnit}</small></dd></div></dl>{recovering&&<RecoveryClock seconds={t.recoverySeconds}/>}<label className="gps-auto-pause"><input type="checkbox" checked={t.autoPauseEnabled&&!Boolean(t.draft?.lapMode||t.lapMode)} disabled={t.saving||Boolean(t.draft?.lapMode||t.lapMode)} onChange={event=>t.setAutoPauseEnabled(event.target.checked)}/><span><b>Auto-pause</b><small>{t.draft?.lapMode||t.lapMode?'Off in Track laps; use Pause and Resume for recovery.':'Pause after 4 seconds near a standstill. Resume with movement.'}</small></span></label></>}</>}
 {!another&&<div className="gps-actions">{t.running||t.pending?<button key="timer-toggle" type="button" className={`gps-pause${t.draft?.lapMode?" gps-repeat-toggle":""}`} disabled={t.saving||readOnly} onClick={t.pause}><TrackerIcon name="pause"/><span>{t.draft?.lapMode?<><b>Pause</b><small>End repeat · start rest</small></>:"Pause timer"}</span></button>:<button key="timer-toggle" type="button" className={`gps-start${t.draft?.lapMode?' gps-repeat-toggle':''}`} disabled={t.saving||readOnly||Boolean(editingId)} onClick={()=>another?t.prepare(date,(completed||offDateSaved)!.activity):t.start(date,activity)}><TrackerIcon name={another?'plus':'play'}/><span>{t.draft&&!t.draft.ready?(t.draft.lapMode?<><b>Resume</b><small>{recovering?`Start repeat ${(t.draft.laps?.length||0)+1}`:"Continue this repeat"}</small></>:"Resume timer"):"Start timer"}</span></button>}{t.draft&&!t.draft.ready&&<button key="timer-save" type="button" className="gps-stop" disabled={t.saving||readOnly||Boolean(editingId)} onClick={()=>void t.finish()}><TrackerIcon name="stop"/><span><b>{t.saving?"Saving…":"Stop & save"}</b>{t.draft?.lapMode&&<small>Finish entire workout</small>}</span></button>}</div>}
 {t.draft&&!t.running&&!t.pending&&!t.saving&&!readOnly&&<details className="gps-discard"><summary>Discard options</summary><button type="button" onClick={()=>{if(window.confirm('Discard these unsaved GPS totals? Your saved workouts will stay unchanged.'))t.discard();}}>Discard unsaved tracking</button></details>}
 {recordings.length>0&&<section ref={resultsRef} tabIndex={-1} className="gps-recordings" aria-label="Saved recordings"><h3>Saved recordings <span>{recordings.length}</span></h3><p>Saved for this day. Use Edit to correct a recording.</p>{readOnly&&onEditWorkout&&<button type="button" className="gps-unlock-edit" onClick={onEditWorkout}><TrackerIcon name="edit"/>Edit workout to change recordings</button>}{(t.running||t.pending)&&<p>Pause the timer to edit saved recordings.</p>}
 <ol>{recordings.map((item,index)=>{const distance=gpsUnits(item.meters,item.seconds,t.unit).distance;return <li key={item.id} className={editingId===item.id?'gps-editing':undefined}><div className="gps-recording-row"><span className="gps-saved-check" aria-label="Saved">✓</span><div><strong>{index+1}. {item.activity}</strong><small>{new Date(item.startedAt).toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit"})} · {distance} {t.unit} · {gpsTime(item.seconds)}</small><small className="gps-saved-average">{gpsUsesPace(item.activity)?`Avg Pace: ${gpsPace(item.seconds?item.meters/item.seconds:null,t.unit)} min/${t.unit==='mi'?'mile':'km'}`:`Average speed: ${gpsUnits(item.meters,item.seconds,t.unit).average} ${t.unit==='mi'?'mph':'km/h'}`}</small></div><button type="button" className="gps-edit-recording" aria-label={`Edit recording ${index+1}: ${item.activity}`} disabled={t.saving||t.running||t.pending||readOnly||Boolean(editingId)} onClick={()=>setEditingId(item.id)}><TrackerIcon name="edit"/><span>Edit</span></button></div><GpsSplitsTable workout={item} unit={t.unit}/>{editingId===item.id&&!readOnly&&<RecordingEditor key={`${date}-${item.id}`} workout={item} unit={t.unit} onDelete={async()=>{const deleted=await t.deleteSavedWorkout(date,item);if(deleted)setEditingId(null);return deleted;}} onCancel={()=>setEditingId(null)} onSave={async next=>{const saved=await t.updateSavedWorkout(date,next);if(saved)setEditingId(null);return saved;}}/>}</li>;})}</ol></section>}
 {another&&<div className="gps-actions gps-saved-actions">{completed?.laps?.length&&!readOnly?<button type="button" className="gps-start gps-continue-repeats" disabled={t.saving||Boolean(editingId)} onClick={()=>{if(t.continueWorkout(date,completed!))setFullscreen(true);}}><TrackerIcon name="play"/><span><b>Continue repeats</b><small>Same workout · next repeat</small></span></button>:null}<button type="button" className="gps-record-another" disabled={t.saving||readOnly||Boolean(editingId)} onClick={()=>t.prepare(date,(completed||offDateSaved)!.activity)}><TrackerIcon name="plus"/><span>Record another workout</span></button></div>}
 <div className={`gps-tracker-map${fullscreen&&Boolean(data?.lapMode||t.lapMode)?" gps-lap-map-hidden":""}`}>{fullscreen&&<TrackerWeather position={t.position} unit={t.unit}/>} {data?.route?<GpsRouteMap key={data.startedAt} route={data.route} live={Boolean(t.draft&&!t.draft.ready)} position={t.draft?t.position:null} height={fullscreen?Math.max(150,screenHeight-455):undefined} showPlace={!t.draft&&!fullscreen} onLabel={t.draft||t.saving||readOnly||fullscreen?undefined:labelHandler}/>:fullscreen&&<div className="gps-map-waiting">Your map appears with the first reliable GPS fix.</div>}</div>{t.notice&&<p role="status">{t.notice}</p>}
 </div></details>;
}
