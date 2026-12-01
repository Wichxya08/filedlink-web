import {language} from './i18n.js';
import {FLOOD_URL,FLOOD_YEARS,FLOOD_COLORS,floodLayer,floodHistory} from './flood-model.js';
const L=(th,en)=>language==='en'?en:th;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function mountFloodMap({getViewer,home,closeMenu}){
 let enabled=false,checking=false,year='all',alpha=.65,revision=0,queryRevision=0,result=null,busy=false,failed=false,controller=null,imageController=null,imageUrl=null,imageCoordinates=null,boundViewer=null,moveTimer=null;
 const studio=document.querySelector('.studio');
 const panel=document.createElement('section');panel.id='flood-panel';panel.className='flood-panel';panel.hidden=true;studio.append(panel);
 const toggle=document.querySelector('.map-layer-toggle');
 const toggleState=toggle.querySelector('.flood-card-state');
 const mode=document.createElement('button');
 mode.type='button';mode.className='map-layer-mode';mode.hidden=true;
 document.querySelector('#map-wrap').append(mode);
 function setOpen(open, restoreFocus=false){
  panel.hidden=!open;toggle.setAttribute('aria-expanded',String(open));
  if(restoreFocus)toggle.focus({preventScroll:true});
 }
 toggle.onclick=()=>setOpen(panel.hidden);
 document.addEventListener('filedlink-languagechange',render);
 function leaveInspection(){
  if(!checking)return;
  checking=false;queryRevision++;controller?.abort();result=null;render();
 }
 mode.onclick=()=>{leaveInspection();toggle.focus({preventScroll:true});};
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!panel.hidden)setOpen(false,panel.contains(document.activeElement));});
 window.addEventListener('hashchange',()=>{if(location.hash!=='#planner'){setOpen(false);if(checking){checking=false;queryRevision++;controller?.abort();result=null;render();}}});
 const $=s=>panel.querySelector(s);
 function render(){
 const focused=panel.contains(document.activeElement)?document.activeElement.id:'';
 document.body.classList.toggle('flood-inspecting',checking&&enabled);
 toggleState.hidden=!enabled;
 toggleState.textContent=L('เปิด','On');
 toggle.dataset.enabled=String(enabled);
 mode.hidden=!checking;
 mode.textContent=result?.loading?L('กำลังตรวจจุด… · ยกเลิก ×','Checking point… · Cancel ×'):L('แตะแผนที่เพื่อดูประวัติ · ออก ×','Tap the map to inspect · Exit ×');
 panel.innerHTML=`<div class="flood-heading"><div><span class="eyebrow">${L('ชั้นข้อมูลจริง · GISTDA','REAL MAP LAYER · GISTDA')}</span><h3>${L('แถวนี้เคยน้ำท่วมไหม?','Has this area flooded before?')}</h3></div><button id="flood-close" type="button" class="map-layer-close" aria-label="${L('ปิดชั้นข้อมูล','Close layers')}">×</button></div><label class="flood-switch"><input id="flood-enabled" type="checkbox" ${enabled?'checked':''}>${L('แสดงบนแผนที่','Show on map')}</label>
 <div class="flood-controls"><label>${L('เลือกช่วงเวลา','Choose a period')}<select id="flood-year"><option value="all">${L('ท่วมซ้ำกี่ปี · 2548–2559','Years flooded · 2005–2016')}</option>${[...FLOOD_YEARS].reverse().map(y=>`<option value="${y}" ${String(year)===String(y)?'selected':''}>${L('ปี '+(y+543),'Year '+y)} (${L(String(y),String(y+543)+' BE')})</option>`).join('')}</select></label><button id="flood-thailand" class="button small">${L('ดูทั่วไทย','All Thailand')}</button><button id="flood-home" class="button small">${L('กลับสวนของฉัน','My field')}</button><button id="flood-check" class="button small ${checking?'yellow':''}" aria-pressed="${checking}" ${!enabled?'disabled':''}>${checking?L('ออกจากดูประวัติ → วางหมุด','Exit inspection → place pins'):L('กดจุดเพื่อดูประวัติ','Inspect a location')}</button></div>
 <div class="flood-key">${(year==='all'?FLOOD_COLORS:[FLOOD_COLORS[0]]).map((c,i)=>`<span><i style="background:${c}"></i>${year==='all'?['1–3','4–7','8–12'][i]+L(' ปี',' years'):L('เคยท่วมในปีที่เลือก','Flood recorded in selected year')}</span>`).join('')}<label>${L('ความเข้มสี','Opacity')}<input id="flood-alpha" aria-label="${L('ความเข้มสีน้ำท่วม','Flood opacity')}" type="range" min="20" max="100" value="${alpha*100}"></label></div>
 <p class="flood-note">${L('ข้อมูลเก่า 2548–2559 · สีบอกจำนวนปีที่เคยท่วม ไม่ใช่ความลึกหรือพยากรณ์ · ไม่มีสี ≠ ปลอดภัย','Historical data 2005–2016 · Colors show years flooded, not depth or forecasts · No color ≠ safe')}</p>
 <p id="flood-status" role="status">${busy?L('กำลังโหลดชั้นข้อมูล…','Loading map layer…'):failed?L('โหลดข้อมูลไม่สำเร็จ ลองปิด–เปิดชั้นข้อมูลอีกครั้ง','Data unavailable. Toggle the layer off and on to retry.'):enabled?L('เปิดชั้นข้อมูลแล้ว · ซูมเข้าเพื่อดูรายละเอียด','Layer enabled · Zoom in for detail'):L('เปิดสวิตช์เพื่อดูประวัติน้ำท่วมบนแผนที่เดิม','Turn on to view flood history on this map')}</p>
 <div id="flood-result" aria-live="polite">${resultHTML()}</div>
 <details><summary>${L('วิธีใช้ 4 ขั้น + ที่มาข้อมูล','4-step guide + source')}</summary><ol><li>${L('เปิดแสดงบนแผนที่ → กดดูทั่วไทย','Turn on Show on map → All Thailand')}</li><li>${L('เลือกปี หรือเลือกท่วมซ้ำกี่ปี แล้วซูมเข้าสวน','Choose a year or frequency, then zoom to your field')}</li><li>${L('กด “กดจุดเพื่อดูประวัติ” แล้วกดพื้นที่ที่สนใจ','Choose Inspect a location, then click the map')}</li><li>${L('ปิดโหมดดูประวัติ → วางอุปกรณ์ → ตรวจแผน','Exit inspection → place devices → review your plan')}</li></ol><p>${L('ขอบเขตน้ำท่วมที่สำรวจพบ ไม่ใช่ข้อมูลทุกวันหรือทุกแปลง ใช้คัดกรองก่อนลงสำรวจจริง อย่าเลือกที่ตั้งจากสีอย่างเดียว','Observed flood extent, not daily or parcel-level certainty. Use for screening before a field visit; do not choose a site using color alone.')}</p><a href="${FLOOD_URL}" target="_blank" rel="noopener">GISTDA · 2005–2016 ↗</a> · <a href="./Field-Atlas-Flood-Guide.pdf" target="_blank">${L('คู่มือภาพ PDF ↓','Visual PDF guide ↓')}</a></details>`;
 $('#flood-close').onclick=()=>setOpen(false,true);
 $('#flood-enabled').onchange=e=>{enabled=e.target.checked;if(!enabled){checking=false;queryRevision++;controller?.abort();result=null;}render();refresh();};
 $('#flood-year').onchange=e=>{year=e.target.value;clearImage();queryRevision++;controller?.abort();result=null;render();if(enabled)refresh();};
 $('#flood-alpha').oninput=e=>{alpha=Number(e.target.value)/100;const map=getViewer();if(map?.getLayer('flood-image'))map.setPaintProperty('flood-image','raster-opacity',alpha);};
 $('#flood-thailand').onclick=()=>{const map=getViewer();if(map){setOpen(false,true);map.fitBounds([[97.2,5.6],[105.8,20.5]],{padding:18,duration:1000});}};
 $('#flood-home').onclick=()=>{home();setOpen(false,true);};
 $('#flood-check').onclick=()=>{checking=!checking;closeMenu();setOpen(!checking,checking);render();};
 if(focused&&!panel.hidden)document.getElementById(focused)?.focus({preventScroll:true});
 }
 function resultHTML(){if(!result)return checking?`<p>${L('กดแผนที่ 1 จุดเพื่ออ่านประวัติ โดยจะไม่เพิ่มหรือย้ายหมุด','Click one map location to read history. This does not add or move a pin.')}</p>`:'';
 if(result.loading)return `<p>${L('กำลังตรวจจุดที่เลือก…','Checking selected location…')}</p>`;
 if(result.error)return `<p>${L('ยังตรวจจุดนี้ไม่ได้ กรุณาลองใหม่ ข้อผิดพลาดไม่ใช่ผลว่าปลอดภัย','Could not check this point. Please retry; an error does not mean it is safe.')}</p>`;
 const h=result.history;return `<div class="flood-point"><b>${result.lat.toFixed(5)}, ${result.lon.toFixed(5)}</b><h4>${h?L(`พบประวัติท่วม ${h.count} จาก 12 ปี`,`Flood recorded in ${h.count} of 12 years`):L('ไม่พบข้อมูลท่วมตรงจุดนี้ในชุดข้อมูล','No flood record at this point in this dataset')}</h4>${h?`<p>${esc(language==='en'?h.location?.pv_en:h.location?.pv_tn)} · ${h.years.map(y=>language==='en'?y:y+543).join(', ')}</p>${year!=='all'?`<p>${h.years.includes(Number(year))?L('พบประวัติในปีที่เลือก','Recorded in selected year'):L('ไม่พบในปีที่เลือก แต่พบในปีอื่น','Not recorded in selected year, but recorded in other years')}</p>`:''}`:''}<p>${h?L('ก่อนติดตั้ง: ตรวจรอยน้ำสูงสุดกับเจ้าของพื้นที่ เลือกจุดสูง และยกกล่องไฟให้พ้นระดับน้ำที่สำรวจจริง','Before installation: ask about past high-water marks, inspect higher ground and elevate electronics above surveyed flood levels.'):L('ไม่ได้แปลว่าไม่เคยท่วมหรือจะไม่ท่วม ต้องสำรวจทางน้ำและถามคนในพื้นที่เพิ่ม','This does not prove it never floods or will not flood. Inspect drainage and ask local residents.')}</p></div>`;
 }
 function clearImage(){
  const map=getViewer();
  if(map?.getLayer('flood-image'))map.removeLayer('flood-image');
  if(map?.getSource('flood-image'))map.removeSource('flood-image');
  if(imageUrl)URL.revokeObjectURL(imageUrl);
  imageUrl=null;imageCoordinates=null;
 }
 function restore(){
  const map=getViewer();
  if(!map||!enabled||!imageUrl||!map.getSource('field-plan'))return;
  const source=map.getSource('flood-image');
  if(source){source.updateImage({url:imageUrl,coordinates:imageCoordinates});return;}
  map.addSource('flood-image',{type:'image',url:imageUrl,coordinates:imageCoordinates});
  map.addLayer({id:'flood-image',type:'raster',source:'flood-image',paint:{'raster-opacity':alpha,'raster-fade-duration':0}},'field-area');
 }
 async function refresh(){
 const map=getViewer(),id=++revision;imageController?.abort();
 if(!enabled||!map){clearImage();busy=false;render();return;}
 if(boundViewer!==map){boundViewer=map;map.on('moveend',()=>{clearTimeout(moveTimer);moveTimer=setTimeout(()=>{if(enabled)refresh();},400);});}
 const rect=map.getBounds();
 const west=Math.max(97.2,rect.getWest()),south=Math.max(5.6,rect.getSouth()),east=Math.min(105.8,rect.getEast()),north=Math.min(20.5,rect.getNorth());
 if(west>=east||south>=north){clearImage();busy=false;render();return;}
 busy=true;failed=false;render();imageController=new AbortController();const active=imageController;const timer=setTimeout(()=>active.abort(),45000);
 try{
 const params=new URLSearchParams({f:'json',format:'png32',transparent:'true',bboxSR:'4326',imageSR:'4326',size:`1000,${Math.max(128,Math.min(1500,Math.round(1000*(north-south)/(east-west))))}`,bbox:[west,south,east,north].join(','),adjustAspectRatio:'false',dynamicLayers:JSON.stringify(floodLayer(year))});
 const r=await fetch(FLOOD_URL+'/export?'+params,{signal:active.signal});if(!r.ok)throw Error();const data=await r.json();if(data.error||!data.href||!data.extent||new URL(data.href).origin!==new URL(FLOOD_URL).origin)throw Error();if(id!==revision||!enabled)return;
 const response=await fetch(data.href,{signal:active.signal});if(!response.ok||!response.headers.get('content-type')?.includes('image'))throw Error();const blob=await response.blob();if(id!==revision||!enabled)return;
 const previous=imageUrl;imageUrl=URL.createObjectURL(blob);
 const e=data.extent;imageCoordinates=[[e.xmin,e.ymax],[e.xmax,e.ymax],[e.xmax,e.ymin],[e.xmin,e.ymin]];
 restore();if(previous)URL.revokeObjectURL(previous);busy=false;render();
 }catch{if(id!==revision)return;busy=false;failed=true;render();}finally{clearTimeout(timer);}
 }
 async function inspect(p){if(!enabled||!checking)return false;const id=++queryRevision;controller?.abort();controller=new AbortController();const active=controller;const timeout=setTimeout(()=>active.abort(),45000);result={loading:true};render();
 try{const q=new URLSearchParams({f:'json',geometry:`${p.lon},${p.lat}`,geometryType:'esriGeometryPoint',inSR:'4326',spatialRel:'esriSpatialRelIntersects',outFields:['flood_freq','pv_tn','pv_en',...FLOOD_YEARS.map(y=>'year'+y)].join(','),returnGeometry:'false',resultRecordCount:'100'});const r=await fetch(FLOOD_URL+'/0/query?'+q,{signal:active.signal});if(!r.ok)throw Error();const d=await r.json();if(d.error||d.exceededTransferLimit)throw Error();if(id!==queryRevision)return true;result={...p,history:floodHistory(d.features||[])};
 }catch{if(id!==queryRevision)return true;result={error:true};}finally{clearTimeout(timeout);}render();if(location.hash==='#planner')setOpen(true);return true;}
 let lastLanguage=language;new MutationObserver(()=>{if(lastLanguage!==language){lastLanguage=language;render();}}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 document.querySelector('#guide')?.insertAdjacentHTML('afterbegin','<p><a class="button" href="./Field-Atlas-Flood-Guide.pdf" target="_blank">คู่มือภาพแผนที่น้ำท่วม / Flood map guide (PDF)</a></p>');setOpen(false);render();return {refresh,isInspecting:()=>enabled&&checking,inspect,leaveInspection,restore};
}
