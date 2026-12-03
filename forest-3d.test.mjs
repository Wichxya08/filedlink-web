import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import './dist/vendor/terrain/proj4.js';
const proj4 = globalThis.proj4;
import {createPilotExample,forestPlot} from './dist/field-pilot-model.js';
import {inside,example,ll,nextSensorName,relocatePin,removePin} from './dist/model.js';
import {coversForestField} from './dist/forest-data.js';
import {plantMesh} from './dist/tree-mesh.js';
import {forestCells,forestCover,forestElevation,forestLinks,forestFeatures,forestVegetationFeatures} from './dist/forest-3d-model.js';
import {signalOverview} from './dist/signal-overview-model.js';
import {linkOutcome,previewPlan} from './dist/visual-advice-model.js';
import {buildBriefInput} from './dist/advisor-context.js';

const load=file=>JSON.parse(readFileSync(new URL(file,import.meta.url)));
const grid=load('./dist/forest-terrain/grid.json');
const cover=forestCover(load('./dist/obstacle-example.json'));

test('the first field has woodland instances inside the boundary and a distinct shrub mesh',()=>{
  const plan=forestPlot();
  assert.equal(coversForestField(grid,plan),true);
  assert.equal(coversForestField(grid,example()),false);
  const cells=forestCells(grid,proj4,plan,cover);
  const insideTrees=cells.points.filter(p=>p.kind==='canopy'&&inside(p,plan.boundary));
  assert.ok(insideTrees.length>20);
  assert.ok(insideTrees.every(p=>cover(p)===0&&p.rise>=2));
  const models=[plantMesh(),plantMesh(true)];
  for(const mesh of models){
    assert.equal(mesh.length%21,0);
    assert.ok(mesh.length>1800&&mesh.every(Number.isFinite));
    const z=mesh.filter((v,i)=>i%7===2);
    assert.ok(Math.min(...z)<.1&&Math.max(...z)>.98);
  }
  assert.notDeepEqual(models[0],models[1]);
  assert.deepEqual(new Set(models[0].filter((_,i)=>i%7===6)),new Set([0,1]));
  assert.deepEqual(new Set(models[1].filter((_,i)=>i%7===6)),new Set([1]));
  const single={points:[insideTrees[0]],patches:[]};
  const fallback=forestVegetationFeatures(single);
  assert.ok(fallback.some(f=>f.properties.part==='trunk'&&f.properties.base===0));
  assert.ok(fallback.filter(f=>f.properties.part==='crown'&&f.properties.base>0).length>3);
  assert.deepEqual(forestVegetationFeatures(single),fallback);
});

test('both maps depict classified hillside cover, including low plants without a resolvable canopy',()=>{
  const plan=createPilotExample('hill').original;
  const cells=forestCells(grid,proj4,plan,cover);
  const vegetation=forestVegetationFeatures(cells);
  assert.ok(cells.insideCells>0&&cells.classifiedCells<=cells.insideCells);
  for(const kind of ['canopy-cover','low-cover','canopy','shrub']){
    const feature=vegetation.find(f=>f.properties.kind===kind);
    assert.ok(feature,kind);
    const ring=feature.geometry.coordinates[0];
    assert.deepEqual(ring[0],ring.at(-1));
    if(kind.endsWith('cover'))assert.equal(feature.properties.height,undefined);
  }
  const planner=forestFeatures(plan,[],vegetation,'');
  assert.deepEqual(planner.features,vegetation);
  const unknown=forestCells(grid,proj4,plan,()=>null);
  assert.equal(unknown.classifiedCells,0);
  assert.deepEqual(forestVegetationFeatures(unknown),[]);
});

test('moving the hillside receiver keeps all three sensors and recomputes their distances and scores',()=>{
  const {original,revised}=createPilotExample('hill');
  const terrain={status:'ready',sample:forestElevation(grid,proj4)};
  const layouts=[original,revised].map(plan=>signalOverview({...plan,terrain},true));
  const [before,after]=layouts.map(view=>view.links);
  assert.deepEqual(before.map(l=>l.node),after.map(l=>l.node));
  assert.equal(before.length,3);
  assert.ok(before.every((l,i)=>l.meters!==after[i].meters));
  assert.deepEqual(layouts.map(view=>view.links.filter(l=>l.status==='trial').length),[1,2]);
  assert.ok(before.some((l,i)=>l.score.value<after[i].score.value));
  assert.ok(layouts.every(view=>view.priority?.status==='blocked'));
});

test('the real forest demo distinguishes the three links and updates a mast trial',()=>{
  const plan=createPilotExample('forest').original;
  const terrain=forestElevation(grid,proj4);
  const cells=forestCells(grid,proj4,plan,cover);
  assert.deepEqual([cells.min,cells.max],[206.2,282.2]);
  const links=forestLinks(plan,terrain,cover);
  assert.deepEqual(links.map(l=>l.status),['blocked','clear','tight']);
  assert.ok(links.every(l=>l.complete));
  assert.ok(links[0].profile.d<links[1].profile.d);
  assert.ok(links[2].treeMeters>150);
  const taller=forestLinks(plan,terrain,cover,5);
  assert.ok(taller[2].profile.minimum>links[2].profile.minimum);
  assert.equal(plan.gateway.height,5);
});

test('a gap in elevation cannot become a clear forest route',()=>{
  const plan=createPilotExample('forest').original;
  const links=forestLinks(plan,()=>null,()=>0);
  assert.deepEqual(links.map(l=>l.status),['unknown','unknown','unknown']);
});

