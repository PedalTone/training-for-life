import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url);
const result=await build({entryPoints:['app/gps-tracker.tsx'],bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',external:['react','react/jsx-runtime']});
const module={exports:{}};new Function('require','module','exports',result.outputFiles[0].text)(require,module,module.exports);
const {GpsTracker}=module.exports;
const workout={id:'run',activity:'Run',startedAt:'2026-10-18T12:00:00Z',seconds:600,meters:1609.344};
const tracker={draft:null,saved:null,savedDate:null,running:false,pending:false,saving:false,notice:'',speed:null,unit:'mi',autoPauseEnabled:true};
const render=(savedWorkouts,patch={},props={})=>renderToStaticMarkup(React.createElement(GpsTracker,{tracker:{...tracker,...patch},date:'2026-10-18',savedWorkouts,...props}));
test('saved recordings replace live metrics and setup, immediately and after reload',()=>{
 for(const html of [render([workout]),render([],{saved:workout,savedDate:'2026-10-18'})]){
  assert.match(html,/Saved recordings/);assert.match(html,/Edit recording 1: Run/);assert.match(html,/Avg Pace: 10:00 min\/mile/);assert.match(html,/Record another workout/);
  for(const text of ['class="gps-metrics"','class="gps-auto-pause"','aria-label="Activity"','Start timer','Current pace'])assert.ok(!html.includes(text),text);
 }
});
test('preparing another interval restores setup while preserving saved summaries',()=>{
 const html=render([workout],{draft:{...workout,date:'2026-10-18',seconds:0,meters:0,ready:true}});
 for(const text of ['class="gps-metrics"','class="gps-auto-pause"','Start timer','Saved recordings','Avg Pace: 10:00 min/mile'])assert.ok(html.includes(text),text);
 assert.ok(!html.includes('Record another workout'));
});
test('mixed saved activities retain distinct units and completed lock affordance',()=>{
 const html=render([workout,{...workout,id:'bike',activity:'Bike'}],{}, {readOnly:true,onEditWorkout(){}});
 assert.match(html,/Avg Pace: 10:00 min\/mile/);assert.match(html,/Average speed: 6.0 mph/);assert.match(html,/Edit workout to change recordings/);
 assert.match(html,/aria-label="Edit recording 1: Run" disabled/);
});

test('Walk is selectable and saved walks show pace rather than biking speed',()=>{
 const ready=render([]);assert.match(ready,/<option[^>]*>Walk<\/option>/);
 const html=render([{...workout,activity:'Walk'}]);assert.match(html,/Edit recording 1: Walk/);assert.match(html,/Avg Pace: 10:00 min\/mile/);assert.doesNotMatch(html,/Average speed:/);
});

test('saved mixed-distance lap recordings show a table in normal view, including recovery and tenths',()=>{
 const laps=[{number:1,seconds:107.6,meters:400,startedAt:'2026-10-18T12:00:00Z',endedAt:'2026-10-18T12:01:47.600Z'},
 {number:2,seconds:214,meters:800,startedAt:'2026-10-18T12:03:47.600Z',endedAt:'2026-10-18T12:07:21.600Z'}];
 for(const activity of ['Run','Walk']){
  const html=render([{...workout,activity,lapMode:true,laps}]);
  assert.match(html,/Repeats &amp; recovery/);assert.match(html,/<table>/);assert.match(html,/Repeat 1/);assert.match(html,/Repeat 2/);
  assert.match(html,/Recovery/);assert.match(html,/1:47\.6/);assert.match(html,/2:00\.0/);assert.match(html,/400/);assert.match(html,/800/);
  const footer=html.match(/<tfoot[\s\S]*?<\/tfoot>/)?.[0];assert.ok(footer);
  assert.match(footer,/Total (?:running|walking) time/);assert.match(footer,/5:21\.6/);
  assert.match(footer,/Total rest time \(estimated\)/);assert.match(footer,/2:00\.0/);
  assert.match(footer,/Total workout duration/);assert.match(footer,/7:21\.6/);
  assert.match(html,/Older recovery times are estimated/);assert.doesNotMatch(html,/gps-lap-live/);
 }
});

test('track lap tables show rounded distance and pace while saved GPS meters stay unchanged',()=>{
 const laps=[{number:1,seconds:400,meters:840,startedAt:'2026-10-18T12:00:00Z',endedAt:'2026-10-18T12:06:40Z'},
  {number:2,seconds:800,meters:1700,startedAt:'2026-10-18T12:08:40Z',endedAt:'2026-10-18T12:22:00Z'}];
 const html=render([{...workout,seconds:1200,meters:2540,lapMode:true,laps,recoveries:[]}]);
 const rows=html.match(/<tbody>[\s\S]*?<\/tbody>/)?.[0];assert.ok(rows);
 assert.match(rows,/<td>800<\/td><td>13:25<\/td>/);
 assert.match(rows,/<td>1,600<\/td><td>13:25<\/td>/);
 assert.match(html,/Track split distances and pace use the nearest 200 m \(minimum 200 m\); halfway values round down\. Raw GPS distances remain saved, and the live tracker shows measured distance\./);
 assert.deepEqual(laps.map(lap=>lap.meters),[840,1700]);
});

test('a recording saved to another date stays visibly retained with totals and a dated navigation action',()=>{
 const html=render([],{saved:workout,savedDate:'2026-10-17'},{onViewSaved(){}});
 assert.match(html,/Recording saved on another day/);assert.match(html,/Saved for 2026-10-17/);assert.match(html,/1\.00 mi · 00:10:00/);assert.match(html,/View saved workout/);
 assert.doesNotMatch(html,/Edit recording 1: Run/);assert.doesNotMatch(html,/class="gps-metrics"/);assert.match(html,/<details[^>]*open/);
});

test('single no-distance repeat has zero rest and a labeled activity total without inventing splits',()=>{
 const laps=[{number:1,seconds:10.4,meters:0,startedAt:'2026-10-18T12:00:00Z',endedAt:'2026-10-18T12:00:10.400Z'}];
 for(const [activity,label] of [['Run','running'],['Walk','walking'],['Bike','riding']]){
  const html=render([{...workout,activity,lapMode:true,laps,recoveries:[]}]);
  const footer=html.match(/<tfoot[\s\S]*?<\/tfoot>/)[0];
  assert.match(footer,new RegExp('Total '+label+' time'));
  assert.equal((footer.match(/0:10\.4/g)||[]).length,2);assert.match(footer,/0:00\.0/);
  assert.doesNotMatch(footer,/estimated/);
 }
 assert.doesNotMatch(render([{...workout,lapMode:true,laps:[]}]),/<tfoot/);
});

test('saved lap sessions offer continuation separately from creating a new workout, respecting the completed-day lock',()=>{
 const lap={number:1,seconds:100,meters:400,startedAt:workout.startedAt,endedAt:'2026-10-18T12:01:40Z'};
 const saved={...workout,seconds:100,meters:400,lapMode:true,laps:[lap]};
 assert.match(render([saved]),/Continue repeats/);assert.match(render([saved]),/Same workout · next repeat/);assert.match(render([saved]),/Record another workout/);
 assert.doesNotMatch(render([saved],{},{readOnly:true}),/Continue repeats/);assert.doesNotMatch(render([workout]),/Continue repeats/);
});


test('older unfinished GPS stays explicitly dated and never supplies today metrics or Resume',()=>{
 const draft={...workout,activity:'Bike',date:'2026-10-17',ready:false};
 const before=structuredClone(draft);
 const html=render([],{draft},{onViewSaved(){}});
 assert.match(html,/Unfinished Bike · 2026-10-17/);
 assert.match(html,/Save recording for 2026-10-17/);
 assert.match(html,/View unfinished workout/);
 for(const value of ['class="gps-metrics"','class="gps-start"','Resume timer','aria-label="Activity"'])assert.ok(!html.includes(value),value);
 assert.deepEqual(draft,before);
});

test('a saved other-day bike stays in a clearly dated saved summary',()=>{
 const html=render([],{saved:{...workout,activity:'Bike'},savedDate:'2026-10-17'},{onViewSaved(){}});
 assert.match(html,/Saved for 2026-10-17/);
 assert.match(html,/View saved workout/);
 assert.match(html,/Recording saved on another day/);
 assert.doesNotMatch(html,/class="gps-metrics"/);
 assert.doesNotMatch(html,/Resume timer/);
});
