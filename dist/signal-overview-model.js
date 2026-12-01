import {ll} from './model.js';
import {linkOutcome} from './visual-advice-model.js';
import {linkTestEvidence, prioritizeLink} from './field-pilot-model.js';
import {terrainSections} from './terrain-grid.js';
import {estimateLinkScore} from './link-score.js';
import {orchardFeatures} from './orchard-model.js';

export const coordinates = ({lon, lat}) => [lon, lat];

export function pilotLinkComparison(pilot,terrain) {
  if (!pilot || (terrain && terrain.status !== 'ready') || (['forest','hill'].includes(pilot.kind) && !terrain)) return null;
  const links = layout => {
    const plan = {...layout,terrain};
    return plan.nodes.map(node => linkOutcome(plan,node));
  };
  const beforeLinks = links(pilot.original), afterLinks = links(pilot.revised);
  return {before:pilot.original.gateway,after:pilot.revised.gateway,beforeLinks,afterLinks,
    readyBefore:beforeLinks.filter(link=>link.ready).length,readyAfter:afterLinks.filter(link=>link.ready).length,
    moveM:pilot.moved,raiseM:pilot.raised};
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

export function signalOverview(plan, practice = false) {
  const links = plan.nodes.map((node, i) => {
    const {analysis, status} = linkOutcome(plan, node);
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
