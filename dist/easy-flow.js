import {parseMapLink} from './map-links.js';
import {t} from './i18n.js';
export function installEasyFlow({setTool,resize,flyTo,setPalette}){
  const $=s=>document.querySelector(s),panel=$('.tool-panel'),children=[...panel.children];
  const second=children.findIndex((e,i)=>i>0&&e.tagName==='H2');
  const find=document.createElement('div'),place=document.createElement('div');find.id='map-step-find';place.id='map-step-place';
  children.forEach((e,i)=>(i<second?find:place).append(e));
  const oldCoordinates=document.createElement('details');oldCoordinates.className='manual-location';
  oldCoordinates.innerHTML='<summary>กรอกพิกัดเอง (เพิ่มเติม)</summary>';
  [...find.children].forEach(e=>oldCoordinates.append(e));
  const boundary=place.querySelector('[data-tool="boundary"]'),finish=place.querySelector('#finish-boundary'),help=place.querySelector('#tool-help');
  const advanced=document.createElement('details');advanced.className='drawing-options';advanced.innerHTML='<summary>วาดขอบสวนเอง (เพิ่มเติม)</summary><p class="helper">ใช้เมื่ออยากปรับกรอบเริ่มต้นให้ตรงสวนจริง</p>';advanced.append(boundary,finish);
  find.innerHTML='<span class="eyebrow">เริ่มง่าย ๆ</span><h2>สวนของคุณอยู่ไหน?</h2><p class="find-intro">เลื่อนแผนที่แล้วคลิกเลือกสวน หรือวางลิงก์ที่คุณมี</p><button id="pick-field" class="button pick-field">⌖ เลือกสวนบนแผนที่</button><div class="location-divider">หรือใช้ลิงก์ Google Maps</div><form id="maps-link-form"><label for="maps-link">วางลิงก์ Google Maps</label><div class="link-input-row"><input id="maps-link" type="text" placeholder="https://www.google.com/maps/…" maxlength="12000" autocomplete="off"><button type="submit">ไปที่สวน →</button></div></form><p id="maps-link-status" role="status"></p><a id="maps-short-open" hidden target="_blank" rel="noopener noreferrer">เปิดลิงก์ Google Maps ↗</a><details class="link-help"><summary>คัดลอกลิงก์แบบไหน?</summary><p>เปิด Google Maps ในเบราว์เซอร์ เลือกสถานที่ แล้วคัดลอกลิงก์เต็มจากแถบที่อยู่ ลิงก์ต้องมีตำแหน่ง หากเป็นลิงก์สั้นให้เปิดก่อนแล้วคัดลอกลิงก์เต็ม</p></details><button id="find-me" class="location-me">◎ ไปบริเวณที่ฉันอยู่</button><p class="helper">ต้องอนุญาตตำแหน่ง และตำแหน่งที่ได้อาจคลาดเคลื่อน</p>';
  find.append(advanced,oldCoordinates);
  const next=document.createElement('button');next.className='button flow-continue';next.textContent='ใช้สวนเดิม → วางอุปกรณ์';next.type='button';find.append(next);
  const onward=document.createElement('a');onward.className='button flow-continue';onward.href='#advisor';onward.textContent='ดูคำแนะนำของสวนนี้ →';place.append(onward);
  const tabs=document.createElement('div');tabs.className='map-step-tabs';tabs.setAttribute('role','group');tabs.setAttribute('aria-label','ขั้นตอนวางแผน');tabs.innerHTML='<button type="button" data-map-step="find" aria-controls="map-step-find">1 · เลือกสวน</button><button type="button" data-map-step="place" aria-controls="map-step-place">2 · วางอุปกรณ์</button>';
  panel.append(tabs,find,place);$('.map-bar').after(help);help.classList.add('inline-instruction');
  const dock=document.createElement('div');dock.className='map-dock';dock.setAttribute('role','group');dock.setAttribute('aria-label','คลิกเลือกเครื่องมือแล้ววางบนแผนที่');dock.innerHTML='<button data-tool="field"><b>⌖</b><span>เลือกสวน</span></button><button data-tool="gateway"><b>⌂</b><span>ตัวรับหลัก</span></button><button data-tool="node" class="dock-add"><b aria-hidden="true">＋</b><span>เพิ่มเซนเซอร์</span></button><button data-tool="obstacle"><b>▧</b><span>สิ่งกีดขวาง</span></button><button data-tool="inspect"><b>↖</b><span>เลือก / ย้าย</span></button><details class="map-dock-more"><summary><b>⋯</b><span>เครื่องมือเพิ่ม</span></summary><div class="map-dock-more-menu" role="group" aria-label="เครื่องมือแผนที่เพิ่มเติม"></div></details>';
  $('#map-wrap').append(dock);
  const indicator=$('.map-step-strip');
  function step(value){
    find.hidden=value!=='find';
    place.hidden=value!=='place';
    tabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mapStep===value)));
    indicator.querySelectorAll('[data-step-shortcut]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.stepShortcut===value)));
  }
  function openTools(value){
    document.body.classList.add('map-tools-open');
    $('#toggle-tools').setAttribute('aria-expanded','true');
    step(value);
    setTool('inspect');
    resize();
  }
  $('[data-step-shortcut="find"]').onclick=()=>openTools('find');
  function closeTools(){document.body.classList.remove('map-tools-open');$('#toggle-tools').setAttribute('aria-expanded','false');resize();}
  function beginField(){setTool('field');step('find');closeTools();}
  tabs.querySelectorAll('button').forEach(b=>b.onclick=()=>{setTool('inspect');step(b.dataset.mapStep);});next.onclick=()=>{setTool('inspect');step('place');};$('#pick-field').onclick=beginField;
  function useMapTool(value){
    step(value==='field'?'find':'place');
    setTool(value);
    dock.querySelector('.map-dock-more')?.removeAttribute('open');
    closeTools();
    $('#map').querySelector('canvas')?.focus({preventScroll:true});
  }
  $('[data-step-shortcut="place"]').onclick=()=>useMapTool('node');
  dock.addEventListener('click',event=>{const button=event.target.closest('button[data-tool]');if(button&&dock.contains(button))useMapTool(button.dataset.tool);});
  $('#pin-new-field').addEventListener('click',()=>step('place'));
  $('#finish-boundary').addEventListener('click',()=>{if($('#finish-boundary').hidden)step('place');});
  document.querySelectorAll('[data-start-map]').forEach(b=>b.onclick=()=>{location.hash='planner';openTools(b.dataset.startMap);});
  $('#toggle-tools').textContent='⌕ ค้นหาสวน / เครื่องมือ';$('#toggle-tools').setAttribute('aria-expanded','true');$('#toggle-tools').onclick=()=>{const open=document.body.classList.toggle('map-tools-open');$('#toggle-tools').setAttribute('aria-expanded',String(open));setTimeout(resize,240);};
  $('#map-palette').onchange=e=>setPalette(e.target.value);
  $('#maps-link-form').onsubmit=e=>{e.preventDefault();const status=$('#maps-link-status'),open=$('#maps-short-open');open.hidden=true;try{const result=parseMapLink($('#maps-link').value);if(result.short){open.href=result.url;open.hidden=false;status.textContent=t('ลิงก์นี้เป็นลิงก์สั้น เปิดลิงก์ด้านล่าง แล้วคัดลอก URL เต็มจากแถบที่อยู่กลับมาวาง');return;}status.textContent=t(result.source==='view'?'พบตำแหน่งกลางมุมมอง ตรวจบนแผนที่แล้วคลิกเลือกสวนให้ตรง':'พบตำแหน่งแล้ว ตรวจบนแผนที่แล้วคลิกเลือกสวน');flyTo(result);}catch(err){status.textContent=t(err.message==='route'?'ลิงก์นี้เป็นเส้นทาง ให้คัดลอกลิงก์สถานที่เดียวแทน':err.message==='missing'?'ลิงก์นี้ไม่มีตำแหน่งที่อ่านได้ ลองเปิดสถานที่ใน Google Maps แล้วคัดลอกลิงก์เต็ม หรือเลือกสวนบนแผนที่':'ยังอ่านลิงก์ไม่ได้ ใช้ลิงก์ Google Maps แบบเต็ม หรือคลิกเลือกสวนบนแผนที่');}};
  $('#find-me').onclick=()=>{const status=$('#maps-link-status');if(!navigator.geolocation){status.textContent=t('เบราว์เซอร์นี้หาตำแหน่งไม่ได้ ใช้แผนที่หรือลิงก์แทน');return;}status.textContent=t('กำลังขอตำแหน่งจากเบราว์เซอร์…');navigator.geolocation.getCurrentPosition(p=>{status.textContent=t('พบตำแหน่งโดยประมาณ ตรวจแผนที่แล้วเลือกสวนอีกครั้ง');flyTo({lat:p.coords.latitude,lon:p.coords.longitude});},()=>status.textContent=t('หาตำแหน่งไม่ได้หรือไม่ได้รับอนุญาต เลือกสวนบนแผนที่หรือวางลิงก์แทน'),{enableHighAccuracy:false,timeout:10000,maximumAge:60000});};
  document.body.classList.remove('map-tools-open');$('#toggle-tools').setAttribute('aria-expanded','false');step('find');setTool('inspect');
}
