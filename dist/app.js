import {linkOutcome} from './visual-advice-model.js';
import {heightFeedback} from './height-feedback.js';
import {mountPlanAI} from './plan-ai.js?v=20261203-height';
import {mountFloodMap} from './flood-map.js';
import {mountFarmScenarios} from './farm-scenarios.js';
import {mountVisualAdvice} from './visual-advice.js?v=20261203-height';
import {installJourney} from './journey.js';
import {fieldAt} from './map-links.js';
import {installEasyFlow} from './easy-flow.js';
import {mountSpotScore} from './spot-score-ui.js';
import {mountSignalOverview} from './signal-overview.js?v=20261203-height';
import {mountTerrainPanel} from './terrain-panel.js?v=20261203-reference';
import {capturePlacements,resolvePlacementScores,restorePlacementScores} from './placement-scores.js';
import {mountObstacleMap} from './obstacle-map.js';
import {mountForest3D} from './forest-3d.js?v=20261203-height';
import {loadForestTerrain,fieldTopoStyle,coversForestField} from './forest-data.js';
import {createPilotExample,forestPlot} from './field-pilot-model.js?v=20261202';
import {formatLinkDistance,pilotLayoutForPlan,pilotReceiver,pilotLinkComparison} from './signal-overview-model.js';
import {mountAdvisor} from './advisor-ui.js';
import {compareSites,planKey,currentChoice} from './planning.js';
import {t, language, setLanguage} from './i18n.js';
import {ORIGIN,example,validate,ground,ll,xy,analyze,inside,distance,nextSensorName,relocatePin,removePin} from './model.js';
import {validateBoundary} from './plan-geometry.js';
import {testSnapshot} from './experiment-context.js';
import {matchingSetup} from './advisor-model.js';
import {mountRadioProfile} from './radio-profile-ui.js?v=20261130';
import {radioStatus} from './radio-profile.js';
import {newTree,orchardRows,orchardFeatures} from './orchard-model.js';
import {mountOrchard} from './orchard-ui.js';
import {placementFeatures,nodeTargetStatus,insideNoGo} from './placement-model.js';
import {mountPlacementUI} from './placement-ui.js';
import {resolveEntry,demoVisit} from './demo-entry.js';
const entry=resolveEntry(location.href);
if(entry.href!==location.href)history.replaceState(history.state,'',entry.href);
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const optionalFont=$('#optional-font');
const L=(th,en)=>language==='en'?en:th;
if(optionalFont?.sheet)optionalFont.media='all';
else optionalFont?.addEventListener('load',()=>{optionalFont.media='all';},{once:true});
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let pinPending=null, pendingMarker=null, mapPreview=null, focusMapOnOpen=false,targetPickNodeId='';
const markers=[];
let renderAdvisor=()=>{},floodMap=null,obstacleMap=null,forest3D=null,signalView,visualAdvice,terrainPanel,radioPanel,orchardPanel,placementPanel;
let presentationTerrain;
function analyzedPlan(){
  let terrain=terrainPanel?.context()??{status:'loading',revision:0};
  if(presentationTerrain&&terrain.status!=='ready'&&coversForestField(presentationTerrain.grid,state)){
    terrain={...terrain,status:'ready',sample:presentationTerrain.sample,provenance:presentationTerrain.provenance};
  }
  return {...state,terrain};
}
let currentPage;
const KEY='field-atlas-plan-v1';
const exampleKind=new URLSearchParams(location.search).get('example');
const hillside=exampleKind==='hill';
const terrainPilot=hillside||exampleKind==='forest';
const pilot=['1','forest','hill'].includes(exampleKind)?createPilotExample(exampleKind):null;
const woodlandDemo=exampleKind==='forest';
let editingDemo=false;
document.body.classList.toggle('woodland-demo',woodlandDemo);
let demoSession,restoredDemo;
if(woodlandDemo){
 history.scrollRestoration='manual';
 loadForestTerrain().then(data=>{
   presentationTerrain=data;
   window.dispatchEvent(new Event('terrain-updated'));
 }).catch(()=>{});
 try{
  demoSession=demoVisit(history,sessionStorage,()=>crypto.randomUUID?.()??String(Date.now()));
  restoredDemo=demoSession.read();
  window.addEventListener('hashchange',demoSession.mark);
 }catch{}
}
if(pilot&&terrainPilot&&new URLSearchParams(location.search).get('orchard')==='1'){
  const trees=orchardRows(pilot.original.origin,{rows:4,columns:7,spacing:10});
  pilot.original.trees=trees;pilot.revised.trees=structuredClone(trees);
}
let state=pilot?structuredClone(pilot.original):forestPlot(),undo=[],selected='gateway',tool='inspect',viewer=null,scriptPromise=null,mapReady=false,draw=[],linkId='node-1',noticeTimer;
const focusKey=KEY+'-focus',viewKey=KEY+'-view';
let chosenLink='';
let movingPinId='';
let storageOK=true,savedPlan=false,savedView,storedPlanText;
let highlightCrowns=woodlandDemo&&restoredDemo?.canopy===true;
if(woodlandDemo){
 if(restoredDemo?.plan){
  try{const restored=structuredClone(restoredDemo.plan);validate(restored);state=restored;}catch{}
 }
 const id=state.nodes.some(n=>n.id===restoredDemo?.focus)?restoredDemo.focus:state.nodes[0]?.id;
 if(id)selected=chosenLink=linkId=id;
 if(restoredDemo?.selected&&[state.gateway,...state.nodes,...state.obstacles,...(state.trees??[])].some(n=>n.id===restoredDemo.selected))selected=restoredDemo.selected;
 savedView=restoredDemo?.view;
}
if(!pilot){
 try{
  const saved=localStorage.getItem(KEY);
  savedView=localStorage.getItem(viewKey);
  if(saved){state=validate(JSON.parse(saved));savedPlan=true;storedPlanText=saved;
    const previous=localStorage.getItem(focusKey);
    if(state.nodes.some(n=>n.id===previous))chosenLink=linkId=previous;
  }
  else $('#save-status').textContent='แผนเริ่มต้น · ระบบจะบันทึกเมื่อแก้ไข';
 }catch{storageOK=false;}
}
state.mode='flat';
validate(state);
function normalizeExampleNames(plan){
 const names={'Gateway':'ตัวรับหลัก','Soil node 01':'จุดวัดความชื้น 01','Weather node 02':'จุดวัดอากาศ 02','Example tree belt':'แนวต้นไม้ตัวอย่าง'};
 for(const n of [plan.gateway,...plan.nodes,...plan.obstacles])n.name=names[n.name]||n.name;
 return plan;
}
normalizeExampleNames(state);
if(savedPlan||restoredDemo?.plan)restorePlacementScores(state,pilot?.original);
else capturePlacements(state);
if(pilot){
 normalizeExampleNames(pilot.original);
 normalizeExampleNames(pilot.revised);
 $('#pilot-banner').hidden=false;
 $('#save-status').textContent='การแก้ตัวอย่างมีผลเฉพาะหน้านี้';
 if(pilot.kind==='forest'){
   $('#pilot-banner strong').textContent='สวนชายป่า 10 ไร่';
   $('#pilot-banner > span > span').textContent='ห้วยเขย่ง จ.กาญจนบุรี · กรอบสมมติ 200 × 80 ม.';
   const restart=document.createElement('a');
   restart.href='./';
   restart.textContent='เริ่มเดโมใหม่';
   $('#pilot-banner').append(restart);
   const heading=document.createElement('div');
   heading.className='demo-heading';heading.dataset.localized='';
   heading.innerHTML='<div><h1></h1><p></p></div><div class="demo-actions"><button class="demo-edit" type="button" aria-pressed="false"></button><button class="demo-review" type="button"></button></div>';
   $('#planner').prepend(heading);
   const edit=heading.querySelector('.demo-edit'),review=heading.querySelector('.demo-review');
   function labelDemo(){
     const en=language==='en';
     const original=state.boundary.length===pilot.original.boundary.length&&state.boundary.every((p,i)=>p.lat===pilot.original.boundary[i].lat&&p.lon===pilot.original.boundary[i].lon);
     heading.querySelector('h1').textContent=original?(en?'10-rai forest-edge farm':'สวนชายป่า 10 ไร่'):(en?'Your demo field':'แปลงเดโมของคุณ');
     const count=state.nodes.length;
     const location=original?(en?'Huai Khayeng · ':'ห้วยเขย่ง · '):'';
     heading.querySelector('p').textContent=location+(en?'1 receiver · ':'ตัวรับ 1 ตัว · ')+(en?count+' sensor'+(count===1?'':'s'):'เซ็นเซอร์ '+count+' จุด');
     $('#pilot-banner > span').hidden=!original;
     edit.textContent=editingDemo?(en?'Back to demo':'กลับไปดูเดโม'):(en?'Edit layout':'แก้ตำแหน่ง');
     edit.setAttribute('aria-pressed',String(editingDemo));
     review.textContent=count?(en?'Check signal →':'เช็กสัญญาณ →'):(en?'Add a sensor':'เพิ่มจุดวัด');
   }
   edit.onclick=()=>{
     editingDemo=!editingDemo;document.body.classList.toggle('demo-editing',editingDemo);
     if(!editingDemo)setTool('inspect');
     labelDemo();renderMap();requestAnimationFrame(()=>{viewer?.resize();forest3D?.showField();});
   };
   review.onclick=()=>{if(!state.nodes.length&&!editingDemo)edit.click();reviewSignal();};
   document.addEventListener('filedlink-languagechange',labelDemo);
   window.addEventListener('plan-updated',labelDemo);
   labelDemo();
 }
 if(hillside){
   $('#pilot-banner strong').textContent='แปลงซ้อมบนเขา 300 ไร่';
   $('#pilot-banner > span > span').textContent='ห้วยเขย่ง จ.กาญจนบุรี · แปลงสมมติ 800 × 600 ม.';
   const readings=document.createElement('a');
   readings.href='#data';
   readings.textContent='ดูข้อมูลซ้อมแบบสด →';
   $('#pilot-banner').append(readings);
 }
 $('#test-real').disabled=true;
 $('#test-real').closest('label').hidden=true;
 if(!hillside)$('header nav a[href="#data"]').href='./?plan=mine#data';
}
function toast(s){$('#toast').textContent=t(s);$('#toast').style.display='block';clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('#toast').style.display='none',5000);}
window.addEventListener('filedlink-notice',event=>{if(typeof event.detail==='string')toast(event.detail);});
function checkpoint(action='',target=null){
 const sensor=state.nodes.includes(target);
 undo.push({plan:JSON.stringify(state),selected:target?.id??selected,focus:sensor?target.id:chosenLink,action,name:target?.name});
 if(undo.length>30)undo.shift();
}
function saveDemo(){
 if(demoSession)demoSession.write({plan:state,focus:chosenLink,selected,view:view3D?'3d':'2d',canopy:highlightCrowns});
}
function save(){
 if(pilot){saveDemo();$('#save-status').textContent='การแก้ตัวอย่างมีผลเฉพาะหน้านี้';return;}
 try{
  const serialized=JSON.stringify(state);
  localStorage.setItem(KEY,serialized);storedPlanText=serialized;storageOK=true;savedPlan=true;
  $('#save-status').textContent='บันทึกในเครื่องนี้แล้ว · '+new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
 }catch{
  storageOK=false;
  $('#save-status').textContent='บันทึกในเครื่องไม่ได้ กรุณาเก็บไฟล์แผน';
 }
}
window.addEventListener('terrain-updated',()=>{
  if(!resolvePlacementScores(state,analyzedPlan().terrain))return;
  if(demoSession){saveDemo();return;}
  if(!pilot&&savedPlan){
    try{
      // Terrain arrives asynchronously. Keep a newer edit from another tab.
      if(localStorage.getItem(KEY)!==storedPlanText)return;
      const stored=JSON.parse(storedPlanText);
      stored.placementScores=state.placementScores;
      const serialized=JSON.stringify(stored);
      localStorage.setItem(KEY,serialized);
      storedPlanText=serialized;
    }catch{storageOK=false;}
  }
});
function update(persist=true){
  capturePlacements(state);
  resolvePlacementScores(state,analyzedPlan().terrain);
  visualAdvice?.clearPreview();
  if(tool==='move')setTool('inspect');
  if(chosenLink&&!state.nodes.some(n=>n.id===chosenLink)){
    chosenLink='';
    if(persist&&!pilot){try{localStorage.removeItem(focusKey);}catch{}}
  }
  if(currentPage==='planner'&&state.nodes.some(n=>n.id===selected))rememberLink(selected,persist);
  mapPreview=null;syncMapPreview();closePinMenu();if(persist)save();
  renderUI();renderMap();window.dispatchEvent(new Event('plan-updated'));
  $('#candidates').innerHTML='<p class="helper">แผนเปลี่ยนแล้ว กดเปรียบเทียบเพื่อดูคำแนะนำล่าสุด</p>';
}
if(!pilot)window.addEventListener('storage',event=>{
  if(event.storageArea!==localStorage)return;
  if(event.key===viewKey){
    const view=localStorage.getItem(viewKey);
    if(view==='2d'||view==='3d')setMapView(view==='3d',true);
    return;
  }
  if(event.key===focusKey){
    const id=localStorage.getItem(focusKey);
    if(state.nodes.some(n=>n.id===id)){
      rememberLink(id,false);signalView?.focusNode(id);
      if(currentPage==='planner'){
        if(tool==='move'&&movingPinId!==id)setTool('inspect');
        selected=id;renderUI();renderMap();
      }
    }
    return;
  }
  if(event.key!==KEY&&event.key!==null)return;
  try{
    const saved=localStorage.getItem(KEY);
    if(saved&&saved===storedPlanText)return;
    const data=saved?JSON.parse(saved):null;
    if(data&&storedPlanText){
      const previous=JSON.parse(storedPlanText);
      previous.placementScores=data.placementScores;
      if(JSON.stringify(previous)===saved){
        // A reference finished loading elsewhere. Preserve local previews and undo.
        restorePlacementScores(data);
        storedPlanText=saved;state.placementScores=data.placementScores;
        window.dispatchEvent(new Event('terrain-updated'));
        return;
      }
    }
    const next=data?validate(data):forestPlot();
    next.mode='flat';
    if(saved)restorePlacementScores(next);
    state=normalizeExampleNames(next);savedPlan=Boolean(saved);storedPlanText=saved;undo=[];
    selected=state.gateway.id;
    const id=localStorage.getItem(focusKey);
    if(state.nodes.some(n=>n.id===id))rememberLink(id,false);
    update(false);
  }catch{return;}
});
function item(id=selected){return [state.gateway,...state.nodes,...state.obstacles,...(state.trees??[]),...(state.receiverSites??[])].find(n=>n.id===id);}
function node(){return state.nodes.find(n=>n.id===linkId)||state.nodes[0];}
const heightInput=$('#item-height'),heightPanel=document.createElement('div');
heightPanel.className='pin-height-result';heightPanel.dataset.localized='';
heightPanel.innerHTML='<p id="item-height-feedback" class="height-feedback" role="status"></p><button type="button" class="button quiet small" hidden></button>';
$('#height-label').after(heightPanel);
heightInput.setAttribute('aria-describedby','item-height-feedback');
function displayedPinHeight(pin,preview){
 if(pin===state.gateway&&preview)return preview.height;
 if(preview?.sensorHeight?.id===pin.id)return preview.sensorHeight.height;
 return pin.height;
}
function renderPinHeight(preview=visualAdvice?.getPreview()){
 const pin=item(),sensor=state.nodes.find(n=>n.id===selected);
 heightPanel.hidden=!pin||(!sensor&&pin!==state.gateway);
 if(heightPanel.hidden)return;
 const focus=sensor??node(),message=heightPanel.querySelector('p'),reset=heightPanel.querySelector('button');
 const changed=displayedPinHeight(pin,preview)!==pin.height;
 reset.hidden=!changed&&heightInput.validity.valid;
 reset.textContent=L('คืนความสูงเดิม','Reset height');
 if(!heightInput.validity.valid){
   message.textContent=L('ใส่ความสูง 0.5–100 ม. ทีละ 0.5 ม. เพื่อดูคะแนน','Enter 0.5–100 m in steps of 0.5 m to see the score.');
   return;
 }
 const link=preview?.after.find(row=>row.node.id===focus?.id)??(focus?linkOutcome(analyzedPlan(),focus):null);
 const baseline=preview?.before.find(row=>row.node.id===focus?.id);
 message.textContent=focus?t(focus.name)+' · '+heightFeedback(link,baseline,language):L('เพิ่มจุดวัดเพื่อดูคะแนน','Add a sensor to see the score.');
 if(changed)message.textContent+=' · '+L('ผลทดลอง · กดบันทึกเพื่อเก็บความสูงนี้','Preview · Save changes to keep this height.');
}
heightInput.addEventListener('input',()=>{
 const pin=item();
 if(pin!==state.gateway&&!state.nodes.includes(pin))return;
 visualAdvice?.setPinHeight(pin.id,heightInput.validity.valid?heightInput.valueAsNumber:pin.height);
 renderPinHeight();
});
heightPanel.querySelector('button').onclick=()=>{
 const pin=item();
 heightInput.value=pin.height;visualAdvice.setPinHeight(pin.id,pin.height);
 renderPinHeight();heightInput.focus();
};
function canDragPin(id){return tool==='inspect' && (id!==state.gateway.id || !woodlandDemo || editingDemo);}
function setTool(kind){
 floodMap?.leaveInspection();obstacleMap?.leave();forest3D?.leaveInspection();closePinMenu();tool=kind;
 movingPinId=kind==='move'?selected:'';
 for(const marker of markers)marker.setDraggable(canDragPin(marker.getElement().dataset.planId));
 document.body.dataset.mapTool=kind;draw=[];refreshGeometry();
 $$('[data-tool]').forEach(b=>{b.classList.toggle('active',b.dataset.tool===kind);b.setAttribute('aria-pressed',String(b.dataset.tool===kind))});
 $('#finish-boundary').hidden=!['boundary','no-go'].includes(kind);
 $('#finish-boundary').textContent=kind==='no-go'?t('บันทึกเขตห้ามติดตั้ง'):t('วาดขอบสวนเสร็จแล้ว ✓');
 const help={field:'คลิกตำแหน่งสวนบนแผนที่ แล้วกดยืนยันเริ่มสวนตรงนี้',inspect:'กดแผนที่เพื่อดูคะแนนหรือเพิ่มเซนเซอร์ กดหมุดเพื่อแก้ไขหรือลบ',gateway:'กดตำแหน่งในสวนเพื่อวางตัวรับหลัก ความสูงจะคงค่าเดิม',node:'กดภายในขอบสวนเพื่อเพิ่มจุดวัดใหม่',obstacle:'กดเพิ่มสิ่งกีดขวาง แล้วแก้ความกว้างและความสูงให้ตรงของจริง',tree:'คลิกแผนที่เพื่อเพิ่มต้นไม้ แล้วปรับขนาดพุ่มให้ตรงที่สำรวจ',boundary:'กดอย่างน้อย 3 มุมรอบสวน อย่าให้เส้นไขว้กัน แล้วกดบันทึกขอบสวน','no-go':'วาดอย่างน้อย 3 มุมรอบเขตห้ามติดตั้ง แล้วกดบันทึกพื้นที่',site:'คลิกตำแหน่งที่อาจติดตั้งตัวรับ จากนั้นกรอกไฟ อินเทอร์เน็ต และทางเข้า',target:'คลิกตำแหน่งหัววัดที่ต้องการ แล้วตรวจว่าสายถึง',move:'แตะจุดใหม่ภายในแปลง'};
 $('#tool-help').textContent=t(help[kind]||'');
 renderSensorActions();
}
function rememberLink(id,persist=true){
  if(!state.nodes.some(n=>n.id===id))return;
  if(id!==linkId){mapPreview=null;syncMapPreview();}
  const changed=id!==chosenLink;
  chosenLink=linkId=id;
  if(changed&&persist)saveDemo();
  if(changed&&persist&&!pilot){try{localStorage.setItem(focusKey,id);}catch{}}
  if(changed)forest3D?.focusNode(id);
}
function setLinkFocus(id){
  rememberLink(id);
  signalView?.focusNode(id);
}
function select(id){
 if(tool==='move')setTool('inspect');
 closePinMenu();selected=id;
 if(state.nodes.some(n=>n.id===id))setLinkFocus(id);
 for(const marker of markers){
  const button=marker.getElement();
  button.classList.toggle('selected',button.dataset.planId===id);
  if(button.classList.contains('hud-pin-node'))button.setAttribute('aria-pressed',String(button.dataset.planId===id));
 }
 saveDemo();renderUI();refreshGeometry();
}
function renderSensorActions(){
 const bar=$('#sensor-pin-tools'),index=state.nodes.findIndex(n=>n.id===selected);
 const sensor=state.nodes[index],moving=tool==='move',last=undo.at(-1);
 const title=$('#sensor-pin-label');
 bar.hidden=(tool!=='inspect'&&!moving)||!$('#pin-menu').hidden;
 bar.toggleAttribute('data-moving',moving);
 bar.setAttribute('aria-label',L('จัดการเซ็นเซอร์','Sensor actions'));
 const name=sensor?`${L('จุดที่','Sensor')} ${index+1} · ${t(sensor.name)}`:t(item()?.name??'');
 if(moving)title.textContent=L(`แตะจุดใหม่ในแปลงเพื่อย้าย ${name}`,`Tap the new spot inside the field for ${name}.`);
 else if(sensor)title.textContent=name;
 else if(last?.action==='delete-sensor')title.textContent=L(`ลบ ${t(last.name)} แล้ว`,`Removed ${t(last.name)}.`);
 else title.textContent=state.nodes.length?L('ลากหมุดเพื่อย้าย หรือแตะหมุดเพื่อลบ','Drag a sensor to move it, or tap it for options.'):L('แตะในแปลงเพื่อเพิ่มเซ็นเซอร์','Tap inside the field to add a sensor.');
 const move=$('#sensor-move'),remove=$('#sensor-delete'),more=$('#sensor-more'),cancel=$('#sensor-cancel'),back=$('#sensor-undo');
 move.hidden=remove.hidden=more.hidden=!sensor||moving;
 cancel.hidden=!moving;
 back.hidden=!last||moving;
 move.textContent=L('ย้าย','Move');remove.textContent=L('ลบ','Delete');more.textContent=L('รายละเอียด','Details');
 move.title=L('ลากหมุด หรือกดย้ายแล้วแตะจุดใหม่ในแปลง','Drag the pin, or choose Move and tap a new spot.');
 cancel.textContent=L('ยกเลิก','Cancel');back.textContent=L('ย้อนกลับ','Undo');
}
function renderUI(){
 const n=item()||state.gateway;
 selected=n.id;
 renderSensorActions();
 $('#undo').disabled=$('#map-undo').disabled=!undo.length;
 $('#mode-label').textContent=state.mode==='demo'?'พื้นที่จำลอง':'ตำแหน่งอุปกรณ์ในแผน';
 $('#terrain-mode').value=state.mode;
 $('#node-list').innerHTML=[state.gateway,...state.nodes,...state.obstacles,...(state.trees??[]),...(state.receiverSites??[])].map(o=>
  `<button class="node-list-item ${o.id===selected?'active':''} ${o===state.gateway?'gateway':state.obstacles.includes(o)?'obstacle':state.receiverSites?.includes(o)?'site':''}" data-id="${esc(o.id)}"><i></i>${esc(o.name)}${state.trees?.includes(o)?`<small>${esc(o.id)} · ${o.lat.toFixed(5)}, ${o.lon.toFixed(5)}</small>`:''}</button>`).join('');
 $$('[data-id]').forEach(b=>b.onclick=()=>{select(b.dataset.id);if(state.trees?.some(tree=>tree.id===b.dataset.id)||state.receiverSites?.some(site=>site.id===b.dataset.id))document.body.classList.add('inspector-open');});
 $('#selection-title').textContent=n.name;
 $('#item-name').value=n.name;
 $('#item-lat').value=n.lat.toFixed(6);
 $('#item-lon').value=n.lon.toFixed(6);
 const preview=visualAdvice?.getPreview();
 heightInput.value=displayedPinHeight(n,preview);
 renderPinHeight(preview);
 const obstacle=state.obstacles.includes(n);
 $('#obstacle-fields').hidden=!obstacle;
 if(obstacle){$('#item-category').value=n.category;$('#item-width').value=n.width;}
 $('#delete-item').disabled=n===state.gateway;
 radioPanel?.render();orchardPanel?.render();placementPanel?.render();
 const options=state.nodes.map(sensor=>`<option value="${esc(sensor.id)}">${esc(sensor.name)}</option>`).join('');
 $('#link-select').innerHTML=options;
 if(node()){linkId=node().id;$('#link-select').value=linkId;}
 const testNode=$('#test-node'),testSelection=testNode.value;
 testNode.innerHTML=options;
 if(state.nodes.some(sensor=>sensor.id===testSelection))testNode.value=testSelection;
 renderProfile();renderTests();renderChoice();renderAdvisor();
 $('.fl-overview h2').textContent=pilot?'แผนสวนตัวอย่าง':savedPlan?'แผนของคุณตอนนี้':'แผนเริ่มต้น';
 $('#overview-stats').innerHTML=`<div><b>${state.nodes.length} จุดวัด</b><span>ตำแหน่งในแผน</span></div><div><b>${state.obstacles.length} สิ่งกีดขวาง</b><span>เพิ่มโดยผู้ใช้</span></div><div><b>${state.tests.length} ผลทดสอบ</b><span>${pilot?'ผลซ้อมสำหรับตัวอย่าง':'บันทึกในเครื่องนี้'}</span></div>`;
}
function renderProfile(){
  const n=node();
  const plan=analyzedPlan();
  if(!n){$('#profile').textContent=t('เพิ่มจุดวัดเพื่อเปรียบเทียบสัญญาณ');$('#link-summary').textContent='';return;}
  const a=visualAdvice?.getPreview()?.after.find(link=>link.node.id===n.id)?.analysis??analyze(plan.gateway,n,plan);
  if(a.invalid){$('#profile').textContent=a.reason;$('#link-summary').textContent='';return;}
  const known=a.terrainStatus==='ready';
  const number=(value,unit)=>Number.isFinite(value)?value.toFixed(1)+' '+unit:'—';
  const label=(th,en)=>language==='en'?en:th;
  $('#link-summary').innerHTML=`
    <div class="link-stat">${label('ระยะห่าง','Distance')}<b>${a.d.toFixed(0)} m</b></div>
    <div class="link-stat">${label('กำลังรับหลังสิ่งบัง','Modeled receive power')}<b>${known?number(a.modeledRx,'dBm'):'—'}</b></div>
    <div class="link-stat">${label('กำลังรับเผื่อหลังสิ่งบัง','Reserve after diffraction')}<b>${known?number(a.modeledMargin,'dB'):'—'}</b></div>`;
  if(!known){
    $('#profile').textContent=label('กำลังรอข้อมูลระดับพื้นที่ที่ครบตามแนว','Waiting for complete elevation data along this path.');
    $('#analysis-note').textContent=label('ใช้ข้อมูลระดับเดียวกับหน้าเช็กสัญญาณ','Uses the same elevation source as Check signal.');
    return;
  }
  const min=Math.min(...a.samples.map(p=>Math.min(p.terrain,p.los-.6*p.r)))-3;
  const max=Math.max(...a.samples.map(p=>Math.max(p.top,p.los+.6*p.r)))+5;
  const x=t=>40+t*560,y=z=>155-(z-min)/(max-min)*130;
  const path=(key,mul=0)=>a.samples.map((p,i)=>`${i?'L':'M'}${x(p.t).toFixed(1)},${y(p[key]+mul*p.r).toFixed(1)}`).join(' ');
  const band=path('los',.6)+' '+[...a.samples].reverse().map(p=>`L${x(p.t)},${y(p.los-.6*p.r)}`).join(' ')+'Z';
  $('#profile').innerHTML=`<svg viewBox="0 0 620 190" role="img" aria-label="${esc(label('กราฟระดับพื้นที่และแนวสัญญาณ','Elevation and signal profile'))}">
    <path d="${band}" fill="#82c9f2" opacity=".45"/>
    <path d="${path('terrain')}L600,155L40,155Z" fill="#dcebd9" stroke="#477958"/>
    <path d="${path('top')}" fill="none" stroke="#a47835" stroke-width="2"/>
    <path d="${path('los')}" fill="none" stroke="#5c4295" stroke-width="2"/>
    <text x="40" y="178" font-size="12">${label('ตัวรับ','Receiver')}</text>
    <text x="480" y="178" font-size="12">${a.d.toFixed(0)} m</text></svg>`;
  $('#analysis-note').textContent=a.radioState==='ready'
    ?label('ค่าประเมินจาก GEM‑15 และค่าตั้งต้นอุปกรณ์ ยืนยันด้วยการรับส่งจริง','Estimate from GEM‑15 and configured radio assumptions. Verify with a field test.')
    :label('ต้องใส่ความไวรับที่ตรงกับโหมดและ rate ก่อนให้คะแนน','Enter sensitivity evidence for this mode and rate before scoring.');
}
function renderTests(){
  const plan=analyzedPlan(),label=(th,en)=>language==='en'?en:th;
  const number=value=>Number.isFinite(value)?value.toFixed(1):'—';
  $('#test-count').textContent=String(state.tests.length).padStart(2,'0');
  $('#test-results').innerHTML=state.tests.length?[...state.tests].reverse().map(test=>{
    const n=plan.nodes.find(item=>item.id===test.nodeId);
    const current=Boolean(n&&matchingSetup(test,plan,n));
    const prediction=test.prediction;
    return `<article class="test-record">
      <small>${test.real?label('ผลจริงที่กรอกเอง','Manual field measurement'):label('ผลซ้อม','Practice result')} · ${esc(new Date(test.time).toLocaleString())}</small>
      <h3>${esc(test.nodeName)}</h3>
      <p class="test-pdr">${(100*test.received/test.sent).toFixed(1)}% · ${test.received}/${test.sent}</p>
      <p>RSSI ${number(test.rssi)} dBm · SNR ${number(test.snr)} dB</p>
      <p>${label('กำลังรับพื้นที่โล่ง','Free-space receive power')}: ${number(prediction?.freeSpaceRxDbm??test.predictedRx)} dBm</p>
      <p>${label('กำลังรับหลัง diffraction','Receive power after diffraction')}: ${number(prediction?.modeledRxDbm)} dBm</p>
      <p>${label('กำลังรับเผื่อ','Receive reserve')}: ${number(prediction?.reserveDb)} dB</p>
      <p>${current?label('ตรงกับแผนและข้อมูลพื้นที่ปัจจุบัน','Matches the current plan and terrain'):
        label('เก็บเป็นประวัติ · ตรวจตำแหน่ง ค่าตั้งต้น และรุ่นข้อมูลก่อนอ้างอิง','Historical record · review settings and data version before reuse')}</p>
      <small>${esc(test.snapshot?.context?.modelVersion??label('ข้อมูลรุ่นเดิม','Legacy record'))}</small>
      <p>${esc(test.notes||'')}</p></article>`;
  }).join(''):`<div class="empty-state">${label('ยังไม่มีผลทดสอบ','No test records yet.')}</div>`;
}
const MAP_STYLES={
  clean:'https://tiles.openfreemap.org/styles/dark',
  original:'https://tiles.openfreemap.org/styles/liberty',
};
if(woodlandDemo){
 const palette=$('#map-palette');
 const option=new Option('ภูมิประเทศแปลงเดโม','field');
 palette.prepend(option);palette.value='field';
}
const OBSTACLE_3D='field-obstacles-3d';
const BUILDING_3D='basemap-buildings-3d';
const requestedView=new URLSearchParams(location.search).get('view');
const initialView=requestedView==='3d'||requestedView==='2d'?requestedView:savedView;
let view3D=initialView==='3d'||(initialView!=='2d'&&(terrainPilot||!pilot&&(!savedPlan||distance(state.origin,forestPlot().origin)<500)));
let nativeBuildingLayers=[];
let applyPlannerLabels=()=>{};
const lngLat=p=>[p.lon,p.lat];
function localizeMap(map){
  const fields=map.getStyle().layers.flatMap(layer=>{
    const field=layer.layout?.['text-field'];
    return layer.type==='symbol'&&Array.isArray(field)&&field[0]==='case'&&field[1]?.[1]==='name:nonlatin'?[{id:layer.id,field}]:[];
  });
  const english=['coalesce',['get','name_en'],['get','name:latin'],['case',['has','name:nonlatin'],'',['get','name']]];
  return ()=>{
    for(const {id,field} of fields)map.setLayoutProperty(id,'text-field',language==='en'?english:field);
  };
}
function syncViewLayers(){
  if(!viewer||!mapReady)return;
  const setVisible=(id,visible)=>{
    if(viewer.getLayer(id))viewer.setLayoutProperty(id,'visibility',visible?'visible':'none');
  };
  setVisible('field-obstacles',!view3D);
  setVisible(OBSTACLE_3D,view3D);
  setVisible('orchard-crowns',view3D);setVisible('orchard-trunks',view3D);
  setVisible(BUILDING_3D,view3D);
  nativeBuildingLayers.forEach(id=>setVisible(id,view3D));
}
function setupBuildingLayer(){
  const style=viewer.getStyle();
  nativeBuildingLayers=style.layers.filter(layer=>layer.type==='fill-extrusion'&&layer['source-layer']==='building').map(layer=>layer.id);
  if(nativeBuildingLayers.length)return;
  const building=style.layers.find(layer=>layer['source-layer']==='building'&&style.sources[layer.source]?.type==='vector');
  if(!building)return;
  const labels=style.layers.find(layer=>layer.type==='symbol')?.id;
  viewer.addLayer({
    id:BUILDING_3D,type:'fill-extrusion',source:building.source,'source-layer':'building',minzoom:15,
    filter:['>', ['to-number',['get','render_height'],0],0],
    paint:{
      'fill-extrusion-height':['to-number',['get','render_height'],0],
      'fill-extrusion-base':['to-number',['get','render_min_height'],0],
      'fill-extrusion-color':$('#map-palette').value==='clean'?'#636680':'#afb3c9',
      'fill-extrusion-opacity':.72,
    },
  },labels);
}
function setMapView(is3D,animate=true,persist=false){
  view3D=is3D;
  if(persist)saveDemo();
  if(persist&&!pilot){try{localStorage.setItem(viewKey,is3D?'3d':'2d');}catch{}}
  $('#view-2d').setAttribute('aria-pressed',String(!is3D));
  $('#view-3d').setAttribute('aria-pressed',String(is3D));
  $('#map-3d-note').hidden=!is3D;
  syncViewLayers();
  forest3D?.setView(is3D);
  signalView?.setView(is3D);
  if(!viewer)return;
  if(is3D){
    viewer.dragRotate.enable();
    viewer.touchPitch.enable();
    viewer.touchZoomRotate.enableRotation();
  }else{
    viewer.dragRotate.disable();
    viewer.touchPitch.disable();
    viewer.touchZoomRotate.disableRotation();
  }
  if(is3D&&woodlandDemo&&mapReady&&forest3D?.showField())return;
  viewer.easeTo({pitch:is3D?52:0,bearing:is3D?-20:0,duration:animate?550:0});
}
function localMapStyle(){
  return {
    version:8,sources:{},layers:[{id:'empty',type:'background',paint:{'background-color':$('#map-palette').value==='clean'?'#171b2d':'#d8e7d6'}}],
  };
}
function mapStyle(){
 if(!$('#base-map').checked)return localMapStyle();
 return $('#map-palette').value==='field'?fieldTopoStyle():MAP_STYLES[$('#map-palette').value];
}
function baseCredit(){
 const credit=$('.map-attribution');
 const local=$('#map-palette').value==='field';
 credit.hidden=!$('#base-map').checked;
 credit.firstElementChild.hidden=local;
 let topo=credit.querySelector('.topo-credit');
 if(local&&!topo){
  topo=document.createElement('span');topo.className='topo-credit';
  topo.textContent='เส้นชั้นความสูงทุก 10 ม. · GEM-15 / Google';
  credit.append(topo);
 }
 if(topo)topo.hidden=!local;
}
function setCanopy(value){
 highlightCrowns=value;saveDemo();
 forest3D?.refreshCanopy();signalView?.refreshCanopy();
}
function showMapError(){
  $('#map-loading').hidden=true;
  $('#map-failure').hidden=false;
}
function loadMapRenderer(){
  if(window.maplibregl)return Promise.resolve(window.maplibregl);
  scriptPromise??=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='./vendor/maplibre/dist/maplibre-gl.js';
    script.onload=()=>resolve(window.maplibregl);
    script.onerror=()=>{
      script.remove();
      scriptPromise=null;
      reject(new Error('Map renderer could not load'));
    };
    document.head.append(script);
  });
  return scriptPromise;
}
async function startMap(){
  if(viewer){viewer.resize();return;}
  $('#map-loading').hidden=false;$('#map-failure').hidden=true;
  try{
    await loadMapRenderer();
    if($('#planner').hidden||viewer)return;
    const map=new window.maplibregl.Map({container:'map',style:mapStyle(),center:lngLat(state.gateway),zoom:15,
      maxZoom:20,renderWorldCopies:false,attributionControl:{compact:true}});
    viewer=map;
    let localFallback=false;
    function openFieldLayers(){
      if(viewer!==map||mapReady||localFallback)return;
      localFallback=true;
      map.setStyle(localMapStyle(),{diff:false});
    }
    const timeout=setTimeout(openFieldLayers,5000);
    map.on('error',event=>{
      if(!mapReady&&!event.sourceId)openFieldLayers();
    });
    map.on('style.load',()=>{
      clearTimeout(timeout);
      if(viewer!==map)return;
      mapReady=true;
      baseCredit();
      $('#map-loading').hidden=true;$('#map-failure').hidden=true;
      $('#tile-status').textContent=localFallback?t('กำลังแสดงแผนของคุณบนพื้นแผนที่สำรอง'):'';
      localFallback=false;
      applyPlannerLabels=localizeMap(map);
      applyPlannerLabels();
      setupBuildingLayer();renderMap();syncViewLayers();floodMap?.restore();obstacleMap?.restore();forest3D?.restore();
    });
    map.once('load',()=>{if(focusMapOnOpen)fitFocused();else if(!forest3D?.hasFramed())fit();floodMap?.refresh();});
    const resizeObserver=new ResizeObserver(()=>{if(!$('#planner').hidden)map.resize();});
    resizeObserver.observe($('#map'));
    map.once('remove',()=>resizeObserver.disconnect());
    map.on('click',event=>clickMap(event.lngLat,event.originalEvent?.target,event.point));
    map.on('dragstart',closePinMenu);
    map.on('idle',renderSpotScore);
    map.getContainer().querySelector('.maplibregl-ctrl-attrib')?.setAttribute('aria-label','Map attribution');
    map.doubleClickZoom.disable();
    map.addControl(new window.maplibregl.ScaleControl({maxWidth:85,unit:'metric'}),'bottom-left');
    setMapView(view3D,false);
  }catch{scriptPromise=null;showMapError();toast('เปิดแผนที่ไม่ได้ แต่ยังแก้พิกัดและเก็บไฟล์แผนได้');}
}
function changeMapStyle(){
  signalView?.setBasemap();
  if(!viewer)return;
  mapReady=false;
  viewer.setStyle(mapStyle(),{diff:false});
}
function feature(type,coordinates,properties={}){
  return {type:'Feature',geometry:{type,coordinates},properties};
}
function geometry(){
  const preview=visualAdvice?.getPreview(),base=analyzedPlan();
  const features=[...orchardFeatures(state.trees),...placementFeatures(state)];
  if(state.boundary.length>=3){
    features.push(feature('Polygon',[[...state.boundary,state.boundary[0]].map(lngLat)],{kind:'boundary'}));
  }
  for(const o of state.obstacles){
    const w=o.width/2;
    const corners=[ll(-w,-w,o),ll(w,-w,o),ll(w,w,o),ll(-w,w,o)];
    features.push(feature('Polygon',[[...corners,corners[0]].map(lngLat)],{kind:'obstacle',id:o.id,height:o.height}));
  }
  for(const [index,n] of state.nodes.entries()){
    const result=preview?.after[index]?.node.id===n.id?preview.after[index]:linkOutcome(base,n);
    features.push(feature('LineString',[lngLat(preview?.trial.gateway??state.gateway),lngLat(n)],{kind:'link',status:result.status,focused:n.id===linkId}));
    if(mapPreview&&n.id===linkId){
      features.push(feature('LineString',[lngLat(mapPreview),lngLat(n)],{kind:'preview-link'}));
      features.push(feature('Point',lngLat(mapPreview),{kind:'preview-gateway'}));
    }
  }
  for(const p of draw)features.push(feature('Point',lngLat(p),{kind:'draft'}));
  return {type:'FeatureCollection',features};
}
function refreshGeometry(){
  if(!viewer||!mapReady)return;
  const data=geometry(),source=viewer.getSource('field-plan');
  if(source){source.setData(data);return;}
  const dark=$('#map-palette').value==='clean';
  viewer.addSource('field-plan',{type:'geojson',data});
  viewer.addLayer({id:'field-area',type:'fill',source:'field-plan',filter:['==',['get','kind'],'boundary'],paint:{'fill-color':dark?'#58e5b1':'#d5efc6','fill-opacity':dark ? .10 : .32}});
  viewer.addLayer({id:'field-outline',type:'line',source:'field-plan',filter:['==',['get','kind'],'boundary'],paint:{'line-color':dark?'#6de8c1':'#537667','line-width':2,'line-opacity':.9,'line-dasharray':[2.5,2]}});
  viewer.addLayer({id:'field-obstacles',type:'fill',source:'field-plan',filter:['==',['get','kind'],'obstacle'],paint:{'fill-color':'#ffab74','fill-opacity':.65,'fill-outline-color':'#352128'}});
  viewer.addLayer({
    id:OBSTACLE_3D,type:'fill-extrusion',source:'field-plan',filter:['==',['get','kind'],'obstacle'],
    layout:{visibility:'none'},
    paint:{'fill-extrusion-color':'#ffad81','fill-extrusion-height':['get','height'],'fill-extrusion-base':0,'fill-extrusion-opacity':.86},
  });
  viewer.addLayer({id:'orchard-footprints',type:'fill',source:'field-plan',filter:['==',['get','kind'],'tree-footprint'],paint:{'fill-color':'#4c9b6a','fill-opacity':.34,'fill-outline-color':'#306944'}});
  viewer.addLayer({id:'placement-no-go',type:'fill',source:'field-plan',filter:['==',['get','kind'],'no-go-area'],paint:{'fill-color':'#df6670','fill-opacity':.35,'fill-outline-color':'#a22e40'}});
  viewer.addLayer({id:'placement-no-go-outline',type:'line',source:'field-plan',filter:['==',['get','kind'],'no-go-area'],paint:{'line-color':'#a22e40','line-width':2,'line-dasharray':[2,1]}});
  viewer.addLayer({id:'placement-sites',type:'circle',source:'field-plan',filter:['==',['get','kind'],'receiver-site'],paint:{'circle-radius':9,'circle-color':'#267aa5','circle-stroke-color':'#fff','circle-stroke-width':3}});
  viewer.addLayer({id:'placement-target-zones',type:'fill',source:'field-plan',filter:['==',['get','kind'],'node-target-zone'],paint:{'fill-color':'#3b91bf','fill-opacity':.13,'fill-outline-color':'#25769f'}});
  viewer.addLayer({id:'placement-target-lines',type:'line',source:'field-plan',filter:['==',['get','kind'],'node-target-line'],paint:{'line-color':'#25769f','line-width':2,'line-dasharray':[1,1]}});
  viewer.addLayer({id:'placement-target-points',type:'circle',source:'field-plan',filter:['==',['get','kind'],'node-target'],paint:{'circle-radius':6,'circle-color':'#25769f','circle-stroke-color':'#fff','circle-stroke-width':2}});
  viewer.addLayer({id:'orchard-trunks',type:'fill-extrusion',source:'field-plan',filter:['==',['get','kind'],'tree-trunk'],layout:{visibility:view3D?'visible':'none'},paint:{'fill-extrusion-color':'#927050','fill-extrusion-height':['get','height'],'fill-extrusion-base':['get','base'],'fill-extrusion-opacity':.95}});
  viewer.addLayer({id:'orchard-crowns',type:'fill-extrusion',source:'field-plan',filter:['==',['get','kind'],'tree-crown'],layout:{visibility:view3D?'visible':'none'},paint:{'fill-extrusion-color':['case',['==',['get','source'],'surveyed'],'#367749','#6a9c67'],'fill-extrusion-height':['get','height'],'fill-extrusion-base':['get','base'],'fill-extrusion-opacity':.85}});
  viewer.addLayer({id:'field-links',type:'line',source:'field-plan',filter:['==',['get','kind'],'link'],paint:{'line-color':['match',['get','status'],'trial',dark?'#78f3c2':'#6550a7','outside',dark?'#a5aac3':'#55647f','range',dark?'#a5aac3':'#55647f',dark?'#ff9a87':'#a64542'],'line-width':['case',['get','focused'],4,2.5],'line-dasharray':[2,2]}});
  viewer.addLayer({id:'field-preview-line',type:'line',source:'field-plan',filter:['==',['get','kind'],'preview-link'],paint:{'line-color':dark?'#dfabff':'#953bbb','line-width':4,'line-dasharray':[1,1.5]}});
  viewer.addLayer({id:'field-preview-receiver',type:'circle',source:'field-plan',filter:['==',['get','kind'],'preview-gateway'],paint:{'circle-radius':11,'circle-color':'#bc77f4','circle-stroke-width':3,'circle-stroke-color':'#fff'}});
  viewer.addLayer({id:'field-drawing',type:'circle',source:'field-plan',filter:['==',['get','kind'],'draft'],paint:{'circle-radius':5,'circle-color':'#ffdf90','circle-stroke-width':1,'circle-stroke-color':'#232538'}});
}
function renderMap(){
  if(!viewer)return;
  refreshGeometry();
  markers.splice(0).forEach(marker=>marker.remove());
  for(const [index,n] of [state.gateway,...state.nodes].entries()){
    const button=document.createElement('button');
    button.type='button';button.className='hud-pin '+(index?'hud-pin-node':'hud-pin-receiver');
    button.classList.toggle('selected',n.id===selected);
    button.textContent=index?String(index):'⌂';button.dataset.planId=n.id;
    button.title=t(n.name);button.setAttribute('aria-label',t(n.name));
    if(index)button.setAttribute('aria-pressed',String(n.id===selected));
    const marker=new window.maplibregl.Marker({element:button,anchor:'center',draggable:canDragPin(n.id),opacityWhenCovered:'.94'}).setLngLat(lngLat(n)).addTo(viewer);
    markers.push(marker);
    let draggedAt=0;
    button.addEventListener('click',event=>{
      event.stopPropagation();
      if(Date.now()-draggedAt<350)return;
      if(floodMap?.isInspecting()){floodMap.inspect(n);return;}
      if(index&&tool==='node')setTool('inspect');
      if(tool!=='inspect'){clickMap(n);return;}
      select(n.id);
      if(!index&&(!woodlandDemo||editingDemo))showPinMenu(item(),true);
    });
    if(index)button.addEventListener('keydown',event=>{
      if(event.key!=='Delete'||event.repeat||tool!=='inspect'||floodMap?.isInspecting())return;
      event.preventDefault();select(n.id);deleteSelectedPin();
    });
    marker.on('dragstart',()=>closePinMenu());
    marker.on('dragend',()=>{
      draggedAt=Date.now();
      const {lat,lng:lon}=marker.getLngLat(),p={lat,lon};
      if(!canDragPin(n.id)||floodMap?.isInspecting()||!movePinTo(n.id,p)){
        marker.setLngLat(lngLat(n));
      }
    });
  }
}
function fit(){
  if(!viewer)return;
  const points=[...state.boundary,state.gateway,...state.nodes,...(state.receiverSites??[]),...(state.nodes??[]).map(n=>n.target).filter(Boolean)];
  const bounds=new window.maplibregl.LngLatBounds();
  points.forEach(p=>bounds.extend(lngLat(p)));
  viewer.fitBounds(bounds,{padding:55,maxZoom:17,pitch:viewer.getPitch(),bearing:viewer.getBearing(),duration:0});
}
function syncMapPreview(){
  $('#map-preview-status').hidden=!mapPreview;
}
function fitFocused(){
  if(!viewer)return;
  focusMapOnOpen=false;
  const n=state.nodes.find(node=>node.id===linkId);
  if(!n)return fit();
  const bounds=new window.maplibregl.LngLatBounds();
  [state.gateway,n,...(mapPreview?[mapPreview]:[])].forEach(p=>bounds.extend(lngLat(p)));
  viewer.fitBounds(bounds,{padding:58,maxZoom:18,pitch:viewer.getPitch(),bearing:viewer.getBearing(),duration:0});
}
function showAdviceOnMap(id,preview=null){
  setLinkFocus(id);selected=id;mapPreview=preview;focusMapOnOpen=true;
  syncMapPreview();renderUI();
  location.hash='planner';
}
$('#map-preview-close').onclick=()=>{mapPreview=null;syncMapPreview();refreshGeometry();};
function clickMap(coords,target,point){
  if(target?.closest?.('.hud-pin'))return;
  const p={lat:coords.lat,lon:coords.lng??coords.lon};
  if(tool==='move'){movePinTo(movingPinId,p);return;}
  if(floodMap?.isInspecting()){floodMap.inspect(p);return;}
  if(obstacleMap?.inspect(p))return;

  if(tool==='inspect'&&mapReady&&coords.lng!==undefined){
    const obstacle=viewer.queryRenderedFeatures(point??viewer.project([p.lon,p.lat]),{layers:[view3D?OBSTACLE_3D:'field-obstacles',view3D?'orchard-crowns':'orchard-footprints',...(view3D?['orchard-trunks']:[]),'placement-sites','placement-target-points']})[0];
    if(obstacle){select(obstacle.properties.id);showPinMenu(item(),true);return;}
  }
  if(tool==='inspect'&&forest3D?.inspect(p))return;
  $('#coordinate-readout').textContent=`${p.lat.toFixed(6)}°, ${p.lon.toFixed(6)}°`;
  if(tool==='inspect'||tool==='field'){showPinMenu(p,false);return;}
  if(tool==='target'){
    const targetNode=state.nodes.find(item=>item.id===targetPickNodeId);
    if(!targetNode||!inside(p,state.boundary))return toast(t('เลือกจุดวัดภายในขอบสวน'));
    checkpoint();targetNode.target=p;selected=targetNode.id;setTool('inspect');update();document.body.classList.add('inspector-open');
    return toast(t('บันทึกจุดเป้าหมายแล้ว ตรวจระยะสายได้ในรายละเอียดจุดวัด'));
  }
  if(tool==='boundary'||tool==='no-go'){
    if(draw.length>=100)return toast('วาดขอบสวนได้สูงสุด 100 มุม');
    draw.push(p);refreshGeometry();$('#tool-help').textContent=`${draw.length} มุมแล้ว วาดอย่างน้อย 3 มุมแล้วกดบันทึกพื้นที่ กดย้อนกลับเพื่อยกเลิก`;return;
  }
  placePin(p,tool);
}
function movePinTo(id,point){
 const previous=item(id);
 if(!previous)return false;
 let next;
 try{next=relocatePin(state,id,point);}catch(error){toast(error.message);return false;}
 if(next===state){if(tool==='move')setTool('inspect');return false;}
 checkpoint('move',previous);
 state=next;selected=id;update();
 toast(L(`ย้าย ${t(previous.name)} แล้ว`,`Moved ${t(previous.name)}.`));
 return true;
}
function placePin(p,kind){
if(kind==='tree'){
  if(!inside(p,state.boundary))return toast(t('วางต้นไม้ภายในขอบสวนก่อน'));
  if((state.trees?.length??0)>=300)return toast(t('ต้นไม้ครบจำนวนที่รองรับแล้ว'));
  checkpoint();
  const tree=newTree(p,'tree-'+crypto.randomUUID());tree.name='Tree '+String((state.trees?.length??0)+1).padStart(2,'0');
  state.trees=[...(state.trees??[]),tree];selected=tree.id;update();setTool('inspect');
  document.body.classList.add('inspector-open');return;
}
  if(!inside(p,state.boundary))return toast('วางอุปกรณ์ในขอบสวนก่อน หากเป็นสวนใหม่ให้วาดขอบสวนใหม่');
  if(kind==='gateway'&&insideNoGo(p,state.noGoAreas))return toast(t('ตำแหน่งนี้อยู่ในเขตห้ามติดตั้ง'));
  if((kind==='node'&&state.nodes.length>=30)||(kind==='obstacle'&&state.obstacles.length>=40)||(kind==='site'&&state.receiverSites.length>=50))
    return toast('แผนนี้มีจุดครบจำนวนที่รองรับแล้ว เก็บไฟล์ก่อนเริ่มแผนใหม่');
  checkpoint();
  if(kind==='gateway'){
    Object.assign(state.gateway,p);delete state.gateway.siteId;selected=state.gateway.id;
  }else if(kind==='node'){
    const id='node-'+(crypto.randomUUID?.()??Date.now()+'-'+Math.random().toString(36).slice(2,9));
    const n={id,name:nextSensorName(state.nodes),...p,height:2,target:null,targetZoneRadiusM:20,maxCableLengthM:10};
    state.nodes.push(n);selected=linkId=n.id;
  }else if(kind==='obstacle'){
    const o={id:'obstacle-'+Date.now(),name:'สิ่งกีดขวาง',...p,height:5,width:30,category:'building'};
    state.obstacles.push(o);selected=o.id;
  }else if(kind==='site'){
    const site={id:'site-'+crypto.randomUUID(),name:'Receiver site '+String(state.receiverSites.length+1).padStart(2,'0'),...p,height:state.gateway.height,power:'unknown',backhaul:'unknown',access:'unknown',mastLimitM:6};
    state.receiverSites.push(site);selected=site.id;
  }
  setTool('inspect');update();
  toast(kind==='node'?L('เพิ่มจุดวัดแล้ว ย้ายหรือลบได้จากแถบเหนือแผนที่','Sensor added. Use Move or Delete above the map.'):'ปักหมุดแล้ว กดหมุดเพื่อแก้ไข หรือลากเพื่อย้าย');
}
const pageTitles={
 home:['ภาพรวม','Overview'],planner:['แผนที่สวน','Field map'],data:['ข้อมูลเซนเซอร์','Sensor readings'],
 advisor:['เช็กสัญญาณ','Check signal'],guide:['วิธีใช้','Guide'],validation:['ผลทดสอบ','Field tests'],
 recommendations:['เปรียบเทียบตำแหน่ง','Placement comparison'],
};

