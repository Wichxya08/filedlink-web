import {language} from './i18n.js';
import {metrics, selectReadings, chartBounds} from './sensor-data.js?v=20261130-readings';

const L = (th, en) => language === 'en' ? en : th;
const safe = value => String(value).replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[char]);
export const recordUrl = new URL('./sensor-test-2026-10-30.json', import.meta.url).href;
const formats = {};
function formatters() {
  if (formats[language]) return formats[language];
  const locale = L('th-TH-u-ca-gregory', 'en-GB');
  const dateFormat = options => new Intl.DateTimeFormat(locale, {timeZone:'Asia/Bangkok', ...options});
  return formats[language] = {
    day:dateFormat({day:'numeric',month:'short',year:'numeric'}),
    shortDay:dateFormat({day:'numeric',month:'short'}),
    time:dateFormat({hour:'2-digit',minute:'2-digit',hourCycle:'h23'}),
    seconds:dateFormat({hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}),
    number:new Intl.NumberFormat(locale, {maximumFractionDigits:2}),
  };
}

export function receiptTime(value) {
  const f = formatters();
  return `${f.day.format(value)} · ${f.seconds.format(value)}`;
}
const measure = (value, unit) => value == null ? '—' : `${formatters().number.format(value)} ${unit}`;
const deviceLabel = id => id ? L(`อุปกรณ์ ${id}`, `Device ${id}`) : L('ไม่ระบุอุปกรณ์', 'Unassigned device');
const paths = {
  moisture: '<path d="M12 3.3s-6.2 6.8-6.2 11.1a6.2 6.2 0 0 0 12.4 0C18.2 10.1 12 3.3 12 3.3Z"/><path d="M9 15.2a3 3 0 0 0 2.5 2.7"/>',
  temperature: '<path d="M9 14.1V5a3 3 0 0 1 6 0v9.1a5.2 5.2 0 1 1-6 0Z"/><path d="M12 8v9m6-10h2m-2 4h2"/><circle cx="12" cy="17.8" r="1.2"/>',
  humidity: '<path d="M8 3s-4.3 5-4.3 8a4.3 4.3 0 0 0 8.6 0C12.3 8 8 3 8 3Zm9 7s-3.7 4.4-3.7 7a3.7 3.7 0 0 0 7.4 0c0-2.6-3.7-7-3.7-7Z"/>',
};
function metricIcon(key) {
  return `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${paths[key] || paths.temperature}</svg>`;
}
function clockTick(t, multiDay) {
  const f = formatters();
  return multiDay ? `${f.shortDay.format(t)} · ${f.time.format(t)}` : f.time.format(t);
}

function graph(points, key) {
  const f = formatters(), m = metrics[key];
  const first = points[0].time, last = points.at(-1).time;
  const domain = chartBounds(points.map(row => row[key]));
  const ticks = [domain.upper,(domain.upper + domain.lower) / 2,domain.lower];
  const top = value => 100 * (domain.upper - value) / (domain.upper - domain.lower);
  const x = time => last === first ? 50 : 100 * (time - first) / (last - first);
  const multiDay = f.day.format(first) !== f.day.format(last);
  const axis = last === first ? `<span>${clockTick(first, multiDay)}</span>`
    : `<span>${clockTick(first, multiDay)}</span><span>${clockTick(last, multiDay)}</span>`;
  return `<div class="sr-graph" data-metric="${key}">
    <div class="sr-y-axis" aria-hidden="true">${ticks.map(value => `<span>${f.number.format(value)}</span>`).join('')}</div>
    <div class="sr-plot" tabindex="0" role="slider" aria-label="${m[language]}" aria-orientation="horizontal"
        aria-valuemin="1" aria-valuemax="${points.length}" aria-valuenow="${points.length}">
      <div class="sr-plot-grid" aria-hidden="true"></div><div class="sr-track" aria-hidden="true"></div>
      ${points.map(row => `<i aria-hidden="true" class="sr-dot" style="left:${x(row.time)}%;top:${top(row[key])}%"></i>`).join('')}
    </div>
    <div class="sr-x-axis" aria-hidden="true">${axis}</div>
  </div>
  <div class="sr-chart-footer"><span class="sr-chart-readout"></span><small>${L('แตะกราฟหรือใช้ปุ่ม ← →','Tap the plot or use ← →')}</small></div>`;
}

