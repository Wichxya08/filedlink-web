import {ll,distance} from './model.js';
import {linkOutcome} from './visual-advice-model.js';
import {linkTestEvidence, prioritizeLink} from './field-pilot-model.js';
import {terrainSections} from './terrain-grid.js';
import {estimateLinkScore} from './link-score.js';
import {orchardFeatures} from './orchard-model.js';

export const coordinates = ({lon, lat}) => [lon, lat];

export function pilotLayoutForPlan(pilot,plan) {
  if (!pilot || !plan.nodes.length || plan.boundary.length!==pilot.original.boundary.length) return '';
  if (!plan.boundary.every((p,i)=>distance(p,pilot.original.boundary[i])<0.25)) return '';
  const samePosition=distance(pilot.original.gateway,pilot.revised.gateway)<0.25;
  return ['original','revised'].find(layout=>{
    const candidate=pilot[layout].gateway;
    return distance(plan.gateway,candidate)<0.25 && (!samePosition || Math.abs(plan.gateway.height-candidate.height)<0.01);
  }) || '';
}

export function pilotReceiver(pilot,plan,current,target) {
  const from=pilot[current].gateway,to=pilot[target].gateway;
  const height=Math.max(.5,Math.min(100,plan.gateway.height+to.height-from.height));
  if(current===target)return {...plan.gateway};
  const receiver={...plan.gateway,lat:to.lat,lon:to.lon,height};
  if(distance(from,to)>=0.25)delete receiver.siteId;
  return receiver;
}

export function pilotLinkComparison(pilot,terrain,currentPlan=pilot?.original) {
  const current=pilotLayoutForPlan(pilot,currentPlan);
  if (!current || (terrain && terrain.status !== 'ready') || (['forest','hill'].includes(pilot.kind) && !terrain)) return null;
  const before=pilotReceiver(pilot,currentPlan,current,'original'),after=pilotReceiver(pilot,currentPlan,current,'revised');
  const links = gateway => {
    const plan = {...currentPlan,gateway,terrain};
    return plan.nodes.map(node => linkOutcome(plan,node));
  };
  const beforeLinks=links(before),afterLinks=links(after);
  return {before,after,beforeLinks,afterLinks,
    readyBefore:beforeLinks.filter(link=>link.ready).length,readyAfter:afterLinks.filter(link=>link.ready).length,
    moveM:distance(before,after),raiseM:after.height-before.height};
}
const feature = (type, coordinates, properties) => ({type:'Feature', geometry:{type, coordinates}, properties});

export function formatLinkDistance(meters, locale = 'en') {
  if (!Number.isFinite(meters)) return '—';
  const thai=locale.toLowerCase().startsWith('th');
  if (Math.round(meters) >= 1000) {
    return new Intl.NumberFormat(locale, {maximumFractionDigits:2}).format(meters / 1000) + (thai?' กม.':' km');
  }
  return new Intl.NumberFormat(locale, {maximumFractionDigits:0}).format(meters) + (thai?' ม.':' m');
}

export function signalOverview(savedPlan, practice = false, preview = null) {
  const plan = preview?.trial ?? savedPlan;
  const links = plan.nodes.map((node, i) => {
    const {analysis, status} = preview ? preview.after[i] : linkOutcome(plan, node);
    const gaps = analysis.terrainStatus==='incomplete'
      ? terrainSections(analysis.samples).filter(section=>!section.known)
      : [];
    return {node, index:i + 1, meters:analysis.d, status, canopy:analysis.canopy, score:estimateLinkScore(analysis,status),
      obstacle:analysis.obstructions?.[0]?.name,
      elevationComplete:analysis.terrainStatus==='ready', gaps,
      worst:analysis.terrainStatus==='ready'&&analysis.minimum<0?analysis.worst:null,
      evidence:linkTestEvidence(plan, node, practice)};
  });
  const farthest = links.reduce((max, link) => !max || link.meters > max.meters ? link : max, null);
  const boundary = [...plan.boundary, plan.boundary[0]].map(coordinates);
  const alongLink = (node, fraction) => [
    plan.gateway.lon+(node.lon-plan.gateway.lon)*fraction,
    plan.gateway.lat+(node.lat-plan.gateway.lat)*fraction,
  ];
  const data = {type:'FeatureCollection', features:[
    ...orchardFeatures(plan.trees),
    feature('Polygon', [boundary], {kind:'boundary'}),
    ...plan.obstacles.map(obstacle => {
      const r = obstacle.width / 2;
      const shape = [[-r,-r],[r,-r],[r,r],[-r,r],[-r,-r]].map(([x,y]) => coordinates(ll(x,y,obstacle)));
      return feature('Polygon', [shape], {kind:'obstacle'});
    }),
    ...links.map(({node, status}) =>
      feature('LineString', [coordinates(plan.gateway), coordinates(node)], {kind:'link', id:node.id, status})),
    ...links.flatMap(({node,gaps})=>gaps.map(({from,to})=>
      feature('LineString',[alongLink(node,from),alongLink(node,to)],{kind:'terrain-gap',id:node.id}))),
    ...links.filter(link=>link.worst).map(({node,worst})=>feature('Point',coordinates(worst),{kind:'terrain-issue',id:node.id})),
  ]};
  return {links, farthest, data, priority:prioritizeLink(links)};
}
