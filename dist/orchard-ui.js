import {language} from './i18n.js';
import {MAX_TREES,orchardRows,treesToGeoJSON,treesFromGeoJSON} from './orchard-model.js';
import {fitCanopyProfiles,radioCalibrationKey,validateCanopyRecords} from './canopy-calibration.js';
const L=(th,en)=>language==='en'?en:th;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function mountOrchard({getPlan,getItem,setTool,commitTrees,commitCalibration,download,notify,selectTree,getCalibrationContext}) {
  const treeFields=document.createElement('fieldset');
  treeFields.className='orchard-fields';treeFields.dataset.localized='';treeFields.hidden=true;
  treeFields.innerHTML=`<legend></legend><p class="helper"></p>
    <label><span data-tree-label="base"></span><input id="tree-base" type="number" min="0" max="79" step="0.1" value="2"></label>
    <div class="two-cols"><label><span data-tree-label="width"></span><input id="tree-width" type="number" min="0.4" max="60" step="0.1" value="7"></label>
    <label><span data-tree-label="depth"></span><input id="tree-depth" type="number" min="0.4" max="60" step="0.1" value="7"></label></div>
    <div class="two-cols"><label><span data-tree-label="rotation"></span><input id="tree-rotation" type="number" min="0" max="360" step="1" value="0"></label>
    <label><span data-tree-label="trunk"></span><input id="tree-trunk" type="number" min="0.02" max="4" step="0.02" value="0.3"></label></div>
    <label><span data-tree-label="source"></span><select id="tree-source"><option value="assumed"></option><option value="surveyed"></option></select></label>
    <div class="two-cols"><label><span data-tree-label="density"></span><select id="tree-density"><option value="sparse"></option><option value="medium"></option><option value="dense"></option></select></label>
    <label><span data-tree-label="wetness"></span><select id="tree-wetness"><option value="unknown"></option><option value="dry"></option><option value="wet"></option></select></label></div>
    <div class="two-cols"><label><span data-tree-label="survey-date"></span><input id="tree-survey-date" type="date"></label>
    <label><span data-tree-label="uncertainty"></span><input id="tree-uncertainty" type="number" min="0" max="10" step="0.1" value="2"></label></div>`;
  document.querySelector('#item-form > button[type="submit"]').before(treeFields);
  const dock=document.querySelector('.map-dock-more-menu')||document.querySelector('.map-dock');
  const add=document.createElement('button');add.type='button';add.dataset.tool='tree';add.dataset.localized='';
  add.innerHTML='<b aria-hidden="true">♧</b><span></span>';dock.append(add);
  const panel=document.createElement('details');panel.className='tool-section orchard-tools';panel.dataset.localized='';
  panel.innerHTML=`<summary></summary><p class="helper" data-tree-status></p><div class="orchard-tree-list" data-tree-list></div>
    <button type="button" data-tree-add></button>
    <p class="helper" data-row-help></p><div class="two-cols"><label><span data-tree-label="rows"></span><input id="tree-rows" type="number" min="1" max="10" value="4"></label>
    <label><span data-tree-label="columns"></span><input id="tree-columns" type="number" min="1" max="10" value="5"></label></div>
    <label><span data-tree-label="spacing"></span><input id="tree-spacing" type="number" min="2" max="40" step="0.5" value="9"></label>
    <button type="button" data-row-add></button><div class="orchard-file-actions"><button type="button" data-tree-export></button><button type="button" data-tree-import></button></div>
    <input type="file" accept=".geojson,.json,application/geo+json,application/json" hidden><p class="helper" data-tree-note></p>
    <div class="canopy-calibration" data-canopy-calibration>
      <h3 data-cal-title></h3><p class="helper" data-cal-help></p>
      <div class="two-cols"><label><span data-cal-label="depth"></span><div class="cal-depth-row"><input id="cal-depth" type="number" min="0.1" max="500" step="0.1" required><button type="button" data-depth-map></button></div></label>
      <label><span data-cal-label="date"></span><input id="cal-date" type="date" required></label></div>
      <div class="two-cols"><label><span data-cal-label="reference"></span><input id="cal-reference" type="number" min="-180" max="0" step="0.1" required></label>
      <label><span data-cal-label="canopy"></span><input id="cal-canopy" type="number" min="-180" max="0" step="0.1" required></label></div>
      <div class="two-cols"><label><span data-cal-label="density"></span><select id="cal-density"><option value="sparse"></option><option value="medium"></option><option value="dense"></option></select></label>
      <label><span data-cal-label="wetness"></span><select id="cal-wetness"><option value="dry"></option><option value="wet"></option><option value="unknown"></option></select></label></div>
      <label><span data-cal-label="notes"></span><input id="cal-notes" maxlength="300"></label>
      <button type="button" data-cal-save></button><div data-cal-summary aria-live="polite"></div><div data-cal-records></div>
    </div>`;
  document.querySelector('#map-step-place').append(panel);
  const labels={base:['ใต้พุ่มสูงจากพื้น (ม.)','Crown base above ground (m)'],width:['พุ่มกว้าง (ม.)','Crown width (m)'],depth:['พุ่มยาว (ม.)','Crown depth (m)'],rotation:['แนวพุ่มหมุน (องศา)','Crown rotation (degrees)'],trunk:['ลำต้นกว้าง (ม.)','Trunk diameter (m)'],source:['ที่มาของขนาดต้นไม้','Tree dimensions source'],density:['ใบหนาแน่น','Foliage density'],wetness:['สภาพใบ','Foliage condition'],rows:['จำนวนแถว','Rows'],columns:['ต้นต่อแถว','Trees per row'],spacing:['ระยะปลูก (ม.)','Tree spacing (m)'], 'survey-date':['วันที่สำรวจ','Survey date'],'uncertainty':['เผื่อความคลาดเคลื่อน (ม.)','Geometry uncertainty (m)']};
  const option=(id,value,th,en)=>document.querySelector('#'+id+' option[value="'+value+'"]').textContent=L(th,en);
  function render(){
    for(const [key,words]of Object.entries(labels))document.querySelectorAll('[data-tree-label="'+key+'"]').forEach(el=>el.textContent=L(...words));
    treeFields.querySelector('legend').textContent=L('ขนาดต้นไม้และพุ่ม','Tree and crown dimensions');
    treeFields.querySelector('p').textContent=L('กรอกขนาดเหนือพื้น ไม่ต้องใส่ระดับจากน้ำทะเล','Enter heights above ground, not above sea level.');
    add.querySelector('span').textContent=L('เพิ่มต้นไม้','Add tree');
    panel.querySelector('summary').textContent=L('ต้นไม้รายต้น','Individual trees');
    const trees=getPlan().trees??[];
    panel.querySelector('[data-tree-status]').textContent=L(`มีต้นไม้ ${trees.length}/${MAX_TREES} ต้น`,`Individual trees: ${trees.length}/${MAX_TREES}`);
    panel.querySelector('[data-tree-list]').innerHTML=trees.length?trees.map(tree=>`<button type="button" data-tree-select="${esc(tree.id)}"><b>${esc(tree.name)}</b><small>${esc(tree.id)} · ${tree.lat.toFixed(5)}, ${tree.lon.toFixed(5)} · ${tree.source==='surveyed'?'surveyed':'assumed'}</small></button>`).join(''):'';
    panel.querySelectorAll('[data-tree-select]').forEach(button=>button.onclick=()=>selectTree(button.dataset.treeSelect));
    panel.querySelector('[data-tree-add]').textContent=L('♧ คลิกแผนที่เพื่อเพิ่มต้นไม้','♧ Click the map to add a tree');
    panel.querySelector('[data-row-help]').textContent=L('สร้างแถวตัวอย่างรอบจุดที่เลือก ขนาดต้นไม้เริ่มต้นเป็นค่าประมาณ แก้เป็นผลสำรวจได้ทีละต้น','Start sample rows around the selected pin. Dimensions are assumptions; edit each tree using your survey.');
    panel.querySelector('[data-row-add]').textContent=L('เพิ่มแถวต้นไม้ตัวอย่าง','Add sample tree rows');
    panel.querySelector('[data-tree-export]').textContent=L('ส่งออก GeoJSON ↓','Export GeoJSON ↓');
    panel.querySelector('[data-tree-import]').textContent=L('นำเข้า GeoJSON ↑','Import GeoJSON ↑');
    panel.querySelector('[data-tree-note]').textContent=L('พุ่มต้นไม้จากการสำรวจหรือที่กรอกเอง แยกจากผิวพื้นที่ดาวเทียม รูปทรง 3D ใช้กรองแนวสัญญาณ ส่วนการสูญเสียจากใบไม้จะใช้ได้หลังมีผลวัดเทียบทางโล่ง','Surveyed or assumed crowns are separate from satellite surfaces. 3D geometry screens the path; foliage loss is used only after paired field calibration.');
    for(const [id,value,th,en]of [
      ['tree-source','assumed','ค่าประมาณ','Assumed dimensions'],['tree-source','surveyed','สำรวจหน้างานแล้ว','Field-surveyed dimensions'],
      ['tree-density','sparse','โปร่ง','Sparse'],['tree-density','medium','ปานกลาง','Medium'],['tree-density','dense','หนาแน่น','Dense'],
      ['tree-wetness','unknown','ยังไม่ทราบ','Unknown'],['tree-wetness','dry','แห้ง','Dry'],['tree-wetness','wet','เปียก','Wet'],
      ['cal-density','sparse','โปร่ง','Sparse'],['cal-density','medium','ปานกลาง','Medium'],['cal-density','dense','หนาแน่น','Dense'],
      ['cal-wetness','unknown','ยังไม่ทราบ','Unknown'],['cal-wetness','dry','แห้ง','Dry'],['cal-wetness','wet','เปียก','Wet'],
    ])option(id,value,th,en);
    const item=getItem(),isTree=trees.some(tree=>tree.id===item?.id);
    treeFields.hidden=!isTree;
    treeFields.querySelectorAll('input,select').forEach(input=>{input.disabled=!isTree;input.required=isTree;});
    if(isTree){
      for(const [id,value]of Object.entries({base:item.crownBase,width:2*item.crownRadiusX,depth:2*item.crownRadiusY,rotation:item.rotation,trunk:2*item.trunkRadius,source:item.source,density:item.density,wetness:item.wetness,'survey-date':item.surveyedAt??'','uncertainty':item.uncertaintyM??2}))document.getElementById('tree-'+id).value=value;
    }
    renderCalibration();
  }
  function readFields(){
    const value=id=>document.getElementById('tree-'+id).valueAsNumber;
    return {crownBase:value('base'),crownRadiusX:value('width')/2,crownRadiusY:value('depth')/2,
      rotation:value('rotation'),trunkRadius:value('trunk')/2,source:document.querySelector('#tree-source').value,
      density:document.querySelector('#tree-density').value,wetness:document.querySelector('#tree-wetness').value,
      surveyedAt:document.querySelector('#tree-source').value==='surveyed'?document.querySelector('#tree-survey-date').value:null,
      uncertaintyM:value('uncertainty')};
  }
  panel.querySelector('[data-tree-add]').onclick=()=>{add.click();};
  panel.querySelector('[data-row-add]').onclick=()=>{
    try{
      const plan=getPlan(),origin=getItem()??plan.gateway;
      const rows=orchardRows(origin,{rows:document.querySelector('#tree-rows').valueAsNumber,columns:document.querySelector('#tree-columns').valueAsNumber,spacing:document.querySelector('#tree-spacing').valueAsNumber});
      rows.forEach(tree=>tree.id='tree-'+crypto.randomUUID());
      commitTrees([...(plan.trees??[]),...rows]);
    }catch(error){notify(error.message);}
  };
  panel.querySelector('[data-tree-export]').onclick=()=>download('filedlink-trees.geojson',JSON.stringify(treesToGeoJSON(getPlan().trees),null,2),'application/geo+json');
  const input=panel.querySelector('input[type="file"]');
  panel.querySelector('[data-tree-import]').onclick=()=>input.click();
  input.onchange=async()=>{
    try{
      const file=input.files[0];if(!file)return;
      if(file.size>2000000)throw Error(L('ไฟล์ต้องเล็กกว่า 2 MB','Use a file smaller than 2 MB.'));
      const imported=treesFromGeoJSON(JSON.parse(await file.text())),plan=getPlan();
      const ids=new Set([plan.gateway,...plan.nodes,...plan.obstacles,...(plan.trees??[])].map(p=>p.id));
      for(const tree of imported){if(ids.has(tree.id))throw Error(L('มีรหัสต้นไม้ซ้ำ การนำเข้ายังไม่ได้แก้แผน','Duplicate tree ID. Nothing was imported.'));ids.add(tree.id);}
      commitTrees([...(plan.trees??[]),...imported]);
    }catch(error){notify(error.message);}finally{input.value='';}
  };
  const cal=panel.querySelector('[data-canopy-calibration]');
  function renderCalibration(){
    const words=(th,en)=>L(th,en);
    panel.querySelector('[data-cal-title]').textContent=words('ปรับแบบจำลองพุ่มจากผลวัดจริง','Fit canopy loss from field measurements');
    panel.querySelector('[data-cal-help]').textContent=words('วัด RSSI เป็นคู่ที่ระยะลิงก์และชุดวิทยุเดียวกัน: ทางโล่งเทียบกับทางผ่านพุ่ม แต่ละคู่ต้องใช้ตำแหน่งรับส่งเท่าเดิม ระบบต้องมีอย่างน้อย 3 คู่จากความยาวพุ่มอย่างน้อย 2 ระดับ จึงจะฟิตค่าสูญเสีย dB/เมตรได้','Record RSSI pairs at the same link distance and radio setup: clear path versus through foliage. Keep endpoints fixed within each pair. At least 3 pairs across 2 canopy depths are required before fitting dB per metre.');
    const calLabels={depth:['ระยะที่แนวผ่านพุ่ม (ม.)','Canopy depth (m)'],date:['วันที่วัด','Measured on'],reference:['RSSI ทางโล่ง (dBm)','Clear-path RSSI (dBm)'],canopy:['RSSI ผ่านพุ่ม (dBm)','Through-canopy RSSI (dBm)'],density:['ความหนาแน่นใบ','Foliage density'],wetness:['สภาพใบตอนวัด','Foliage wetness'],notes:['หมายเหตุ / เงื่อนไขที่ใช้','Notes / setup details']};
    for(const [key,value]of Object.entries(calLabels))panel.querySelectorAll(`[data-cal-label="${key}"]`).forEach(el=>el.textContent=words(...value));
    panel.querySelector('[data-depth-map]').textContent=words('ใช้ระยะจากแผน','Use map distance');
    panel.querySelector('[data-cal-save]').textContent=words('บันทึกคู่ผลวัด','Save paired reading');
    const plan=getPlan(),context=getCalibrationContext?.(),radioKey=radioCalibrationKey(plan.radio);
    const matching=plan.canopyCalibration.filter(record=>record.radioKey===radioKey);
    const fits=fitCanopyProfiles(matching);
    panel.querySelector('[data-cal-summary]').innerHTML=fits.length?fits.map(fit=>`<div class="cal-fit" data-state="${fit.status}"><b>${fit.density} · ${fit.wetness}</b><span>${fit.status==='fitted'?`${fit.dbPerM.toFixed(3)} dB/m · R² ${fit.r2===null?'—':fit.r2.toFixed(2)} · RMSE ${fit.rmseDb.toFixed(1)} dB`:`${fit.samples}/3 pairs · ${fit.distinctDepths}/2 depths — ${words('ยังไม่ใช้ค่าสูญเสีย','not applied yet')}`}</span></div>`).join(''):`<p class="helper">${words('ยังไม่มีค่าที่ปรับเทียบได้ ค่าความสูญเสียยังไม่ถูกเดา','No fitted coefficient yet. No foliage-loss value is assumed.')}</p>`;
    panel.querySelector('[data-cal-records]').innerHTML=matching.length?`<details><summary>${words('รายการผลวัดที่ใช้','Measurements used')} (${matching.length})</summary>${matching.map(record=>`<div class="cal-record"><span>${record.depthM.toFixed(1)} m · ${record.referenceRssi.toFixed(1)} → ${record.canopyRssi.toFixed(1)} dBm · ${record.density}/${record.wetness} · ${new Date(record.measuredAt).toLocaleDateString()}</span><button type="button" data-cal-delete="${esc(record.id)}" aria-label="${words('ลบผลวัด','Delete measurement')}">×</button></div>`).join('')}</details>`:'';
    panel.querySelectorAll('[data-cal-delete]').forEach(button=>button.onclick=()=>commitCalibration(plan.canopyCalibration.filter(record=>record.id!==button.dataset.calDelete)));
    panel.querySelector('[data-depth-map]').onclick=()=>{
      const depth=context?.analysis?.canopy?.depthM;
      if(Number.isFinite(depth)&&depth>=.1)document.getElementById('cal-depth').value=depth.toFixed(1);
      else notify(words('แนวนี้ยังไม่มีระยะผ่านพุ่มให้เติม เลือกจุดวัดอื่นหรือกรอกค่าที่วัดจริง','This link has no modeled canopy depth. Select another sensor path or enter your measured depth.'));
    };
  }
  panel.querySelector('[data-cal-save]').onclick=()=>{
    const context=getCalibrationContext?.(),plan=getPlan(),node=context?.node;
    if(!node)return notify(L('เพิ่มจุดวัดก่อนบันทึกผลพุ่ม','Place a sensor before recording canopy measurements.'));
    const date=document.getElementById('cal-date').value;
    const record={id:'canopy-'+crypto.randomUUID(),depthM:document.getElementById('cal-depth').valueAsNumber,
      referenceRssi:document.getElementById('cal-reference').valueAsNumber,canopyRssi:document.getElementById('cal-canopy').valueAsNumber,
      density:document.getElementById('cal-density').value,wetness:document.getElementById('cal-wetness').value,
      measuredAt:date?new Date(date+'T12:00:00').toISOString():'',radioKey:radioCalibrationKey(plan.radio),
      linkDistanceM:context.analysis?.d??null,nodeId:node.id,notes:document.getElementById('cal-notes').value.trim()};
    try{validateCanopyRecords([...plan.canopyCalibration,record]);}catch(error){return notify(error.message);}
    if(!date)return notify(L('เลือกวันที่วัดก่อน','Choose a measurement date first.'));
    commitCalibration([...plan.canopyCalibration,record]);
    for(const id of ['cal-depth','cal-reference','cal-canopy','cal-notes'])document.getElementById(id).value='';
  };
  document.addEventListener('filedlink-languagechange',render);
  render();
  return {render,readFields};
}