function setPageTitle(){
 const names=pageTitles[currentPage]??pageTitles.home;
 document.title=`${names[language==='en'?1:0]} · FiledLink`;
}

function focusPage(page){
 const heading=document.querySelector(`#${page} h1`)??document.getElementById(page);
 heading.tabIndex=-1;
 heading.focus({preventScroll:true});
}

function initializeTestTime(reset=false){
 const time=$('#test-time');
 if(!reset&&time.value)return;
 const now=new Date();
 time.value=new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,16);
}

function route(event){
 closePinMenu();
 const hash=location.hash.slice(1)||'home';
 const page=Object.hasOwn(pageTitles,hash)?hash:hash.startsWith('guide-')?'guide':'home';
 const changed=page!==currentPage;
 if(currentPage==='planner'&&changed&&tool==='move')setTool('inspect');
 if(page==='advisor'&&currentPage==='planner'&&!chosenLink){
   const id=forest3D?.getFocusedNode()||node()?.id;
   if(id)rememberLink(id);
 }
 if(page==='planner'&&currentPage==='advisor'&&state.nodes.some(n=>n.id===chosenLink)){
   selected=chosenLink;renderUI();
 }
 currentPage=page;
 if(woodlandDemo){
   const banner=$('#pilot-banner');
   if(page==='planner')$('.planner-stage').after(banner);
   else $('.header').after(banner);
 }
 document.body.classList.toggle('map-workspace',page==='planner');
 $$('.page').forEach(element=>element.hidden=element.id!==page);
 $$('.header a[href]').forEach(link=>{
  const active=link.hash==='#'+page;
  if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
  if(link.closest('nav'))link.classList.toggle('active',active);
 });
 setPageTitle();
 if(!hash.startsWith('guide-'))window.scrollTo(0,0);
 if(page==='planner'){
  startMap();renderMap();
  if(focusMapOnOpen&&mapReady)requestAnimationFrame(fitFocused);
 }
 if(page==='advisor')renderAdvisor();
 if(page==='validation'){renderTests();initializeTestTime();}
 if(hash.startsWith('guide-')){
  requestAnimationFrame(()=>document.getElementById(hash)?.scrollIntoView());
 }else if(event&&changed)requestAnimationFrame(()=>focusPage(page));
}

