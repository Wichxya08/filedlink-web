import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {normalizeReadings, selectReadings, chartBounds} from './dist/sensor-data.js';

test('the selected Supabase test preserves the exact clock, units and rows for device 1', async () => {
  const data = JSON.parse(await readFile(new URL('./dist/sensor-test-2026-10-30.json', import.meta.url), 'utf8'));
  const view = selectReadings(normalizeReadings(data.readings));
  assert.deepEqual(data.device, {id:1,name:'iorss0'});
  assert.deepEqual(data.readings.map(row => row.id), [27,28,29,30,31,32,33,34]);
  assert.deepEqual(view.available, ['moisture','soil']);
  assert.equal(view.selected, '1');
  assert.equal(view.points.length, 8);
  assert.equal(view.points[0].time, Date.parse('2026-10-30T09:35:09.192Z'));
  assert.equal(view.latest.soil.time, Date.parse('2026-10-30T13:15:10.149Z'));
  assert.deepEqual(view.points.map(row => [row.moisture,row.soil]),
    [[27.9,26.3],[27.9,26.6],[27.9,26.8],[27.9,27.1],[27.8,27.1],[27.8,27.4],[27.8,27.5],[27.7,27.5]]);
});

test('metric cards use each metric’s own last receipt; zero, missing and out-of-window stay distinct', () => {
  const rows = normalizeReadings([
    {device_id:1,created_at:'2026-10-30T12:00:00Z',soil_humi:0,soil_temp:26},
    {device_id:1,created_at:'2026-09-30T12:00:00Z',air_humi:46},
    {device_id:2,created_at:'2026-10-30T13:00:00Z',soil_temp:30},
  ]);
  const all = selectReadings(rows,{device:'1',metric:'humidity'});
  assert.equal(all.latest.humidity.time, Date.parse('2026-09-30T12:00:00Z'));
  assert.equal(all.latest.moisture.moisture, 0);
  assert.equal(all.points.length, 1);
  const day = selectReadings(rows,{device:'1',metric:'humidity',hours:24,now:Date.parse('2026-10-30T13:00:00Z')});
  assert.equal(day.filtered.length, 1);
  assert.equal(day.latest.humidity, undefined);
  assert.deepEqual(day.points, []);
  assert.equal(selectReadings(rows,{device:'2'}).latest.soil.soil, 30);
  assert.equal(selectReadings(rows,{device:'1',hours:24,now:Date.parse('2026-11-30T13:00:00Z')}).filtered.length, 0);
});

test('empty, flat and long series use real point counts and keep history available', () => {
  assert.deepEqual(selectReadings([]).available, []);
  const [row] = normalizeReadings([{device_id:1,created_at:'2026-10-30T13:00:00Z',soil_temp:1}]);
  const rows = Array.from({length:310}, (_,i) => ({...row,time:row.time-i*1000}));
  const view = selectReadings(rows);
  assert.equal(view.filtered.length,310);
  assert.equal(view.pointCount,310);
  assert.equal(view.points.length,300);
  assert.equal(view.points.at(-1).time, rows[0].time);
  for (const values of [[0],[10,10],[-5,10],[27.7,27.9]]) {
    const {lower,upper} = chartBounds(values);
    assert.ok(lower <= Math.min(...values) && upper >= Math.max(...values) && upper > lower);
  }
});