export function canopyEvidence(canopy,locale=language){
  if(!canopy)return '';
  const en=locale==='en',words=(th,english)=>en?english:th;
  const depth=Number.isFinite(canopy.depthM)?canopy.depthM.toFixed(1):'—';
  const risk=canopy.status!=='clear';
  const fitted=canopy.calibration==='calibrated';
  const fittedLoss=Number.isFinite(canopy.attenuationDb)?canopy.attenuationDb.toFixed(1):'—';
  const sampleCount=(canopy.calibrationProfiles??[]).reduce((total,profile)=>total+profile.samples,0);
  const intervals=canopy.intervals??[];
  return `<div class="canopy-evidence" data-tone="${risk?'check':'good'}">
    <strong>${words('พุ่มต้นไม้ในแนวนี้','Individual-tree check')}</strong>
    <p>${words('แนวตรงผ่านพุ่ม','Direct path inside crown union')}: <b>${depth} m</b> · ${canopy.hits.length} ${words('ต้น','trees')}</p>
    <svg viewBox="0 0 560 55" role="img" aria-label="${words('ช่วงที่แนวสัญญาณผ่านพุ่มตามขนาดที่กรอก','Crown crossings along the modeled path')}">
      <line x1="16" x2="544" y1="20" y2="20" stroke="#aabcb1" stroke-width="6"/>
      ${intervals.map(([a,b])=>`<rect x="${16+528*a}" y="11" width="${Math.max(.5,528*(b-a))}" height="18" rx="3" fill="#47936b"/>`).join('')}
      <text x="16" y="48" fill="currentColor" font-size="12">${words('ตัวรับ','Receiver')}</text><text x="544" y="48" text-anchor="end" fill="currentColor" font-size="12">${words('เซนเซอร์','Sensor')}</text></svg>
    <p>${canopy.missingGround?words('ระดับพื้นที่ของต้นไม้ยังไม่ครบ','Ground elevation is missing at a nearby tree.'):
      risk&&fitted&&canopy.scoringApplied?words(`ใช้ค่าสูญเสียที่ฟิตจากผลวัดจริง ${fittedLoss} dB (${sampleCount} คู่) และยังต้องยืนยันด้วยการทดสอบจริง`,`Using field-fitted foliage loss: ${fittedLoss} dB (${sampleCount} paired samples). Confirm with a real link test.`):
      risk&&fitted?words('มีค่าสอบเทียบแล้ว แต่แนวนี้ยังมีส่วนที่โมเดลพุ่มไม่ครอบคลุม จึงยังไม่ใช้ให้คะแนน','A fitted coefficient exists, but this path has unmodeled canopy or trunk contact, so no score is applied.'):
      risk?words('พบพุ่มหรือลำต้นในแนวตรวจ แต่ยังไม่มีผลวัดเทียบทางโล่ง ค่าการสูญเสียใบไม้จึงยังไม่ถูกเดาและยังไม่ใช้ให้คะแนน','Canopy or trunk intersects the screened path. No paired field calibration is available, so foliage loss is not guessed or scored.'):
        words('ไม่พบพุ่มใกล้ทางตามขนาดที่กรอก ยังต้องตรวจต้นไม้และสิ่งบังที่ไม่ได้สำรวจ','No nearby crowns in this inventory. Check for unsurveyed trees and obstacles.')}</p>
    <small>${words('รูปทรงพุ่ม 3D · รวมระยะพุ่มซ้อนกันครั้งเดียว · เผื่อความคลาดเคลื่อนตามที่กรอก · ไม่ใช่ภาพต้นไม้จากดาวเทียม','3D crown geometry · Overlap counted once · Includes entered measurement uncertainty · Not satellite-detected tree data')}</small>
  </div>`;
}
