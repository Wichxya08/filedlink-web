import test from 'node:test';
import assert from 'node:assert/strict';
import {example,validate,analyze,ll} from './dist/model.js';
import {dr124Radio,changeRadioMode,radioStatus} from './dist/radio-profile.js';
import {signalOverview} from './dist/signal-overview-model.js';
import {compareSites,planKey} from './dist/planning.js';
import {linkOutcome} from './dist/visual-advice-model.js';
import {matchingTest} from './dist/advisor-model.js';
import {testSnapshot} from './dist/experiment-context.js';
import {terrainProvenance} from './dist/terrain-provenance.js';

function clearPlan(){
  const plan=example();
  plan.mode='flat';
  plan.obstacles=[];
  plan.gateway.height=30;
  plan.nodes.forEach(node=>node.height=30);
  plan.terrain={status:'ready',provenance:{id:'terrain-a'},sample:()=>({ground:100,surface:100})};
  return plan;
}

test('DR124-12 starts with explicit 2.4 GHz manufacturer reference assumptions',()=>{
  const plan=example();
  assert.equal(plan.radio.profile,'pusr-dr124-12');
  assert.deepEqual([plan.radio.freq,plan.radio.tx,plan.radio.sensitivity],[2400,12,-140]);
  assert.equal(plan.radio.sensitivitySource,'datasheet');
  assert.equal(radioStatus(plan.radio),'ready');
  assert.equal(validate(JSON.parse(JSON.stringify(plan))).radio.tx,12);
  assert.throws(()=>validate({...plan,radio:{...plan.radio,tx:27}}));
  assert.throws(()=>validate({...plan,radio:{...plan.radio,freq:923}}));
});

test('unsupported rate, FEC and FLRC cannot borrow the slow LoRa sensitivity',()=>{
  for(const changes of [{rate:2},{fec:1},{modulation:'flrc'}]){
    const plan=clearPlan();
    plan.radio=changeRadioMode(plan.radio,changes);
    assert.equal(plan.radio.sensitivity,null);
    assert.equal(radioStatus(plan.radio),'sensitivity');
    assert.equal(validate(plan),plan);
    assert.equal(signalOverview(plan).links[0].score,null);
    assert.equal(linkOutcome(plan,plan.nodes[0]).status,'unknown');
    assert.deepEqual(compareSites(plan),[]);
  }
});

test('a documented rate-specific threshold is required to score a faster setting',()=>{
  const plan=clearPlan();
  plan.radio={...changeRadioMode(plan.radio,{rate:3}),sensitivity:-120,sensitivitySource:'documented'};
  assert.equal(radioStatus(plan.radio),'sensitivity');
  plan.radio.sensitivityEvidence='Bench receiver threshold, LoRa rate 3, FEC 2, firmware X';
  assert.equal(radioStatus(plan.radio),'ready');
  assert.ok(signalOverview(plan).links.every(link=>link.score));
});

test('legacy custom radio settings roundtrip without automatic conversion',()=>{
  const plan=example();
  plan.radio={freq:923,tx:14,sensitivity:-130,txGain:2,rxGain:2,loss:2,fade:15};
  const saved=JSON.parse(JSON.stringify(plan));
  assert.deepEqual(validate(saved).radio,plan.radio);
  assert.equal(saved.radio.freq,923);
});

test('import rejects self intersections, repeated corners, overlapping edges and zero area',()=>{
  const plan=example();
  const polygons=[
    [[-400,-300],[400,300],[-300,400],[300,-200]],
    [[0,0],[100,0],[100,0],[0,100]],
    [[0,0],[100,0],[50,0],[100,100],[0,100]],
    [[0,0],[50,0],[100,0]],
  ];
  for(const polygon of polygons)assert.throws(()=>validate({...plan,boundary:polygon.map(([x,y])=>ll(x,y))}));
});

test('valid concave and clockwise boundaries remain supported',()=>{
  const plan=example();
  const boundary=[[0,0],[150,0],[150,150],[75,75],[0,150]].map(([x,y])=>ll(x,y));
  assert.equal(validate({...plan,boundary}).boundary,boundary);
  assert.doesNotThrow(()=>validate({...plan,boundary:[...boundary].reverse()}));
});

test('all candidate paths retain the same terrain sampler and calculated reserve',()=>{
  const plan=clearPlan();
  const sites=compareSites(plan);
  assert.ok(sites.length);
  for(const site of sites){
    assert.ok(site.links.every(link=>link.gatewayGround===100&&link.nodeGround===100));
    const trial={...plan,gateway:{...plan.gateway,lat:site.lat,lon:site.lon}};
    assert.equal(site.clear,trial.nodes.filter(node=>linkOutcome(trial,node).ready).length);
  }
  assert.deepEqual(compareSites({...plan,terrain:{status:'loading'}}),[]);
});

test('free-space power, diffraction power and conservative reserve stay distinct',()=>{
  const plan=clearPlan();
  plan.obstacles=[{id:'wall',name:'Wall',...ll(0,0),height:150,width:100,category:'building'}];
  const result=analyze(plan.gateway,plan.nodes[0],plan);
  assert.ok(result.lossDb>0);
  assert.ok(Math.abs(result.modeledRx-(result.rx-result.lossDb))<1e-10);
  assert.ok(Math.abs(result.modeledMargin-(result.modeledRx-plan.radio.sensitivity-plan.radio.fade-1))<1e-10);
  assert.ok(Math.abs(signalOverview(plan).links[0].score.reserveDb-result.modeledMargin)<1e-10);
});

test('tests become historical after boundary, terrain content or model version changes',()=>{
  const plan=clearPlan(),node=plan.nodes[0];
  const record={nodeId:node.id,real:true,snapshot:testSnapshot(plan,node)};
  assert.equal(matchingTest(record,plan,node),true);
  assert.equal(matchingTest(record,{...plan,boundary:plan.boundary.map(p=>({...p,lat:p.lat+.001}))},node),false);
  assert.equal(matchingTest(record,{...plan,terrain:{...plan.terrain,provenance:{id:'terrain-b'}}},node),false);
  const oldModel=structuredClone(record);
  oldModel.snapshot.context.modelVersion='older-model';
  assert.equal(matchingTest(oldModel,plan,node),false);
  const legacy=structuredClone(record);
  delete legacy.snapshot.context;
  assert.equal(matchingTest(legacy,plan,node),false);
});

test('terrain identity survives reloads but changes when its sampled surface changes',async()=>{
  const grid={epsg:32647,box:[98,14,99,15],left:100,top:200,width:2,height:1,
    ground:new Float32Array([10,11]),surface:new Float32Array([12,13])};
  const first=await terrainProvenance([grid]);
  const reload=await terrainProvenance([structuredClone(grid)]);
  assert.equal(first.id,reload.id);
  grid.surface[1]=19;
  assert.notEqual(first.id,(await terrainProvenance([grid])).id);
});

test('saved receiver choice invalidates when the analyzed terrain changes',()=>{
  const plan=clearPlan();
  const old=planKey(plan);
  assert.equal(planKey({...plan,tests:[{notes:'unrelated record'}]}),old);
  assert.notEqual(planKey({...plan,terrain:{...plan.terrain,provenance:{id:'changed'}}}),old);
});
