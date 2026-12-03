import {language,t} from './i18n.js';
import {heightFeedback,previewHeights,syncMastSlider} from './height-feedback.js';
import {formatLinkDistance} from './signal-overview-model.js';
import {forestCells,forestFeatures,forestLinks,forestVegetationFeatures,woodlandViewpoint} from './forest-3d-model.js';
import {addVegetationLayers,emphasizeCanopy} from './vegetation-layers.js';
import {showTreeModels} from './tree-mesh.js';
import {coversForestField,forestRelief,regionalTerrain,forestTerrainSource,loadForestCover,loadForestTerrain,woodlandFrame} from './forest-data.js';

const L=(th,en)=>language==='en'?en:th;
const metres=value=>Number.isFinite(value)
  ?`${new Intl.NumberFormat(language==='en'?'en':'th-TH',{maximumFractionDigits:1}).format(value)} ${L('ม.','m')}`
  :'—';
const labels=()=>({
  blocked:L('พื้นหรือผิวบังแนวตรง','Direct path blocked'),
  tight:L('แนวตรงผ่าน แต่ใกล้สิ่งบัง','Direct path clear, little clearance'),
  clear:L('แนวดูโล่ง ควรทดสอบ','Clear candidate · verify on site'),
  weak:L('กำลังรับที่ประเมินต่ำ','Low estimated signal'),
  unknown:L('ข้อมูลไม่พอ','Insufficient data'),
});
const colors={blocked:'#b9294f',tight:'#bb6d0a',clear:'#17765e',weak:'#bb6d0a',unknown:'#777386'};
const DEM='forest-demo-dem', DATA='forest-demo-features';
const LAYERS=['forest-demo-shade','forest-demo-canopy','forest-demo-shrub','forest-demo-masts','forest-demo-routes','forest-demo-issue','forest-demo-cover'];
const TERRAIN_EXAGGERATION=forestRelief;
const REGIONAL='field-regional-dem';
const GEM='https://developers.google.com/earth-engine/datasets/catalog/projects_climate-and-sustainability_assets_gem-15_v1';
const earth='https://developers.google.com/earth-engine/datasets/catalog/GOOGLE_SATELLITE_EMBEDDING_V1_ANNUAL';
export function mountForest3D({getMap,getPlan,prepareInspection,hillside=false,exampleKind,getFocus,onSelect,onHeightTrial,onReview,getCanopy,setCanopy}){
  const planner=document.querySelector('#planner');
  const toolbar=document.createElement('div');
  toolbar.className='forest-map-toolbar';toolbar.dataset.localized='';toolbar.hidden=true;
  toolbar.innerHTML='<span role="status"></span><button class="button small forest-closeup" type="button"></button><button class="button small forest-canopy" type="button"></button><button class="button small forest-inspection-toggle" type="button"></button><button class="button small forest-results" type="button"></button>';
  document.querySelector('.map-bar').after(toolbar);
  const legend=document.createElement('details');
  legend.className='forest-map-legend';legend.hidden=true;
  legend.open=false;
  legend.innerHTML='<summary></summary><div class="forest-legend-body"></div>';
  document.querySelector('#map-wrap').append(legend);
  const panel=document.createElement('section');
  panel.className='forest-study';
  panel.dataset.localized='';
  panel.hidden=true;
  panel.innerHTML=`<div class="forest-study-head"><div><h2></h2><p></p></div><span class="forest-study-basis"></span></div>
    <p class="forest-study-progress" role="status"></p>
    <div class="forest-study-body" hidden>
      <div class="forest-study-summary"></div>
      <div class="forest-study-links" role="group"></div>
      <div class="forest-study-detail">
        <div><h3></h3><p class="forest-study-numbers"></p><p class="forest-study-next"></p></div>
        <button class="button small forest-locate" type="button" hidden></button>
      </div>
      <div class="forest-study-actions"><label class="forest-study-height"><span></span>
        <input type="range" min="0" max="10" step="0.5" value="0" aria-describedby="forest-height-feedback"><output></output>
      </label><button class="button small forest-inspect" type="button" aria-pressed="true"></button></div>
      <p class="height-feedback" id="forest-height-feedback"></p>
      <p class="forest-study-point" aria-live="polite"></p>
      <p class="forest-study-method"></p>
    </div>`;
  (planner.querySelector('#pilot-banner')||planner.querySelector('.planner-stage')).after(panel);
  const $=selector=>panel.querySelector(selector);
  const sensorChoices=$('.forest-study-links');
  if(exampleKind==='forest'){
    sensorChoices.classList.add('demo-sensor-choices');
    document.querySelector('#map-wrap').after(sensorChoices);
  }
  const note=document.querySelector('#map-3d-note');
  note.dataset.localized='';
  const exampleLink=document.createElement('a');
  exampleLink.className='forest-example-link';exampleLink.dataset.localized='';
  exampleLink.href='./?example=forest&view=3d#planner';
  note.after(exampleLink);
  let enabled=false,data,request,error=false,links=[],cells,vegetation=[],focus='',preview=null,previewDirty=false,inspecting=false,point;
  let covered=false,cellKey='',woodlandPoint,treeCount=0,needsFrame=true,vegetationSource,hadMesh;
  let cameraMap,pendingCamera;
  toolbar.querySelector('.forest-closeup').onclick=()=>{
    const map=getMap();
    if(!map||!woodlandPoint)return;
    aimAt(map,woodlandPoint,19.15,58,-120);
    document.querySelector('#map-wrap').scrollIntoView({block:'center'});
  };
  toolbar.querySelector('.forest-results').onclick=onReview;
  toolbar.querySelector('.forest-canopy').onclick=()=>setCanopy(!getCanopy());

  function visibility(map,id,on){
    if(map.getLayer(id))map.setLayoutProperty(id,'visibility',on?'visible':'none');
  }

  function frame(map,p){
    aimAt(map,p,17.35,55,-100);
  }

  function aimAt(map,p,zoom,pitch,bearing){
    const center=[p.lon,p.lat],ground=map.queryTerrainElevation(center);
    const options={center,zoom,pitch,bearing};
    pendingCamera=ground>0?undefined:options;
    map.jumpTo({...options,elevation:ground||((p.ground??data.sample(p)?.ground??0)*forestRelief)});
  }

  function restore(){
    const map=getMap();
    if(!map?.getSource('field-plan'))return;
    if(cameraMap!==map){
      cameraMap=map;
      map.on('movestart',event=>{if(event.originalEvent)pendingCamera=undefined;});
      map.on('sourcedata',event=>{
        if(event.sourceId!==DEM||!pendingCamera||!enabled||planner.hidden)return;
        const elevation=map.queryTerrainElevation(pendingCamera.center);
        if(elevation>0){const options=pendingCamera;pendingCamera=undefined;map.jumpTo({...options,elevation});}
      });
    }
    if(!enabled||!data||!covered){
      pendingCamera=undefined;
      showTreeModels(map,'forest-plant-mesh','field-links',[],false,forestRelief);
      if(enabled&&data&&!covered){
        if(!map.getSource(REGIONAL))map.addSource(REGIONAL,regionalTerrain);
        if(map.getTerrain()?.source!==REGIONAL)map.setTerrain({source:REGIONAL,exaggeration:1});
      }else if([DEM,REGIONAL].includes(map.getTerrain()?.source))map.setTerrain(null);
      for(const layer of LAYERS)visibility(map,layer,false);
      visibility(map,'field-links',true);
      visibility(map,'field-obstacles-3d',enabled);
      return;
    }
    const {grid}=data;
    if(!map.getSource(DEM))map.addSource(DEM,forestTerrainSource(grid));
    if(map.getTerrain()?.source!==DEM){
      map.setTerrain({source:DEM,exaggeration:TERRAIN_EXAGGERATION});
    }
    if(needsFrame&&!planner.hidden)frameField();
    const mesh=showTreeModels(map,'forest-plant-mesh','field-links',cells.points,true,forestRelief,getCanopy());
    if(hadMesh!==mesh||!vegetation){vegetation=mesh?cells.patches:forestVegetationFeatures(cells);vegetationSource=undefined;hadMesh=mesh;}
    const features=forestFeatures(preview?.trial??getPlan(),links,[],focus);
    const source=map.getSource(DATA);
    if(source)source.setData(features);
    else{
      map.addSource(DATA,{type:'geojson',data:features});
      map.addSource('forest-dem-shading',forestTerrainSource(grid));
      map.addLayer({id:LAYERS[0],type:'hillshade',source:'forest-dem-shading',paint:{'hillshade-exaggeration':.62,
        'hillshade-shadow-color':'#284c35','hillshade-highlight-color':'#fff8dd'}},'field-area');
      const kind=value=>['==',['get','kind'],value];
      map.addSource('forest-tree-models',{type:'geojson',data:{type:'FeatureCollection',features:vegetation},maxzoom:18,tolerance:.15});
      addVegetationLayers(map,'forest-demo','forest-tree-models','field-links');
      vegetationSource=map.getSource('forest-tree-models');
      map.addLayer({id:LAYERS[3],type:'fill-extrusion',source:DATA,filter:['in',['get','kind'],['literal',['gateway','node']]],paint:{
        'fill-extrusion-color':['case',kind('gateway'),'#d7a333','#6958bf'],
        'fill-extrusion-height':['get','height'],'fill-extrusion-opacity':.94,
      }});
      map.addLayer({id:LAYERS[4],type:'line',source:DATA,filter:kind('route'),paint:{
        'line-color':['match',['get','status'],'blocked',colors.blocked,['tight','weak'],colors.tight,'clear',colors.clear,colors.unknown],
        'line-width':['case',['get','active'],5,3],'line-dasharray':[2,1.2],
      }},LAYERS[3]);
      map.addLayer({id:LAYERS[5],type:'circle',source:DATA,filter:kind('issue'),paint:{
        'circle-color':colors.blocked,'circle-radius':7,'circle-stroke-width':2,'circle-stroke-color':'#fff8ee',
      }});
    }
    if(vegetationSource!==map.getSource('forest-tree-models')){
      vegetationSource=map.getSource('forest-tree-models');
      vegetationSource.setData({type:'FeatureCollection',features:vegetation});
    }
    for(const layer of LAYERS)visibility(map,layer,!mesh||!['forest-demo-canopy','forest-demo-shrub'].includes(layer));
    emphasizeCanopy(map,'forest-demo',getCanopy());
    visibility(map,'field-links',false);
    visibility(map,'field-obstacles-3d',true);
  }

  function frameField(force=false){
    const map=getMap();
    if(!enabled||!covered||!map?.getSource('field-plan')||(!needsFrame&&!force)||planner.hidden)return false;
    needsFrame=false;
    map.resize();
    if(exampleKind==='forest'){
      const camera=woodlandFrame(map,getPlan());
      if(!camera)return false;
      aimAt(map,{lon:camera.center[0],lat:camera.center[1]},camera.zoom,camera.pitch,camera.bearing);
      return true;
    }
    const bounds=new window.maplibregl.LngLatBounds();
    getPlan().boundary.forEach(p=>bounds.extend([p.lon,p.lat]));
    const bearing=160;
    const camera=map.cameraForBounds(bounds,{bearing,padding:{left:36,right:36,top:30,bottom:70},maxZoom:hillside?16.2:17.8});
    if(!camera)return false;
    aimAt(map,{lat:camera.center.lat,lon:camera.center.lng},camera.zoom-.12,46,bearing);
    return true;
  }

  function drawPoint(){
    const readout=toolbar.querySelector('span');
    toolbar.classList.toggle('has-height-trial',Boolean(preview));
    if(preview&&!inspecting){
      readout.textContent=L('ทดลอง · ','Preview · ')+previewHeights(preview,language);
      return;
    }
    if(!point||!data){
      $('.forest-study-point').textContent=inspecting
        ?L('แตะพื้นแผนที่เพื่ออ่านระดับพื้นและระดับผิวตรงจุดนั้น','Tap the terrain to read ground and surface elevation.')
        :'';
      readout.textContent=inspecting
        ?L('แตะพื้นเพื่ออ่านความสูง','Tap the terrain for elevation')
        :cells?.insideCells?L(`ระดับพื้น ${metres(cells.min)}–${metres(cells.max)} · ต่างระดับ ${metres(cells.max-cells.min)}`,
          `Ground ${metres(cells.min)}–${metres(cells.max)} · field relief ${metres(cells.max-cells.min)}`)
          :L('กำลังอ่านระดับพื้นที่','Reading field elevation');
      return;
    }
    const cell=data.sample(point);
    const name=[L('แนวไม้โดยประมาณ','Estimated tree cover'),L('พื้นที่เพาะปลูก','Cropland'),L('เขตสิ่งปลูกสร้าง','Built-up area'),
      L('พืชเตี้ยหรือพุ่มไม้ที่เป็นไปได้','Low vegetation or possible shrubs'),L('แหล่งน้ำ','Water')][data.cover(point)]
      ??L('ประเภทพื้นที่ยังไม่ชัด','Uncertain land cover');
    $('.forest-study-point').textContent=cell
      ?`${name} · ${L('ระดับพื้น','Ground')} ${metres(cell.ground)} · ${L('ผิวเหนือพื้น','Surface above ground')} ${metres(cell.surface-cell.ground)}`
      :L('จุดนี้ไม่มีข้อมูลความสูงในฉากตัวอย่าง','This point is outside the example elevation grid.');
    readout.textContent=$('.forest-study-point').textContent;
  }

  function drawDetail(){
    const link=links.find(l=>l.node.id===focus);
    const box=$('.forest-study-detail');
    box.hidden=!link;
    const feedback=$('#forest-height-feedback');
    feedback.hidden=!link;
    if(!link)return;
    const {profile,status,treeMeters,coverMeters}=link;
    feedback.textContent=t(link.node.name)+' · '+heightFeedback({analysis:profile,status},preview?.before.find(record=>record.node.id===focus),language);
    box.dataset.status=status;
    box.querySelector('h3').textContent=(preview?L('ผลทดลอง · ','Preview · '):'')+t(link.node.name)+' · '+labels()[status];
    $('.forest-study-numbers').textContent=[
      L('ระยะจากตัวรับ ','From receiver ')+formatLinkDistance(profile.d,language),
      link.score?L('คะแนนประเมิน ','Estimated score ')+link.score.value+'/10':'',
      profile.nodeElevationKnown?L(`ระดับพื้นจุดวัด ${metres(profile.nodeGround)}`,`Sensor ground ${metres(profile.nodeGround)}`):'',
      coverMeters>0?L(`แนวผ่านกลุ่มต้นไม้ประมาณ ${metres(treeMeters)} (จำแนกได้ ${metres(coverMeters)})`,
        `Approx. ${metres(treeMeters)} of tree cover (${metres(coverMeters)} classified)`):'',
      link.complete?L(`ระยะเผื่อสัญญาณต่ำสุด ${metres(profile.minimum)}`,`Minimum clearance ${metres(profile.minimum)}`):'',
    ].filter(Boolean).join(' · ');
    $('.forest-study-next').textContent=status==='clear'
      ?L('จุดนี้เหมาะเริ่มทดลองส่ง 100 แพ็กเก็ตด้วยอุปกรณ์จริง','Start here and send 100 packets with the actual devices.')
      :status==='weak'?L('ตรวจการตั้งค่าเสาอากาศและกำลังส่งก่อนลงทดสอบ','Check antenna and radio settings before testing.')
      :status==='unknown'?L('สำรวจระดับพื้นและสิ่งบังหน้างานก่อนสรุปตำแหน่ง','Survey the ground and obstacles before choosing a position.')
      :L(`จุดควรสำรวจอยู่ห่างตัวรับ ${metres(profile.worst.t*profile.d)} ตรงนี้ผิวสูงกว่าพื้นประมาณ ${metres(profile.worst.surface-profile.worst.terrain)}`,
        `Inspect the path ${metres(profile.worst.t*profile.d)} from the receiver. The surface there is about ${metres(profile.worst.surface-profile.worst.terrain)} above ground.`);
    const locate=$('.forest-locate');
    locate.hidden=!link.complete||profile.minimum>=0;
    locate.textContent=L('ดูจุดเสี่ยงบนแผนที่ ↑','Show risk on map ↑');
    locate.onclick=()=>{
      const p=profile.worst;
      point=p;drawPoint();
      const map=getMap();
      if(map)frame(map,p);
      document.querySelector('#map-wrap').scrollIntoView({block:'center'});
    };
  }

  function render(){
    exampleLink.textContent=L('ลองดูสวนชายป่าพร้อมต้นไม้ 3D →','Explore the woodland in 3D →');
    exampleLink.hidden=Boolean(exampleKind||covered);
    panel.hidden=!enabled||Boolean(data&&!covered);
    const active=enabled&&covered&&Boolean(cells),inspect=active&&inspecting;
    sensorChoices.hidden=!active;
    const resized=planner.hasAttribute('data-forest-active')!==active||planner.hasAttribute('data-forest-inspecting')!==inspect;
    toolbar.hidden=!active;
    legend.hidden=!active;
    planner.toggleAttribute('data-forest-active',active);
    planner.toggleAttribute('data-forest-inspecting',inspect);
    if(resized)requestAnimationFrame(()=>getMap()?.resize());
    if(!enabled){note.hidden=true;return;}
    note.hidden=false;
    note.textContent=data&&!covered?L('ภูมิประเทศ 3D · นอกขอบเขตข้อมูลแนวไม้ตัวอย่าง','3D terrain · Outside the example tree-cover area.'):data
      ?L(`ระดับพื้น ${metres(cells?.min)}–${metres(cells?.max)} · สีเขียวเข้มคือแนวไม้ สีเขียวอ่อนคือพืชเตี้ย/พุ่มไม้ที่เป็นไปได้ · ภาพขยาย ${TERRAIN_EXAGGERATION}×`,
        `Ground ${metres(cells?.min)}–${metres(cells?.max)} · dark green is estimated tree cover; light green is low vegetation/possible shrubs · visual relief ${TERRAIN_EXAGGERATION}×`)
      :error?L('เปิดข้อมูลภูมิประเทศ 3D ไม่สำเร็จ','3D terrain data unavailable')
        :L('กำลังเปิดฉากภูมิประเทศ 3D…','Opening the 3D terrain scene…');
    panel.querySelector('h2').textContent=hillside
      ? L('ทดสอบวาง LoRa บนเขา','Hillside LoRa placement test')
      : L('ทดสอบวาง LoRa ในสวนชายป่า','Forest LoRa placement test');
    $('.forest-study-head p').textContent=hillside
      ? L('ห้วยเขย่ง กาญจนบุรี · แปลงซ้อม 300 ไร่','Huai Khayeng, Kanchanaburi · 300-rai practice plot')
      : exampleKind==='forest'?L('ห้วยเขย่ง กาญจนบุรี · แปลงตัวอย่าง 10 ไร่','Huai Khayeng, Kanchanaburi · 10-rai example plot')
      : L('ห้วยเขย่ง กาญจนบุรี · ขอบเขตแปลงตามแผนของคุณ','Huai Khayeng, Kanchanaburi · Your planned field boundary');
    $('.forest-study-basis').textContent=L('ข้อมูลภูมิประเทศจากดาวเทียม','Satellite terrain');
    $('.forest-study-progress').textContent=error?L('เปิดข้อมูล 3D ไม่สำเร็จ สลับไป 2D แล้วลองใหม่','Could not load 3D data. Switch to 2D and retry.')
      :!data?L('กำลังอ่านระดับพื้นและระดับผิว…','Loading ground and surface elevations…'):'';
    $('.forest-study-body').hidden=!data;
    if(!active)return;
    const treeShare=cells?.insideCells?Math.round(100*cells.treeCells/cells.insideCells):0;
    const lowShare=cells?.insideCells?Math.round(100*cells.lowVegetationCells/cells.insideCells):0;
    legend.querySelector('summary').textContent=L('สีบนแผนที่ 3D','3D map key');
    legend.querySelector('.forest-legend-body').innerHTML=`<span><i class="legend-relief"></i>${cells.insideCells?L(`ต่ำ ${metres(cells.min)} · สูง ${metres(cells.max)} · ต่าง ${metres(cells.max-cells.min)}`,
        `Low ${metres(cells.min)} · High ${metres(cells.max)} · rise ${metres(cells.max-cells.min)}`):L('ไม่มีข้อมูลความสูงในแปลงนี้','No elevation coverage in this field.')}</span>
      ${cells.classifiedCells?`
      <span><i class="legend-tree"></i>${L(`แนวไม้โดยประมาณ · ${treeShare}%`,`Estimated tree cover · ${treeShare}%`)}</span>
      <span><i class="legend-shrub"></i>${L(`พืชเตี้ย / อาจเป็นพุ่ม · ${lowShare}%`,`Low plants / possible shrubs · ${lowShare}%`)}</span>`
      :`<span>${L('พื้นที่นี้ยังไม่มีข้อมูลพืชที่ยืนยันได้','No reliable vegetation classification here.')}</span>`}
      <small>${L(`โมเดลต้นไม้ในแปลง ${treeCount} จุด แต่ละทรงแทนแนวไม้ที่ดาวเทียมเห็น ตำแหน่งลำต้นจริงต้องสำรวจหน้างาน`,`${treeCount} tree models in this field. Each represents a satellite-classified patch. Confirm individual trunks on site.`)}</small>`;
    toolbar.querySelector('.forest-results').textContent=links.length?L('เช็กสัญญาณ →','Check signal →'):L('เพิ่มจุดวัด','Add a sensor');
    const canopyButton=toolbar.querySelector('.forest-canopy');
    canopyButton.textContent=L('เน้นเรือนยอด','Highlight canopy');
    canopyButton.setAttribute('aria-pressed',String(getCanopy()));
    canopyButton.hidden=!woodlandPoint;
    const closeup=toolbar.querySelector('.forest-closeup');
    closeup.textContent=L('ดูต้นไม้ใกล้ ๆ','View trees up close');
    closeup.hidden=!woodlandPoint;
    const ready=links.filter(l=>l.complete).length;
    const clear=links.filter(l=>l.status==='clear').length;
    $('.forest-study-summary').textContent=[
      cells.insideCells?L(`พื้นในแปลง ${metres(cells.min)} ถึง ${metres(cells.max)}`,`Plot elevation ${metres(cells.min)} to ${metres(cells.max)}`):'',
      L(`ประเมินแนวได้ ${ready} จาก ${links.length} แนว`,`Elevation available for ${ready} of ${links.length} links`),
      L(`แนวที่น่าเริ่มทดสอบ ${clear} จุด`,`${clear} clear test candidate${clear===1?'':'s'}`),
    ].filter(Boolean).join(' · ');
    const nav=sensorChoices;
    nav.setAttribute('aria-label',L('เลือกจุดวัด','Choose a sensor'));
    if(nav.children.length!==links.length||[...nav.children].some((button,i)=>button.dataset.node!==links[i].node.id)){
      nav.replaceChildren(...links.map(link=>{
        const button=document.createElement('button');
        button.type='button';button.dataset.node=link.node.id;
        button.onclick=()=>onSelect(link.node.id);
        return button;
      }));
    }
    [...nav.children].forEach((button,i)=>{
      const link=links[i];
      button.dataset.status=link.status;
      button.setAttribute('aria-pressed',String(link.node.id===focus));
      button.textContent=`${i+1}. ${t(link.node.name)} · ${formatLinkDistance(link.profile.d,language)} · `+
        (preview?L('ทดลอง ','Preview '):'')+(link.score?link.score.value+'/10':'—');
      button.title=labels()[link.status];
    });
    const height=$('.forest-study-height');
    height.querySelector('span').textContent=L('ลองเพิ่มความสูงเสาตัวรับ','Try raising the receiver mast');
    const savedHeight=getPlan().gateway.height,shownHeight=preview?.height??savedHeight;
    syncMastSlider(height.querySelector('input'),savedHeight,shownHeight);
    height.querySelector('input').setAttribute('aria-valuetext',metres(shownHeight));
    height.querySelector('output').textContent=`${metres(savedHeight)} → ${metres(shownHeight)}`;
    $('.forest-inspect').textContent=inspecting?L('กลับไปวางหมุด','Return to placing pins'):L('แตะดูความสูง','Inspect terrain');
    $('.forest-inspect').setAttribute('aria-pressed',String(inspecting));
    const inspectionToggle=toolbar.querySelector('.forest-inspection-toggle');
    inspectionToggle.textContent=inspecting?L('กลับไปวางหมุด','Return to placing pins'):L('แตะดูความสูง','Inspect terrain');
    inspectionToggle.setAttribute('aria-pressed',String(inspecting));
    $('.forest-study-method').innerHTML=
      `${L('แนวเส้นบนแผนที่คือแนวจากตัวรับไปจุดวัด คำนวณระยะเผื่อ 60% จากระดับผิวและความสูงเสาที่กำหนด ผลใช้เลือกจุดลงทดสอบ LoRa จริง',
        'Lines trace the links on the terrain. Clearance uses 60% of the first Fresnel zone, modeled surface elevations and planned mast heights. Confirm in the field.')}
      <a href="${GEM}" target="_blank" rel="noopener">GEM‑15 · 15 m</a> · <a href="${earth}" target="_blank" rel="noopener">AlphaEarth · 10 m</a>.
      ${L('GEM‑15 ผลิตโดย Google และ AlphaEarth ผลิตโดย Google กับ Google DeepMind','GEM‑15 is produced by Google. The AlphaEarth Foundations Satellite Embedding dataset is produced by Google and Google DeepMind.')}`;
    drawDetail();drawPoint();
  }

  function update(){
    if(!data||!enabled)return;
    const plan=getPlan();
    covered=coversForestField(data.grid,plan);
    if(!covered){cells=undefined;cellKey='';woodlandPoint=undefined;links=[];focus='';render();restore();return;}
    const key=JSON.stringify([plan.origin,plan.boundary]);
    if(key!==cellKey){
      cells=forestCells(data.grid,data.proj4,plan,data.cover);
      vegetation=undefined;
      const woodland=woodlandViewpoint(cells,plan);
      woodlandPoint=woodland.point;treeCount=woodland.count;
      cellKey=key;vegetationSource=undefined;
    }
    const sharedLinks=preview&&preview.trial.terrain?.sample===data.sample?preview.after:undefined;
    links=forestLinks(preview?.trial??plan,data.sample,data.cover,0,sharedLinks);
    previewDirty=false;
    const chosen=getFocus();
    if(links.some(link=>link.node.id===chosen))focus=chosen;
    else if(!links.some(link=>link.node.id===focus))focus=links[0]?.node.id??'';
    render();restore();
  }

  function setView(active){
    enabled=active;
    if(data&&active){update();return;}
    render();
    if(!active){restore();return;}
    if(request)return;
    error=false;
    request=Promise.all([loadForestTerrain(),loadForestCover().catch(()=>()=>null)])
      .then(([terrain,cover])=>{
        data={...terrain,cover};
        if(enabled)update();
      }).catch(()=>{error=true;render();}).finally(()=>{request=undefined;});
  }

  $('.forest-study-height input').oninput=event=>onHeightTrial(Number(event.target.value));
  function setInspectionMode(next){
    if(next===inspecting)return;
    if(next)prepareInspection();
    inspecting=next;point=undefined;render();
  }
  $('.forest-inspect').onclick=()=>setInspectionMode(!inspecting);
  toolbar.querySelector('.forest-inspection-toggle').onclick=()=>setInspectionMode(!inspecting);
  document.addEventListener('filedlink-languagechange',render);
  window.addEventListener('plan-updated',()=>{point=undefined;update();});
  window.addEventListener('hashchange',()=>{if(previewDirty&&!planner.hidden)update();});
  return {setView,restore,refreshCanopy(){render();restore();},showField:()=>frameField(true),hasFramed:()=>enabled&&covered&&!needsFrame,getFocusedNode:()=>enabled&&covered?focus:'',
    setPreview(value){
      preview=value;point=undefined;previewDirty=true;
      if(!planner.hidden)update();
    },
    focusNode(id){if(id!==focus&&links.some(link=>link.node.id===id)){focus=id;render();restore();}},
    leaveInspection(){if(inspecting){inspecting=false;point=undefined;render();}},
    inspect(p){if(!enabled||!inspecting||!covered)return false;point=p;drawPoint();return true;}};
}
