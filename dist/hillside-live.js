import {localServices} from './runtime.js';
import {hillsideSnapshot} from './hillside-simulation.js';
import {language} from './i18n.js';
import {metrics} from './sensor-data.js';
import {hillsideSensors} from './hillside-example.js';

const L = (th,en) => language === 'en' ? en : th;
const number = value => new Intl.NumberFormat(L('th-TH','en-GB'),{maximumFractionDigits:1}).format(value);
const clock = value => new Intl.DateTimeFormat(L('th-TH','en-GB'),{
  timeStyle:'medium',timeZone:'Asia/Bangkok',
}).format(value);
const measure = (key,value) => `${number(value)} ${metrics[key].unit}`;
const interval = 5000;

async function loadSnapshot(signal) {
  if (!localServices) return hillsideSnapshot();
  const response = await fetch(new URL('./api/demo/hillside', import.meta.url), {signal,cache:'no-store'});
  if (!response.ok) throw Error('Demo server unavailable');
  return response.json();
}

function checkSnapshot(data) {
  if (data?.mode !== 'simulation' || !Number.isSafeInteger(data.sequence) || data.intervalMs !== interval ||
      !Array.isArray(data.readings) || data.readings.length !== 18) throw Error('Invalid simulation response');
  for (const [index,row] of data.readings.entries()) {
    const sensor = hillsideSensors[index % hillsideSensors.length];
    if (row?.device !== sensor.id || row.time !== (data.sequence - Math.floor(index / hillsideSensors.length)) * interval ||
        !sensor.metrics.every(key=>Number.isFinite(row[key]))) throw Error('Invalid simulated reading');
  }
  return data;
}

export function mountHillsideLive(root) {
  root.innerHTML = `<section class="paper hill-demo">
    <div class="hill-demo-head"><div><h2></h2><p></p></div><button class="button quiet" type="button"></button></div>
    <p class="hill-demo-state" role="status"></p>
    <div class="hill-demo-cards"></div>
    <p class="hill-demo-time"></p>
    <details class="hill-demo-history">
      <summary></summary><div class="sensor-table-wrap" tabindex="0"><table><thead></thead><tbody></tbody></table></div>
    </details>
  </section>`;
  const $ = selector => root.querySelector(selector);
  const control = $('.hill-demo-head button');
  let active = false, paused = false, failed = false, timer, pending, snapshot, updatedAt;

  function renderStatus() {
    const state = $('.hill-demo-state');
    const text = paused ? L('หยุดอัปเดตชั่วคราว','Updates paused')
      : failed ? L('ติดต่อเซิร์ฟเวอร์ไม่ได้ · จะลองใหม่อัตโนมัติ','Server unavailable · retrying automatically')
        : snapshot ? L('กำลังอัปเดต · ทุก 5 วินาที','Updating · every 5 seconds')
          : L('กำลังโหลดข้อมูลซ้อม…','Loading the practice readings…');
    if (state.textContent !== text) state.textContent = text;
    state.dataset.state = paused || failed ? 'stopped' : snapshot ? 'running' : 'connecting';
    control.textContent = paused ? L('เล่นต่อ','Resume') : L('หยุดชั่วคราว','Pause');
  }

  function renderData() {
    if (!snapshot) return;
    const {sequence,readings} = snapshot;
    root.dataset.sequence = String(sequence);
    const labels = hillsideSensors.map((sensor,i)=>`${L('จุด','Node')} 0${i+1} · ${sensor[language]}`);
    $('.hill-demo-cards').innerHTML = hillsideSensors.map((sensor,i)=>{
      const latest = readings[i];
      return `<article class="hill-demo-card">
        <h3>${labels[i]}</h3>
        <dl>${sensor.metrics.map(key=>`<div><dt>${metrics[key][language]}</dt><dd>${measure(key,latest[key])}</dd></div>`).join('')}</dl>
      </article>`;
    }).join('');
    $('.hill-demo-time').textContent = L(
      `ชุดล่าสุด ${sequence} · สร้างเมื่อ ${clock(readings[0].time)} · เว็บรับ ${clock(updatedAt)} (เวลาไทย)`,
      `Batch ${sequence} · Generated ${clock(readings[0].time)} · Received ${clock(updatedAt)} (ICT)`);
    $('thead').innerHTML = `<tr><th scope="col">${L('เวลาที่สร้าง (ICT)','Generated (ICT)')}</th><th scope="col">${L('เซนเซอร์','Sensor')}</th><th scope="col">${L('ค่าที่ได้รับ','Readings')}</th></tr>`;
    $('tbody').innerHTML = readings.map((row,i)=>{
      const sensorIndex = i % hillsideSensors.length;
      const values = hillsideSensors[sensorIndex].metrics.map(key=>`${metrics[key][language]} ${measure(key,row[key])}`);
      return `<tr><td>${clock(row.time)}</td><td>${labels[sensorIndex]}</td><td>${values.join(' · ')}</td></tr>`;
    }).join('');
  }

  function render() {
    $('.hill-demo-head h2').textContent = L('แปลงบนเขา 300 ไร่','300-rai hillside');
    $('.hill-demo-head p').textContent = L(
      localServices ? 'ข้อมูลซ้อมจากเซิร์ฟเวอร์บนเครื่อง · 3 เซนเซอร์' : 'ข้อมูลซ้อมจำลองบนเบราว์เซอร์ · 3 เซนเซอร์',
      localServices ? 'Simulated on the local server · 3 sensors' : 'Simulated in this browser · 3 sensors');
    $('.hill-demo-history summary').textContent = L('ดู 18 ค่าล่าสุดจากทั้ง 3 จุด','See the latest 18 packets across all 3 nodes');
    renderStatus();
    renderData();
  }

  function stop() {
    clearTimeout(timer);
    pending?.abort();
    pending = undefined;
  }

  async function update() {
    if (!active || paused || document.hidden || pending) return;
    const controller = new AbortController();
    pending = controller;
    const timeout = setTimeout(()=>controller.abort(),4000);
    try {
      const next = checkSnapshot(await loadSnapshot(controller.signal));
      if (pending !== controller) return;
      if (!snapshot || next.sequence > snapshot.sequence) {
        snapshot = next;
        updatedAt = Date.now();
        renderData();
      }
      failed = false;
    } catch {
      if (pending === controller) failed = true;
    } finally {
      clearTimeout(timeout);
      if (pending === controller) {
        pending = undefined;
        renderStatus();
        timer = setTimeout(update,interval);
      }
    }
  }

  control.onclick = () => {
    paused = !paused;
    renderStatus();
    if (paused) stop();
    else update();
  };
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) stop();
    else update();
  });
  return {render,setActive(value) {
    if (active === value) return;
    active = value;
    root.hidden = !value;
    if (active) {render();update();}
    else stop();
  }};
}
