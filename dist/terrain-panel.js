import {language,t} from './i18n.js';
import {xy} from './model.js';
import {linkOutcome} from './visual-advice-model.js';
import {clearanceFeedback,syncMastSlider} from './height-feedback.js';
import {comparePlacementScore} from './placement-scores.js';
import {coversTerrainRegion,createTerrainSampler,padTerrainRegion,terrainRegion,terrainSections} from './terrain-grid.js';
import {formatLinkDistance} from './signal-overview-model.js';
import {terrainProvenance} from './terrain-provenance.js';

const L=(th,en)=>language==='en'?en:th;
const metres=n=>`${new Intl.NumberFormat(L('th-TH','en'),{maximumFractionDigits:1}).format(n)} ${L('ม.','m')}`;
const area=points=>{
  const origin=points[0],local=points.map(p=>xy(p,origin));
  return Math.abs(local.reduce((sum,a,i)=>{
    const b=local[(i+1)%local.length];
    return sum+a.x*b.y-b.x*a.y;
  },0))/3200;
};

function profileChart(current,trial,showOriginal) {
  const focus=trial??current,samples=focus.samples;
  const values=samples.filter(s=>s.hasElevation);
  if(!values.length)return '';
  const ray=focus.gatewayElevationKnown&&focus.nodeElevationKnown;
  const heights=values.flatMap(s=>[s.terrain,s.surface,s.top]);
  if(ray)heights.push(...samples.flatMap(s=>[s.los-.6*s.r,s.los+.6*s.r]));
  if(showOriginal&&current.gatewayElevationKnown&&current.nodeElevationKnown)heights.push(...current.samples.map(s=>s.los));
  const min=Math.floor(Math.min(...heights))-2;
  const max=Math.max(min+6,Math.ceil(Math.max(...heights))+2);
  const x=s=>60+s.t*650, y=h=>216-176*(h-min)/(max-min);
  const line=(samples,level)=>samples.map(s=>`${x(s).toFixed(1)},${y(level(s)).toFixed(1)}`).join(' ');
  const worst=focus.terrainStatus==='ready'&&focus.minimum<0?focus.worst:null;
  const sections=terrainSections(samples).map(({known,from,to,points})=>{
    if(!known)return `<rect x="${x({t:from})}" y="40" width="${650*(to-from)}" height="176" fill="url(#terrain-gap-pattern)"/>`;
    if(points.length===1){const p=points[0];return `<line x1="${x(p)}" x2="${x(p)}" y1="${y(p.surface)}" y2="216" stroke="#72957c" stroke-width="3"/>`;}
    const fill=`${x(points[0])},216 ${line(points,s=>s.terrain)} ${x(points.at(-1))},216`;
    const canopy=`${line(points,s=>s.surface)} ${line([...points].reverse(),s=>s.terrain)}`;
    return `<polygon points="${fill}" fill="#dcebd9"/><polygon points="${canopy}" fill="#ddbf82" opacity=".62"/>
      <polyline points="${line(points,s=>s.terrain)}" fill="none" stroke="#477958" stroke-width="2"/>
      <polyline points="${line(points,s=>s.top)}" fill="none" stroke="#a47835" stroke-width="2"/>`;
  }).join('');
  return `<svg class="terrain-chart" viewBox="0 0 744 250" role="img" aria-label="${L('กราฟตัดข้างระดับพื้นที่และแนว LoRa','Elevation profile and modeled LoRa path')}">
    <defs><pattern id="terrain-gap-pattern" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#eef0ed"/><path d="M-2 2l4-4M0 8l8-8M6 10l4-4" stroke="#cbd1cd" stroke-width="1"/></pattern></defs>
    <line x1="60" x2="710" y1="40" y2="40" class="terrain-gridline"/><text x="53" y="44" text-anchor="end">${Math.round(max)} m</text>
    <line x1="60" x2="710" y1="128" y2="128" class="terrain-gridline"/><text x="53" y="132" text-anchor="end">${Math.round((max+min)/2)} m</text>
    ${sections}
    ${ray?`<polygon points="${line(samples,s=>s.los+.6*s.r)} ${line([...samples].reverse(),s=>s.los-.6*s.r)}" fill="#7c6bb1" opacity=".15"/>
      ${showOriginal&&current.gatewayElevationKnown&&current.nodeElevationKnown?`<polyline points="${line(current.samples,s=>s.los)}" fill="none" stroke="#7d7c83" stroke-dasharray="5 5" stroke-width="2"/>`:''}
      <polyline points="${line(samples,s=>s.los)}" fill="none" stroke="#5c4295" stroke-width="2.5"/>`:''}
    ${worst?`<circle cx="${x(worst)}" cy="${y(worst.top)}" r="5" fill="#b64343" stroke="white" stroke-width="2"/>`:''}
    <line x1="60" x2="710" y1="216" y2="216" class="terrain-gridline"/><text x="53" y="220" text-anchor="end">${min} m</text>
    <text x="60" y="240">${L('ตัวรับ','Bridge')}</text><text x="710" y="240" text-anchor="end">${L('จุดวัด','Node')} · ${metres(focus.d)}</text>
  </svg>`;
}

