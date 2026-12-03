import {language,t} from './i18n.js';
import {linkOutcome,previewPlan,suggestAdjustment} from './visual-advice-model.js?v=20261203-height';
import {heightFeedback,syncMastSlider} from './height-feedback.js';
import {compareSites,planKey} from './planning.js';
import {deliveryPercent,linkTestEvidence} from './field-pilot-model.js';
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const L=(th,en)=>language==='en'?en:th;
const labels={outside:['จุดอยู่นอกสวน','Outside the field'],range:['ระยะนี้ยังประเมินไม่ได้','Outside the analysis range'],unknown:['ต้องตรวจข้อมูลวิทยุ พื้นที่ หรือพุ่มไม้','Radio, elevation or canopy needs checking'],blocked:['มีสิ่งบังทางตามแบบจำลอง','Modeled path is blocked'],tight:['ทางผ่านยังแคบไป','The path needs more room'],weak:['สัญญาณที่คำนวณยังอ่อน','Estimated signal is weak'],trial:['น่าลองทดสอบจริง','Ready for a real-world trial']};
const reasons={outside:['ย้ายจุดกลับเข้ากรอบสวนก่อน','Move the point inside your field first.'],range:['เว็บนี้คำนวณระยะ 1 เมตร–5 กม. เท่านั้น','This tool analyzes distances from 1 m to 5 km.'],unknown:['ตรวจความไวรับในค่าตั้งอุปกรณ์และข้อมูลระดับพื้นที่ให้ครบก่อน','Check receiver sensitivity in Device settings and complete elevation coverage first.'],blocked:['ลองยกตัวรับ หรือเลือกตำแหน่งที่มีทางโล่ง','Try a taller receiver or a clearer location.'],tight:['แนวตรงยังไม่พอ ต้องมีที่โล่งรอบทางด้วย','The signal also needs room around its direct path.'],weak:['ลองลดระยะ และให้ผู้ติดตั้งตรวจค่าของอุปกรณ์','Try a shorter link and have the device settings checked.'],trial:['แบบนี้ดูมีโอกาส แต่ต้องลองส่งข้อมูลจริงก่อน','This looks promising. Test actual transmissions before installing.']};
function scene(r,s,minY,maxY,maxD,id){
 const a=r.analysis,n=r.node,color=r.ready?'#397e60':'#c07543';
 if(a.invalid||r.status==='unknown')return `<div class="vs-unavailable"><b>↔</b><strong>${Math.round(a.d).toLocaleString()} m</strong><p>${L(...reasons[a.invalid?'range':'unknown'])}</p></div>`;
 const x=t=>40+440*t*a.d/maxD,y=v=>204-148*(v-minY)/(maxY-minY);
 const pts=a.samples,groundPath=`M40,218 L${pts.map(p=>`${x(p.t)},${y(p.terrain)}`).join(' L')} L${x(1)},218 Z`;
 const band=pts.map(p=>`${x(p.t)},${y(p.los+.6*p.r)}`).join(' ')+' '+pts.slice().reverse().map(p=>`${x(p.t)},${y(p.los-.6*p.r)}`).join(' ');
 const blocks=pts.filter(p=>p.top>p.terrain).map(p=>`<rect x="${x(p.t)-2}" y="${y(p.top)}" width="4.5" height="${Math.max(0,y(p.terrain)-y(p.top))}" fill="#9a815c"/>`).join('');
 const gBase=a.gatewayGround,nBase=a.nodeGround,gy=y(gBase+s.gateway.height),ny=y(nBase+n.height);
 const worst=pts.slice(1,-1).reduce((m,p)=>p.clear<m.clear?p:m,pts[1]);
 return `<svg viewBox="0 0 520 260" role="img" aria-label="${esc(L('ภาพด้านข้างของแนวระหว่างตัวรับกับจุดวัด: ','Side view of the receiver-to-sensor path: ')+L(...labels[r.status]))}"><defs><linearGradient id="sky-${id}" x2="0" y2="1"><stop stop-color="#e8f1ee"/><stop offset="1" stop-color="#fbfcf7"/></linearGradient></defs><rect width="520" height="260" rx="20" fill="url(#sky-${id})"/><path d="M370 32h34m-17-7h35" stroke="#fff" stroke-width="6" stroke-linecap="round"/><polygon points="${band}" fill="${color}" opacity=".12"/><path d="${groundPath}" fill="#dce7cf"/>${blocks}<line x1="40" y1="${gy}" x2="${x(1)}" y2="${ny}" stroke="${color}" stroke-width="2.5" stroke-dasharray="7 6" class="vs-signal"/><line x1="40" y1="${y(gBase)}" x2="40" y2="${gy}" stroke="#58745a" stroke-width="5"/><line x1="${x(1)}" y1="${y(nBase)}" x2="${x(1)}" y2="${ny}" stroke="#58745a" stroke-width="5"/><circle cx="40" cy="${gy}" r="10" fill="#cfaa4e" stroke="#fff" stroke-width="3"/><circle cx="${x(1)}" cy="${ny}" r="9" fill="#5a93b2" stroke="#fff" stroke-width="3"/>${!a.clear?`<circle cx="${x(worst.t)}" cy="${y(worst.top)}" r="13" fill="#fff8ec" stroke="#bc794a" stroke-width="2"/><text x="${x(worst.t)}" y="${y(worst.top)+5}" text-anchor="middle" fill="#a15e32" font-size="17">!</text>`:''}<text x="40" y="239" text-anchor="start" fill="#3b5944" font-size="13">${L('ตัวรับ','Receiver')} ${s.gateway.height} m</text><text x="480" y="239" text-anchor="end" fill="#3b5944" font-size="13">${L('จุดวัด','Sensor')} ${n.height} m</text><text x="260" y="239" text-anchor="middle" fill="#6e8068" font-size="12">↔ ${Math.round(a.d).toLocaleString()} m</text></svg>`;
}
function topView(s,p){
 const all=[...s.boundary,s.gateway,p.trial.gateway,...s.nodes];
 const longitudeFactor=Math.cos(s.gateway.lat*Math.PI/180);
 const projected=all.map(q=>({x:(q.lon-s.gateway.lon)*longitudeFactor,y:q.lat-s.gateway.lat}));
 const minX=Math.min(...projected.map(q=>q.x)),maxX=Math.max(...projected.map(q=>q.x));
 const minY=Math.min(...projected.map(q=>q.y)),maxY=Math.max(...projected.map(q=>q.y));
 const scale=Math.min(310/Math.max(maxX-minX,1e-9),145/Math.max(maxY-minY,1e-9));
 const x=q=>180+((q.lon-s.gateway.lon)*longitudeFactor-(minX+maxX)/2)*scale;
 const y=q=>102.5-(q.lat-s.gateway.lat-(minY+maxY)/2)*scale;
 return `<svg viewBox="0 0 360 205" aria-hidden="true"><rect width="360" height="205" rx="18" fill="#eef3e6"/><polygon points="${s.boundary.map(p=>`${x(p)},${y(p)}`).join(' ')}" fill="#dbe8c9" stroke="#99b68a" stroke-dasharray="4 5"/>${s.nodes.map(n=>`<line x1="${x(p.trial.gateway)}" y1="${y(p.trial.gateway)}" x2="${x(n)}" y2="${y(n)}" stroke="#7da582" stroke-dasharray="3 4"/><circle cx="${x(n)}" cy="${y(n)}" r="6" fill="#5a93b2"/>`).join('')}<circle cx="${x(s.gateway)}" cy="${y(s.gateway)}" r="9" fill="white" stroke="#bb9740" stroke-width="2"/><path d="M${x(s.gateway)},${y(s.gateway)} L${x(p.trial.gateway)},${y(p.trial.gateway)}" stroke="#bb9740" stroke-width="2"/><circle cx="${x(p.trial.gateway)}" cy="${y(p.trial.gateway)}" r="8" fill="#cfaa4e"/><text x="18" y="24" font-size="12" fill="#526c47">N ↑</text></svg>`;
}
export function mountVisualAdvice({getState,getFocus,setFocus,showOnMap,applyPreview,recordTest,practice=false,onPreview}){
 const old=document.querySelector('#advisor-content'),fold=document.createElement('details');fold.className='vs-details';fold.innerHTML='<summary></summary>';old.before(fold);fold.append(old);
 const root=document.createElement('section');root.className='visual-studio';root.id='visual-studio';fold.before(root);
 let focus='',add=0,move=false,sensorHeight=null,key='',suggestionKey='',candidate=null,positions=[],recommendation=null,preview=null,previewKey='';
 let baselineKey='',baselineSample,baseline;
 function trialFor(s){
  const stamp=JSON.stringify([key,s.terrain?.status,s.terrain?.revision,s.terrain?.provenance?.id]);
  if(baselineKey!==stamp||baselineSample!==s.terrain?.sample){
   baseline=s.nodes.map(n=>linkOutcome(s,n));
   baselineKey=stamp;baselineSample=s.terrain?.sample;
  }
  return previewPlan(s,{add,position:move?candidate:null,sensorHeight},baseline);
 }
 function publishPreview(value){
  const gateway=value?.changed?value.trial.gateway:null;
  const terrain=value?.trial.terrain;
  const next=gateway?JSON.stringify([key,terrain?.status,terrain?.revision,terrain?.provenance?.id,gateway.lat,gateway.lon,gateway.height,value.sensorHeight]):'';
  const sameSample=terrain?.sample===preview?.trial.terrain?.sample;
  preview=gateway?value:null;
  if(next===previewKey&&(!gateway||sameSample))return;
  previewKey=next;
  onPreview(preview);
 }
 function currentPlan(){
  const s=getState(),k=planKey({...s,terrain:undefined});
  if(k!==key){key=k;add=0;move=false;sensorHeight=null;}
  return s;
 }
 function resetForState(){
  const s=currentPlan(),next=JSON.stringify([key,s.terrain?.status,s.terrain?.revision,s.terrain?.provenance?.id]);
  if(next!==suggestionKey){
   suggestionKey=next;
   positions=compareSites(s);
   if(!move)candidate=positions[0]||null;
   recommendation=suggestAdjustment(s,positions);
  }
  const active=getFocus();
  focus=s.nodes.some(n=>n.id===active)?active:s.nodes[0]?.id||'';
  return s;
 }
 function strategy(s){
  const r=recommendation;
  if(!r){
   const current=previewPlan(s).before;
   if(current.some(link=>link.status==='unknown'))return '';
   const ready=current.filter(link=>link.ready).length;
   return `<section class="vs-strategy"><div><span class="eyebrow">${L('ข้อเสนอสำหรับแผนนี้','PLAN RECOMMENDATION')}</span><h3>${ready===s.nodes.length?L('ลองทดสอบแผนปัจจุบัน','Field-test the current plan'):L('ตรวจตำแหน่งของจุดที่ติดปัญหา','Check the points that need attention')}</h3><p>${ready===s.nodes.length?L('ทุกจุดผ่านเกณฑ์ในแบบจำลอง นำตัวรับและจุดวัดไปลองส่งข้อมูลจริง','All points meet the model criteria. Try actual transmissions with the receiver and sensors.'):L('ตัวเลือกที่ลองยังเพิ่มจุดพร้อมทดสอบไม่ได้โดยรักษาจุดเดิมไว้ ให้ดูสถานะทีละจุดก่อน','The options evaluated did not add a trial-ready link while keeping the current ones. Review each sensor below.')}</p></div><a class="button quiet" href="${ready===s.nodes.length?'#validation':'#planner'}">${ready===s.nodes.length?L('บันทึกการทดสอบ →','Record field test →'):L('กลับไปดูแผนที่ →','Open the field map →')}</a></section>`;
  }
  const action=r.position
   ? (r.add ? L(`ลองย้ายตัวรับและยกขึ้น ${r.add} ม.`,`Try moving and raising the receiver by ${r.add} m`) : L('ลองย้ายตัวรับ','Try moving the receiver'))
   : L(`ลองยกตัวรับขึ้น ${r.add} ม.`,`Try raising the receiver by ${r.add} m`);
  return `<section class="vs-strategy vs-strategy-suggested"><div><span class="eyebrow">${L('ข้อเสนอสำหรับแผนนี้','PLAN RECOMMENDATION')}</span><h3>${action}</h3><p>${L('จุดพร้อมลองจริงตามแบบจำลอง','Trial-ready links in the model')} <strong>${r.ready} → ${r.next} / ${s.nodes.length}</strong>${r.position?` · ${L('ระยะย้ายประมาณ','Approx. move')} ${Math.round(r.moved)} m`:''}</p></div><button type="button" id="vs-suggest" class="button">${L('ดูผลก่อนใช้ →','Preview suggestion →')}</button></section>`;
 }
 function render(){
  const s=resetForState();fold.querySelector('summary').textContent=L('อยากดูรายละเอียดและผลทดสอบเพิ่มเติม','More details and field-test evidence');
  if(!s.nodes.length){publishPreview(null);root.innerHTML=`<div class="vs-empty"><span>⌖</span><h2>${L('เพิ่มจุดวัด แล้วกลับมาลองกัน','Add a sensor, then try it here')}</h2><p>${L('เราจะวาดภาพจากตำแหน่งในแผนของคุณ','We will draw the scene from your planned locations.')}</p><a class="button" href="#planner">${L('ไปวางจุดวัด →','Place a sensor →')}</a></div>`;return;}
  root.innerHTML=`<header class="vs-heading"><div><span class="eyebrow">${L('ลองก่อนติดตั้ง','TRY BEFORE YOU INSTALL')}</span><h2>${L('ถ้าปรับแบบนี้… จะดีขึ้นไหม?','What if we changed this?')}</h2><p>${L('เลือกจุดวัดเพื่อดูปัญหา แล้วเปรียบเทียบแนวสัญญาณก่อนและหลัง','Choose a sensor to see the issue and compare its signal path before and after.')}</p></div><label>${L('ดูจุดวัด','Sensor')}<select id="vs-node">${s.nodes.map(n=>`<option value="${esc(n.id)}" ${n.id===focus?'selected':''}>${esc(t(n.name))}</option>`).join('')}</select></label></header><div id="vs-map-context"></div>${strategy(s)}<div id="vs-verdict" aria-live="polite" tabindex="-1"></div><div class="vs-scenes"><article><span class="vs-scene-label">${L('ตอนนี้ / ในแผน','NOW / YOUR PLAN')}</span><div id="vs-before"></div></article><article><span class="vs-scene-label">${L('ถ้าปรับ / ภาพทดลอง','WHAT IF / PREVIEW')}</span><div id="vs-after"></div></article></div><p class="vs-caption">${L('ทั้งสองภาพใช้สเกลระยะเดียวกัน · ขยายแกนสูงเพื่อให้อ่านง่าย · คำนวณจากพื้นราบและสิ่งกีดขวางที่กรอก','Both panels use the same distance scale. Height is exaggerated. Flat ground and entered obstacles are used.')}</p><div class="vs-play"><div class="vs-controls"><label for="vs-height">${L('ลองยกตัวรับให้สูงขึ้น','Try raising the receiver')} <output id="vs-height-value"></output></label><input id="vs-height" type="range" min="0" max="${Math.min(10,100-s.gateway.height)}" step=".5" value="${add}"><div class="vs-range-labels"><span>${L('เท่าเดิม','Same height')}</span><span>+${Math.min(10,100-s.gateway.height)} m</span></div><label class="vs-check"><input id="vs-move" type="checkbox" ${move?'checked':''} ${candidate?'':'disabled'}>${L('ลองตัวรับอีกตำแหน่งหนึ่ง','Try another receiver location')}</label><p class="vs-subtle">${candidate?L('เลือกจากจุดทดลองในสวน อาจไม่ได้ดีกว่าเดิมทุกจุด','A candidate within your field. It may not improve every sensor.'):L('ยังไม่มีตำแหน่งทดลองที่เหมาะสม ตรวจกรอบสวนและจุดวัดก่อน','No candidate available. Check your boundary and sensors.')}</p><button id="vs-reset" class="vs-reset">${L('↶ กลับไปดูแบบเดิม','↶ Reset preview')}</button></div><div id="vs-impact"></div></div><div id="vs-all"></div><div class="vs-apply-row"><p>${L('นี่เป็นการประเมิน ลองอุปกรณ์จริงก่อนติดตั้งถาวร','This is an estimate. Test actual devices before permanent installation.')}</p><button id="vs-apply" class="button"></button></div>`;
  const suggest=root.querySelector('#vs-suggest');
  const scenes=root.querySelector('.vs-scenes');
  const feedback=document.createElement('p');
  feedback.id='vs-height-feedback';feedback.className='height-feedback';
  root.querySelector('#vs-height').after(feedback);
  root.querySelector('#vs-height').setAttribute('aria-describedby',feedback.id);
  if(s.terrain)root.querySelector('.vs-caption').textContent=L('ภาพใช้ระดับพื้นและผิวจาก GEM‑15 · ทั้งสองภาพใช้สเกลเดียวกัน','Profiles use GEM‑15 ground and surface data. Both panels use the same scale.');
  scenes.before(root.querySelector('.vs-play'));
  scenes.insertAdjacentHTML('beforebegin','<section class="vs-field-tests" id="vs-field-tests"></section>');
  if(suggest)suggest.onclick=()=>{
   sensorHeight=null;
   add=recommendation.add;
   move=Boolean(recommendation.position);
   candidate=recommendation.position||positions[0]||null;
   root.querySelector('#vs-height').value=String(add);
   root.querySelector('#vs-move').checked=move;
   paint();
   root.querySelector('#vs-verdict').focus({preventScroll:true});
  };
  root.querySelector('#vs-node').onchange=e=>{focus=e.target.value;setFocus(focus);paint();};
  root.querySelector('#vs-height').oninput=e=>setHeight(Number(e.target.value));
  root.querySelector('#vs-move').onchange=e=>{move=e.target.checked;paint();};
  root.querySelector('#vs-reset').onclick=()=>{
   add=0;move=false;sensorHeight=null;
   root.querySelector('#vs-height').value='0';
   root.querySelector('#vs-move').checked=false;
   paint();
  };
  root.querySelector('#vs-apply').onclick=()=>{
   const next=trialFor(currentPlan());
   if(next.changed)applyPreview(next);
  };
  paint();
 }
 function paint(){
  const s=currentPlan(),p=trialFor(s),i=s.nodes.findIndex(n=>n.id===focus),b=p.before[i],a=p.after[i];if(!a)return;
  const maxD=Math.max(1,...[a,b].filter(r=>!r.analysis.invalid).map(r=>r.analysis.d));
  const samples=[b,a].filter(r=>r.status!=='unknown').flatMap(r=>r.analysis.samples||[]);
  const minY=samples.length?Math.min(...samples.map(v=>v.terrain))-2:0;
  const maxY=Math.max(minY+12,...samples.flatMap(v=>[v.top+2,v.los+.6*v.r+2]));
  root.querySelector('#vs-before').innerHTML=scene(b,s,minY,maxY,maxD,'before');root.querySelector('#vs-after').innerHTML=scene(a,p.trial,minY,maxY,maxD,'after');
  const mapContext=root.querySelector('#vs-map-context');
  const obstacle=a.analysis.obstructions?.[0];
  const formatDistance=d=>d>=1000?`${(d/1000).toFixed(2)} km`:`${Math.round(d)} m`;
  mapContext.innerHTML=`<div class="vs-route-card">
    <div><span class="eyebrow">${L('เส้นทางจากแผนที่ · คำนวณสด','MAP LINK · LIVE ESTIMATE')}</span>
    <h3>${esc(t(s.gateway.name))} <span aria-hidden="true">→</span> ${esc(t(a.node.name))}</h3>
    <p>${L('ระยะ','Distance')} <strong>${formatDistance(b.analysis.d)}${p.changed?` → ${formatDistance(a.analysis.d)}`:''}</strong> · ${L('สถานะ','Status')} <strong>${L(...labels[b.status])}${p.changed?` → ${L(...labels[a.status])}`:''}</strong></p>
    ${obstacle?`<p class="vs-route-obstacle"><strong>${esc(t(obstacle.name))}</strong> · ${obstacle.height} m · ${L('อยู่บนแนวสัญญาณ ห่างจากตัวรับประมาณ','On this path, about')} ${formatDistance(a.analysis.d*obstacle.t)} ${L('','from the receiver')}</p>`:''}
    </div><button type="button" class="button quiet" id="vs-on-map">${p.changed?L('ดูแนวทดลองบนแผนที่ →','Preview on the map →'):L('ดูจุดนี้บนแผนที่ →','Show this link on the map →')}</button></div>`;
  mapContext.querySelector('button').onclick=()=>showOnMap(focus,p.moved>=1?p.trial.gateway:null);
  const improved=!b.ready&&a.ready,declined=b.ready&&!a.ready;
  const title=improved?L('ทางดูโล่งขึ้นแล้ว ลองของจริงต่อได้','The path looks clearer. Time for a real test.'):declined?L('จุดนี้แย่ลง ลองปรับแบบอื่น','This sensor gets worse. Try another option.'):p.changed&&a.ready?L('ยังดูน่าลอง แต่ยังไม่จำเป็นต้องเปลี่ยน','Still promising. A change may not be necessary.'):L(...labels[a.status]);
  root.querySelector('#vs-verdict').innerHTML=`<div class="vs-verdict ${a.ready?'positive':'caution'}"><span aria-hidden="true">${a.ready?'↗':'!'}</span><div><h3>${title}</h3><p>${p.changed&&b.ready&&a.ready?L('แบบเดิมก็ผ่านเกณฑ์นี้แล้ว ลองของจริงก่อนเพิ่มค่าใช้จ่าย','Your original plan already meets these criteria. Test it before spending more.'):L(...reasons[a.status])}</p></div></div>`;
  if(!a.analysis.invalid){
   const distanceText=a.analysis.d>=1000?`${(a.analysis.d/1000).toFixed(2)} km`:`${Math.round(a.analysis.d)} m`;
   root.querySelector('#vs-verdict .vs-verdict > div').insertAdjacentHTML('beforeend',`<div class="vs-metrics"><span><small>${L('ระยะจากตัวรับ','Link distance')}</small><strong>${distanceText}</strong></span><span><small>${L('ความสูงตัวรับ','Receiver height')}</small><strong>${p.height} m</strong></span><span><small>${L('กำลังรับเผื่อหลังสิ่งบัง','Reserve after diffraction')}</small><strong>${Number.isFinite(a.analysis.modeledMargin)?a.analysis.modeledMargin.toFixed(1)+' dB':'—'}</strong></span></div>`);
  }
  root.querySelector('#vs-height-value').textContent=`${s.gateway.height} → ${p.height} m`;
  const slider=root.querySelector('#vs-height');
  syncMastSlider(slider,s.gateway.height,p.height);
  const bounds=root.querySelector('.vs-range-labels').children;
  bounds[0].textContent=Number(slider.min)===0?L('เท่าเดิม','Same height'):slider.min+' m';
  bounds[1].textContent='+'+slider.max+' m';
  root.querySelector('#vs-move').checked=move;
  root.querySelector('#vs-height-feedback').textContent=heightFeedback(a,p.changed?b:null,language);
  root.querySelector('#vs-height').setAttribute('aria-valuetext',`${p.height} ${L('เมตร ความสูงตัวรับ','metres receiver height')}`);
  root.querySelector('#vs-impact').innerHTML=move?`<div class="vs-mini">${topView(s,p)}<p>${L('วงโปร่ง = เดิม · จุดเหลือง = ทดลอง','Hollow = original · Yellow = preview')}</p><strong>${L('ย้ายประมาณ','Move about')} ${Math.round(p.moved)} m</strong></div>`:`<div class="vs-impact-numbers"><span>${L('จุดที่มีแนวโน้มให้ลองจริง','Candidates for a real trial')}</span><strong>${p.before.filter(r=>r.ready).length}<i>→</i>${p.after.filter(r=>r.ready).length}<small>/ ${s.nodes.length}</small></strong><p>${L('จำนวนนี้มาจากการประเมิน ไม่ใช่อุปกรณ์ออนไลน์','Estimated count, not devices online.')}</p></div>`;
  root.querySelector('#vs-all').innerHTML=`<div class="vs-other"><b>${L('แล้วจุดอื่นล่ะ?','What about the other sensors?')}</b><div>${p.after.map((r,j)=>`<button data-vs-focus="${esc(r.node.id)}" class="${r.ready?'good':'warn'} ${focus===r.node.id?'selected':''}" aria-pressed="${focus===r.node.id}"><span>${r.ready?'○':'△'} ${esc(t(r.node.name))}</span><small>${p.worse.includes(r.node.id)?L('แย่ลง','Worse'):p.improved.includes(r.node.id)?L('ดีขึ้น','Improved'):L(...labels[r.status])}</small></button>`).join('')}</div>${p.worse.length?`<p class="vs-warning">${L('มีจุดที่แย่ลง ตรวจให้ครบก่อนใช้แบบนี้','Some sensors get worse. Check all of them before applying.')}</p>`:''}</div>`;
  root.querySelectorAll('[data-vs-focus]').forEach(el=>el.onclick=()=>{focus=el.dataset.vsFocus;setFocus(focus);root.querySelector('#vs-node').value=focus;paint();});
  const apply=root.querySelector('#vs-apply');apply.disabled=!p.changed;apply.textContent=p.changed?L('ใช้แบบนี้ในแผน →','Apply this to my plan →'):L('เลื่อนความสูงหรือลองย้ายก่อน','Try a height or location change');
  renderEvidence(s,p,a.node);
  publishPreview(p);
 }
 function renderEvidence(s,p,node){
  const target=root.querySelector('#vs-field-tests');
  const card=(label,layout)=>{
   const result=linkTestEvidence(layout,layout.nodes.find(n=>n.id===node.id),practice).current;
   const rate=result?`${Number(deliveryPercent(result).toFixed(1))}%`:null;
   return `<div><span>${label}</span>${result
    ?`<strong>${rate}</strong><small>${result.received}/${result.sent} ${L('แพ็กเก็ตที่รับได้','packets received')} · ${new Date(result.time).toLocaleString(L('th-TH','en-GB'),{dateStyle:'medium',timeStyle:'short'})}</small>`
    :`<strong>${L('ยังไม่มีผลทดสอบ','No test recorded')}</strong>`}</div>`;
  };
  target.innerHTML=`<div class="vs-evidence-heading"><div><h3>${practice?L('ผลซ้อมของจุดที่เลือก','Practice results for this sensor'):L('ผลทดสอบของจุดที่เลือก','Field tests for this sensor')}</h3><p>${esc(t(node.name))}</p></div><button type="button" class="button quiet">${practice?L('บันทึกผลซ้อม →','Record a practice result →'):L('บันทึกผลหน้างาน →','Record a field result →')}</button></div><div class="vs-evidence-results">${card(L('แผนที่ใช้อยู่','Current layout'),s)}${p.changed?card(L('แผนที่กำลังลอง','Preview layout'),p.trial):''}</div>${p.changed?`<p class="vs-evidence-note">${L('ปุ่มบันทึกใช้แผนปัจจุบัน หากจะทดสอบแบบที่ลอง ให้กดใช้แบบนี้ในแผนก่อน','Recording uses the current layout. Apply the preview first to test that layout.')}</p>`:''}`;
  target.querySelector('button').onclick=()=>recordTest(node.id);
 }
 function syncFocus(){
  const id=getFocus();
  if(location.hash!=='#advisor'||!id||id===focus||!root.querySelector('#vs-node'))return;
  focus=id;
  root.querySelector('#vs-node').value=id;
  paint();
 }
 function updateTrial(s){
  if(location.hash==='#advisor'&&root.querySelector('#vs-height'))paint();
  else publishPreview(add||move||sensorHeight?trialFor(s):null);
 }
 function setHeight(value){
  const s=currentPlan();
  if(!Number.isFinite(value))return;
  add=Math.max(.5-s.gateway.height,Math.min(100-s.gateway.height,value));
  updateTrial(s);
 }
 function setPinHeight(id,height){
  const s=currentPlan();
  if(!Number.isFinite(height)||height<.5||height>100)return;
  if(id===s.gateway.id){setHeight(height-s.gateway.height);return;}
  const node=s.nodes.find(n=>n.id===id);
  if(!node)return;
  if(height===node.height&&sensorHeight?.id!==id)return;
  sensorHeight=height===node.height?null:{id,height};
  updateTrial(s);
 }
 function refreshState(){
  if(location.hash==='#advisor')render();
  else updateTrial(currentPlan());
 }
 window.addEventListener('plan-updated',refreshState);
 window.addEventListener('terrain-updated',refreshState);
 window.addEventListener('hashchange',()=>{if(location.hash==='#advisor')render();});
 window.addEventListener('signal-focus',syncFocus);
 document.addEventListener('filedlink-languagechange',()=>{if(location.hash==='#advisor')render();});
 if(location.hash==='#advisor')render();
 function clearPreview(){add=0;move=false;sensorHeight=null;publishPreview(null);}
 function keepOtherTrial(previous,savedPin){
  const s=currentPlan();
  if(savedPin!==s.gateway.id){
   add=previous.height-s.gateway.height;
   move=previous.moved>0;
   if(move)candidate=previous.trial.gateway;
  }
  if(previous.sensorHeight?.id!==savedPin)sensorHeight=previous.sensorHeight;
  if(add||move||sensorHeight)updateTrial(s);
 }
 return {render,syncFocus,getPreview:()=>preview,getRecommendation:()=>recommendation,setPinHeight,setHeight,clearPreview,keepOtherTrial};
}
