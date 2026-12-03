import {validate} from './model.js';
import {estimateLinkScore} from './link-score.js';
import {linkOutcome} from './visual-advice-model.js';

const validHeight = height => Number.isFinite(height) && height >= .5 && height <= 100;
const validScore = value => Number.isInteger(value) && value >= 1 && value <= 10;
const endpoint = ({id,name,lat,lon,height}) => ({id,name,lat,lon,height});

export function comparePlacementScore(plan, link) {
  const reference = plan.placementScores?.records.find(record => record.id === link?.node.id);
  const initial = reference?.value ?? null;
  const current = link ? estimateLinkScore(link.analysis,link.status)?.value ?? null : null;
  return {reference,initial,current,delta:initial !== null && current !== null ? current - initial : null};
}

// Keep the original inputs until terrain arrives, even if the user moves a pin first.
// Sensors placed with identical surroundings share one pending snapshot.
export function capturePlacements(plan, layout = plan, source = 'placed') {
  const history = plan.placementScores ??= {records:[], pending:[]};
  const active = new Set(plan.nodes.map(node => node.id));
  history.records = history.records.filter(record => active.has(record.id));
  for (const group of history.pending) group.nodes = group.nodes.filter(node => active.has(node.id));
  history.pending = history.pending.filter(group => group.nodes.length);

  const recorded = new Set(history.records.map(record => record.id));
  const added = layout.nodes.filter(node => active.has(node.id) && !recorded.has(node.id));
  if (!added.length) return;
  const settings = {
    version:1, mode:layout.mode, gateway:endpoint(layout.gateway), boundary:layout.boundary,
    radio:layout.radio, obstacles:layout.obstacles, trees:layout.trees ?? [], canopyCalibration:layout.canopyCalibration ?? [],
  };
  const signature = JSON.stringify(settings);
  let group = history.pending.find(candidate => JSON.stringify(candidate.settings) === signature);
  if (!group) {
    group = {settings:structuredClone(settings), nodes:[]};
    history.pending.push(group);
  }
  for (const node of added) {
    group.nodes.push(endpoint(node));
    history.records.push({id:node.id, source, value:null, receiverHeight:layout.gateway.height, sensorHeight:node.height});
  }
}

export function resolvePlacementScores(plan, terrain) {
  const history = plan.placementScores;
  if (!history?.pending.length || terrain?.status !== 'ready' || !terrain.sample) return false;
  let changed = false;
  for (const group of history.pending) {
    const layout = {...group.settings, terrain};
    group.nodes = group.nodes.filter(node => {
      const {analysis,status} = linkOutcome(layout,node);
      if (!analysis.invalid && status !== 'outside' && analysis.terrainStatus !== 'ready') return true;
      const record = history.records.find(item => item.id === node.id);
      record.value = estimateLinkScore(analysis,status)?.value ?? null;
      changed = true;
      return false;
    });
  }
  history.pending = history.pending.filter(group => group.nodes.length);
  return changed;
}

// Old personal plans contain no placement history. Use their earliest available
// layout and label it accordingly. Built-in demo pins have a known starting layout.
export function restorePlacementScores(plan, starter) {
  const stored = plan.placementScores;
  const history = plan.placementScores = {records:[], pending:[]};
  const active = new Set(plan.nodes.map(node => node.id));
  const seen = new Set();
  if (Array.isArray(stored?.records)) {
    for (const record of stored.records.slice(0,30)) {
      if (!record || !active.has(record.id) || seen.has(record.id) ||
          !['placed','saved'].includes(record.source) || !validHeight(record.receiverHeight) ||
          !validHeight(record.sensorHeight) || !(record.value === null || validScore(record.value))) continue;
      const {id,source,value,receiverHeight,sensorHeight} = record;
      history.records.push({id,source,value,receiverHeight,sensorHeight});
      seen.add(id);
    }
  }
  const unresolved = new Set(history.records.filter(record => record.value === null).map(record => record.id));
  if (Array.isArray(stored?.pending)) {
    for (const group of stored.pending.slice(0,30)) {
      if (!Array.isArray(group?.nodes) || group.nodes.length > 30 || !group.settings) continue;
      const nodes = group.nodes.filter(node => node && unresolved.has(node.id)).map(endpoint);
      if (!nodes.length) continue;
      try {
        const {version,mode,gateway,boundary,radio,obstacles,trees,canopyCalibration} = group.settings;
        const settings = {version,mode,gateway,boundary,radio,obstacles,trees,canopyCalibration};
        validate({...settings,nodes,tests:[]});
        history.pending.push({settings,nodes});
        for (const node of nodes) unresolved.delete(node.id);
      } catch { /* An unreadable historic layout cannot supply a reference score. */ }
    }
  }
  if (starter && plan.origin?.lat === starter.origin?.lat && plan.origin?.lon === starter.origin?.lon &&
      JSON.stringify(plan.boundary) === JSON.stringify(starter.boundary)) {
    capturePlacements(plan,starter);
  }
  capturePlacements(plan,plan,'saved');
}
