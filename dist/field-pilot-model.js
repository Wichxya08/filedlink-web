import {matchingSetup} from './advisor-model.js';
import {example, ll, validate} from './model.js';
import {compareSites} from './planning.js';
import {previewPlan, suggestAdjustment} from './visual-advice-model.js';
import {hillsideAlternate,hillsidePlot} from './hillside-example.js';

export function forestPlot() {
  const origin = {lat:14.63055, lon:98.55875};
  const at = (x,y) => ll(-x,y,origin);
  // 200 m × 80 m = 16,000 m², or 10 rai.
  return {
    ...example(), mode:'flat', origin,
    boundary:[at(-100,-40),at(100,-40),at(100,40),at(-100,40)],
    gateway:{id:'gateway',name:'ตัวรับฝั่งทางเข้า',...at(-80,26),height:5},
    nodes:[
      {id:'node-1',name:'ความชื้นดิน · โซนหน้า',...at(-48,-20),height:2},
      {id:'node-2',name:'อุณหภูมิและความชื้นอากาศ · โซนกลาง',...at(12,18),height:3},
      {id:'node-3',name:'ความชื้นดิน · ชายป่า',...at(78,-2),height:2},
    ],
    obstacles:[],
  };
}

export function createPilotExample(kind = '1') {
  const original = kind === 'hill' ? hillsidePlot() : kind === 'forest' ? forestPlot() : {...example(), mode:'flat'};
  validate(original);
  // This candidate was selected against the example's GEM-15 grid.
  const suggestion = kind==='forest'
    ? {position:ll(-200/3,40/3,original.origin)}
    : kind==='hill' ? {position:hillsideAlternate(original.origin)}
      : suggestAdjustment(original, compareSites(original));
  const preview = previewPlan(original, suggestion ?? {});
  const originalReady = preview.before.filter(link => link.ready).length;
  const revisedReady = preview.after.filter(link => link.ready).length;
  const improved = preview.before.find((link, i) => !link.ready && preview.after[i].ready);
  return {
    kind,
    original,
    revised:preview.trial,
    moved:preview.moved,
    raised:suggestion?.add ?? 0,
    originalReady,
    revisedReady,
    count:original.nodes.length,
    exampleNodeId:kind==='forest'?'node-3':improved?.node.id ?? original.nodes[0]?.id,
  };
}

export function linkTestEvidence(plan, node, practice = false) {
  const applicable = plan.tests.filter(test =>
    test.real === !practice && matchingSetup(test, {...plan, gateway:test.snapshot?.gateway}, node) &&
    test.snapshot?.gateway?.id === plan.gateway.id).reverse();
  applicable.sort((a,b) => Date.parse(b.time) - Date.parse(a.time));
  const currentIndex = applicable.findIndex(test => matchingSetup(test, plan, node));
  const current = applicable[currentIndex];
  const previous = current && applicable.slice(currentIndex+1).find(test => !matchingSetup(test, plan, node));
  return {current, previous};
}

export function prioritizeLink(links) {
  const severity = {outside:6, blocked:5, weak:4, tight:3, unknown:2, range:1, trial:0};
  return links.reduce((first, link) => {
    if (link.evidence.current) return first;
    if (!first || severity[link.status] > severity[first.status]) return link;
    return link.status === first.status && link.meters > first.meters ? link : first;
  }, null);
}

export const deliveryPercent = test => 100 * test.received / test.sent;
