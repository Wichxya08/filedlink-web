import {language, t} from './i18n.js';
import {coordinates, formatLinkDistance, signalOverview,pilotLinkComparison} from './signal-overview-model.js';
import {deliveryPercent} from './field-pilot-model.js';
import {estimateLinkScore,FULL_CLEARANCE,FULL_RESERVE_DB} from './link-score.js';
import {coversForestField,forestRelief,regionalTerrain,forestTerrainSource,loadForestTerrain,loadForestCover,woodlandFrame} from './forest-data.js';
import {forestCells,forestVegetationFeatures} from './forest-3d-model.js';
import {addVegetationLayers,emphasizeCanopy} from './vegetation-layers.js';
import {showTreeModels} from './tree-mesh.js';
import {canopyEvidence} from './orchard-ui.js';
import {localServices} from './runtime.js';

const L = (th, en) => language === 'en' ? en : th;
const TERRAIN_SOURCE = 'signal-dem';
const SHADE_SOURCE = 'signal-dem-shade';
const HILLSHADE = 'signal-hillshade';
const CAMERA_3D = {pitch:52, bearing:-20};
const CAMERA_2D = {pitch:0, bearing:0};
const fmt = meters => formatLinkDistance(meters, L('th-TH', 'en'));
const esc = text => String(text).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const scoreText = score => score ? `${score.value}/10` : '—';
const scoreTone = score => !score ? 'pending' : score.value >= 8 ? 'good' : score.value >= 5 ? 'check' : 'risk';
const db = value => `${new Intl.NumberFormat(L('th-TH','en'),{maximumFractionDigits:1}).format(value)} dB`;
const labels = {
  trial: ['น่าลองส่งข้อมูลจริง', 'Ready for a field test'],
  blocked: ['มีสิ่งบังทาง', 'Path blocked'],
  tight: ['รอบแนวสัญญาณแคบ', 'Needs more clearance'],
  weak: ['สัญญาณที่ประเมินอ่อน', 'Low estimated signal'],
  range: ['เกินขอบเขตการประเมิน', 'Outside model range'],
  outside: ['จุดอยู่นอกขอบสวน', 'Outside the field'],
  unknown: ['ต้องตรวจข้อมูลวิทยุ พื้นที่ หรือพุ่มไม้', 'Radio, elevation or canopy needs checking'],
};
const nextSteps = {
  trial: ['ลองรับส่งด้วยอุปกรณ์จริงที่จุดนี้ แล้วบันทึกผล', 'Test with your actual devices at this spot and record the result.'],
  blocked: ['ลองยกเสาตัวรับหรือย้ายไปจุดที่แนวระหว่างอุปกรณ์โล่งกว่า', 'Try a taller receiver pole or move it to a clearer line.'],
  tight: ['ลองยกเสาเพื่อเพิ่มพื้นที่โล่งรอบแนวสัญญาณ', 'Try a taller pole to give the signal path more room.'],
  weak: ['ตรวจการตั้งค่าเสาอากาศและกำลังส่งก่อนลองลดระยะ', 'Check the antenna and radio settings, then try a shorter link if needed.'],
  range: ['ระยะนี้ยังวัดจากพิกัดได้ ให้ยืนยันด้วยการทดสอบจริง', 'The map still measures this distance. Check the link with an on-site test.'],
  outside: ['เช็กว่าขอบสวนและหมุดตรงกับพื้นที่ที่ต้องการวัด', 'Check that the boundary and pins match the area you want to monitor.'],
  unknown: ['ตรวจความไวรับในค่าตั้งอุปกรณ์และสถานะระดับพื้นที่', 'Check receiver sensitivity in Device settings and the elevation data status.'],
};

