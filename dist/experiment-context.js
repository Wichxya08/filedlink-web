export const LINK_MODEL_VERSION = 'filedlink-link-v4-orchard-calibration';

export function analysisContext(plan) {
  return {
    modelVersion:LINK_MODEL_VERSION,
    boundary:plan.boundary,
    trees:plan.trees??[],
    canopyCalibration:plan.canopyCalibration??[],
    receiverSites:plan.receiverSites??[],
    noGoAreas:plan.noGoAreas??[],
    terrain:plan.terrain ? {
      status:plan.terrain.status,
      provenance:plan.terrain.provenance ?? plan.terrain.sample?.provenance ?? null,
    } : {status:plan.mode === 'demo' ? 'synthetic' : 'assumed-flat',provenance:null},
  };
}

export function testSnapshot(plan,node,choice=null) {
  return structuredClone({
    choice,gateway:plan.gateway,node,radio:plan.radio,mode:plan.mode,
    obstacles:plan.obstacles,context:analysisContext(plan),
  });
}

export function sameAnalysisContext(snapshot,plan) {
  if (!snapshot?.context) return false;
  const context=analysisContext(plan);
  if (plan.terrain && (context.terrain.status !== 'ready' || !context.terrain.provenance?.id)) return false;
  return JSON.stringify(snapshot.context) === JSON.stringify(context);
}
