import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import './dist/vendor/terrain/proj4.js';
const proj4 = globalThis.proj4;
import {createPilotExample} from './dist/field-pilot-model.js';
import {forestElevation} from './dist/forest-3d-model.js';
import {estimateLinkScore} from './dist/link-score.js';
import {signalOverview} from './dist/signal-overview-model.js';

function profile(clearance,margin) {
  return {terrainStatus:'ready',margin,samples:[
    {r:0,los:2,top:0},
    {r:10,los:0,top:-10*clearance},
    {r:0,los:2,top:0},
  ]};
}

test('10 requires both Fresnel clearance and receive reserve',()=>{
  assert.equal(estimateLinkScore(profile(.6,10),'trial').value,10);
  assert.equal(estimateLinkScore(profile(.599,20),'tight').value,9);
  const weak = estimateLinkScore(profile(.65,9.9),'trial');
  assert.equal(weak.value,9);
  assert.equal(weak.limitedBy,'power');
  assert.equal(estimateLinkScore(profile(.8,-40),'weak').value,1);
});

test('the dominant-edge formula gives about 6 dB at grazing clearance',()=>{
  const score = estimateLinkScore(profile(0,10),'tight');
  assert.ok(Math.abs(score.lossDb - 6.03) < .02);
  assert.equal(score.reserveDb,10-score.lossDb);
  assert.equal(score.value,5);
  assert.equal(estimateLinkScore(profile(-.4,80),'blocked').value,3);
});

test('missing elevation and out-of-scope paths remain unscored',()=>{
  const ready = profile(.8,40);
  for (const status of ['unknown','outside','range']) {
    assert.equal(estimateLinkScore(ready,status),null);
  }
  assert.equal(estimateLinkScore({...ready,terrainStatus:'incomplete'},'trial'),null);
  assert.equal(estimateLinkScore({...ready,terrainStatus:undefined},'trial'),null);
});

test('the hillside score changes when the receiver moves',()=>{
  const grid = JSON.parse(readFileSync(new URL('./dist/forest-terrain/grid.json',import.meta.url)));
  const terrain = {status:'ready',sample:forestElevation(grid,proj4)};
  const {original,revised} = createPilotExample('hill');
  const scores = plan => signalOverview({...plan,terrain},true).links.map(link=>link.score.value);
  assert.deepEqual(scores(original),[1,10,1]);
  assert.deepEqual(scores(revised),[1,10,10]);
});
