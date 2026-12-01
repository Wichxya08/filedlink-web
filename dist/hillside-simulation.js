export const hillsideIntervalMs = 5000;
const historyRounds = 6;
const roundValue = value => Math.round(value * 10) / 10;

export function hillsideSnapshot(now = Date.now()) {
  const sequence = Math.floor(now / hillsideIntervalMs);
  const readings = Array.from({length:historyRounds}, (_,i) => {
    const tick = sequence - i;
    const time = tick * hillsideIntervalMs;
    const wave = Math.sin(tick / 6);
    const drift = Math.cos(tick / 11);
    return [
      {device:'node-1',time,moisture:roundValue(32 + 2.5 * wave),soil:roundValue(23 + drift)},
      {device:'node-2',time,air:roundValue(27 + 2 * wave),humidity:roundValue(73 - 4 * wave)},
      {device:'node-3',time,moisture:roundValue(44 + 2.7 * drift),soil:roundValue(25 + .8 * wave)},
    ];
  }).flat();
  return {mode:'simulation',sequence,intervalMs:hillsideIntervalMs,readings};
}