test('adding another sensor after a deletion keeps a distinct name in either language',()=>{
  assert.equal(nextSensorName([]),'จุดวัด 01');
  assert.equal(nextSensorName([{name:'Gate'},{name:'จุดวัด 03'}]),'จุดวัด 04');
  assert.equal(nextSensorName([{name:'Sensor 03'},{name:'จุดวัด 04'}]),'จุดวัด 05');
});

test('moving one sensor changes its link on both maps and deleting it preserves the other sensors and records',()=>{
  const original=createPilotExample('forest').original;
  const sensor=original.nodes[2],target=ll(1,0,sensor),sample=forestElevation(grid,proj4);
  const plan={...original,terrain:{status:'ready',sample},
    nodes:original.nodes.map(n=>n.id===sensor.id?{...n,target}:n),
    tests:[{nodeId:sensor.id,nodeName:sensor.name,time:'2026-11-17T10:00:00Z',sent:100,received:93,real:false,rssi:null,snr:null,notes:''}]};
  const moved=relocatePin(plan,sensor.id,ll(3,0,plan.nodes[1]));
  const before=signalOverview(plan,true),after=signalOverview(moved,true);
  assert.deepEqual([before.links[2].score.value,Math.round(before.links[2].meters)],[7,160]);
  assert.deepEqual([after.links[2].score.value,Math.round(after.links[2].meters)],[10,89]);
  assert.equal(forestLinks(moved,sample,cover)[2].score.value,10);
  assert.deepEqual(after.links.slice(0,2),before.links.slice(0,2));
  assert.equal(moved.gateway,plan.gateway);
  assert.deepEqual(moved.nodes[2],{...plan.nodes[2],...ll(3,0,plan.nodes[1])});
  assert.equal(relocatePin(moved,sensor.id,moved.nodes[2]),moved);
  assert.throws(()=>relocatePin(moved,sensor.id,ll(5000,0,plan.gateway)),/ขอบสวน/);
  assert.equal(relocatePin(moved,'no-such-pin',moved.nodes[0]),moved);
  const removed=removePin(moved,sensor.id);
  assert.equal(removed.tests,plan.tests);
  assert.equal(removed.gateway,plan.gateway);
  assert.equal(removed.nodes.length,2);
  assert.ok(!signalOverview(removed,true).data.features.some(f=>f.properties.id===sensor.id));
  assert.equal(removePin(removed,plan.gateway.id),removed);
  assert.equal(removePin(removed,sensor.id),removed);
  const empty=removed.nodes.reduce((state,pin)=>removePin(state,pin.id),removed);
  assert.equal(signalOverview(empty,true).links.length,0);
  assert.equal(empty.tests,plan.tests);
  assert.equal(plan.nodes.length,3);
});

test('dragging and resetting the forest mast keeps map, score, risk and Gemini facts together',()=>{
  const sample=forestElevation(grid,proj4);
  const saved={...createPilotExample('forest').original,terrain:{status:'ready',sample}};
  const id=saved.nodes[2].id;
  for(const [add,score,status] of [[0,7,'tight'],[1,8,'tight'],[4,9,'tight'],[10,10,'trial'],[0,7,'tight']]){
    const preview=add?previewPlan(saved,{add}):null;
    const view=signalOverview(saved,true,preview);
    const proposal=preview&&{preview:true,before:saved.gateway,after:preview.trial.gateway,beforeLinks:preview.before,afterLinks:preview.after,
      readyBefore:1,readyAfter:preview.after.filter(link=>link.ready).length,moveM:0,raiseM:add};
    const facts=buildBriefInput(saved,id,proposal,'priority','en');
    const link=view.links[2], mapped=view.data.features.filter(f=>f.properties.id===id);
    assert.equal(link.score.value,score);
    assert.equal(link.status,status);
    assert.equal(mapped.find(f=>f.properties.kind==='link').properties.status,status);
    assert.equal(mapped.some(f=>f.properties.kind==='terrain-issue'),status==='tight');
    assert.equal(facts.links[2].score,score);
    assert.equal(facts.links[2].status,status);
    assert.equal(Boolean(facts.links[2].terrainRisk),status==='tight');
    assert.equal(facts.receiverHeightM,5+add);
    assert.equal(facts.placement.receiver.mastHeightM,5+add);
    assert.equal(forestLinks(saved,sample,cover,add)[2].score.value,score);
    assert.equal(view.links.filter(l=>l.score?.value===10).length,status==='trial'?2:1);
    if(add){assert.equal(facts.comparison.scoreBefore,7);assert.equal(facts.comparison.scoreAfter,score);}
  }
  assert.equal(saved.gateway.height,5);
  const missing={...saved,terrain:{status:'incomplete',sample:()=>null}};
  assert.ok(signalOverview(missing,true,previewPlan(missing,{add:10})).links.every(l=>l.status==='unknown'&&l.score===null));
});

test('the 3D view and advisor agree for both forest receiver locations',()=>{
  const {original,revised}=createPilotExample('forest');
  const sample=forestElevation(grid,proj4);
  const outcomes=[original,revised].map(plan=>{
    const links=forestLinks(plan,sample,cover);
    const advisor=plan.nodes.map(node=>linkOutcome({...plan,terrain:{status:'ready',sample}},node));
    assert.deepEqual(links.map(link=>link.status==='clear'?'trial':link.status),advisor.map(link=>link.status));
    const check=signalOverview({...plan,terrain:{status:'ready',sample}},true);
    assert.deepEqual(links.map(l=>[l.node.id,l.node.name,l.profile.d,l.score]),check.links.map(l=>[l.node.id,l.node.name,l.meters,l.score]));
    return advisor.filter(link=>link.ready).length;
  });
  assert.deepEqual(outcomes,[1,2]);
});
