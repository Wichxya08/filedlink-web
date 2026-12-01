export const staleAfterMs = 180000;

export function receiptNotices(rows, previous, now) {
  const newest = new Map();
  for (const row of rows) {
    if (row.device && (!newest.has(row.device) || row.time > newest.get(row.device))) newest.set(row.device,row.time);
  }
  const next = new Map(previous);
  let stale = 0, restored = 0;
  for (const [device,time] of newest) {
    const state = now - time > staleAfterMs ? 'stale' : 'fresh';
    if (state === 'stale' && previous.get(device) !== 'stale') stale++;
    if (state === 'fresh' && previous.get(device) === 'stale') restored++;
    next.set(device,state);
  }
  return {next,stale,restored};
}