export function mountSensorResults(root) {
  let device, hours = 0, metric = 'soil', page = 0, cursorTime = null;
  let source = [], mode, archiveDevice, view;

  function reset() {
    device = undefined; hours = 0; metric = 'soil'; page = 0; cursorTime = null;
  }

  function clear() {
    source = []; view = undefined; archiveDevice = undefined;
    root.replaceChildren();
  }

  function inspect(index) {
    const points = view.points, row = points[index], key = view.metric;
    const plot = root.querySelector('.sr-plot');
    if (!plot || !row) return;
    const dots = plot.querySelectorAll('.sr-dot');
    plot.querySelector('.sr-dot.selected')?.classList.remove('selected');
    dots[index].classList.add('selected');
    plot.querySelector('.sr-track').style.left = dots[index].style.left;
    const text = `${receiptTime(row.time)} ICT · ${measure(row[key], metrics[key].unit)}`;
    plot.setAttribute('aria-valuenow', String(index + 1));
    plot.setAttribute('aria-valuetext', text);
    root.querySelector('.sr-chart-readout').textContent = text;
  }

  function pick(index) {
    const points = view.points;
    const i = Math.min(points.length - 1, Math.max(0, index));
    cursorTime = i === points.length - 1 ? null : points[i].time;
    inspect(i);
  }

  function draw() {
    const f = formatters();
    view = selectReadings(source,{device, hours, metric});
    const {devices, selected, available, latest, filtered, points, pointCount} = view;
    if (!devices.length) {
      root.innerHTML = `<div class="sr-empty"><h2>${L('ยังไม่มีค่าที่บันทึก','No readings yet')}</h2><p>${L('เมื่ออุปกรณ์ส่งค่าถึงฟาร์ม ค่าที่ได้รับจะแสดงที่นี่','Readings appear here when the farm receives them.')}</p></div>`;
      return;
    }
    metric = view.metric || 'soil';
    const m = metrics[metric];
    const archived = mode === 'recorded';
    const name = archived ? archiveDevice.name : deviceLabel(selected);
    const perPage = archived ? 8 : 15;
    const pages = Math.max(1, Math.ceil(filtered.length / perPage));
    page = Math.min(page, pages - 1);
    const current = filtered.slice(page * perPage, (page + 1) * perPage);
    const periods = [
      [0, L('ทุกวันที่บันทึก','All dates')], [6, L('6 ชั่วโมงล่าสุด','Last 6 hours')],
      [24, L('24 ชั่วโมงล่าสุด','Last 24 hours')], [168, L('7 วันล่าสุด','Last 7 days')],
    ];
    const filters = `<div class="sr-filters">${devices.length > 1 ? `<label>${L('อุปกรณ์','Device')}
      <select data-filter="device">${devices.map((id, i) => `<option value="${i}" ${id === selected ? 'selected' : ''}>${safe(deviceLabel(id))}</option>`).join('')}</select></label>` : ''}
      ${archived ? '' : `<label>${L('ช่วงเวลา','Time range')}<select data-filter="range">${periods.map(([h, text]) => `<option value="${h}" ${hours === h ? 'selected' : ''}>${text}</option>`).join('')}</select></label>`}</div>`;
    const header = `<div class="sr-context"><div><h2>${safe(name)}</h2>
      <p>${archived ? `${f.day.format(source[0].time)} · ` : ''}${L(`${filtered.length} รายการ`,`${filtered.length} ${filtered.length === 1 ? 'record' : 'records'}`)} · ${L('เวลาไทย (UTC+7)','Bangkok time (UTC+7)')}</p>
      </div>${filters}</div>`;
    if (!filtered.length) {
      root.innerHTML = `${header}<div class="sr-empty"><h3>${L('ไม่มีค่าในช่วงที่เลือก','No readings in this period')}</h3>
        <button type="button" class="sr-text-action" data-reset-range>${L('ดูทุกวันที่บันทึก →','Show all dates →')}</button></div>`;
      return;
    }
    const dateSpan = f.day.format(filtered[0].time) !== f.day.format(filtered.at(-1).time);
    const card = key => {
      const detail = metrics[key], row = latest[key], active = key === metric;
      return `<button class="sr-metric" type="button" data-metric-choice="${key}" aria-pressed="${active}">
        <span class="sr-metric-top"><span class="sr-metric-icon" data-metric="${key}">${metricIcon(key)}</span>
        <span>${detail[language]}</span><span class="sr-choice-mark" aria-hidden="true">${active ? '✓' : '↗'}</span></span>
        <strong>${row ? f.number.format(row[key]) : '—'}${row ? `<small>${detail.unit}</small>` : ''}</strong>
        <span class="sr-metric-time">${row ? `${L('รับล่าสุด','Last received')} · ${dateSpan ? f.shortDay.format(row.time) + ' · ' : ''}${f.time.format(row.time)}`
          : L('ไม่มีค่าที่บันทึกในช่วงนี้','No value in this period')}</span></button>`;
    };
    const last = filtered[0];
    const earlierDay = mode === 'live' && last.time < Date.now() && f.day.format(last.time) !== f.day.format(Date.now());
    const chartRange = points.length ? points.map(row => row[metric]) : [];
    root.innerHTML = `${header}
      ${earlierDay ? `<p class="sr-age">${L('ข้อมูลย้อนหลัง · ฟาร์มรับข้อมูลจากอุปกรณ์ครั้งล่าสุด','Historical readings · Last device receipt')} ${receiptTime(last.time)} ICT</p>` : ''}
      ${available.length ? `<div class="sr-analysis${available.length > 2 ? ' sr-multi' : ''}"><section class="sr-measurements" aria-label="${L('ค่าล่าสุดในช่วงที่เลือก','Latest values in the selected period')}">
        ${available.map(card).join('')}</section>
        <section class="sr-chart" data-metric="${metric}"><div class="sr-section-head"><h3>${m[language]} <span>(${m.unit})</span></h3>
        <span class="sr-count">${L(`${points.length} จุด`,`${points.length} ${points.length === 1 ? 'point' : 'points'}`)}</span></div>
        ${points.length ? `<p class="sr-chart-range">${L('ต่ำสุด','Min')} <b>${measure(Math.min(...chartRange), m.unit)}</b><span>·</span>${L('สูงสุด','Max')} <b>${measure(Math.max(...chartRange), m.unit)}</b></p>
          ${graph(points,metric)}${pointCount > points.length ? `<small>${L('กราฟแสดง 300 ค่าล่าสุด','Chart shows the latest 300 measured values.')}</small>` : ''}`
          : `<p class="sr-empty">${L('ไม่มีค่านี้ในช่วงเวลาที่เลือก','No values for this metric in the selected period.')}</p>`}
        </section></div>` : `<p class="sr-age">${L('มีเวลารับข้อมูล แต่ยังไม่มีค่าที่วัดได้','Receipt times are available. These records contain no measurements.')}</p>`}
      <section class="sr-history"><div class="sr-section-head"><div><h3>${L('ประวัติการวัด','Reading history')}</h3>
        <p>${L('เรียงจากล่าสุด · เวลาไทย','Newest first · Bangkok time')}</p></div>
        ${archived ? `<a class="sr-download" href="${recordUrl}" download="FiledLink-soil-test-2026-10-30.json">↓ ${L('ดาวน์โหลด JSON','Download JSON')}</a>` : ''}</div>
      <div class="sensor-table-wrap" tabindex="0" role="region" aria-label="${L('ตารางประวัติการวัด','Reading history table')}"><table>
        <thead><tr><th scope="col">${L('เวลาที่รับ','Received at')}</th>${available.map(key=>`<th scope="col">${metrics[key][language]} <small>(${metrics[key].unit})</small></th>`).join('')}</tr></thead>
        <tbody>${current.map(row => `<tr><td><time datetime="${new Date(row.time).toISOString()}">${f.seconds.format(row.time)}</time>${archived ? '' : `<small>${f.day.format(row.time)}</small>`}</td>
          ${available.map(key=>`<td>${row[key] == null ? `<span class="sr-missing" aria-label="${L('ไม่มีค่าที่บันทึก','No recorded value')}">—</span>` : f.number.format(row[key])}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>
      ${pages > 1 ? `<div class="sr-pager"><button type="button" data-page="-1" ${page===0?'disabled':''}>${L('ก่อนหน้า','Previous')}</button>
      <span>${page + 1} / ${pages}</span><button type="button" data-page="1" ${page===pages-1?'disabled':''}>${L('ถัดไป','Next')}</button></div>` : ''}</section>`;

    if (points.length) {
      const index = cursorTime == null ? -1 : points.findIndex(row => row.time === cursorTime);
      inspect(index < 0 ? points.length - 1 : index);
    }
  }

  root.addEventListener('change', event => {
    const filter = event.target.dataset.filter;
    if (!filter) return;
    if (filter === 'device') device = view.devices[Number(event.target.value)];
    else if (filter === 'range') hours = Number(event.target.value);
    page = 0; cursorTime = null; draw();
    root.querySelector(`[data-filter="${filter}"]`)?.focus();
  });
  root.addEventListener('click', event => {
    const choice = event.target.closest('[data-metric-choice]');
    if (choice) {
      metric = choice.dataset.metricChoice; cursorTime = null; draw();
      root.querySelector(`[data-metric-choice="${metric}"]`)?.focus({preventScroll:true});
      return;
    }
    if (event.target.closest('[data-reset-range]')) {
      hours = 0; page = 0; cursorTime = null; draw(); root.querySelector('[data-filter="range"]')?.focus(); return;
    }
    const step = event.target.closest('[data-page]');
    if (step && !step.disabled) {
      page += Number(step.dataset.page); draw();
      (root.querySelector(`[data-page="${step.dataset.page}"]:enabled`) || root.querySelector('[data-page]:enabled'))?.focus();
    }
  });
  function inspectAtPointer(event) {
    const plot = event.target.closest('.sr-plot');
    if (!plot || !view?.points.length) return;
    const rect = plot.getBoundingClientRect(), points = view.points;
    const targetTime = points[0].time + (event.clientX - rect.left) / rect.width * (points.at(-1).time - points[0].time);
    let nearest = 0;
    for (let i = 1; i < points.length; i++) {
      if (Math.abs(points[i].time - targetTime) < Math.abs(points[nearest].time - targetTime)) nearest = i;
    }
    pick(nearest);
  }
  root.addEventListener('pointerdown', inspectAtPointer);
  root.addEventListener('pointermove', event => { if (event.pointerType === 'mouse') inspectAtPointer(event); });
  root.addEventListener('keydown', event => {
    if (!event.target.matches('.sr-plot')) return;
    const index = Number(event.target.getAttribute('aria-valuenow')) - 1;
    const next = {ArrowLeft:index-1, ArrowDown:index-1, ArrowRight:index+1, ArrowUp:index+1, Home:0, End:view.points.length-1}[event.key];
    if (next !== undefined) { event.preventDefault(); pick(next); }
  });

  return {clear, reset, show(rows, context) {
    source = rows; mode = context.mode; archiveDevice = context.archiveDevice;
    // Keep keyboard focus during background refresh, without scrolling the page.
    const focused = root.contains(document.activeElement) ? document.activeElement : null;
    const focusSelector = focused?.matches('.sr-plot') ? '.sr-plot'
      : focused?.dataset.filter ? `[data-filter="${focused.dataset.filter}"]`
      : focused?.dataset.metricChoice ? `[data-metric-choice="${focused.dataset.metricChoice}"]`
      : focused?.dataset.page ? `[data-page="${focused.dataset.page}"]:enabled`
      : focused?.matches('.sensor-table-wrap') ? '.sensor-table-wrap' : null;
    draw();
    if (focusSelector) root.querySelector(focusSelector)?.focus({preventScroll:true});
  }};
}
