import test from 'node:test';
import assert from 'node:assert/strict';
import {example, ll, distance} from './dist/model.js';
import {coordinates, formatLinkDistance, signalOverview,pilotLayoutForPlan,pilotLinkComparison,pilotReceiver} from './dist/signal-overview-model.js';
import {createPilotExample} from './dist/field-pilot-model.js';

test('receiver comparisons use the edited sensors and preserve their settings when switching layouts',()=>{
  const pilot=createPilotExample('hill'),plan=structuredClone(pilot.original);
  plan.nodes=plan.nodes.slice(1,2);
  plan.nodes[0]={...plan.nodes[0],...ll(12,35,plan.origin),name:'New location'};
  plan.gateway.height+=2;
  const terrain={status:'ready',sample:()=>({ground:150,surface:150})};
  assert.equal(pilotLayoutForPlan(pilot,plan),'original');
  const snapshot=structuredClone(plan);
  const pair=pilotLinkComparison(pilot,terrain,plan);
  assert.equal(pair.beforeLinks.length,1);
  assert.equal(pair.afterLinks.length,1);
  assert.equal(pair.beforeLinks[0].analysis.d,distance(plan.gateway,plan.nodes[0]));
  const moved=pilotReceiver(pilot,plan,'original','revised');
  assert.equal(moved.height,pilot.revised.gateway.height+2);
  assert.equal(pilotLayoutForPlan(pilot,{...plan,gateway:moved}),'revised');
  assert.deepEqual(plan,snapshot);
  assert.equal(pilotLinkComparison(pilot,terrain,{...plan,nodes:[]}),null);
  assert.equal(pilotLinkComparison(pilot,terrain,example()),null);
});

test('signal overview uses the planned receiver and reports each node in planner order', () => {
  const plan = example();
  const before = structuredClone(plan);
  const overview = signalOverview(plan);
  assert.deepEqual(overview.links.map(link => link.index), [1, 2]);
  assert.deepEqual(overview.links.map(link => link.meters), plan.nodes.map(node => distance(plan.gateway, node)));
  assert.deepEqual(overview.data.features.find(feature => feature.properties.kind === 'link').geometry.coordinates,
    [coordinates(plan.gateway), coordinates(plan.nodes[0])]);
  assert.equal(overview.farthest.node.id, plan.nodes[0].id);
  assert.deepEqual(plan, before);
});

test('distance remains visible in km even outside the calculation range', () => {
  const plan = example();
  plan.boundary = [ll(-200,-500), ll(7500,-500), ll(7500,500), ll(-200,500)];
  Object.assign(plan.gateway, ll(0,0));
  Object.assign(plan.nodes[0], ll(6200,0));
  const link = signalOverview(plan).links[0];
  assert.equal(link.status, 'range');
  assert.match(formatLinkDistance(link.meters), /^6\.\d+ km$/);
  assert.equal(formatLinkDistance(485.2), '485 m');
});

test('a plan without nodes still draws the field and has no farthest link', () => {
  const plan = example();
  plan.nodes = [];
  const overview = signalOverview(plan);
  assert.equal(overview.farthest, null);
  assert.deepEqual(overview.links, []);
  assert.ok(overview.data.features.some(feature => feature.properties.kind === 'boundary'));
});
