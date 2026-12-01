import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import './dist/vendor/terrain/proj4.js';
const proj4 = globalThis.proj4;
import {createPilotExample} from './dist/field-pilot-model.js';
import {forestElevation,forestLinks} from './dist/forest-3d-model.js';
import {hillsideSensors} from './dist/hillside-example.js';
import {distance,inside,validate} from './dist/model.js';
import {hillsideIntervalMs,hillsideSnapshot} from './worker/hillside-demo.js';
import {buildBriefInput} from './dist/advisor-context.js';
import {pilotLinkComparison,signalOverview} from './dist/signal-overview-model.js';
import worker from './worker/index.js';

test('the 300-rai demo has three mapped sensors and complete terrain for both receiver locations',()=>{
  const {original,revised}=createPilotExample('hill');
  assert.equal(validate(original),original);
  const grid=JSON.parse(readFileSync(new URL('./dist/forest-terrain/grid.json',import.meta.url)));
  const sample=forestElevation(grid,proj4);
  assert.deepEqual(original.nodes.map(node=>node.id),hillsideSensors.map(sensor=>sensor.id));
  assert.ok([...original.nodes,original.gateway,revised.gateway].every(point=>inside(point,original.boundary)));
  assert.ok(original.boundary.every(sample));
  assert.ok(distance(original.boundary[0],original.boundary[1])>790);
  const results=[original,revised].map(plan=>forestLinks(plan,sample,()=>null));
  assert.ok(results.flat().every(link=>link.complete));
  assert.deepEqual(results.map(links=>links.filter(link=>link.status==='clear').length),[1,2]);
});

test('simulated packets agree with the mapped sensors and advance every five seconds',()=>{
  const now=1_800_000_000_000;
  const first=hillsideSnapshot(now);
  const next=hillsideSnapshot(now+hillsideIntervalMs);
  assert.deepEqual(hillsideSnapshot(now+4999),first);
  assert.equal(next.sequence,first.sequence+1);
  assert.equal(first.readings.length,18);
  assert.deepEqual(next.readings.slice(3),first.readings.slice(0,-3));
  assert.notDeepEqual(next.readings.slice(0,3).map(row=>row.moisture??row.air),
    first.readings.slice(0,3).map(row=>row.moisture??row.air));
  first.readings.forEach((row,i)=>{
    const sensor=hillsideSensors[i%hillsideSensors.length];
    assert.equal(row.device,sensor.id);
    assert.equal(row.time,now-Math.floor(i/3)*hillsideIntervalMs);
    assert.ok(sensor.metrics.every(key=>Number.isFinite(row[key])));
  });
});

test('the advisor uses the same hillside sensor, distances and scores as both layouts on the signal map',()=>{
  const pilot=createPilotExample('hill');
  const grid=JSON.parse(readFileSync(new URL('./dist/forest-terrain/grid.json',import.meta.url)));
  const terrain={status:'ready',sample:forestElevation(grid,proj4)};
  assert.equal(pilotLinkComparison(pilot,{status:'loading'}),null);
  const pair=pilotLinkComparison(pilot,terrain);
  for(const [displayedLayout,meters,score] of [['original',781,1],['revised',650,10]]){
    const plan={...pilot[displayedLayout],terrain};
    const map=signalOverview(plan,true);
    const input=buildBriefInput(plan,'node-3',{...pair,displayedLayout},'placement','th');
    const link=input.links[input.focus-1];
    assert.equal(input.focus,3);
    assert.deepEqual(input.links.map(item=>item.score),map.links.map(item=>item.score?.value??null));
    assert.equal(link.distanceM,meters);
    assert.equal(link.score,score);
    assert.equal(link.measuredTest,null);
    assert.equal(input.hardware.frequencyMHz,2400);
    assert.equal(input.hardware.txPowerDbm,12);
    assert.deepEqual([input.comparison.readyBefore,input.comparison.readyAfter],[1,2]);
    assert.deepEqual([input.comparison.scoreBefore,input.comparison.scoreAfter],[1,10]);
    assert.deepEqual([input.comparison.distanceBeforeM,input.comparison.distanceAfterM],[781,650]);
    assert.equal(input.comparison.moveM,184);
    assert.equal(input.comparison.displayedLayout,displayedLayout);
    if(displayedLayout==='original') assert.equal(link.terrainRisk.fromReceiverM,96.6);
    else assert.equal(link.terrainRisk,undefined);
  }
});

test('the demo endpoint serves fresh JSON without a farm connection and rejects writes',async()=>{
  const url='https://filedlink.example/api/demo/hillside';
  const response=await worker.fetch(new Request(url),{});
  assert.equal(response.status,200);
  assert.equal(response.headers.get('Cache-Control'),'private, no-store');
  assert.equal((await response.json()).mode,'simulation');
  const write=await worker.fetch(new Request(url,{method:'POST'}),{});
  assert.equal(write.status,405);
  assert.equal(write.headers.get('Allow'),'GET, HEAD');
});
