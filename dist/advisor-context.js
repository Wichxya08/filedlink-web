import {distance} from './model.js';
import {matchingTest} from './advisor-model.js';
import {insideNoGo,nodeTargetStatus,receiverSiteStatus} from './placement-model.js';
import {linkOutcome} from './visual-advice-model.js';
import {estimateLinkScore} from './link-score.js';
import {DR124_PROFILE,radioStatus} from './radio-profile.js';

const round = number => Number.isFinite(number) ? Math.round(number*10)/10 : null;
export const terrainCheck = a => a?.terrainStatus==='ready'&&a.minimum<0
  ? {fromReceiverM:round(a.d*a.worst.t),heightAboveGroundM:round(a.worst.surface-a.worst.terrain)} : null;

export function buildBriefInput(savedPlan, focusedNodeId, proposal, topic, locale, question = '') {
  const trialLinks=proposal?.preview?new Map((proposal.afterLinks??[]).map(link=>[link.node.id,link])):null;
  const plan = trialLinks ? {...savedPlan,gateway:proposal.after,nodes:savedPlan.nodes.map(n=>trialLinks.get(n.id)?.node??n)} : savedPlan;
  const links = plan.nodes.map(node => {
    const trial = trialLinks?.get(node.id);
    const {analysis,status} = trial || linkOutcome(plan,node);
    const score = estimateLinkScore(analysis,status);
    const obstruction = plan.obstacles.find(item => item.id === analysis.obstructions?.[0]?.id);
    const measured = plan.tests.filter(test => matchingTest(test,plan,node)).sort((a,b) => Date.parse(b.time)-Date.parse(a.time))[0];
    return {
      score:score?.value??null,limitedBy:score?.limitedBy??null,
      status,distanceM:Math.round(analysis.d),marginDb:round(analysis.modeledMargin),clearanceM:status==='unknown'?null:round(analysis.minimum),heightM:node.height,
      ...(status==='unknown'?{unknownReason:analysis.radioState!=='ready'?'radio':analysis.terrainStatus!=='ready'?'terrain':'canopy'}:{}),
      ...((plan.trees?.length??0)>0&&analysis.canopy?{canopy:{depthM:round(analysis.canopy.depthM),directTrees:analysis.canopy.hits.length,nearbyTrees:analysis.canopy.possibleFresnelTrees.length,
        calibration:analysis.canopy.calibration,attenuationDb:round(analysis.canopy.attenuationDb),scoringApplied:analysis.canopyUsable}}:{}),
      ...(analysis.terrainStatus==='ready'&&analysis.minimum<0?{terrainRisk:terrainCheck(analysis)}:{}),
      obstacle:obstruction ? {type:obstruction.category,heightM:obstruction.height} : null,
      measuredTest:measured ? {sent:measured.sent,received:measured.received} : null,
    };
  });
  const order = ['outside','range','unknown','blocked','tight','weak','trial'];
  let index = plan.nodes.findIndex(node => node.id === focusedNodeId);
  if (index < 0 && links.length) {
    index = links.reduce((first,link,i) => {
      const rank = order.indexOf(link.status), previous = order.indexOf(links[first].status);
      return rank < previous || (rank === previous && link.distanceM > links[first].distanceM) ? i : first;
    }, 0);
  }
  const node = plan.nodes[index];
  const selected = links => links?.find(link => link.node.id === node?.id);
  const prior = selected(proposal?.beforeLinks), trial = selected(proposal?.afterLinks);
  const radio = plan.radio;
  const hardware = {profile:radio.profile===DR124_PROFILE?DR124_PROFILE:'custom',frequencyMHz:radio.freq,txPowerDbm:radio.tx,
    ...(radio.profile===DR124_PROFILE?{modulation:radio.modulation,rate:radio.rate,fec:radio.fec}:{}),
    sensitivityDbm:radioStatus(radio)==='ready'?radio.sensitivity:null};
  const receiverSite=plan.receiverSites?.find(site=>site.id===plan.gateway.siteId);
  const receiverStatus=insideNoGo(plan.gateway,plan.noGoAreas)?'blocked':receiverSite?receiverSiteStatus(receiverSite,plan.gateway).status:'unknown';
  const target=node?nodeTargetStatus(node,plan):null;
  return {
    language:locale,topic,hardware,receiverHeightM:plan.gateway.height,focus:index >= 0 ? index+1 : null,links,
    ...(node?{placement:{receiver:{surveyed:Boolean(receiverSite),inNoGo:insideNoGo(plan.gateway,plan.noGoAreas),status:receiverStatus,
      power:receiverSite?.power??'unknown',backhaul:receiverSite?.backhaul??'unknown',access:receiverSite?.access??'unknown',
      mastHeightM:round(plan.gateway.height),mastLimitM:round(receiverSite?.mastLimitM??null)},
      sensorTarget:{marked:Boolean(node.target),status:target.status,distanceM:round(target.distanceM),
        targetZoneRadiusM:round(node.targetZoneRadiusM),maxCableLengthM:round(node.maxCableLengthM)}}}:{}),
    ...(question ? {question} : {}),
    comparison:proposal&&node ? {
      readyBefore:proposal.readyBefore,readyAfter:proposal.readyAfter,moveM:Math.round(proposal.moveM),raiseM:round(proposal.raiseM),
      distanceBeforeM:Math.round(distance(proposal.before,node)),distanceAfterM:Math.round(distance(proposal.after,node)),
      ...(proposal.displayedLayout ? {displayedLayout:proposal.displayedLayout} : {}),
      ...(prior ? {scoreBefore:estimateLinkScore(prior.analysis,prior.status)?.value??null} : {}),
      ...(trial ? {scoreAfter:estimateLinkScore(trial.analysis,trial.status)?.value??null} : {}),
      ...(proposal.preview ? {preview:true} : {}),
      ...(trial ? {statusAfter:trial.status,clearanceAfterM:trial.status==='unknown'?null:round(trial.analysis.minimum),terrainRisk:terrainCheck(trial.analysis)} : {}),
    } : null,
  };
}
