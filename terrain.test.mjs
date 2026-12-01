import assert from 'node:assert/strict';
import test from 'node:test';
import {example,ll} from './dist/model.js';
import {linkOutcome,previewPlan} from './dist/visual-advice-model.js';
import {terrainSections,terrainTiles} from './dist/terrain-grid.js';
import {signalOverview} from './dist/signal-overview-model.js';
import {gemRasterUrl} from './dist/terrain-reader.js';

test('GEM-15 tiles cover signed coordinates and degree boundaries',()=>{
  assert.deepEqual(terrainTiles([98.99,14.60,99.02,14.64]).map(({folder,tile})=>[folder,tile]),[
    ['p10_p90','w98s14'],['p10_p90','w99s14'],
  ]);
  assert.equal(terrainTiles([-80.9,19,-80.8,19.2])[0].tile,'wm81s19');
});

test('a surface rise blocks the modeled path and a taller bridge changes clearance',()=>{
  const plan=example(),g=plan.gateway;
  plan.mode='flat';plan.obstacles=[];
  const node={...plan.nodes[0],...ll(115,0,g),height:3};
  plan.nodes=[node];
  plan.terrain={status:'ready',sample:p=>({ground:210,surface:p.lon>g.lon+.00030&&p.lon<g.lon+.00060?218:210})};
  const first=linkOutcome(plan,node);
  assert.equal(first.status,'blocked');
  assert.equal(first.analysis.gatewayGround,210);
  assert.equal(first.analysis.worst.surface,218);
  const raised=previewPlan(plan,{add:10}).after[0];
  assert.equal(raised.status,'tight');
  assert.ok(raised.analysis.minimum>first.analysis.minimum);
  plan.terrain.sample=p=>p.lon>g.lon+.0003&&p.lon<g.lon+.0006?null:{ground:210,surface:210};
  const partial=linkOutcome(plan,node);
  assert.equal(partial.status,'unknown');
  assert.ok(partial.analysis.gatewayElevationKnown&&partial.analysis.nodeElevationKnown);
  assert.ok(partial.analysis.samples.some(sample=>!sample.hasElevation));
  const gap=signalOverview(plan).data.features.find(feature=>feature.properties.kind==='terrain-gap');
  assert.ok(gap.geometry.coordinates.every(([lon])=>lon>g.lon&&lon<node.lon));
});

test('a profile preserves observed sections on either side of a gap',()=>{
  const samples=[{t:0,hasElevation:true},{t:.4,hasElevation:false},{t:.8,hasElevation:false},{t:1,hasElevation:true}];
  assert.deepEqual(terrainSections(samples),[
    {known:true,from:0,to:.2,points:[samples[0]]},
    {known:false,from:.2,to:.9,points:[samples[1],samples[2]]},
    {known:true,from:.9,to:1,points:[samples[3]]},
  ]);
});

test('GEM-15 assets use the public range-readable Cloud Storage media URL',()=>{
  assert.equal(gemRasterUrl('p10_p90','w98s14','dtm'),
    'https://storage.googleapis.com/download/storage/v1/b/climate-and-sustainability/o/gem-15%2Fp10_p90%2Fw98s14%2Fdtm%2Fzall%2Fmosaic.tif?alt=media');
});
