import {gpsDistance,gpsStep,type GpsPoint} from './gps-math';
export type TrackFixState={initial:GpsPoint[];anchor:GpsPoint|null;pending:GpsPoint|null;lastAt:number|null};
export const newTrackFixState=():TrackFixState=>({initial:[],anchor:null,pending:null,lastAt:null});
// Device speed supplies additional evidence: geometry alone cannot distinguish a
// genuine shuttle/U-turn from an out-and-back location error. Missing/zero
// device speed is deliberately not treated as proof of an erroneous fix.
function contradictsSpeed(a:GpsPoint,b:GpsPoint){
 const seconds=(b.timestamp-a.timestamp)/1000;
 const speeds=[a.speed,b.speed].filter((v):v is number=>v!==null&&Number.isFinite(v)&&v>0.5&&v<=12);
 if(seconds<=0||!speeds.length)return false;
 return gpsDistance(a,b)>Math.max(12,Math.max(...speeds)*seconds*1.75+Math.min(a.accuracy,b.accuracy)*0.5);
}
function badMiddle(a:GpsPoint,b:GpsPoint,c:GpsPoint){
 const ab=gpsDistance(a,b),bc=gpsDistance(b,c),ac=gpsDistance(a,c);
 return Math.min(ab,bc)>=6&&ab+bc-ac>=12&&ac<(ab+bc)*0.65&&(contradictsSpeed(a,b)||contradictsSpeed(b,c));
}
function badFirst(a:GpsPoint,b:GpsPoint,c:GpsPoint){
 const ab=gpsDistance(a,b),bc=gpsDistance(b,c),ac=gpsDistance(a,c);
 const cosine=ab>0&&bc>0?(ac*ac-ab*ab-bc*bc)/(2*ab*bc):1;
 return ab>15&&ab>=bc*2&&cosine<Math.cos(75*Math.PI/180)&&contradictsSpeed(a,b);
}
export function flushTrackFixes(state:TrackFixState):GpsPoint[]{
 if(state.anchor&&state.pending)return contradictsSpeed(state.anchor,state.pending)?[]:[state.pending];
 if(state.initial.length===2&&contradictsSpeed(state.initial[0],state.initial[1]))return [state.initial[1]];
 return state.initial.slice();
}
// Hold one fix until the next can corroborate it. This affects distance/map
// acceptance only; elapsed time always starts immediately at the user's tap.
export function filterTrackFix(state:TrackFixState,point:GpsPoint,startedAt:number,now:number){
 const empty={state,points:[] as GpsPoint[],rejected:true,gap:false};
 if(!gpsStep(null,point,'Run').accepted||point.timestamp<startedAt-1000||now-point.timestamp>5000||point.timestamp-now>1000||(state.lastAt!==null&&point.timestamp<=state.lastAt))return empty;
 if(state.lastAt!==null&&point.timestamp-state.lastAt>30000){
  return {state:{...newTrackFixState(),initial:[point],lastAt:point.timestamp},points:flushTrackFixes(state),rejected:false,gap:true};
 }
 if(!state.anchor){
  const initial=[...state.initial,point];
  if(initial.length<3)return {state:{...state,initial,lastAt:point.timestamp},points:[],rejected:false,gap:false};
  const [a,b,c]=initial;
  if(badMiddle(a,b,c))return {state:{initial:[],anchor:a,pending:c,lastAt:point.timestamp},points:[a],rejected:false,gap:false};
  if(badFirst(a,b,c))return {state:{initial:[],anchor:b,pending:c,lastAt:point.timestamp},points:[b],rejected:false,gap:false};
  return {state:{initial:[],anchor:b,pending:c,lastAt:point.timestamp},points:[a,b],rejected:false,gap:false};
 }
 if(!state.pending)return {state:{...state,pending:point,lastAt:point.timestamp},points:[],rejected:false,gap:false};
 const reject=badMiddle(state.anchor,state.pending,point);
 return {state:{initial:[],anchor:reject?state.anchor:state.pending,pending:point,lastAt:point.timestamp},points:reject?[]:[state.pending],rejected:false,gap:false};
}
