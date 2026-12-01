import {language} from './i18n.js';
import {forestCells,forestFeatures,forestLinks,forestVegetationFeatures} from './forest-3d-model.js?v=20261201';
import {addVegetationLayers} from './vegetation-layers.js';
import {forestTerrainSource,loadForestCover,loadForestTerrain} from './forest-data.js';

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
const TERRAIN_EXAGGERATION=2.4;
const GEM='https://developers.google.com/earth-engine/datasets/catalog/projects_climate-and-sustainability_assets_gem-15_v1';
const earth='https://developers.google.com/earth-engine/datasets/catalog/GOOGLE_SATELLITE_EMBEDDING_V1_ANNUAL';
export function mountForest3D({getMap,getPlan,prepareInspection,hillside=false}){
  const planner=document.querySelector('#planner');
  const toolbar=document.createElement('div');
  toolbar.className='forest-map-toolbar';toolbar.dataset.localized='';toolbar.hidden=true;
  toolbar.innerHTML='<span role="status"></span><button class="button small forest-inspection-toggle" type="button"></button><button class="button small forest-results" type="button"></button>';
  document.querySelector('.map-bar').after(toolbar);
  const legend=document.createElement('details');
  legend.className='forest-map-legend';legend.hidden=true;
  legend.open=window.matchMedia('(min-width: 760px)').matches;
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
        <input type="range" min="0" max="12" step="0.5" value="0"><output></output>
      </label><button class="button small forest-inspect" type="button" aria-pressed="true"></button></div>
      <p class="forest-study-point" aria-live="polite"></p>
      <p class="forest-study-method"></p>
    </div>`;
  document.querySelector('.planner-stage').after(panel);
  const $=selector=>panel.querySelector(selector);
  const note=document.querySelector('#map-3d-note');
  note.dataset.localized='';
  let enabled=false,data,request,error=false,links=[],cells,vegetation=[],focus='',extra=0,inspecting=true,point;
  let frameExample=new URLSearchParams(location.search).get('view')==='3d';
  toolbar.querySelector('.forest-results').onclick=()=>{
    panel.scrollIntoView({block:'start'});
    $('.forest-study-links button[aria-pressed="true"]')?.focus({preventScroll:true});
  };

  function visibility(map,id,on){
    if(map.getLayer(id))map.setLayoutProperty(id,'visibility',on?'visible':'none');
  }

  function frame(map,p){
    map.jumpTo({center:[p.lon,p.lat],zoom:17.35,pitch:62,bearing:-24,
      elevation:data.sample(p)?.ground??0});
  }

  function restore(){
    const map=getMap();
    if(!map?.getSource('field-plan'))return;
    if(!enabled||!data){
      if(map.getTerrain()?.source===DEM)map.setTerrain(null);
      for(const layer of LAYERS)visibility(map,layer,false);
      visibility(map,'field-links',true);
      visibility(map,'field-obstacles-3d',enabled);
      return;
    }
    const {grid}=data;
    if(!map.getSource(DEM))map.addSource(DEM,forestTerrainSource(grid));
    if(map.getTerrain()?.source!==DEM){
      map.setTerrain({source:DEM,exaggeration:TERRAIN_EXAGGERATION});
      if(frameExample){
        frameExample=false;
        map.once('idle',()=>{
          if(!enabled||map!==getMap()||point)return;
          const corners=getPlan().boundary;
          const lons=corners.map(p=>p.lon),lats=corners.map(p=>p.lat);
          map.fitBounds([[Math.min(...lons),Math.min(...lats)],[Math.max(...lons),Math.max(...lats)]],
            {pitch:60,bearing:-20,padding:55,maxZoom:hillside?15.2:16.8,duration:0});
        });
      }
    }
    const features=forestFeatures(getPlan(),links,vegetation,focus);
    const source=map.getSource(DATA);
    if(source)source.setData(features);
    else{
      map.addSource(DATA,{type:'geojson',data:features});
      map.addLayer({id:LAYERS[0],type:'hillshade',source:DEM,paint:{'hillshade-exaggeration':.9,
        'hillshade-shadow-color':'#284c35','hillshade-highlight-color':'#fff8dd'}},'field-area');
      const kind=value=>['==',['get','kind'],value];
      addVegetationLayers(map,'forest-demo',DATA,'field-links');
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
    for(const layer of LAYERS)visibility(map,layer,true);
    visibility(map,'field-links',false);
    visibility(map,'field-obstacles-3d',true);
  }

  function drawPoint(){
    const readout=toolbar.querySelector('span');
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
    if(!link)return;
    const {profile,status,treeMeters,coverMeters}=link;
    box.dataset.status=status;
    box.querySelector('h3').textContent=L(`จุดวัด ${link.index+1} · ` ,`Sensor ${link.index+1} · `)+labels()[status];
    $('.forest-study-numbers').textContent=[
      L(`ระยะ ${metres(profile.d)}`,`Distance ${metres(profile.d)}`),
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
    panel.hidden=!enabled;
    const active=enabled&&Boolean(data),inspect=active&&inspecting;
    const resized=planner.hasAttribute('data-forest-active')!==active||planner.hasAttribute('data-forest-inspecting')!==inspect;
    toolbar.hidden=!active;
    legend.hidden=!active;
    planner.toggleAttribute('data-forest-active',active);
    planner.toggleAttribute('data-forest-inspecting',inspect);
    if(resized)requestAnimationFrame(()=>getMap()?.resize());
    if(!enabled){note.hidden=true;return;}
    note.hidden=false;
    note.textContent=data&&!cells?.insideCells?L('นอกขอบเขตข้อมูลภูมิประเทศตัวอย่าง','Outside the example elevation coverage.'):data
      ?L(`ระดับพื้น ${metres(cells?.min)}–${metres(cells?.max)} · สีเขียวเข้มคือแนวไม้ สีเขียวอ่อนคือพืชเตี้ย/พุ่มไม้ที่เป็นไปได้ · ภาพขยาย ${TERRAIN_EXAGGERATION}×`,
        `Ground ${metres(cells?.min)}–${metres(cells?.max)} · dark green is estimated tree cover; light green is low vegetation/possible shrubs · visual relief ${TERRAIN_EXAGGERATION}×`)
      :error?L('เปิดข้อมูลภูมิประเทศ 3D ไม่สำเร็จ','3D terrain data unavailable')
        :L('กำลังเปิดฉากภูมิประเทศ 3D…','Opening the 3D terrain scene…');
    panel.querySelector('h2').textContent=hillside
      ? L('ทดสอบวาง LoRa บนเขา','Hillside LoRa placement test')
      : L('ทดสอบวาง LoRa ในสวนชายป่า','Forest LoRa placement test');
    $('.forest-study-head p').textContent=hillside
      ? L('ห้วยเขย่ง กาญจนบุรี · แปลงซ้อม 300 ไร่','Huai Khayeng, Kanchanaburi · 300-rai practice plot')
      : L('ห้วยเขย่ง กาญจนบุรี · แปลงตัวอย่าง 10 ไร่','Huai Khayeng, Kanchanaburi · 10-rai example plot');
    $('.forest-study-basis').textContent=L('ข้อมูลภูมิประเทศจากดาวเทียม','Satellite terrain');
    $('.forest-study-progress').textContent=error?L('เปิดข้อมูล 3D ไม่สำเร็จ สลับไป 2D แล้วลองใหม่','Could not load 3D data. Switch to 2D and retry.')
      :!data?L('กำลังอ่านระดับพื้นและระดับผิว…','Loading ground and surface elevations…'):'';
    $('.forest-study-body').hidden=!data;
    if(!data)return;
    const treeShare=cells?.insideCells?Math.round(100*cells.treeCells/cells.insideCells):0;
    const lowShare=cells?.insideCells?Math.round(100*cells.lowVegetationCells/cells.insideCells):0;
    legend.querySelector('summary').textContent=L('สีบนแผนที่ 3D','3D map key');
    legend.querySelector('.forest-legend-body').innerHTML=`<span><i class="legend-relief"></i>${cells.insideCells?L(`ต่ำ ${metres(cells.min)} · สูง ${metres(cells.max)} · ต่าง ${metres(cells.max-cells.min)}`,
        `Low ${metres(cells.min)} · High ${metres(cells.max)} · rise ${metres(cells.max-cells.min)}`):L('ไม่มีข้อมูลความสูงในแปลงนี้','No elevation coverage in this field.')}</span>
      ${cells.classifiedCells?`
      <span><i class="legend-tree"></i>${L(`แนวไม้โดยประมาณ · ${treeShare}%`,`Estimated tree cover · ${treeShare}%`)}</span>
      <span><i class="legend-shrub"></i>${L(`พืชเตี้ย / อาจเป็นพุ่ม · ${lowShare}%`,`Low plants / possible shrubs · ${lowShare}%`)}</span>`
      :`<span>${L('พื้นที่นี้ยังไม่มีข้อมูลพืชที่ยืนยันได้','No reliable vegetation classification here.')}</span>`}
      <small>${L('สีแสดงพื้นที่จากดาวเทียม รูปร่างพืชเป็นภาพประมาณ','Colors show satellite land cover. Plant shapes are approximate.')}</small>`;
    toolbar.querySelector('.forest-results').textContent=L('ดูผลแต่ละจุด ↓','See link results ↓');
    const ready=links.filter(l=>l.complete).length;
    const clear=links.filter(l=>l.status==='clear').length;
    $('.forest-study-summary').textContent=[
      cells.insideCells?L(`พื้นในแปลง ${metres(cells.min)} ถึง ${metres(cells.max)}`,`Plot elevation ${metres(cells.min)} to ${metres(cells.max)}`):'',
      L(`ประเมินแนวได้ ${ready} จาก ${links.length} แนว`,`Elevation available for ${ready} of ${links.length} links`),
      L(`แนวที่น่าเริ่มทดสอบ ${clear} จุด`,`${clear} clear test candidate${clear===1?'':'s'}`),
    ].filter(Boolean).join(' · ');
    const nav=$('.forest-study-links');
    nav.setAttribute('aria-label',L('เลือกจุดวัด','Choose a sensor'));
    if(nav.children.length!==links.length||[...nav.children].some((button,i)=>button.dataset.node!==links[i].node.id)){
      nav.replaceChildren(...links.map(link=>{
        const button=document.createElement('button');
        button.type='button';button.dataset.node=link.node.id;
        button.onclick=()=>{focus=link.node.id;render();restore();};
        return button;
      }));
    }
    [...nav.children].forEach((button,i)=>{
      const link=links[i];
      button.dataset.status=link.status;
      button.setAttribute('aria-pressed',String(link.node.id===focus));
      button.textContent=L(`จุดวัด ${i+1}`,`Sensor ${i+1}`)+` · ${metres(link.profile.d)}`;
      button.title=labels()[link.status];
    });
    const height=$('.forest-study-height');
    height.querySelector('span').textContent=L('ลองเพิ่มความสูงเสาตัวรับ','Try raising the receiver mast');
    height.querySelector('input').max=Math.min(12,100-getPlan().gateway.height);
    height.querySelector('input').value=extra;
    height.querySelector('output').textContent=`${metres(getPlan().gateway.height)} → ${metres(getPlan().gateway.height+extra)}`;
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

  function update({refreshCells=false}={}){
    if(!data||!enabled)return;
    const plan=getPlan();
    if(refreshCells||!cells){
      cells=forestCells(data.grid,data.proj4,plan,data.cover);
      vegetation=forestVegetationFeatures(cells);
    }
    links=forestLinks(plan,data.sample,data.cover,extra);
    if(!links.some(link=>link.node.id===focus))focus=links.at(-1)?.node.id??'';
    render();restore();
  }

  function setView(active){
    enabled=active;
    render();
    if(!active||data){if(data&&active)update({refreshCells:true});else restore();return;}
    if(request)return;
    error=false;
    request=Promise.all([loadForestTerrain(),loadForestCover()])
      .then(([terrain,cover])=>{
        data={...terrain,cover};
        if(enabled)update({refreshCells:true});
      }).catch(()=>{error=true;render();}).finally(()=>{request=undefined;});
  }

  $('.forest-study-height input').oninput=event=>{extra=Number(event.target.value);update();};
  function setInspectionMode(next){
    if(next===inspecting)return;
    if(next)prepareInspection();
    inspecting=next;point=undefined;render();
  }
  $('.forest-inspect').onclick=()=>setInspectionMode(!inspecting);
  toolbar.querySelector('.forest-inspection-toggle').onclick=()=>setInspectionMode(!inspecting);
  document.addEventListener('filedlink-languagechange',render);
  window.addEventListener('plan-updated',()=>{extra=0;point=undefined;update({refreshCells:true});});
  return {setView,restore,leaveInspection(){if(inspecting){inspecting=false;point=undefined;render();}},
    inspect(p){if(!enabled||!inspecting||!data)return false;point=p;drawPoint();return true;}};
}
