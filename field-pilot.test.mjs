import test from 'node:test';
import assert from 'node:assert/strict';
import {createPilotExample, linkTestEvidence, prioritizeLink} from './dist/field-pilot-model.js';
import {inside, validate, xy} from './dist/model.js';
import {signalOverview} from './dist/signal-overview-model.js';
import {testSnapshot} from './dist/experiment-context.js';
import {planKey} from './dist/planning.js';

test('example receiver move improves the modeled links while keeping sensors in place', () => {
  const sample = createPilotExample();
  assert.equal(sample.originalReady, 1);
  assert.equal(sample.revisedReady, 2);
  assert.ok(sample.moved > 0);
  assert.deepEqual(sample.original.nodes, sample.revised.nodes);
  assert.equal(sample.original.tests.length, 0);
});

test('the forest preset covers 10 rai and supplies two placements for the satellite assessment', () => {
  const pilot = createPilotExample('forest');
  const plan = validate(pilot.original);
  const corners = plan.boundary.map(point => xy(point, plan.origin));
  const width = Math.max(...corners.map(point => point.x)) - Math.min(...corners.map(point => point.x));
  const depth = Math.max(...corners.map(point => point.y)) - Math.min(...corners.map(point => point.y));
  assert.ok(Math.abs(width * depth - 16000) < .01);
  assert.ok([plan.gateway, ...plan.nodes].every(point => inside(point, plan.boundary)));
  const view = signalOverview(plan);
  assert.deepEqual(view.links.map(link => Math.round(link.meters)), [56,92,160]);
  assert.deepEqual(plan.obstacles,[]);
  assert.ok(pilot.moved>140&&pilot.moved<155);
  assert.ok(inside(pilot.revised.gateway,plan.boundary));
  assert.equal(pilot.exampleNodeId, view.farthest.node.id);
  assert.deepEqual(pilot.original.nodes, pilot.revised.nodes);
});

function record(plan, real, received) {
  const node = plan.nodes[0];
  return {
    nodeId:node.id, real, received, sent:100, time:'2026-11-11T08:00:00Z',
    snapshot:testSnapshot(plan,node),
  };
}

test('evidence compares matching tests and uses recording order when timestamps share a minute', () => {
  const {original, revised} = createPilotExample();
  const before = record(original, true, 72), after = record(revised, true, 96);
  const unrelated = record(revised, true, 100);
  unrelated.snapshot.radio.freq += 1;
  const practice = record(revised, false, 99);
  revised.tests = [before, after, unrelated, practice];
  assert.deepEqual(linkTestEvidence(revised, revised.nodes[0]), {current:after, previous:before});
  assert.deepEqual(linkTestEvidence(revised, revised.nodes[0], true), {current:practice, previous:undefined});
  assert.equal(linkTestEvidence(revised, revised.nodes[1]).current, undefined);
});

test('priority checks untested higher-risk links first and then the farther link', () => {
  const tested = {status:'blocked', meters:500, evidence:{current:{}}};
  const far = {status:'trial', meters:400, evidence:{}};
  const blocked = {status:'blocked', meters:300, evidence:{}};
  assert.equal(prioritizeLink([tested, far, blocked]), blocked);
  assert.equal(prioritizeLink([tested, {...far, meters:200}, far]), far);
  assert.equal(prioritizeLink([tested]), null);
});
test('opened example and before-move button start at the identical normalized layout',()=>{
  for(const kind of ['hill','forest','1']){
    const {original,revised}=createPilotExample(kind);
    for(const preset of [original,revised])assert.equal(planKey(validate(structuredClone(preset))),planKey(preset));
  }
});
