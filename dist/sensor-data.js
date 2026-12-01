function number(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export const metrics = {
  moisture: { th: 'ความชื้นดิน', en: 'Soil moisture', unit: '%' },
  soil: { th: 'อุณหภูมิดิน', en: 'Soil temperature', unit: '°C' },
  air: { th: 'อุณหภูมิอากาศ', en: 'Air temperature', unit: '°C' },
  humidity: { th: 'ความชื้นอากาศ', en: 'Air humidity', unit: '%' },
};

export function normalizeReadings(payload) {
  if (payload === null) return [];
  if (!Array.isArray(payload)) throw new Error('Unexpected RPC result');
  return payload.flatMap(row => {
    if (!row || typeof row !== 'object') return [];
    const stamp = row.created_at ?? row.recorded_at;
    const time = typeof stamp === 'string' ? Date.parse(stamp) : NaN;
    if (!Number.isFinite(time)) return [];
    return [{
      time,
      device: String(row.device_id ?? row.node_id ?? '').trim(),
      moisture: number(row.soil_humi ?? row.soil_hum ?? row.moisture),
      soil: number(row.soil_temp),
      air: number(row.air_temp ?? row.temperature),
      humidity: number(row.air_humi ?? row.air_hum ?? row.humidity),
    }];
  }).sort((a, b) => b.time - a.time);
}

export function sampleReadings(now = Date.now()) {
  return normalizeReadings(Array.from({ length: 48 }, (_, i) => {
    const common = { created_at: new Date(now - i * 20 * 60000).toISOString() };
    return [
      { ...common, node_id: 'soil-01', soil_humi: 42 + 7 * Math.sin(i / 3), soil_temp: 26 + 3 * Math.sin(i / 8) },
      { ...common, node_id: 'weather-01', air_temp: 30 + 4 * Math.sin(i / 7), air_humi: 65 - 9 * Math.sin(i / 7) },
    ];
  }).flat());
}

export function selectReadings(rows, { device, hours = 0, metric = 'soil', now = Date.now() } = {}) {
  // normalizeReadings puts the newest receipt first.
  const devices = [...new Set(rows.map(row => row.device))];
  const selected = devices.includes(device) ? device : devices[0];
  const stream = rows.filter(row => row.device === selected);
  const since = hours ? now - hours * 3600000 : -Infinity;
  const filtered = stream.filter(row => row.time >= since);
  const available = Object.keys(metrics).filter(key => stream.some(row => row[key] !== null));
  const latest = Object.fromEntries(available.map(key => [key, filtered.find(row => row[key] !== null)]));
  const selectedMetric = available.includes(metric) ? metric : available[0];
  const measured = selectedMetric ? filtered.filter(row => row[selectedMetric] !== null) : [];
  return {devices, selected, available, latest, filtered, metric: selectedMetric,
    points: measured.slice(0, 300).reverse(), pointCount: measured.length};
}

export function chartBounds(values) {
  const min = Math.min(...values), max = Math.max(...values);
  // Give closely spaced readings a legible scale with three round tick labels.
  const half = Math.max(0.5, (max - min) / 2);
  const magnitude = 10 ** Math.floor(Math.log10(half));
  const step = ([1, 2, 2.5, 5, 10].find(value => value * magnitude >= half) || 10) * magnitude;
  const lower = Math.floor(min / step) * step;
  return {lower, upper: Math.max(lower + step * 2, Math.ceil(max / step) * step)};
}
