import {language} from './i18n.js';
import {mapSpotEvidence, scoreSpot, SPOT_RADIUS, SPOT_ZOOM} from './spot-score.js';

export function mountSpotScore({getMap, getPoint, getObstacles}) {
  const section = document.getElementById('spot-score');
  const title = section.querySelector('h4');
  const number = section.querySelector('strong');
  const summary = section.querySelector('.spot-summary');
  const factors = section.querySelector('.spot-factors');
  const note = section.querySelector('small');
  const zoom = section.querySelector('button');
  const L = (th, en) => language === 'en' ? en : th;

  function factor(label, result) {
    if (result.nearest === null) return label + ' · ' + L('ไม่พบในข้อมูล', 'None found');
    const near = result.nearest === 0 ? L('ติดจุดนี้', 'At this spot') : L(`${result.nearest} ม.`, `${result.nearest} m`);
    const level = result.impact >= .67 ? L('มาก', 'High') : result.impact >= .33 ? L('ปานกลาง', 'Moderate') : L('น้อย', 'Low');
    return `${label} · ${level} · ${near}`;
  }

  function render() {
    const point = getPoint(), map = getMap();
    if (!point || !map) return;
    const evidence = mapSpotEvidence(map, point);
    const obstacles = getObstacles();
    const result = scoreSpot(point, obstacles, evidence.features ?? []);
    const hasLocalObstacles = result.structures.nearest !== null || result.trees.nearest !== null;
    const ready = evidence.status === 'ready';
    const manualOnly = !ready && hasLocalObstacles;
    const scored = ready || manualOnly;
    section.dataset.tone = !scored ? 'neutral' : result.score >= 8 ? 'good' : result.score >= 5 ? 'fair' : 'poor';
    title.textContent = L('ความโล่งรอบจุดนี้', 'Openness around this spot');
    number.textContent = scored ? `${result.score.toFixed(1)} / 10` : '—';
    const verdict = result.score >= 8 ? L('ค่อนข้างโล่ง', 'Mostly open')
      : result.score >= 5 ? L('มีสิ่งกีดขวางใกล้จุด', 'Nearby obstacles')
      : L('สิ่งกีดขวางหนาแน่น', 'Many nearby obstacles');
    summary.textContent = manualOnly ? verdict + ' · ' + L('จากหมุดที่เพิ่มเอง', 'Added obstacles only')
      : ready ? verdict
      : evidence.status === 'loading' ? L('กำลังอ่านข้อมูลแผนที่…', 'Reading map data…')
      : evidence.status === 'zoom' ? L('ซูมและจัดจุดให้อยู่กลางแผนที่', 'Zoom and center to check this spot')
      : L('ไม่มีข้อมูลแผนที่สำหรับประเมิน', 'Map data unavailable for scoring');
    factors.hidden = !scored;
    factors.children[0].textContent = factor(L('อาคาร / กำแพง', 'Buildings / walls'), result.structures);
    factors.children[1].textContent = factor(L('ต้นไม้ / แนวไม้', 'Trees / woodland'), result.trees);
    note.textContent = L(
      `ประเมินรัศมี ${SPOT_RADIUS} ม. จากแผนที่และหมุดที่เพิ่มเอง กำแพงหรือต้นไม้บางจุดอาจไม่มีในแผนที่ ควรตรวจหน้างาน`,
      `${SPOT_RADIUS} m radius · Uses mapped and added obstacles. Some walls and trees may be missing. Check on site.`,
    );
    zoom.hidden = evidence.status !== 'zoom';
    zoom.textContent = L('ซูมเพื่อดูคะแนน', 'Zoom to check');
  }

  zoom.addEventListener('click', () => {
    const map = getMap(), point = getPoint();
    if (!map || !point) return;
    map.easeTo({center: [point.lon, point.lat], zoom: Math.max(SPOT_ZOOM + .5, Math.min(16, map.getZoom())), duration: 320});
  });
  document.addEventListener('filedlink-languagechange', render);
  return render;
}
