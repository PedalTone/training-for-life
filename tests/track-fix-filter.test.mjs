import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {gpsStep} from '../app/gps-math.ts';
const require=createRequire(import.meta.url),module={exports:{}};
const compiled=await build({entryPoints:['app/track-fix-filter.ts'],bundle:true,write:false,platform:'node',format:'cjs'});
new Function('require','module','exports',compiled.outputFiles[0].text)(require,module,module.exports);
const {newTrackFixState,filterTrackFix,flushTrackFixes}=module.exports;
const point=(x,y,time,speed=3,accuracy=5)=>({latitude:40+y/111194.92664455873,longitude:-74+x/(111194.92664455873*Math.cos(40*Math.PI/180)),timestamp:100000+time*1000,speed,accuracy});
function run(points){let state=newTrackFixState();const accepted=[];for(const p of points){const next=filterTrackFix(state,p,100000,p.timestamp);state=next.state;accepted.push(...next.points);}return [...accepted,...flushTrackFixes(state)];}
function meters(points){let total=0,anchor=null,lastAt;for(const p of points){const step=gpsStep(anchor,p,'Run',lastAt);if(!step.accepted)continue;total+=step.meters;lastAt=p.timestamp;if(!anchor||step.meters>0||step.gap)anchor=p;}return total;}
test('a fresh offset first fix is not used as the new repeat anchor',()=>{
 const points=[point(40,0,0),point(0,0,1),point(3,0,2),point(6,0,3),point(9,0,4)];
 const out=run(points);assert.equal(out[0],points[1]);assert.ok(!out.includes(points[0]));assert.ok(meters(out)<10);
});
test('an early out-and-back excursion is removed before route and distance accumulation',()=>{
 const points=[point(0,0,0),point(31,4,3),point(-4,2,6),point(0,5,7),point(3,8,8)];
 const out=run(points);assert.ok(!out.includes(points[1]));assert.ok(meters(points)-meters(out)>60);
});
test('a later isolated outlier is held until the next fix corroborates the route',()=>{
 const points=[point(0,0,0),point(4,0,1),point(8,0,2),point(12,0,3),point(44,4,6),point(16,0,9),point(20,0,10)];
 const out=run(points);assert.ok(!out.includes(points[4]));assert.ok(meters(out)<25);
});
test('legitimate track curves, varying rates and faster running keep every point',()=>{
 for(const speed of [2.8,4.5,8])for(const interval of [1,4]){
  const seconds=400/speed,points=[];
  for(let t=0;t<seconds;t+=interval){const angle=t/seconds*2*Math.PI,r=400/(2*Math.PI);points.push(point(r*Math.sin(angle),r*(1-Math.cos(angle)),t,speed));}
  points.push(point(0,0,seconds,speed));const before=structuredClone(points);
  const out=run(points);assert.deepEqual(out,points);assert.equal(meters(out),meters(points));assert.deepEqual(points,before);
 }
});
test('a genuine turn consistent with device speed is preserved, including missing/zero native speed',()=>{
 for(const speed of [3,null,0]){
  const points=[point(0,0,0,speed),point(20,0,6,speed),point(0,0,12,speed),point(-4,0,13,speed)];
  assert.deepEqual(run(points),points);
 }
});
test('old cached fixes, pre-watch timestamps, future points, weak and duplicate fixes are rejected',()=>{
 const state=newTrackFixState();
 for(const [p,now] of [[point(40,0,-2),100000],[point(40,0,0),106000],[point(40,0,3),100000],[point(0,0,0,3,80),100000]])assert.equal(filterTrackFix(state,p,100000,now).rejected,true);
 const first=point(0,0,0);const next=filterTrackFix(state,first,100000,100000);assert.equal(filterTrackFix(next.state,first,100000,100000).rejected,true);
});
test('an uncorroborated final speed-inconsistent spike is not committed at Stop',()=>{
 const points=[point(0,0,0),point(4,0,1),point(8,0,2),point(12,0,3),point(44,4,6)];
 const out=run(points);assert.ok(!out.includes(points.at(-1)));assert.ok(out.includes(points.at(-2)));
});
test('short recordings flush normal endpoints without inventing distance from an inconsistent first pair',()=>{
 const a=point(0,0,0),b=point(4,0,1);assert.deepEqual(run([a,b]),[a,b]);assert.deepEqual(run([a]),[a]);assert.deepEqual(run([point(40,0,0),b]),[b]);
});
test('a real signal gap flushes the old endpoint and reacquires without connecting missing distance',()=>{
 let state=newTrackFixState();const accepted=[];
 const points=[point(0,0,0),point(4,0,1),point(8,0,2),point(108,0,40),point(112,0,41),point(116,0,42),point(120,0,43)];
 let gaps=0;for(const p of points){const result=filterTrackFix(state,p,100000,p.timestamp);state=result.state;gaps+=Number(result.gap);accepted.push(...result.points);}accepted.push(...flushTrackFixes(state));
 assert.equal(gaps,1);assert.deepEqual(accepted,points);assert.ok(meters(accepted)<30);
});