export function mountTerrainPanel({getState,getFocus,getPreview,onChange,setHeight,onLocate,onSelect,reviewPreview,loadLocalTerrain}) {
  const panel=document.querySelector('#satellite-terrain');
  panel.innerHTML=`<div class="terrain-title"><div><h2></h2><p></p></div><span class="terrain-data-state"></span></div>
    <label class="terrain-sensor"><span></span><select></select></label>
    <p class="terrain-status" role="status"></p><button type="button" class="button quiet terrain-load" hidden></button>
    <section class="terrain-scores" id="terrain-score-comparison" aria-labelledby="terrain-score-title" hidden>
      <div class="terrain-score-heading"><h3 id="terrain-score-title"></h3><span class="terrain-score-delta" role="status"></span></div>
      <dl class="terrain-score-pair">
        <div data-layout="first"><dt></dt><dd><strong></strong><small></small></dd></div>
        <div data-layout="now"><dt></dt><dd><strong></strong><small></small></dd></div>
      </dl>
    </section>
    <div class="terrain-adjust" hidden>
      <label class="terrain-height"><span></span><input type="range" min="0" step="0.5" aria-describedby="terrain-score-comparison terrain-height-feedback"><output></output></label>
      <p class="height-feedback" id="terrain-height-feedback"></p>
    </div>
    <div class="terrain-result" hidden><p class="terrain-layout-status"></p><dl class="terrain-metrics"></dl><div class="terrain-chart-area"></div><p class="terrain-legend"></p>
    <p class="terrain-verdict" aria-live="polite"></p><button type="button" class="button quiet terrain-locate" hidden></button>
    <button type="button" class="button quiet terrain-review" hidden></button>
    </div><p class="terrain-source"></p><a class="terrain-example" href="./?example=forest#advisor" hidden></a>`;
  const $=selector=>panel.querySelector(selector);
  let worker,sample,loadedBox,requestBox,timer,forced=false,revision=0,id=0,status='idle',projection,optionsKey;
  const active=()=>['#advisor','#planner','#recommendations','#validation'].includes(location.hash);
  const enabled=plan=>forced||plan.mode==='flat';
  const context=()=>{
    const plan=getState();
    if(!enabled(plan))return undefined;
    const box=terrainRegion(plan,sensor(plan));
    const current=status==='ready'&&coversTerrainRegion(loadedBox,box);
    return {status:status==='ready'&&!current?'loading':status==='idle'?'loading':status,
      sample:current?sample:undefined,provenance:current?sample?.provenance:undefined,revision};
  };
  const sensor=plan=>plan.nodes.find(n=>n.id===getFocus())||plan.nodes[0];
  const cancel=()=>{clearTimeout(timer);timer=undefined;requestBox=undefined;id++;worker?.postMessage({id,box:null});};

  function changed(next,reader){
    if(next==='unavailable')requestBox=undefined;
    status=next;sample=reader;revision++;
    onChange();
    render();
  }

  function refresh(force=false) {
    if (!active()) { if(status==='loading'){cancel();status='idle';} return; }
    const plan=getState();
    if (!enabled(plan)||!plan.nodes.length) {
      if(status==='loading'){cancel();status='idle';}
      render();return;
    }
    const box=terrainRegion(plan,sensor(plan));
    if (!box) { if(status!=='uncovered'){cancel();changed('uncovered');} return; }
    if (!force && (coversTerrainRegion(loadedBox,box)&&status==='ready'||coversTerrainRegion(requestBox,box))) { render(); return; }
    cancel();
    requestBox=padTerrainRegion(box);
    changed('loading');
    const ticket=id;
    timer=setTimeout(async ()=>{
      try {
        const local=await loadLocalTerrain?.().catch(()=>null);
        if(ticket!==id)return;
        if(local&&coversTerrainRegion(local.grid.box,box)){
          loadedBox=local.grid.box;
          requestBox=undefined;
          changed('ready',local.sample);
          return;
        }
        projection??=import('./vendor/terrain/proj4.js').then(()=>globalThis.proj4).catch(error=>{projection=undefined;throw error;});
        const proj4=await projection;
        if(ticket!==id)return;
        if(!worker){
          worker=new Worker(new URL('./terrain-worker.js',import.meta.url));
          worker.onerror=error=>{
            if(location.hostname==='127.0.0.1')console.warn('Satellite raster worker',error.message);
            worker.terminate();worker=undefined;changed('unavailable');
          };
        }
        worker.onmessage=async ({data})=>{
          if(data.id!==id)return;
          if(data.error){if(data.diagnostic)console.warn('Satellite raster source',data.diagnostic);changed('unavailable');return;}
          const provenance=await terrainProvenance(data.grids).catch(()=>null);
          if(data.id!==id)return;
          if(!provenance){changed('unavailable');return;}
          const reader=createTerrainSampler(data.grids,proj4);
          reader.provenance=provenance;
          loadedBox=requestBox;
          requestBox=undefined;
          changed('ready',reader);
        };
        worker.postMessage({id:ticket,box:requestBox});
      } catch(error) {
        if(location.hostname==='127.0.0.1')console.warn('Satellite elevation setup',error.message);
        if(ticket===id)changed('unavailable');
      }
    },loadLocalTerrain?0:220);
  }

  function renderScores(plan,node,link,preview) {
    $('.terrain-scores').hidden=!node;
    if(!node)return;
    const {reference,initial,current,delta}=comparePlacementScore(plan,link);
    $('#terrain-score-title').textContent=L('คะแนนสัญญาณประเมิน','Estimated signal score');
    const heights=(receiver,sensor)=>L(`เสารับ ${metres(receiver)} · จุดวัด ${metres(sensor)}`,`Receiver ${metres(receiver)} · Sensor ${metres(sensor)}`);
    const scoreText=value=>value===null?'—':value+'/10';
    const first=$('[data-layout="first"]'),now=$('[data-layout="now"]');
    first.querySelector('dt').textContent=reference?.source==='saved'?L('แผนแรกที่มีบันทึก','Earliest saved layout'):L('ตอนวางครั้งแรก','First placement');
    first.querySelector('strong').textContent=scoreText(initial);
    first.querySelector('small').textContent=reference?heights(reference.receiverHeight,reference.sensorHeight):'';
    now.querySelector('dt').textContent=preview?L('หลังปรับ · กำลังทดลอง','After adjustment · Preview'):L('แผนปัจจุบัน','Current layout');
    now.querySelector('strong').textContent=scoreText(current);
    now.querySelector('small').textContent=heights(preview?.height??plan.gateway.height,link?.node.height??node.height);
    const badge=$('.terrain-score-delta');
    const direction=delta===null?'unknown':delta>0?'up':delta<0?'down':'same';
    badge.dataset.direction=direction;
    let difference=L('ข้อมูลยังไม่พอให้เทียบ','Cannot compare yet');
    if(delta===0)difference=L('คะแนนเท่าเดิม','No change');
    else if(delta!==null)difference=(delta>0?'+':'−')+Math.abs(delta)+L(' คะแนน',Math.abs(delta)===1?' point':' points');
    else if(current!==null)difference=L('ไม่มีคะแนนอ้างอิง','Reference unavailable');
    else if(initial!==null)difference=L('ยังประเมินแผนนี้ไม่ได้','Current score unavailable');
    if(badge.textContent!==difference)badge.textContent=difference;
  }

  function render() {
    if(location.hash!=='#advisor')return;
    const plan=getState(),node=sensor(plan), terrain=context(), state={...plan,terrain};
    const preview=getPreview();
    const baseline=preview?.before.find(link=>link.node.id===node?.id)??(node?linkOutcome(state,node):null);
    const a=baseline?.analysis;
    const trial=preview?.after.find(link=>link.node.id===node?.id);
    const proposed=trial?.analysis;
    renderScores(plan,node,trial??baseline,preview);
    const b=['ready','incomplete'].includes(proposed?.terrainStatus)?proposed:null;
    const focus=b??a;
    const known=focus?.samples?.filter(point=>point.hasElevation).length??0;
    const full=focus?.terrainStatus==='ready';
    const loading=Boolean(node&&terrain&&['loading','idle'].includes(status));
    $('.terrain-title h2').textContent=L('กราฟแนวสัญญาณจากดาวเทียม','Satellite link profile');
    $('.terrain-title p').textContent=`GEM‑15 · 15 m · ${new Intl.NumberFormat(L('th-TH','en'),{maximumFractionDigits:2}).format(area(plan.boundary))} ${L('ไร่','rai')}`;
    const tag=$('.terrain-data-state');
    tag.dataset.state=full?'ready':loading?'loading':'check';
    tag.textContent=full?L('ข้อมูลครบตามแนว','Full coverage'):loading?L('กำลังโหลด','Loading'):known?L('ข้อมูลบางช่วง','Partial coverage'):L('ยังไม่มีผล','No assessment');
    const selector=$('.terrain-sensor select');
    const labels=plan.nodes.map(n=>[n.id,t(n.name)]);
    const key=JSON.stringify(labels);
    if(key!==optionsKey){selector.replaceChildren(...labels.map(([id,name])=>new Option(name,id)));optionsKey=key;}
    $('.terrain-sensor span').textContent=L('เลือกจุดวัด','Select a sensor');
    $('.terrain-sensor').hidden=!node;
    selector.value=node?.id??'';
    const load=$('.terrain-load');
    load.hidden=!node||Boolean(terrain)&&!['unavailable','uncovered'].includes(status);
    load.textContent=terrain?L('ลองโหลดอีกครั้ง','Retry satellite data'):L('ใช้ข้อมูลดาวเทียม','Use satellite data');
    $('.terrain-status').textContent=!node?L('ปักจุดวัดบนแผนที่เพื่อเริ่มดูระดับพื้นที่','Place a sensor on the map to see the profile.'):!terrain?L('เปิดข้อมูลดาวเทียมเพื่อดูระดับจริงของพื้นที่ตัวอย่าง','Load satellite elevations for this example location.'):
      status==='loading'||status==='idle'?L('กำลังโหลดระดับพื้นและระดับผิวจากดาวเทียม…','Loading satellite ground and surface elevations…'):
      status==='unavailable'?L('โหลดข้อมูลพื้นที่นี้ไม่ได้ ลองใหม่หรือเลือกจุดอื่น','Elevation data could not be loaded here. Retry or try another location.'):
      focus?.invalid?L('เลือกแนวสัญญาณระหว่าง 1 ม. ถึง 5 กม.','Choose a link between 1 m and 5 km.'):
      !full&&known?L('แถบเทาคือช่วงที่ข้อมูลขาด ควรตรวจช่วงนั้นหน้างาน','Shaded sections have no elevation data. Check them in the field.'):
      !full?L('แนวนี้ไม่มีข้อมูลระดับที่ใช้ได้ ลองเลือกจุดวัดอื่น','No usable elevation along this path. Try another sensor.'):'';
    $('.terrain-result').hidden=!focus||focus.invalid||!terrain;
    $('.terrain-source').innerHTML=terrain?`<a href="https://developers.google.com/earth-engine/datasets/catalog/projects_climate-and-sustainability_assets_gem-15_v1" target="_blank" rel="noopener">GEM‑15 · 15 m</a> · ${L('ชุดข้อมูลทดลองของ Google จากภาพที่เก็บหลายช่วงเวลาถึงปี 2024','Experimental dataset built from imagery acquired through 2024. This dataset is produced by Google.')}`:'';
    const demo=$('.terrain-example');
    demo.hidden=full||known>0||loading||new URLSearchParams(location.search).has('example');
    demo.textContent=L('ดูตัวอย่างสวนชายป่า 10 ไร่ →','Try the 10-rai forest-edge example →');
    $('.terrain-adjust').hidden=!(terrain&&focus?.gatewayElevationKnown&&focus?.nodeElevationKnown);
    if(!focus||focus.invalid||!terrain)return;
    const layout=$('.terrain-layout-status');
    layout.textContent=b?L('แผนทดลอง · กราฟแสดงค่าหลังปรับ','Preview · This chart shows the trial layout'):
      preview?L('แผนปัจจุบัน · แผนทดลองยังไม่มีข้อมูลระดับที่ใช้ได้','Current plan · No usable elevation for the preview yet'):
      L('แผนปัจจุบัน','Current plan');
    const fmtDistance=analysis=>formatLinkDistance(analysis.d,L('th-TH','en'));
    const currentDistance=fmtDistance(a),trialDistance=b?fmtDistance(b):currentDistance;
    const value=[
      [L('พื้นตรงตัวรับ','Ground at bridge'),focus.gatewayElevationKnown?metres(focus.gatewayGround):'—'],
      [L('พื้นตรงจุดวัด','Ground at node'),focus.nodeElevationKnown?metres(focus.nodeGround):'—'],
      [L('ระยะจากตัวรับ','Link distance'),trialDistance===currentDistance?currentDistance:`${currentDistance} → ${trialDistance}`],
    ];
    $('.terrain-metrics').innerHTML=value.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    const showSavedPath=Boolean(b&&preview.moved<1&&a.gatewayElevationKnown&&a.nodeElevationKnown);
    $('.terrain-chart-area').innerHTML=known?profileChart(a,b,showSavedPath):'';
    const legend=L('เขียว พื้นดิน · ทอง ระดับผิว · ม่วง แนว LoRa','Green ground · Gold surface · Purple LoRa path');
    $('.terrain-legend').textContent=known?legend+(full?'':L(' · เทา ข้อมูลขาด',' · Gray no data'))+
      (showSavedPath?L(' · เส้นประคือแนวในแผนที่บันทึกอยู่',' · Dashes show the saved path'):''):'';
    const worst=focus.worst;
    $('.terrain-verdict').textContent=full?(b?L('แผนทดลอง · ','Preview · '):'')+(focus.minimum<0
      ? L(`อาจมีสิ่งบังที่ระยะ ${metres(worst.t*focus.d)} จากตัวรับ · ผิวสูงกว่าพื้นประมาณ ${metres(worst.surface-worst.terrain)} ตรงจุดนั้น`,`Possible obstruction ${metres(worst.t*focus.d)} from the bridge · Surface about ${metres(worst.surface-worst.terrain)} above ground there`)
      : L('แนวนี้ดูโล่งตามข้อมูลระดับพื้นที่ ลองยืนยันด้วยบอร์ดจริง','The modeled path is clear here. Verify with your LoRa devices.')):'';
    const locate=$('.terrain-locate');
    locate.hidden=!full||!(focus.minimum<0);
    locate.textContent=L('ดูจุดที่อาจบังบนแผนที่ ↑','Show possible obstruction on map ↑');
    locate.onclick=()=>onLocate(worst);
    const slider=$('.terrain-height input');
    syncMastSlider(slider,plan.gateway.height,preview?.height??plan.gateway.height);
    slider.setAttribute('aria-valuetext',metres(preview?.height??plan.gateway.height));
    $('#terrain-height-feedback').textContent=clearanceFeedback(trial??baseline,language);
    $('.terrain-height span').textContent=L('ลองปรับความสูงเสาตัวรับ','Try a different bridge height');
    $('.terrain-height output').textContent=preview?`${metres(plan.gateway.height)} → ${metres(preview.height)}`:metres(plan.gateway.height);
    const review=$('.terrain-review');
    review.hidden=!preview||location.hash!=='#advisor';
    review.textContent=L('เปรียบเทียบและใช้แผนทดลอง ↓','Compare and apply this preview ↓');
    review.onclick=()=>reviewPreview(node.id);
  }

  $('.terrain-load').onclick=()=>{forced=true;refresh(true);};
  $('.terrain-sensor select').onchange=event=>onSelect(event.target.value);
  $('.terrain-height input').oninput=event=>setHeight(Number(event.target.value));
  window.addEventListener('hashchange',()=>refresh());
  window.addEventListener('plan-updated',()=>refresh());
  window.addEventListener('terrain-updated',render);
  window.addEventListener('signal-focus',()=>refresh());
  window.addEventListener('signal-preview',render);
  document.addEventListener('filedlink-languagechange',render);
  return {context,refresh};
}