$('.skip').addEventListener('click',event=>{
 event.preventDefault();
 focusPage(currentPage??'home');
 document.getElementById(currentPage??'home').scrollIntoView({block:'start'});
});
document.addEventListener('filedlink-languagechange',setPageTitle);
function download(name,data,type){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$$('[data-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.tool));
$('#link-select').onchange=e=>{setLinkFocus(e.target.value);renderProfile();};
$('#item-form').onsubmit=event=>{
 event.preventDefault();
 const pin=item(),preview=visualAdvice?.getPreview(),height=heightInput.valueAsNumber;
 const heightChanged=(pin===state.gateway||state.nodes.includes(pin))&&pin.height!==height;
 const name=$('#item-name').value.trim();
 if(!name)return toast('กรุณาตั้งชื่อจุดนี้');
 // The form displays rounded coordinates. A height-only edit must keep the surveyed location.
 const coordinate=(input,value)=>input.value===value.toFixed(6)?value:input.valueAsNumber;
 const lat=coordinate($('#item-lat'),pin.lat),lon=coordinate($('#item-lon'),pin.lon);
 if(pin===state.gateway&&insideNoGo({lat,lon},state.noGoAreas))return toast(t('ตำแหน่งนี้อยู่ในเขตห้ามติดตั้ง'));
 checkpoint();Object.assign(pin,{lat,lon,height,name});
 if(state.obstacles.includes(pin))Object.assign(pin,{width:Number($('#item-width').value),category:$('#item-category').value});
 if(state.trees.includes(pin))Object.assign(pin,orchardPanel.readFields());
 if(state.nodes.includes(pin)||state.receiverSites.includes(pin))Object.assign(pin,placementPanel.readFields(pin));
 if(state.receiverSites.includes(pin)&&state.gateway.siteId===pin.id)Object.assign(state.gateway,{lat,lon,height});
 try{validate(state);}catch(err){state=JSON.parse(undo.pop().plan);return toast(err.message);}
 if(!inside(pin,state.boundary))toast('จุดนี้อยู่นอกสวน กรุณาปรับขอบสวนหรือย้ายจุด');
 update();
 if(heightChanged&&preview)visualAdvice.keepOtherTrial(preview,pin.id);
};
function deleteSelectedPin(){
  const target=item();
  if(!target||target===state.gateway)return;
  const next=removePin(state,target.id);
  if(next===state)return;
  const sensor=state.nodes.includes(target);
  checkpoint(sensor?'delete-sensor':'delete',target);
  state=next;
  selected=state.gateway.id;
  update();
  toast('ลบหมุดแล้ว · กด Undo เพื่อคืนหมุด');
  if(sensor)$('#sensor-undo').focus({preventScroll:true});
}
$('#delete-item').onclick=deleteSelectedPin;
function undoEdit(){
  if(['boundary','no-go'].includes(tool)&&draw.length){draw=[];renderMap();return toast('ยกเลิกการวาดแล้ว');}
  const entry=undo.pop();
  if(!entry)return;
  state=JSON.parse(entry.plan);selected=entry.selected;chosenLink=linkId=entry.focus;
  if(!pilot){try{if(chosenLink)localStorage.setItem(focusKey,chosenLink);else localStorage.removeItem(focusKey);}catch{}}
  setTool('inspect');update();
  if(entry.action==='delete-sensor')toast(L(`คืน ${t(entry.name)} ที่ตำแหน่งเดิมแล้ว`,`Restored ${t(entry.name)} to its original position.`));
  else toast(L('ย้อนการแก้ไขล่าสุดแล้ว','Last edit undone.'));
}
$('#undo').onclick=undoEdit;
$('#finish-boundary').onclick=function(){
  try{validateBoundary(draw);}catch(error){toast(error.message);return;}
  const isNoGo=tool==='no-go';
  checkpoint();
  if(isNoGo){
    const area={id:'no-go-'+crypto.randomUUID(),name:'No-go area '+String(state.noGoAreas.length+1).padStart(2,'0'),polygon:structuredClone(draw)};
    state.noGoAreas.push(area);
  }else state.boundary=structuredClone(draw);
  setTool('inspect');
  update();
  toast(isNoGo?'บันทึกเขตห้ามติดตั้งแล้ว':'บันทึกขอบสวนแล้ว ตรวจให้อุปกรณ์ทั้งหมดอยู่ในสวน');
};
$('#terrain-mode').onchange=e=>{checkpoint();state.mode=e.target.value;update();};$('#base-map').onchange=changeMapStyle;
$('#fly').onclick=()=>{
  const lat=Number($('#fly-lat').value),lon=Number($('#fly-lon').value);
  if(!Number.isFinite(lat)||Math.abs(lat)>85||!Number.isFinite(lon)||Math.abs(lon)>180)return toast('กรุณากรอกพิกัดให้ถูกต้อง');
  if(!viewer)return toast('รอแผนที่โหลดสักครู่ แล้วลองอีกครั้ง');
  viewer.flyTo({center:[lon,lat],zoom:15,duration:900});
};
$('#home-view').onclick=()=>{if(!forest3D?.showField())fit();};
$('#view-2d').onclick=()=>setMapView(false,true,true);
$('#view-3d').onclick=()=>setMapView(true,true,true);
$('#retry-map').onclick=()=>{markers.splice(0).forEach(m=>m.remove());viewer?.remove();viewer=null;mapReady=false;startMap();};
function renderChoice(){
const c=currentChoice(analyzedPlan()),box=$('#chosen-plan');
box.innerHTML=c?`<span class="section-label">แผนที่เลือกไว้</span><h3>ตัวเลือก ${c.rank}</h3><p>${state.gateway.lat.toFixed(6)}, ${state.gateway.lon.toFixed(6)} · ${state.gateway.height} m</p><p>ผลทดสอบถัดไปจะอ้างอิงแผนนี้ พร้อมตำแหน่งอุปกรณ์และค่าตั้งต้น</p><a href="#planner">ดูตำแหน่งบนแผนที่ →</a>`:`<p>${state.choice?'แผนเปลี่ยนจากจุดที่เคยเลือก กรุณาเปรียบเทียบใหม่ก่อนอ้างอิงคำแนะนำ':'ยังไม่ได้เลือกจุดแนะนำ สามารถบันทึกผลทดสอบจากตำแหน่งปัจจุบันได้'}</p>`;
}
function candidateSiteAdvice(candidate){
 if(candidate.siteReadiness==='ready')return language==='en'?'Power, internet and access are recorded':'ไฟ อินเทอร์เน็ต และทางเข้าถูกบันทึกแล้ว';
 if(candidate.siteReadiness==='review')return language==='en'?'Check power, internet, access and mast height on site':'จุดนี้ยังต้องตรวจไฟ อินเทอร์เน็ต ทางเข้า และความสูงเสาหน้างาน';
 return language==='en'?'Grid-only map candidate. Survey site access and utilities before installing.':'จุดนี้มาจากตารางบนแผนที่ ต้องสำรวจไฟ อินเทอร์เน็ต และทางเข้าก่อนติดตั้ง';
}
$('#recommend').onclick=()=>{
const plan=analyzedPlan();
if(plan.terrain.status!=='ready'){
  $('#candidates').textContent=language==='en'?'Complete elevation data is needed before comparing locations. Open Check signal to review the data status.':'ต้องมีข้อมูลระดับพื้นที่ครบก่อนเปรียบเทียบตำแหน่ง เปิดหน้าเช็กสัญญาณเพื่อดูสถานะข้อมูล';
  return;
}
if(radioStatus(plan.radio)!=='ready'){
  $('#candidates').textContent=language==='en'?'Enter the receiver sensitivity for the selected radio mode in Device settings.':'ระบุความไวรับของโหมดที่เลือกในค่าตั้งอุปกรณ์ก่อน';
  return;
}
const best=compareSites(plan);
const targetBlocked=plan.nodes.some(sensor=>nodeTargetStatus(sensor,plan).status==='blocked');
const noCandidateReason=targetBlocked
  ?(language==='en'?'A sensor target is outside its allowed zone or cable limit. Fix that node in the field map first.':'มีจุดวัดที่เกินเขตเป้าหมายหรือความยาวสายที่กำหนด ให้แก้ Node นั้นบนแผนที่ก่อน')
  :plan.receiverSites.length
    ?(language==='en'?'No surveyed receiver site meets the recorded power, internet, access, mast-height and restricted-area checks. Add or edit a site in the map.':'จุดติดตั้งที่สำรวจไว้ยังไม่ผ่านเงื่อนไขไฟ อินเทอร์เน็ต ทางเข้าหรือความสูงเสา ลองเพิ่มหรือแก้จุดในแผนที่')
    :(language==='en'?'No candidate remains. Check the field boundary, receiver position, restricted areas and sensor distances.':'ยังไม่มีจุดที่เหมาะ ตรวจขอบสวน ตำแหน่งตัวรับ เขตห้ามติดตั้ง และระยะจุดวัด');
$('#candidates').innerHTML=best.length?`<div class="comparison-heading"><div><span class="section-label">${L('เปรียบเทียบจากแผนของคุณ','Compared with your field plan')}</span><h2>${L('สามจุดเริ่มต้นที่ควรไปสำรวจ','Three receiver sites to inspect')}</h2></div><span class="evidence-badge">${L('ค่าประเมิน • ยังไม่ใช่ผลวัดจริง','Estimated · not a field measurement')}</span></div><p class="helper">${state.receiverSites.length?L('เปรียบเทียบเฉพาะจุดที่คุณปักไว้ ตัดเขตห้ามติดตั้งและจุดที่ไม่มีไฟ/อินเทอร์เน็ต/ทางเข้าออก','Only your pinned sites are compared. Restricted areas and sites without power, internet or access are excluded.'):L('เรียงจุดบนตารางแผนที่ไม่เกิน 25 จุด โดยตัดเขตห้ามติดตั้งออก ใช้ความสูงเสาเดิม และยังต้องสำรวจไฟ อินเทอร์เน็ต และทางเข้าหน้างาน','Up to 25 grid points are ranked with restricted areas excluded. The current mast height is used; survey power, internet and access before installation.')}</p><div class="candidate-grid">`+best.map((c,i)=>`<article class="comparison-card"><div class="candidate-number">0${i+1}</div><h3>${esc(t(c.name||L(`ตัวเลือก ${i+1}`,`Option ${i+1}`)))}</h3><p class="coordinate-label">${c.lat.toFixed(6)}, ${c.lon.toFixed(6)}</p><div class="comparison-metric"><b>${c.clear}/${state.nodes.length}</b><span>${L('แนวที่ผ่านเกณฑ์ในแบบจำลอง','Links meeting the model screen')}</span></div><div class="comparison-metric"><b>${c.mean.toFixed(0)} m</b><span>${L('ระยะเฉลี่ยถึงจุดวัด','Average distance to sensors')}</span></div><p class="candidate-reason">${candidateSiteAdvice(c)}</p><details><summary>${L('ดูเหตุผลทีละจุดวัด','Review each sensor link')}</summary>${c.links.map(l=>`<div class="candidate-link"><strong>${esc(t(l.name))}</strong><span>${l.d.toFixed(0)} m · ${l.clear&&l.modeledMargin>=0&&l.canopyUsable?L('ผ่านเกณฑ์ในแบบจำลอง','meets the model screen'):L('ควรตรวจหน้างาน','needs a field check')}</span></div>`).join('')}</details><button class="button" data-candidate="${i}">${L('เลือกจุดนี้และดูบนแผนที่ ↗','Use this site and show it on the map ↗')}</button></article>`).join('')+'</div>':`<p class="paper">${esc(noCandidateReason)}</p>`;
$$('[data-candidate]').forEach(btn=>btn.onclick=()=>{const rank=+btn.dataset.candidate+1,c=best[rank-1];checkpoint();Object.assign(state.gateway,{lat:c.lat,lon:c.lon,height:c.height??state.gateway.height});if(c.siteId)state.gateway.siteId=c.siteId;else delete state.gateway.siteId;state.choice={rank,key:planKey(analyzedPlan()),selectedAt:new Date().toISOString()};selected=state.gateway.id;update();location.hash='planner';fit();toast(L('เลือกแผนแล้ว ตรวจข้อจำกัดที่เหลือและบันทึกผลทดสอบจริง','Site selected. Review remaining constraints and record a real field test'));});
};
$('#export').onclick=()=>download('field-atlas-plan.json',JSON.stringify(state,null,2),'application/json');$('#import').onclick=()=>$('#import-file').click();$('#import-file').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>2000000)throw Error('ไฟล์แผนต้องเล็กกว่า 2 MB');const data=validate(JSON.parse(await f.text()));data.mode='flat';restorePlacementScores(data);checkpoint();state=data;selected=state.gateway.id;update();fit();toast('เปิดไฟล์แผนแล้ว');}catch(err){toast('เปิดไฟล์ไม่ได้: '+err.message);}finally{e.target.value='';}};
const resetDialog=$('#map-reset-dialog');
$('#reset-plan').onclick=()=>{
  closePinMenu();
  $('#map-clear-nodes').disabled=!state.nodes.length;
  resetDialog.showModal();
};
$('#map-reset-close').onclick=()=>resetDialog.close();
$('#map-clear-nodes').onclick=()=>{
  if(!state.nodes.length)return;
  checkpoint();
  state.nodes=[];
  state.choice=null;
  selected=state.gateway.id;
  setTool('inspect');
  resetDialog.close();
  update();
  toast('ล้างเซนเซอร์แล้ว · กด Undo เพื่อคืนแผน');
};
$('#map-load-example').onclick=()=>{
  checkpoint();
  const tests=state.tests;
 state=normalizeExampleNames(pilot?structuredClone(pilot.original):forestPlot());
  state.mode='flat';
  state.tests=tests;
  selected=state.gateway.id;
  linkId=state.nodes[0].id;
  setTool('inspect');
  resetDialog.close();
  update();
  fit();
  toast('โหลดแผนตัวอย่างแล้ว · กด Undo เพื่อคืนแผน');
};
function renderMapReview(){
  const count=state.nodes.length;
  $('#map-review-count').textContent=language==='en'
    ? (count===1?'1 sensor placed':count?count+' sensors placed':'Add a sensor to check its signal path')
    : (count?'วางเซนเซอร์แล้ว '+count+' จุด':'เพิ่มเซนเซอร์เพื่อเช็กเส้นทางสัญญาณ');
  $('#map-review').textContent=t(count?'เช็กสัญญาณ →':'＋ เพิ่มเซนเซอร์');
}
function reviewSignal(){
  if(state.nodes.length){location.hash='advisor';return;}
  $('#map-wrap .map-dock [data-tool="node"]').click();
}
$('#map-review').onclick=reviewSignal;
$('.map-review-shortcut').onclick=reviewSignal;
window.addEventListener('plan-updated',renderMapReview);
document.addEventListener('filedlink-languagechange',renderMapReview);
renderMapReview();


