export const FULL_CLEARANCE = 0.6;
export const FULL_RESERVE_DB = 10;

// ITU-R P.526-16 §4.1, eq. (31): one dominant knife edge.
export function diffractionLoss(clearance) {
  const v = -Math.SQRT2 * clearance;
  if (v <= -0.78) return 0;
  const offset = v - 0.1;
  return Math.max(0, 6.9 + 20 * Math.log10(Math.hypot(1,offset) + offset));
}

function clearanceScore(clearance) {
  if (clearance >= FULL_CLEARANCE) return 10;
  if (clearance >= 0) return Math.min(9,5 + Math.floor(clearance / (FULL_CLEARANCE / 5)));
  if (clearance >= -0.25) return 4;
  if (clearance >= -0.75) return 3;
  return clearance >= -1.5 ? 2 : 1;
}

function reserveScore(reserveDb) {
  if (reserveDb < 0) return Math.max(1,5 + Math.floor(reserveDb / 3));
  return Math.min(10,5 + Math.floor(reserveDb / (FULL_RESERVE_DB / 5)));
}

export function estimateLinkScore(analysis, status) {
  if (['outside','range','unknown'].includes(status) || analysis.terrainStatus !== 'ready' ||
      !Number.isFinite(analysis.margin) || analysis.canopy && !analysis.canopyUsable) return null;

  let clearance = Infinity;
  for (const point of analysis.samples) {
    if (point.r > 0) clearance = Math.min(clearance,(point.los - point.top) / point.r);
  }
  if (!Number.isFinite(clearance)) return null;

  const lossDb = diffractionLoss(clearance);
  // analyze() includes receiver sensitivity and the plan's fade allowance.
  const reserveDb = analysis.margin - lossDb;
  const path = clearanceScore(clearance), power = reserveScore(reserveDb);
  return {value:Math.min(path,power),clearance,lossDb,reserveDb,limitedBy:path <= power ? 'path' : 'power'};
}