export function mountSignalOverview({getPlan, getSelection, onSelect, getView, setView, getCanopy, setCanopy, loadRenderer, mapStyle, localizeMap, openOptions, recordTest, pilot}) {
  const root = document.getElementById('signal-overview');
  root.innerHTML = `
    <header class="signal-heading">
      <div><h1></h1><p></p></div>
      <div class="signal-heading-actions"><a href="#planner" data-signal-edit></a><a href="#validation" data-signal-tests></a><button type="button" data-signal-scores></button><button type="button" id="signal-ask-shortcut" aria-controls="signal-ai" hidden></button></div>
      <dl class="signal-at-a-glance"><div><dt></dt><dd></dd></div><div><dt></dt><dd></dd></div><div><dt></dt><dd></dd></div><div><dt></dt><dd></dd></div></dl>
    </header>
    <div class="signal-priority"></div>
    <div class="signal-layout">
      <section id="satellite-terrain" class="satellite-terrain"></section>
      <section class="signal-map-card">
        <div class="signal-map-bar"><div><strong></strong><span></span></div>
          <button type="button" data-signal-canopy aria-pressed="false" hidden></button><button type="button" data-signal-3d aria-pressed="false">3D</button><button type="button" data-fit></button>
        </div>
        <div class="signal-map-area">
          <div id="signal-map"></div>
          <p class="signal-map-state" role="status"></p>
        </div>
        <div class="signal-map-legend">
          <span class="signal-legend-field"></span><span class="signal-legend-trial"></span>
          <span class="signal-legend-review"></span><span class="signal-legend-blocked"></span><span class="signal-legend-obstacle"></span>
          <span class="signal-legend-canopy" hidden></span><span class="signal-legend-grass" hidden></span>
          <span class="signal-legend-gap" hidden></span>
          <span class="signal-legend-preview" hidden></span>
        </div>
        <p class="signal-terrain-view" hidden role="status"></p>
        <p class="signal-point-terrain" hidden role="status"></p>
      </section>
      <section class="signal-list">
        <div class="signal-list-header"><h2 tabindex="-1"></h2><p></p></div>
        <div class="signal-rows"></div>
        <div class="signal-selected" aria-live="polite"></div>
        <details class="signal-score-method"><summary></summary><p></p>
          <a href="https://www.itu.int/rec/R-REC-P.525-5-202411-I/en" target="_blank" rel="noopener">ITU-R P.525 ↗</a>
          <a href="https://www.itu.int/rec/R-REC-P.526-16-202511-I/en" target="_blank" rel="noopener">ITU-R P.526 ↗</a>
        </details>
      </section>
      <section id="signal-ai" class="field-ai" aria-label="Gemini"></section>
    </div>
    <p class="signal-range-note"></p>`;
  const $ = selector => root.querySelector(selector);
  let map, opening, status = 'loading', selected = '', defaultNode = '', plan, overview, preview, terrainPoint, pins = [], applyLabels = () => {};
  let wants3D = getView(), terrainData, terrainRequest, terrainKind, terrainFailed = false;
  let coverReader, coverRequest, coverKey, coverCells, coverGeometry, drawnCoverSource, hadMesh;
  const active = () => !root.closest('.page').hidden;
  const focusedNode = () => selected || defaultNode;
  const has3D = () => map?.getTerrain()?.source === TERRAIN_SOURCE;
  const preparingFarm = () => pilot?.kind==='forest' && ['idle','loading'].includes(plan?.terrain?.status);

  function renderText() {
    const terrainDemo = Boolean(pilot?.layout()) && ['forest','hill'].includes(pilot.kind);
    $('.signal-heading h1').textContent = L('เช็กสัญญาณ','Check signal');
    $('.signal-heading p').textContent = terrainDemo && pilot.kind === 'hill' ? L('แปลงซ้อมบนเขา 300 ไร่ · ห้วยเขย่ง จ.กาญจนบุรี','300-rai hillside practice plot · Huai Khayeng, Kanchanaburi')
      : terrainDemo ? L('สวนชายป่า 10 ไร่ · ห้วยเขย่ง จ.กาญจนบุรี','10-rai forest-edge example · Huai Khayeng, Kanchanaburi')
      : L('เลือกเซนเซอร์ ดูว่ามีอะไรบัง แล้วลองขยับตัวรับ','Choose a sensor, see what blocks it and try a better receiver position.');
    $('[data-signal-edit]').textContent = terrainDemo ? L('ดูแผนที่ 3D →', 'View the 3D map →') : L('← แก้ตำแหน่ง', '← Edit placements');
    $('[data-signal-tests]').textContent = L('ผลทดสอบ', 'Field tests');
    $('[data-signal-scores]').textContent = L('ดูคะแนนแต่ละจุด ↓', 'Sensor scores ↓');
    $('#signal-ask-shortcut').hidden = !localServices || !overview.links.length;
    $('#signal-ask-shortcut').textContent = L('ถาม Gemini เกี่ยวกับจุดนี้','Ask Gemini about this sensor');
    const scored = overview.links.filter(link=>link.score);
    const totals = [
      [L('เซนเซอร์ในแผน','Planned sensors'), overview.links.length],
      [L('ได้ 10/10','Scored 10/10'), scored.length ? `${scored.filter(link=>link.score.value===10).length} / ${scored.length}` : '—'],
      [L('ระยะไกลสุด','Farthest link'), overview.farthest ? fmt(overview.farthest.meters) : '—'],
      [L('ข้อมูลระดับครบ','Links with full elevation data'), overview.links.filter(link=>link.elevationComplete).length],
    ];
    $('.signal-at-a-glance').querySelectorAll('div').forEach((item,i) => {
      item.querySelector('dt').textContent = totals[i][0];
      item.querySelector('dd').textContent = totals[i][1];
    });
    $('.signal-map-bar strong').textContent = L('แผนที่จากแผนของคุณ', 'Your field map');
    const receiver = L('ตัวรับหลัก', 'Main receiver'), name = t(plan.gateway.name);
    $('.signal-map-bar span').textContent = name === receiver ? receiver : receiver + ': ' + name;
    $('[data-fit]').textContent = L('ดูทั้งสวน', 'Fit field');
    $('.signal-list-header h2').textContent = L('คะแนนสัญญาณ LoRa', 'LoRa link score');
    $('.signal-list-header p').textContent = overview.links.length
      ? L('คะแนนแผนปัจจุบัน 1–10 · เลือกเซนเซอร์เพื่อเทียบคะแนนแผนทดลอง', 'Current plan scores from 1–10 · Select a sensor to compare a preview.')
      : L('เพิ่มจุดวัดบนแผนที่เพื่อประเมินสัญญาณ', 'Add a sensor on the map to estimate its link.');
    $('.signal-score-method summary').textContent = L('คะแนนมาจากไหน?', 'How is the score calculated?');
    $('.signal-score-method p').textContent = L(
      `เต็ม 10 เมื่อรอบแนวสัญญาณโล่งอย่างน้อย ${FULL_CLEARANCE*100}% ของรัศมีเฟรสเนลแรก และยังมีกำลังรับเผื่ออย่างน้อย ${FULL_RESERVE_DB} dB หลังหักการสูญเสียจากสิ่งบังหลักและค่าเผื่อสัญญาณตก คะแนนใช้ค่าที่ต่ำกว่าจากสองปัจจัย หากข้อมูลความสูงไม่ครบจะแสดง — ควรทดสอบรับส่งจริงเพื่อยืนยัน เพราะแบบจำลองยังไม่ทราบสัญญาณรบกวนหน้างาน`,
      `A 10 needs at least ${FULL_CLEARANCE*100}% first Fresnel clearance and ${FULL_RESERVE_DB} dB of reserve after dominant-edge loss and the configured fade allowance. The lower of the two factors sets the score. Missing elevation shows —. Confirm with a packet test because on-site interference is unknown.`);
    $('.signal-legend-field').textContent = L('ขอบสวน', 'Field boundary');
    $('.signal-legend-trial').textContent = L('น่าลองทดสอบ', 'Field-test candidate');
    $('.signal-legend-review').textContent = L('ควรตรวจเพิ่ม', 'Needs a closer look');
    $('.signal-legend-blocked').textContent = L('มีสิ่งบังแนวตรง','Direct path blocked');
    $('.signal-legend-obstacle').textContent = L('สิ่งกีดขวางที่ปักไว้', 'Added obstacle');
    $('.signal-legend-gap').textContent = L('ไม่มีข้อมูลระดับ', 'Missing elevation');
    $('.signal-legend-canopy').textContent = L('แนวต้นไม้โดยประมาณ', 'Estimated tree cover');
    $('.signal-legend-grass').textContent = L('พืชเตี้ย / อาจเป็นพุ่ม', 'Low plants / possible shrubs');
    renderPreviewLabel();
    renderTerrainView();
    renderPointTerrain();
    $('.signal-range-note').textContent = L(
      'ขอบเขตคำนวณ 1 ม.–5 กม. · DR124‑12 ระบุ 5 กม. ในการทดสอบพื้นที่โล่ง rate 1 เสา 3 dBi สูงกว่า 2 ม. · ระยะสวนจริงและความน่าเชื่อถือต้องวัดด้วยอุปกรณ์ของคุณ',
      'Analysis scope 1 m–5 km. DR124‑12 lists 5 km for an open-site rate-1 test with 3 dBi antennas above 2 m. Field range and reliability require measurements with your equipment.',
    );
    setMapStatus(status);
  }

  function setMapStatus(value) {
    status = value;
    const notice = $('.signal-map-state');
    notice.hidden = value === 'ready';
    notice.textContent = value === 'loading' ? L('กำลังเปิดแผนที่…', 'Loading your field map…')
      : value === 'sketch' ? L('แผนที่ฐานโหลดไม่ได้ กำลังแสดงตำแหน่งในแผน', 'Basemap unavailable. Showing your placements.')
      : L('เปิดแผนที่ไม่ได้ ดูระยะของแต่ละจุดได้ในรายการ', 'Map unavailable. Use the distance list to review your links.');
    $('[data-fit]').disabled = !map || !['ready', 'sketch'].includes(value);
  }

  function renderList() {
    $('.signal-rows').innerHTML = overview.links.map(link => `
      <button type="button" class="signal-row" data-sensor="${esc(link.node.id)}">
        <span class="signal-number">${link.index}</span>
        <span class="signal-row-body"><strong>${esc(t(link.node.name))}</strong>
          <small data-tone="${link.status === 'trial' ? 'good' : 'check'}">${preparingFarm()?L('กำลังอ่านความสูง…','Reading terrain…'):L(...labels[link.status])}</small>
          ${link.evidence.current ? `<small>${pilot ? L('ผลซ้อม', 'Practice result') : L('ผลหน้างาน', 'Field result')} · ${formatRate(link.evidence.current)}</small>` : ''}</span>
        <span class="signal-row-end"><span class="signal-score" data-tone="${scoreTone(link.score)}"
          aria-label="${link.score ? L('คะแนนสัญญาณ ', 'Link score ') + scoreText(link.score) : L('ยังไม่มีคะแนน','Not scored')}">${scoreText(link.score)}</span>
          <span class="signal-distance">${fmt(link.meters)}</span></span>
      </button>`).join('');
    $('.signal-rows').querySelectorAll('button').forEach(button => {
      button.onclick = () => select(button.dataset.sensor, true);
    });
    paintSelection();
  }

  const formatRate = test => `${Number(deliveryPercent(test).toFixed(1))}%`;
  function scoreDetail(link) {
    const {score} = link;
    const trial = preview?.after.find(item=>item.node.id===link.node.id);
    const after = trial && estimateLinkScore(trial.analysis,trial.status);
    const compare = trial ? `<span>${L('คะแนนปัจจุบัน → ทดลอง','Current → preview score')} · ${scoreText(score)} → ${scoreText(after)}${fmt(link.meters)!==fmt(trial.analysis.d)?` · ${fmt(link.meters)} → ${fmt(trial.analysis.d)}`:''}</span>` : '';
    if (!score) return compare ? `<div class="signal-score-detail">${compare}</div>` : '';
    const path = score.clearance < 0 ? L('แนวตรงถูกบัง','Direct path blocked')
      : L(`พื้นที่โล่งรอบแนว ${Math.floor(score.clearance*100)}% ของรัศมีเฟรสเนลแรก`,
        `${Math.floor(score.clearance*100)}% first Fresnel clearance`);
    const reason = score.value === 10 ? L('ทางโล่ง เหมาะจะลองส่งจริง','Clear path. Try a field test.')
      : score.limitedBy === 'path' ? L('ทางผ่านสัญญาณโล่งไม่พอ','The signal needs a clearer path.')
        : L('กำลังสัญญาณที่เหลืออาจน้อยเกินไป','Little signal strength is left at the receiver.');
    return `<div class="signal-score-detail"><b>${scoreText(score)} · ${reason}</b>
      ${compare}<details class="signal-radio-detail"><summary>${L('ดูตัวเลขเบื้องหลังคะแนน','See the radio calculation')}</summary>
      <span>${path} · ${L('กำลังรับเผื่อ','Receive reserve')} ${db(score.reserveDb)}</span></details></div>`;
  }
  function evidenceView({current, previous}) {
    if (!current) return '';
    const rate = test => `${test.received}/${test.sent} ${L('รับได้', 'received')}`;
    const date = test => new Date(test.time).toLocaleString(L('th-TH', 'en-GB'), {dateStyle:'medium',timeStyle:'short'});
    const bars = previous ? `<div class="signal-compare">
      ${[[L('ตำแหน่งก่อนหน้า', 'Earlier receiver'), previous], [L('ตำแหน่งปัจจุบัน', 'Current receiver'), current]].map(([label, test]) => `
        <div><span>${label} · ${rate(test)}</span><b>${formatRate(test)}</b>
          <progress value="${deliveryPercent(test)}" max="100" aria-label="${label}"></progress>
          <small>${date(test)}</small></div>`).join('')}
    </div>` : `<div class="signal-single-test"><strong>${formatRate(current)}</strong><span>${rate(current)} · ${date(current)}</span></div>`;
    return `<div class="signal-evidence"><small>${pilot ? L('ผลซ้อมจากตัวเลขตัวอย่าง', 'Practice results · Sample counts') : L('ผลที่บันทึกจากบอร์ดหน้างาน', 'Field results logged from real devices')}</small>${bars}</div>`;
  }

  function renderPriority() {
    const explicit = overview.links.find(link=>link.node.id===selected);
    const first = explicit || overview.priority, box = $('.signal-priority');
    if(preparingFarm()){
      box.textContent=L('กำลังอ่านภูมิประเทศของแปลงเพื่อประเมินเส้นทางสัญญาณ…','Reading the field terrain to score the sensor links…');
      return;
    }
    const title = first ? (explicit ? L('จุดวัดที่เลือก · ', 'Selected sensor · ') : L('เริ่มที่ ', 'Start with ')) + t(first.node.name)
      : overview.links.length ? L('แผนนี้มีผลทดสอบครบทุกจุดแล้ว', 'Every planned sensor has a recorded result')
      : L('เพิ่มจุดที่อยากวัดในสวน', 'Add a spot you want to monitor');
    const copy = first ? [first.score ? L(`คะแนนประมาณ ${scoreText(first.score)}`,`Estimated ${scoreText(first.score)}`) : '',
      L(`${fmt(first.meters)} จากตัวรับ`,`${fmt(first.meters)} from the receiver`),L(...labels[first.status])].filter(Boolean).join(' · ')
      : overview.links.length ? L('เลือกจุดจากรายการเพื่อดูผล', 'Select a sensor to see its result.')
      : L('เลือกอย่างน้อย 1 จุด แล้วกลับมาเช็กสัญญาณ', 'Place at least one sensor, then check the link.');
    const layouts = pilotLinkComparison(pilot,plan.terrain,plan);
    const comparison = layouts ? [layouts.readyBefore,layouts.readyAfter] : null;
    const adjustFirst = first && ['blocked','tight','weak'].includes(first.status);
    const action = adjustFirst ? L('ลองปรับจุดนี้ →','Improve this link →')
      : first?.status === 'trial' ? (pilot ? L('ลองบันทึกผลซ้อม →','Try a field test →') : L('บันทึกผลหน้างาน →','Record a field test →'))
      : L('ดูว่าต้องเช็กอะไร →','See what to check →');
    box.innerHTML = `
      <div class="signal-first"><div><strong>${esc(title)}</strong><span>${esc(copy)}</span></div>
        ${first ? `<button type="button" data-priority>${action}</button>`
        : overview.links.length ? `<a href="#data">${L('ดูข้อมูลเซนเซอร์ →','View sensor readings →')}</a>`
        : `<a href="#planner">${L('ปักจุดวัดบนแผนที่ →','Place a sensor on the map →')}</a>`}
      </div>
      ${pilot?.layout() ? `<div class="pilot-compare">
        <div><strong>${plan.terrain?L('เปรียบเทียบตำแหน่งตัวรับสองจุด','Compare two receiver locations'):L('ลองย้ายตัวรับเพื่อหลบแนวไม้', 'Try moving the receiver around the trees')}</strong>
          <span>${comparison
            ?L('จุดน่าทดสอบตามแบบจำลอง','Modeled field-test candidates')+` ${comparison[0]}/${overview.links.length} → ${comparison[1]}/${overview.links.length}`
            :L('กำลังรอข้อมูลความสูงสำหรับเทียบทั้งสองตำแหน่ง','Waiting for elevation to compare these two locations')} · ${L('ย้ายตัวรับ', 'Receiver moves')} ${fmt(pilot.moved)}</span>
        </div>
        <div class="pilot-actions">
          <div class="pilot-toggle" role="group" aria-label="${L('เปรียบเทียบแผนตัวอย่าง', 'Compare example layouts')}">
            <button type="button" data-layout="original" aria-pressed="${pilot.layout()==='original'}">${L('ก่อนย้าย', 'Before move')}</button>
            <button type="button" data-layout="revised" aria-pressed="${pilot.layout()==='revised'}">${L('หลังย้าย', 'After move')}</button>
          </div>
        </div>
      </div>` : ''}`;
    box.querySelectorAll('[data-layout]').forEach(button => {
      button.onclick = () => {
        selected = focusedNode();
        pilot.select(button.dataset.layout);
        box.querySelector(`[data-layout="${button.dataset.layout}"]`)?.focus({preventScroll:true});
      };
    });
    const next = box.querySelector('[data-priority]');
    if (next) next.onclick = () => {
      if (selected !== first.node.id) select(first.node.id, true);
      if (adjustFirst) return openOptions(first.node.id);
      if (first.status === 'trial') return recordTest(first.node.id);
      const target = $('.signal-selected');
      target.scrollIntoView({block:'nearest'});
      target.querySelector('.signal-primary')?.focus({preventScroll:true});
    };
  }

  function paintSelection() {
    const focus=focusedNode();
    root.querySelectorAll('[data-sensor]').forEach(element => {
      element.setAttribute('aria-pressed', String(element.dataset.sensor === focus));
    });
    $('.signal-legend-gap').hidden=!overview.links.some(link=>link.node.id===focus&&link.gaps.length);
    const link = overview.links.find(link => link.node.id === focus);
    const detail = $('.signal-selected');
    detail.hidden = !link;
    if (map?.getLayer('signal-link-focus')) map.setFilter('signal-link-focus', ['all',['==',['get','kind'],'link'],['==',['get','id'],focus]]);
    if (map?.getLayer('signal-terrain-gap')) map.setFilter('signal-terrain-gap',['all',['==',['get','kind'],'terrain-gap'],['==',['get','id'],focus]]);
    if (map?.getLayer('signal-terrain-issue')) map.setFilter('signal-terrain-issue',['all',['==',['get','kind'],'terrain-issue'],['==',['get','id'],focusedNode()]]);
    if (map?.getLayer('signal-preview-issue')) map.setFilter('signal-preview-issue',['all',['==',['geometry-type'],'Point'],['==',['get','id'],focusedNode()]]);
    if (!link) return;
    const adjustFirst = ['blocked','tight','weak'].includes(link.status);
    const record = `<button type="button" class="signal-record ${adjustFirst?'':'signal-primary'}">${pilot ? L('ซ้อมบันทึกผล →', 'Try recording a result →') : L('บันทึกผลของจุดนี้ →', 'Record a test for this sensor →')}</button>`;
    const adjust = `<button type="button" class="signal-adjust ${adjustFirst?'signal-primary':''}">${L('ลองปรับตำแหน่งหรือความสูง', 'Explore placement and height')}</button>`;
    detail.innerHTML = `
      <strong>${esc(t(link.node.name))} · ${fmt(link.meters)}</strong>
      ${link.obstacle ? `<span>${L('สิ่งกีดขวางตามแผน: ', 'Entered obstacle: ')}${esc(t(link.obstacle))}</span>` : ''}
      ${scoreDetail(link)}
      ${(plan.trees?.length??0)>0?canopyEvidence(link.canopy):''}
      <p>${preparingFarm()?L('กำลังคำนวณเส้นทางจากตัวรับถึงจุดนี้…','Calculating the path from the receiver…'):L(...nextSteps[link.status])}</p>
      ${evidenceView(link.evidence)}
      <div class="signal-next-actions">${adjustFirst?adjust+record:record+adjust}</div>`;
    detail.querySelector('.signal-adjust').onclick = () => openOptions(link.node.id);
    detail.querySelector('.signal-record').onclick = () => recordTest(link.node.id);
  }

  function focusNode(id, bringIntoView = false) {
    if(id&&!getPlan().nodes.some(node=>node.id===id))return;
    if(id&&id!==getSelection())onSelect(id);
    if(!active()){
      if(!id||getPlan().nodes.some(node=>node.id===id))selected=id;
      return;
    }
    if (selected === id || (id && !overview?.links.some(link => link.node.id === id))) return;
    selected = id;
    terrainPoint=undefined;
    renderPointTerrain();
    renderPriority();
    paintSelection();
    window.dispatchEvent(new Event('signal-focus'));
    if (bringIntoView && selected && map && map.getLayer('signal-link-focus')) {
      const link = overview.links.find(link => link.node.id === selected);
      const box = new window.maplibregl.LngLatBounds();
      [plan.gateway, link.node].forEach(p => box.extend(coordinates(p)));
      map.fitBounds(box, {padding:52, maxZoom:17, duration:300, bearing:map.getBearing(), pitch:map.getPitch()});
    }
  }

  function select(id, bringIntoView) {
    focusNode(id,bringIntoView);
  }

  function renderPreviewLabel() {
    const label = $('.signal-legend-preview');
    label.hidden = !preview;
    label.textContent = preview ? L(`แผนทดลอง · ตัวรับสูง ${preview.height} ม.`,`Preview · receiver height ${preview.height} m`) : '';
  }

  function renderPointTerrain() {
    const note=$('.signal-point-terrain');
    note.hidden=!terrainPoint;
    if(!terrainPoint)return;
    const point=plan?.terrain?.sample?.(terrainPoint)??(has3D()&&terrainKind==='gem'?terrainData?.sample(terrainPoint):null);
    const m=value=>`${value.toFixed(1)} ${L('ม.','m')}`;
    const cover=has3D()&&terrainKind==='gem'&&coverReader?coverReader(terrainPoint):null;
    note.textContent=(point?L(`จุดที่แตะ · พื้น ${m(point.ground)} · ผิว ${m(point.surface)} · สูงเหนือพื้นประมาณ ${m(point.surface-point.ground)}`,
      `Selected point · Ground ${m(point.ground)} · Surface ${m(point.surface)} · About ${m(point.surface-point.ground)} above ground`):
      L('จุดนี้ยังไม่มีข้อมูลความสูง','Elevation is unavailable at this point.'))
      +(cover===0?' · '+L('แนวต้นไม้โดยประมาณ','Estimated tree cover'):cover===3?' · '+L('พืชเตี้ยหรือพุ่มไม้','Low plants or possible shrubs'):'');
  }

  function renderTerrainView() {
    const button = $('[data-signal-3d]');
    const note = $('.signal-terrain-view');
    button.disabled = !map?.getSource('signal-plan');
    button.setAttribute('aria-pressed', String(has3D()));
    button.setAttribute('aria-label', L('ภูมิประเทศ 3D', '3D terrain'));
    const localCover=has3D()&&terrainKind==='gem'&&coverCells;
    const canopyButton=$('[data-signal-canopy]');
    canopyButton.textContent=L('เน้นเรือนยอด','Highlight canopy');
    canopyButton.hidden=!localCover?.treeCells;
    canopyButton.setAttribute('aria-pressed',String(getCanopy()));
    $('.signal-legend-canopy').hidden=!(localCover&&coverCells.treeCells);
    $('.signal-legend-grass').hidden=!(localCover&&coverCells.lowVegetationCells);
    note.hidden = !wants3D;
    note.textContent = has3D() ? terrainKind === 'gem'
      ? L('แตะแผนที่เพื่อดูความสูง · GEM‑15', 'Tap the map for elevation · GEM‑15')+' · '+
        (localCover&&coverCells.classifiedCells
          ?L('สีแสดงแนวพืชจากดาวเทียม รูปร่างพืชเป็นภาพประมาณ','Colors show satellite land cover. Plant shapes are approximate.')
          :coverReader===undefined?L('กำลังอ่านแนวพืช','Loading land cover'):L('พื้นที่นี้ยังไม่มีข้อมูลพืชที่ยืนยันได้','No reliable vegetation classification here.'))
      : L('ภูมิประเทศ 3D · Mapterhorn · พื้นที่นี้อยู่นอกชั้นพืชตัวอย่าง','3D terrain · Mapterhorn · Outside the example vegetation layer.')
      : terrainFailed ? L('โหลดภูมิประเทศ 3D ไม่สำเร็จ กด 3D เพื่อลองอีกครั้ง',
        '3D terrain could not load. Select 3D to retry.')
      : L('กำลังโหลดภูมิประเทศ 3D…', 'Loading 3D terrain…');
  }

  function syncCover(show) {
    const source=map.getSource('signal-vegetation');
    if(!source)return;
    let mesh=false;
    if(show&&coverReader){
      const key=JSON.stringify([plan.origin,plan.boundary]);
      if(key!==coverKey){
        coverCells=forestCells(terrainData.grid,terrainData.proj4,plan,coverReader);
        coverGeometry=undefined;
        coverKey=key;
        drawnCoverSource=undefined;
      }
      mesh=showTreeModels(map,'signal-plant-mesh','signal-tree-footprints',coverCells.points,true,forestRelief,getCanopy());
      emphasizeCanopy(map,'signal-vegetation',getCanopy());
      if(!coverGeometry||hadMesh!==mesh){
        coverGeometry={type:'FeatureCollection',features:mesh?coverCells.patches:forestVegetationFeatures(coverCells)};
        drawnCoverSource=undefined;hadMesh=mesh;
      }
      if(drawnCoverSource!==source){source.setData(coverGeometry);drawnCoverSource=source;}
    }else showTreeModels(map,'signal-plant-mesh','signal-tree-footprints',[],false,forestRelief);
    for(const id of ['signal-vegetation-cover','signal-vegetation-canopy','signal-vegetation-shrub']){
      const visibility=show&&coverReader&&(!mesh||id==='signal-vegetation-cover')?'visible':'none';
      if(map.getLayoutProperty(id,'visibility')!==visibility)map.setLayoutProperty(id,'visibility',visibility);
    }
    if(show&&coverReader===undefined&&!coverRequest){
      coverRequest=loadForestCover().catch(()=>null).then(reader=>{
        coverReader=reader;
        if(active())syncTerrain();
      }).finally(()=>{coverRequest=undefined;});
    }
  }

  function syncTerrain() {
    if (!map?.getSource('signal-plan')) return;
    const enable = wants3D && terrainData !== undefined && !terrainFailed;
    const covered = terrainData && coversForestField(terrainData.grid,plan);
    const kind = covered ? 'gem' : 'regional';
    const was3D = has3D();
    if (map.getSource(TERRAIN_SOURCE) && (!enable || kind !== terrainKind)) {
      map.setTerrain(null);
      map.removeLayer(HILLSHADE);
      map.removeSource(SHADE_SOURCE);
      map.removeSource(TERRAIN_SOURCE);
    }
    if (enable && !has3D()) {
      const source = covered ? forestTerrainSource(terrainData.grid) : regionalTerrain;
      map.addSource(TERRAIN_SOURCE, source);
      map.addSource(SHADE_SOURCE, source);
      map.addLayer({id:HILLSHADE,type:'hillshade',source:SHADE_SOURCE,paint:{
        'hillshade-exaggeration':.46,'hillshade-shadow-color':'#284c35','hillshade-highlight-color':'#fff8dd',
      }}, 'signal-field');
      terrainKind = kind;
      map.setTerrain({source:TERRAIN_SOURCE, exaggeration:covered?forestRelief:1});
      if (!was3D) fitField(CAMERA_3D);
    } else if (!enable && was3D) {
      fitField(CAMERA_2D);
    }
    syncCover(enable&&kind==='gem');
    renderTerrainView();
    renderPointTerrain();
  }

  function prepareTerrain() {
    if (!wants3D || terrainData !== undefined || terrainRequest) return;
    terrainRequest = loadForestTerrain().catch(() => null).then(data => {
      terrainData = data;
      if (active()) syncTerrain();
    }).finally(() => { terrainRequest = undefined; });
  }

  function syncPreview() {
    const source = map?.getSource('signal-preview');
    if (!source) return;
    const features = [];
    if (preview) {
      const hub = coordinates(preview.trial.gateway);
      for (const {node,status} of preview.after) features.push({
        type:'Feature',geometry:{type:'LineString',coordinates:[hub,coordinates(node)]},properties:{status},
      });
      if (preview.moved >= 1) features.push({type:'Feature',geometry:{type:'Point',coordinates:hub},properties:{}});
      for (const link of preview.after) {
        const a=link.analysis;
        if(a.terrainStatus==='ready'&&a.minimum<0)features.push({type:'Feature',geometry:{type:'Point',coordinates:coordinates(a.worst)},properties:{id:link.node.id}});
      }
    }
    source.setData({type:'FeatureCollection',features});
    if(map.getLayer('signal-terrain-issue'))map.setLayoutProperty('signal-terrain-issue','visibility',preview?'none':'visible');
    if(map.getLayer('signal-preview-issue'))map.setFilter('signal-preview-issue',['all',['==',['geometry-type'],'Point'],['==',['get','id'],focusedNode()]]);
  }

  function fitField(camera = {bearing:map?.getBearing(),pitch:map?.getPitch()}) {
    if (!map || !overview) return;
    map.resize();
    if(pilot?.kind==='forest'&&has3D()&&terrainKind==='gem'){
      const frame=woodlandFrame(map,plan);
      if(frame){
        const [lon,lat]=frame.center;
        map.jumpTo({...frame,elevation:map.queryTerrainElevation(frame.center)||(terrainData.sample({lon,lat})?.ground??0)*forestRelief});
        return;
      }
    }
    const bounds = new window.maplibregl.LngLatBounds();
    [...plan.boundary, plan.gateway, ...plan.nodes].forEach(p => bounds.extend(coordinates(p)));
    map.fitBounds(bounds, {padding:48, maxZoom:17, duration:0, ...camera});
  }

  function syncMap() {
    const source = map?.getSource('signal-plan');
    if (!source) return;
    source.setData(overview.data);
    pins.forEach(pin => pin.remove());
    const hub = document.createElement('div');
    hub.className = 'signal-map-hub';
    hub.textContent = L('ตัวรับหลัก', 'Receiver');
    pins = [new window.maplibregl.Marker({element:hub,opacityWhenCovered:'.94'}).setLngLat(coordinates(plan.gateway)).addTo(map)];
    for (const link of overview.links) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'signal-map-pin';
      button.dataset.sensor = link.node.id;
      button.innerHTML = `<b>${link.index}</b>${overview.links.length <= 8 ? `<span>${fmt(link.meters)}</span>` : ''}`;
      button.setAttribute('aria-label', `${t(link.node.name)} · ${fmt(link.meters)}`);
      button.title = t(link.node.name);
      button.onclick = () => select(link.node.id, false);
      pins.push(new window.maplibregl.Marker({element:button,opacityWhenCovered:'.94'}).setLngLat(coordinates(link.node)).addTo(map));
    }
    paintSelection();
  }

  function mountLayers() {
    const kind = name => ['==',['get','kind'],name];
    const stroke = ['match',['get','status'],'trial','#17765e','blocked','#b9294f',['tight','weak'],'#bb6d0a','#777386'];
    map.addSource('signal-plan', {type:'geojson', data:overview.data});
    map.addLayer({id:'signal-field', type:'fill', source:'signal-plan', filter:kind('boundary'), paint:{'fill-color':'#a9dca0','fill-opacity':.21}});
    map.addLayer({id:'signal-outline', type:'line', source:'signal-plan', filter:kind('boundary'), paint:{'line-color':'#356950','line-width':2,'line-dasharray':[3,2]}});
    map.addLayer({id:'signal-obstacles', type:'fill', source:'signal-plan', filter:kind('obstacle'), paint:{'fill-color':'#d78651','fill-opacity':.5,'fill-outline-color':'#8b4b27'}});
    map.addLayer({id:'signal-tree-footprints',type:'fill',source:'signal-plan',filter:kind('tree-footprint'),paint:{'fill-color':'#4c9b6a','fill-opacity':.35,'fill-outline-color':'#306944'}});
    map.addLayer({id:'signal-tree-trunks',type:'fill-extrusion',source:'signal-plan',filter:kind('tree-trunk'),paint:{'fill-extrusion-color':'#927050','fill-extrusion-height':['get','height'],'fill-extrusion-base':['get','base'],'fill-extrusion-opacity':.95}});
    map.addLayer({id:'signal-tree-crowns',type:'fill-extrusion',source:'signal-plan',filter:kind('tree-crown'),paint:{'fill-extrusion-color':['case',['==',['get','source'],'surveyed'],'#367749','#6a9c67'],'fill-extrusion-height':['get','height'],'fill-extrusion-base':['get','base'],'fill-extrusion-opacity':.85}});
    map.addLayer({id:'signal-links', type:'line', source:'signal-plan', filter:kind('link'), paint:{'line-color':stroke,'line-width':3,'line-dasharray':[2,1.5]}});
    map.addSource('signal-vegetation',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
    addVegetationLayers(map,'signal-vegetation','signal-vegetation','signal-tree-footprints');
    map.addLayer({id:'signal-link-focus', type:'line', source:'signal-plan', filter:['all',kind('link'),['==',['get','id'],selected]], paint:{'line-color':stroke,'line-width':5,'line-dasharray':[2,1.2]}});
    const issuePaint={'circle-radius':7,'circle-color':'#b64343','circle-stroke-width':2,'circle-stroke-color':'#fff5ee'};
    map.addLayer({id:'signal-terrain-issue',type:'circle',source:'signal-plan',filter:['all',kind('terrain-issue'),['==',['get','id'],focusedNode()]],paint:issuePaint});
    map.addSource('signal-preview',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
    map.addLayer({id:'signal-preview-links',type:'line',source:'signal-preview',filter:['==',['geometry-type'],'LineString'],paint:{
      'line-color':['case',['==',['get','status'],'trial'],'#3477bc','#a044a1'],'line-width':3.5,'line-dasharray':[1,1.7],
    }});
    map.addLayer({id:'signal-preview-receiver',type:'circle',source:'signal-preview',filter:['all',['==',['geometry-type'],'Point'],['!',['has','id']]],paint:{
      'circle-radius':8,'circle-color':'#e7f5ff','circle-stroke-width':3,'circle-stroke-color':'#3477bc',
    }});
    map.addLayer({id:'signal-preview-issue',type:'circle',source:'signal-preview',filter:['all',['==',['geometry-type'],'Point'],['==',['get','id'],focusedNode()]],paint:issuePaint});
    map.addLayer({id:'signal-terrain-gap',type:'line',source:'signal-plan',filter:['all',kind('terrain-gap'),['==',['get','id'],focusedNode()]],paint:{
      'line-color':'#f8faf9','line-width':6,'line-dasharray':[1.25,.65],
    }});
    syncMap();
    syncPreview();
    if (active()) {
      fitField();
      syncTerrain();
    }
  }

  function startMap() {
    opening ??= (async () => {
      let fallback = false;
      try {
        const engine = await loadRenderer();
        if (!active()) { opening = null; return; }
        map = new engine.Map({container:'signal-map', style:mapStyle(), center:coordinates(plan.gateway), zoom:15,
          renderWorldCopies:false, scrollZoom:false, maxZoom:20, attributionControl:{compact:true}});
        map.addControl(new engine.NavigationControl({showCompass:false}), 'top-right');
        map.addControl(new engine.ScaleControl({maxWidth:85, unit:'metric'}), 'bottom-left');
        map.on('error',event=>{
          if (event.sourceId !== TERRAIN_SOURCE || !has3D()) return;
          terrainFailed = true;
          syncTerrain();
        });
        map.on('click',event=>{
          if(event.originalEvent.target.closest('button,.signal-map-hub'))return;
          terrainPoint={lat:event.lngLat.lat,lon:event.lngLat.lng};
          renderPointTerrain();
        });
        const timeout = setTimeout(() => {
          if (map.getSource('signal-plan')) return;
          fallback = true;
          map.setStyle({version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#e0ecdc'}}]}, {diff:false});
        }, 8000);
        map.on('style.load', () => {
          clearTimeout(timeout);
          applyLabels = localizeMap(map);
          applyLabels();
          mountLayers();
          setMapStatus(fallback ? 'sketch' : 'ready');
        });
      } catch {
        setMapStatus('error');
        opening = null;
      }
    })();
  }

  function refresh({refit = false} = {}) {
    if (!active()) return;
    const previousFocus = focusedNode();
    plan = getPlan();
    overview = signalOverview(plan, Boolean(pilot));
    const chosen=getSelection();
    selected=overview.links.some(link=>link.node.id===chosen)?chosen:'';
    defaultNode = overview.priority?.node.id || overview.links[0]?.node.id || '';
    renderText();
    renderList();
    renderPriority();
    prepareTerrain();
    if (map) {
      syncMap();
      if (refit) fitField();
      syncTerrain();
    } else startMap();
    if (focusedNode() !== previousFocus) window.dispatchEvent(new Event('signal-focus'));
  }
  $('[data-fit]').onclick = () => fitField();
  function setViewPreference(value) {
    wants3D = value;
    if(!active()||!plan)return;
    if(wants3D&&coverReader===null)coverReader=undefined;
    if(wants3D&&terrainData===null)terrainData=undefined;
    terrainFailed = false;
    prepareTerrain();
    syncTerrain();
  }
  $('[data-signal-3d]').onclick = () => setView(terrainFailed || !wants3D);
  $('[data-signal-canopy]').onclick = () => setCanopy(!getCanopy());
  $('[data-signal-scores]').onclick=()=>{
    const heading = $('.signal-list-header h2');
    heading.focus({preventScroll:true});
    heading.scrollIntoView({block:'start'});
  };
  window.addEventListener('hashchange', () => refresh({refit:true}));
  window.addEventListener('plan-updated', () => {terrainPoint=undefined;refresh({refit:true});});
  window.addEventListener('terrain-updated', () => refresh());
  document.addEventListener('filedlink-languagechange', () => { applyLabels(); refresh(); });
  refresh();
  return {
    getFocusedNode:focusedNode,
    refreshCanopy(){if(active()&&map?.getSource('signal-plan')){syncCover(has3D()&&terrainKind==='gem');renderTerrainView();}},
    setBasemap(){if(map?.getSource('signal-plan'))map.setStyle(mapStyle(),{diff:false});},
    setView:setViewPreference,
    focusNode,
    setPreview(value) { preview=value; renderPreviewLabel(); syncPreview(); if(overview)paintSelection(); },
    showTerrainPoint(point) {
      terrainPoint=point;
      renderPointTerrain();
      $('.signal-map-card').scrollIntoView({block:'center'});
      if(map)map.easeTo({center:coordinates(point),zoom:Math.max(16,map.getZoom()),duration:250});
    },
  };
}