let guidedTest='';
function activePilotLayout(){
 return pilotLayoutForPlan(pilot,state);
}
function selectPilotLayout(layout){
 const current=activePilotLayout();
 if(!current||current===layout)return;
 checkpoint();
 state.gateway=pilotReceiver(pilot,state,current,layout);
 state.choice=null;
 update();
}
function renderFieldTest(){
 const n=state.nodes.find(n=>n.id===$('#test-node').value);
 const context=$('#field-test-context'), preview=$('#test-result-preview'), en=language==='en';
 context.hidden=!n;
 if(n){
   const real=!pilot&&$('#test-real').checked;
   context.textContent=(real?(en?'Field measurement · ':'ผลทดสอบจริง · '):(en?'Practice result · ':'ผลซ้อม · '))+
     t(n.name)+' · '+formatLinkDistance(distance(state.gateway,n),en?'en':'th-TH')+
     (en?' from the receiver':' จากตัวรับหลัก');
 }
 const sent=$('#test-sent').valueAsNumber,received=$('#test-received').valueAsNumber;
 preview.hidden=!(Number.isInteger(sent)&&Number.isInteger(received)&&sent>0&&received>=0&&received<=sent);
 if(!preview.hidden)preview.textContent=(en?'Received ':'รับได้ ')+Number((100*received/sent).toFixed(1))+'%';
 $('#test-save').textContent=!pilot&&$('#test-real').checked
   ? (en?'Save field result':'บันทึกผลทดสอบจริง')
   : (en?'Save practice result':'บันทึกผลซ้อม');
 $('#test-save').disabled=!n;
}
function openFieldTest(id){
 if(!state.nodes.some(n=>n.id===id))return;
 guidedTest=id;
 $('#test-real').checked=false;
 initializeTestTime(true);
 for(const key of ['sent','received','rssi','snr','notes'])$('#test-'+key).value='';
 $('#test-error').textContent='';
 const layout=activePilotLayout();
 if(layout&&pilot?.kind==='1'){
   $('#test-sent').value='100';
   $('#test-received').value=layout==='revised'?'96':'72';
 }
 location.hash='validation';
}
function refreshFieldTestRoute(){
 if(location.hash!=='#validation'){guidedTest='';return;}
 if(guidedTest)$('#test-node').value=guidedTest;
 renderFieldTest();
}
$('#test-form').addEventListener('input',()=>{
 $('#test-error').textContent='';
 renderFieldTest();
});
document.addEventListener('filedlink-languagechange',renderFieldTest);
$('#test-form').onsubmit=e=>{
 e.preventDefault();
 const n=state.nodes.find(n=>n.id===$('#test-node').value);
 const sent=$('#test-sent').valueAsNumber,received=$('#test-received').valueAsNumber;
 if(!n||!Number.isInteger(sent)||sent<1||!Number.isInteger(received)||received<0||received>sent){
   $('#test-error').textContent=t('เลือกจุดวัดและตรวจจำนวนครั้งที่รับ ต้องไม่เกินจำนวนที่ส่ง');
   return;
 }
 if(state.tests.length>=1000){
   $('#test-error').textContent=t('บันทึกได้สูงสุด 1,000 ครั้ง ดาวน์โหลดผลก่อนเริ่มแผนใหม่');
   return;
 }
 const time=new Date($('#test-time').value);
 if(!Number.isFinite(time.getTime())){
   $('#test-error').textContent=language==='en'?'Enter a valid test date and time.':'กรอกวันและเวลาทดสอบให้ถูกต้อง';
   return;
 }
 const plan=analyzedPlan(),a=analyze(plan.gateway,n,plan),real=!pilot&&$('#test-real').checked;
 const value=id=>$(id).value===''?null:$(id).valueAsNumber;
 checkpoint();
 state.tests.push({
   nodeId:n.id,nodeName:n.name,time:time.toISOString(),sent,received,
   rssi:value('#test-rssi'),snr:value('#test-snr'),notes:$('#test-notes').value,real,
   predictedRx:a.invalid?null:a.rx,
   prediction:{freeSpaceRxDbm:a.invalid?null:a.rx,
     modeledRxDbm:a.terrainStatus==='ready'?a.modeledRx:null,
     reserveDb:a.terrainStatus==='ready'?a.modeledMargin:null},
   snapshot:testSnapshot(plan,n,currentChoice(plan)),
 });
 const returnToOverview=Boolean(guidedTest);
 $('#test-error').textContent='';
 update();
 $('#test-node').value=n.id;
 for(const key of ['sent','received','rssi','snr','notes'])$('#test-'+key).value='';
 initializeTestTime(true);
 renderFieldTest();
 toast(real?'บันทึกผลทดสอบในเครื่องนี้แล้ว':'บันทึกเป็นผลซ้อมแล้ว');
 if(returnToOverview)location.hash='advisor';
};
$('#tests-csv').onclick=function(){
  if(!state.tests.length)return toast('ยังไม่มีผลทดสอบให้ดาวน์โหลด');
  const quote=value=>{
    const text=typeof value==='string'&&/^(?:\s*[=+@-]|[\t\r\n])/.test(value)?"'"+value:String(value??'');
    return '"'+text.replace(/"/g,'""')+'"';
  };
  const header=['time_iso','node','source','sent','received','pdr_percent','rssi_dbm','snr_db',
    'free_space_rx_dbm','modeled_rx_dbm','reserve_db','model_version','terrain_id','radio_profile',
    'frequency_mhz','tx_dbm','modulation','rate_index','fec','sensitivity_dbm','sensitivity_source',
    'context_json','notes'];
  const rows=state.tests.map(test=>{
    const radio=test.snapshot?.radio;
    return [test.time,test.nodeName,test.real?'manual field measurement':'simulation',test.sent,test.received,
      (100*test.received/test.sent).toFixed(2),test.rssi,test.snr,
      test.prediction?.freeSpaceRxDbm??test.predictedRx,test.prediction?.modeledRxDbm,test.prediction?.reserveDb,
      test.snapshot?.context?.modelVersion,test.snapshot?.context?.terrain?.provenance?.id,radio?.profile??'custom',
      radio?.freq,radio?.tx,radio?.modulation,radio?.rate,radio?.fec,radio?.sensitivity,radio?.sensitivitySource,
      JSON.stringify(test.snapshot?.context??null),test.notes];
  });
  download('filedlink-field-tests.csv',[header,...rows].map(row=>row.map(quote).join(',')).join('\r\n'),'text/csv;charset=utf-8');
};
renderAdvisor=mountAdvisor({getState:analyzedPlan,applyHeight:height=>{checkpoint();state.gateway.height=height;update();toast('อัปเดตความสูงและคำนวณทุกจุดใหม่แล้ว');},openNode:id=>{select(id);location.hash='planner';document.body.classList.add('inspector-open');fit();}});
$('.tool-panel').append($('.workspace-heading .actions'));$('.inspector').append($('.technical'));window.addEventListener('hashchange',route);window.addEventListener('hashchange',refreshFieldTestRoute);window.addEventListener('resize',()=>viewer?.resize());renderUI();if(!storageOK)toast('เปิดแผนที่บันทึกไม่ได้ จึงแสดงตัวอย่าง กรุณาเก็บไฟล์สำรอง');route();refreshFieldTestRoute();



$('#go-pasted').onclick=()=>{const v=$('#coordinate-paste').value.trim().split(/[,\s]+/).map(Number);if(v.length!==2||!v.every(Number.isFinite)||Math.abs(v[0])>85||Math.abs(v[1])>180){$('#location-error').textContent='กรอกพิกัด 2 ค่า เช่น 14.07, 100.60';return;}$('#location-error').textContent='';$('#fly-lat').value=v[0];$('#fly-lon').value=v[1];$('#fly').click();};

const renderSpotScore=mountSpotScore({getMap:()=>viewer,getPoint:()=>pinPending,getObstacles:()=>state.obstacles});
function closePinMenu(){
 const menu=$('#pin-menu'),wasOpen=!menu.hidden;
 pinPending=null;menu.hidden=true;pendingMarker?.remove();pendingMarker=null;
 if(wasOpen)renderSensorActions();
}
function showPinMenu(p,existing){closePinMenu();pinPending={lat:p.lat,lon:p.lon};const menu=$('#pin-menu');$('#pin-advice').hidden=!existing||!state.nodes.some(n=>n.id===p.id);$('#pin-title').textContent=existing?p.name:tool==='field'?'ใช้ตรงนี้เป็นสวนไหม?':'อยากวางอะไรตรงนี้?';$('#pin-coords').textContent=p.lat.toFixed(6)+', '+p.lon.toFixed(6);$('#pin-add-actions').hidden=existing||tool==='field'||!inside(p,state.boundary);$('#pin-field-actions').hidden=existing||(tool!=='field'&&inside(p,state.boundary));$('#pin-edit-actions').hidden=!existing;$('#pin-outside').hidden=existing||tool==='field'||inside(p,state.boundary);$$('[data-pin-kind]').forEach(b=>b.disabled=!inside(p,state.boundary));if(!existing){
 const el=document.createElement('span');el.className='hud-pending-pin';el.textContent='+';
 pendingMarker=new window.maplibregl.Marker({element:el}).setLngLat(lngLat(p)).addTo(viewer);
 }$('#pin-delete').hidden=!existing||p.id===state.gateway.id;menu.hidden=false;renderSensorActions();renderSpotScore();}
$('#pin-close').onclick=closePinMenu;
$$('[data-pin-kind]').forEach(b=>b.onclick=()=>{if(!pinPending)return;const p={...pinPending};placePin(p,b.dataset.pinKind);});
$('#pin-edit').onclick=()=>{closePinMenu();document.body.classList.add('inspector-open');$('#item-name').focus();$('#item-form').scrollIntoView({behavior:'smooth',block:'center'});};
function startPinMove(){
 if(!item())return;
 setTool('move');
 $('#map canvas')?.focus({preventScroll:true});
}
$('#pin-move').onclick=startPinMove;
$('#sensor-move').onclick=startPinMove;
$('#sensor-delete').onclick=deleteSelectedPin;
$('#sensor-more').onclick=()=>{const pin=item();if(pin)showPinMenu(pin,true);};
$('#sensor-undo').onclick=()=>{undoEdit();if(!$('#sensor-move').hidden)$('#sensor-move').focus({preventScroll:true});};
function cancelPinMove(){setTool('inspect');if(!$('#sensor-move').hidden)$('#sensor-move').focus({preventScroll:true});}
$('#sensor-cancel').onclick=cancelPinMove;
$('#pin-delete').onclick=deleteSelectedPin;
$('#pin-boundary').onclick=()=>{closePinMenu();setTool('boundary');};
window.addEventListener('keydown',e=>{if(e.key==='Escape'){if(tool==='move')cancelPinMove();else closePinMenu();}});
document.addEventListener('filedlink-languagechange',renderSensorActions);

$$('[data-lang]').forEach(b=>b.onclick=()=>{setLanguage(b.dataset.lang);renderMap();renderAdvisor();});
document.addEventListener('filedlink-languagechange',()=>{if(mapReady)applyPlannerLabels();});
$('#toggle-tools').onclick=()=>{document.body.classList.toggle('tools-hidden');setTimeout(()=>viewer?.resize(),240);};
$('#toggle-inspector').onclick=()=>document.body.classList.toggle('inspector-open');
$('#close-inspector').onclick=()=>document.body.classList.remove('inspector-open');
$('#map-undo').onclick=()=>$('#undo').click();
$('#zoom-in').onclick=()=>viewer?.zoomIn();
$('#zoom-out').onclick=()=>viewer?.zoomOut();
installEasyFlow({setTool,resize:()=>viewer?.resize(),flyTo:p=>{
 if(!viewer)return toast('รอแผนที่โหลดสักครู่ แล้วลองอีกครั้ง');
 viewer.flyTo({center:lngLat(p),zoom:15,duration:900});
 setTool('field');document.body.classList.remove('map-tools-open');
 toast('คลิกตำแหน่งสวนบนแผนที่ แล้วกดยืนยันเริ่มสวนตรงนี้');
},setPalette:changeMapStyle});
$('#pin-new-field').onclick=()=>{if(!pinPending)return;let fresh;try{fresh=fieldAt(pinPending,state);validate(fresh);}catch{return toast('กรุณาเลือกจุดอื่นที่อยู่ห่างจากขอบแผนที่');}checkpoint();state=fresh;selected=state.gateway.id;update();setTool('inspect');fit();document.body.classList.remove('map-tools-open');toast('สวนใหม่พร้อมแล้ว คลิกในกรอบเพื่อเพิ่มจุดวัด กดย้อนกลับเพื่อคืนแผนเดิม');};

installJourney({getState:()=>state});

function openPlacementOptions(id){
 setLinkFocus(id);
 $('#signal-options').open=true;
 visualAdvice.syncFocus();
 $('#signal-options > summary').focus({preventScroll:true});
 $('#signal-options').scrollIntoView({block:'start'});
}

function applyHeightPreview(preview){
 if(!preview?.changed)return;
 checkpoint();state.gateway={...preview.trial.gateway};
 const sensor=preview.sensorHeight&&state.nodes.find(n=>n.id===preview.sensorHeight.id);
 if(sensor)sensor.height=preview.sensorHeight.height;
 state.choice=null;update();toast('ปรับแผนแล้ว กดย้อนกลับบนแผนที่ได้');
}
visualAdvice=mountVisualAdvice({
 getState:analyzedPlan,
 getFocus:()=>signalView?.getFocusedNode()||linkId,
 setFocus:setLinkFocus,
 showOnMap:showAdviceOnMap,
 applyPreview:applyHeightPreview,
 recordTest:id=>{signalView?.focusNode(id);openFieldTest(id);},
 practice:Boolean(pilot),
 onPreview:preview=>{
   signalView?.setPreview(preview);
   forest3D?.setPreview(preview);
   if(currentPage==='planner'){
     const pin=item();
     if(pin&&document.activeElement!==heightInput)heightInput.value=displayedPinHeight(pin,preview);
     refreshGeometry();renderProfile();renderPinHeight(preview);
   }
   window.dispatchEvent(new Event('signal-preview'));
 },
});
signalView=mountSignalOverview({
 getPlan:analyzedPlan,
 getSelection:()=>chosenLink,
 onSelect:rememberLink,
 getView:()=>view3D,
 setView:is3D=>setMapView(is3D,false,true),
 loadRenderer:loadMapRenderer,
 mapStyle, getCanopy:()=>highlightCrowns, setCanopy,
 localizeMap,
  pilot:pilot?{...pilot,layout:activePilotLayout,select:selectPilotLayout}:null,
  recordTest:(id,preview)=>{if(preview)applyHeightPreview(preview);openFieldTest(id);},
 openOptions:openPlacementOptions,
});
$('#pin-advice').onclick=()=>signalView.focusNode(linkId);
visualAdvice.syncFocus();
terrainPanel=mountTerrainPanel({
 getState:()=>state,
 loadLocalTerrain:loadForestTerrain,
 getFocus:signalView.getFocusedNode,
 onSelect:signalView.focusNode,
 getPreview:visualAdvice.getPreview,
 onChange:()=>window.dispatchEvent(new Event('terrain-updated')),
 setHeight:visualAdvice.setHeight,
 onLocate:signalView.showTerrainPoint,
 reviewPreview:openPlacementOptions,
});
mountPlanAI({
 getState:analyzedPlan,
 getFocusedNode:signalView.getFocusedNode,
 showTerrainPoint:signalView.showTerrainPoint,
 getProposal:()=>{
   const preview=visualAdvice.getPreview();
   if(preview)return {before:state.gateway,after:preview.trial.gateway,preview:true,beforeLinks:preview.before,afterLinks:preview.after,
     readyBefore:preview.before.filter(link=>link.ready).length,readyAfter:preview.after.filter(link=>link.ready).length,
     moveM:preview.moved,raiseM:Math.max(0,preview.height-state.gateway.height)};
   const layout=activePilotLayout();
   if(pilot&&layout){
     const terrain=terrainPanel.context();
     const pair=pilotLinkComparison(pilot,terrain,state);
     if(pair)return {...pair,displayedLayout:layout};
   }
   const r=visualAdvice.getRecommendation();
   if(!r)return null;
   return {before:state.gateway,after:r.position??state.gateway,beforeLinks:r.beforeLinks,afterLinks:r.afterLinks,
     readyBefore:r.ready,readyAfter:r.next,moveM:r.moved,raiseM:r.add};
 },
});
terrainPanel.refresh();
radioPanel=mountRadioProfile({
  getState:()=>state,
  applyRadio:radio=>{
    const next={...state,radio};
    try{validate(next);}catch(error){toast(error.message);radioPanel.render();return;}
    checkpoint();state.radio=radio;update();
  },
});
window.addEventListener('terrain-updated',()=>{
  renderProfile();renderTests();renderChoice();renderAdvisor();
});

orchardPanel=mountOrchard({
 getPlan:()=>state,getItem:item,setTool,download,notify:toast,
 selectTree:id=>{select(id);document.body.classList.add('inspector-open');},
 getCalibrationContext:()=>{const n=state.nodes.find(item=>item.id===linkId)||state.nodes[0];const plan=analyzedPlan();return {node:n,analysis:n?analyze(plan.gateway,n,plan):null};},
 commitTrees:trees=>{
  try{validate({...state,trees});}catch(error){toast(error.message);return;}
  checkpoint();state.trees=trees;update();toast(language==='en'?'Trees updated. Check signal to review the paths.':'อัปเดตต้นไม้แล้ว เปิดเช็กสัญญาณเพื่อดูผล');
 },
 commitCalibration:records=>{
  try{validate({...state,canopyCalibration:records});}catch(error){toast(error.message);return;}
  checkpoint();state.canopyCalibration=records;update();toast(language==='en'?'Field calibration saved. Only matching radio settings will use it.':'บันทึกผลปรับเทียบแล้ว จะใช้เฉพาะกับค่าตั้งวิทยุชุดเดียวกัน');
 },
});
placementPanel=mountPlacementUI({
 getPlan:()=>state,getItem:item,setTool,select:id=>{select(id);document.body.classList.add('inspector-open');},
 setTarget:id=>{targetPickNodeId=id;setTool('target');document.body.classList.remove('map-tools-open');},
 applySite:site=>{
  if(!site)return;
  if(insideNoGo(site,state.noGoAreas))return toast(t('ตำแหน่งนี้อยู่ในเขตห้ามติดตั้ง'));
  checkpoint();Object.assign(state.gateway,{lat:site.lat,lon:site.lon,height:site.height,siteId:site.id});
  selected=state.gateway.id;update();setTool('inspect');fit();toast(t('ย้ายตัวรับหลักไปยังจุดสำรวจแล้ว ตรวจสัญญาณและข้อจำกัดอีกครั้ง'));
 },
 commitSites:sites=>{try{validate({...state,receiverSites:sites});}catch(error){toast(error.message);return;}checkpoint();state.receiverSites=sites;if(!sites.some(site=>site.id===state.gateway.siteId))delete state.gateway.siteId;update();},
 commitNoGo:areas=>{try{validate({...state,noGoAreas:areas});}catch(error){toast(error.message);return;}checkpoint();state.noGoAreas=areas;update();},
});
function renderPlacementGuide(){
 const guide=document.getElementById('guide');if(!guide)return;
 let section=document.getElementById('guide-orchard');if(!section){section=document.createElement('section');section.id='guide-orchard';section.className='orchard-guide';guide.append(section);}
 const en=language==='en',L=(th,english)=>en?english:th;
 section.innerHTML=`<div class="orchard-guide-heading"><span class="eyebrow">FILEDLINK / FIELD PLANNING</span><h2>${L('เพิ่มข้อมูลสวนให้คำแนะนำตรงพื้นที่จริง','Make the placement plan match your real field')}</h2><p>${L('เริ่มจากต้นไม้และตำแหน่งติดตั้งที่รู้จริง แล้วให้ระบบตรวจแนวและข้อจำกัดก่อนนำอุปกรณ์ไปลง','Add surveyed trees and possible device sites, then review the path and practical limits before installing.')}</p></div>
   <div class="orchard-guide-visual"><svg viewBox="0 0 720 160" role="img" aria-label="${L('ตัวรับ เส้นสัญญาณ ต้นไม้ และจุดวัด','Receiver, path, trees and sensor')}" focusable="false"><rect x="12" y="18" width="696" height="124" rx="22" fill="#f4f8f3"/><path d="M64 82H650" stroke="#708a7b" stroke-width="4" stroke-dasharray="9 9"/><rect x="485" y="29" width="160" height="95" rx="13" fill="#f2dddd" opacity=".75"/><text x="565" y="52" text-anchor="middle" font-size="13" fill="#8b4751">${L('เขตห้ามติดตั้ง','No-go area')}</text><g fill="#76a97f" stroke="#38694f" stroke-width="3"><circle cx="250" cy="80" r="34"/><circle cx="313" cy="80" r="41"/><circle cx="377" cy="80" r="30"/></g><path d="M62 49v65m-10-53 10-10 10 10" stroke="#1c6245" stroke-width="7" stroke-linecap="round" fill="none"/><circle cx="648" cy="82" r="14" fill="#3789a9" stroke="white" stroke-width="5"/><text x="62" y="132" text-anchor="middle" font-size="12" fill="#345044">${L('ตัวรับ','Receiver')}</text><text x="313" y="137" text-anchor="middle" font-size="12" fill="#345044">${L('พุ่มที่สำรวจ','Surveyed crowns')}</text><text x="650" y="132" text-anchor="middle" font-size="12" fill="#345044">${L('จุดวัด','Sensor')}</text></svg></div>
   <div class="orchard-guide-steps"><article><b>01</b><div><h3>${L('ใส่ต้นไม้รายต้น','Add individual trees')}</h3><p>${L('เปิด “ต้นไม้รายต้น” แล้วกดเพิ่มบนแผนที่ สร้างแถว หรือเลือกไฟล์ GeoJSON กรอกความสูง พุ่ม ใบ และที่มาของข้อมูล วันที่สำรวจต้องกรอกจากการสำรวจจริง','Open “Individual trees.” Add a map pin, generate rows, or import GeoJSON. Enter height, crown shape, foliage and its source. Enter a survey date only when you have actually surveyed it.')}</p></div></article><article><b>02</b><div><h3>${L('ขีดจุดที่ห้ามวางและจุดที่วางได้','Mark restricted and possible receiver sites')}</h3><p>${L('วาดเขตห้ามติดตั้ง แล้วเพิ่มจุดตัวรับที่มีไฟ อินเทอร์เน็ต และทางเข้าจริง เปรียบเทียบจะตัดจุดที่ทราบว่าใช้ไม่ได้ออก ส่วนจุดที่ยังไม่รู้จะขึ้นให้ตรวจ','Draw no-go areas and add receiver sites where power, internet and access are known. Comparison removes known conflicts and flags unknown facts for a site check.')}</p></div></article><article><b>03</b><div><h3>${L('ผูกจุดวัดกับพื้นที่และความยาวสาย','Keep each sensor inside its target and cable reach')}</h3><p>${L('เลือก Node เปิดรายละเอียด แล้วเลือกจุดที่ต้องการวัดบนแผนที่ ตั้งรัศมีพื้นที่และความยาวสาย ระบบแสดงระยะเส้นตรงจาก Node ถึงจุดหัววัด ไม่ใช่ระยะเดินสายจริง ให้เผื่อสายตามเส้นทางติดตั้งและการเข้าหัว','Select a node, choose its intended measurement point, then set the target radius and cable limit. The map shows straight-line distance, not a routed cable length. Allow extra cable for the real route and connections.')}</p></div></article><article><b>04</b><div><h3>${L('ปรับผลพุ่มด้วยผลวัด ไม่เดาค่า','Calibrate foliage from measurements, not guesses')}</h3><p>${L('ใช้ RSSI ทางโล่งเทียบกับ RSSI ผ่านพุ่มที่ระยะและค่าตั้งวิทยุเดียวกัน แต่ละคู่ต้องตรึงตำแหน่งรับส่งเดิม ต้องมีอย่างน้อย 3 คู่จาก 2 ระยะพุ่ม ระบบจะแสดงค่าสอบเทียบเฉพาะกับวิทยุและสภาพใบที่ตรงกัน','Pair clear-path and through-canopy RSSI at the same distance and radio settings, keeping the endpoints fixed within each pair. At least 3 pairs across 2 canopy depths are required. A fit only applies to the same radio settings and foliage condition.')}</p><code>k = Σ[depth × (clear RSSI − canopy RSSI)] / Σ[depth²]</code><p class="helper">${L('เป็นค่าสอบเทียบเบื้องต้น ไม่ใช่การรับประกันระยะ ต้องทดสอบแพ็กเก็ตจริงทุกครั้ง','This is an exploratory field fit, not a range guarantee. Always verify with actual packet tests.')}</p></div></article></div>
   <a class="button" href="#planner">${L('ไปเพิ่มข้อมูลสวนบนแผนที่ →','Add field details on the map →')}</a>`;
}
renderPlacementGuide();document.addEventListener('filedlink-languagechange',renderPlacementGuide);
mountFarmScenarios();

floodMap=mountFloodMap({getViewer:()=>viewer,home:fit,closeMenu:closePinMenu});
obstacleMap=mountObstacleMap({getViewer:()=>viewer,prepareInspection:()=>setTool('inspect')});
forest3D=mountForest3D({getMap:()=>viewer,getPlan:()=>state,prepareInspection:()=>setTool('inspect'),hillside,
  exampleKind:pilot?.kind,getFocus:()=>chosenLink,onSelect:select,onReview:reviewSignal,
  getCanopy:()=>highlightCrowns,setCanopy,onHeightTrial:visualAdvice.setHeight});
forest3D.setView(view3D);
document.addEventListener('filedlink-languagechange',()=>renderPinHeight());
window.addEventListener('terrain-updated',()=>{if(currentPage==='planner')renderPinHeight();});

let sensorModule;
function loadSensorPage() {
  if (location.hash !== '#data' || sensorModule) return;
  if (pilot && !hillside) { location.replace('./?plan=mine#data'); return; }
  const root = document.getElementById('data');
  root.textContent = language === 'en' ? 'Opening sensor dashboard…' : 'กำลังเปิดหน้าข้อมูลเซนเซอร์…';
  sensorModule = import('./sensor-page.js?v=20261130-readings').then(module => module.mountSensorPage(root,{hillside})).catch(() => {
    sensorModule = null;
    const retry = document.createElement('button');
    retry.className = 'button';
    retry.textContent = language === 'en' ? 'Could not open the dashboard. Retry' : 'เปิดหน้าข้อมูลไม่ได้ กดเพื่อลองอีกครั้ง';
    retry.onclick = loadSensorPage;
    root.replaceChildren(retry);
  });
}
window.addEventListener('hashchange', loadSensorPage);
loadSensorPage();
