import {language} from './i18n.js';
import {COVER_COLORS,coverCell,coverGrid,MIN_MODEL_SCORE,NO_COVER} from './obstacle-model.js';
import {createTerrainSampler} from './terrain-grid.js';

const L=(th,en)=>language==='en'?en:th;
const labels=()=>[
  L('กลุ่มต้นไม้','Tree cover'),L('พื้นที่เพาะปลูก','Cropland'),
  L('เขตสิ่งปลูกสร้าง','Built-up area'),L('ที่โล่งหรือพืชเตี้ย','Open ground / low vegetation'),
  L('แหล่งน้ำ','Water'),L('ยังแยกประเภทไม่ชัด','Uncertain'),
];
const color=rgb=>`rgb(${rgb.join(',')})`;
const UNKNOWN_COLOR=[138,138,150];
const LAYER='satellite-obstacle-overlay';
const round=n=>new Intl.NumberFormat(language==='en'?'en':'th-TH',{maximumFractionDigits:1}).format(n);

function overlayImage(result){
  const {width,height,classes,scores}=result;
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');
  const image=ctx.createImageData(width,height);
  for(let i=0;i<classes.length;i++){
    if(classes[i]===NO_COVER)continue;
    const rgb=scores[i]>=MIN_MODEL_SCORE?COVER_COLORS[classes[i]]:UNKNOWN_COLOR;
    image.data.set([...rgb,235],i*4);
  }
  ctx.putImageData(image,0,0);
  return canvas.toDataURL('image/png');
}

function terrainDescription(sample,point){
  if(!sample)return '';
  const height=sample(point);
  if(!height)return L('ไม่มีค่าความสูงสำหรับจุดนี้','No elevation estimate for this point.');
  const latStep=15/111320,lonStep=latStep/Math.cos(point.lat*Math.PI/180);
  const [west,east,south,north]=[
    {lat:point.lat,lon:point.lon-lonStep},{lat:point.lat,lon:point.lon+lonStep},
    {lat:point.lat-latStep,lon:point.lon},{lat:point.lat+latStep,lon:point.lon},
  ].map(sample);
  const slope=west&&east&&south&&north
    ?Math.atan(Math.hypot(east.ground-west.ground,north.ground-south.ground)/30)*180/Math.PI
    :null;
  const flat=slope===null?'':slope<5?L(' · ค่อนข้างราบ',' · Fairly flat'):slope>=15?L(' · ค่อนข้างชัน',' · Steep ground'):L(' · ลาดเอียง',' · Sloping ground');
  return L(`ระดับพื้น ${round(height.ground)} ม. · ผิวสูงกว่าพื้นประมาณ ${round(height.surface-height.ground)} ม.`,
           `Ground elevation ${round(height.ground)} m · Surface about ${round(height.surface-height.ground)} m above ground`)+flat;
}

export function mountObstacleMap({getViewer,prepareInspection}){
  const panel=document.createElement('section');
  panel.className='obstacle-map';
  panel.dataset.localized='';
  panel.innerHTML=`<div class="obstacle-map-head"><div><h2></h2><p></p></div><div>
    <button type="button" class="button small obstacle-scan"></button>
    <button type="button" class="button small obstacle-clear" hidden></button>
    </div></div><div class="obstacle-progress" role="status"></div>
    <div class="obstacle-result" hidden><div class="obstacle-key"></div>
    <div class="obstacle-picked" aria-live="polite"></div>
    <button type="button" class="button small obstacle-inspect" aria-pressed="false"></button>
    <details class="obstacle-sources"><summary></summary><p></p></details></div>`;
  document.querySelector('.map-bar').after(panel);
  const $=selector=>panel.querySelector(selector);
  const params=new URLSearchParams(location.search);
  const useExample=params.get('example')==='forest';
  let startExample=useExample&&params.get('scan')==='1';
  let worker,terrainWorker,revision=0,status='idle',result,image,point,sample,inspectMode=false,terrainLoading=false,projection,marker;

  function restore(){
    const map=getViewer();
    if(!map?.getSource('field-plan')||!image)return;
    const [w,s,e,n]=result.box;
    const coordinates=[[w,n],[e,n],[e,s],[w,s]];
    const source=map.getSource(LAYER);
    if(source){source.updateImage({url:image,coordinates});return;}
    map.addSource(LAYER,{type:'image',url:image,coordinates});
    map.addLayer({id:LAYER,type:'raster',source:LAYER,
      paint:{'raster-opacity':.67,'raster-fade-duration':0,'raster-resampling':'nearest'}},'field-area');
  }

  function render(){
    const map=getViewer();
    $('.obstacle-map-head h2').textContent=L('สำรวจสิ่งกีดขวางจากดาวเทียม','Satellite obstacle scan');
    $('.obstacle-map-head p').textContent=L('ซูมเข้าไปที่สวน แล้วกดสแกนเพื่อดูต้นไม้ สิ่งปลูกสร้าง และพื้นที่โล่ง','Zoom to your field, then scan to see trees, built-up areas and open ground.');
    $('.obstacle-scan').textContent=status==='loading'?L('กำลังสแกน…','Scanning…'):L('สแกนพื้นที่บนแผนที่','Scan this map area');
    $('.obstacle-scan').disabled=!map?.getSource('field-plan')||status==='loading';
    $('.obstacle-clear').hidden=!result&&status!=='loading';
    $('.obstacle-clear').textContent=status==='loading'?L('ยกเลิก','Cancel'):L('ซ่อนผล','Hide results');
    $('.obstacle-result').hidden=!result;
    $('.obstacle-progress').textContent=({
      loading:L('กำลังอ่านข้อมูลภาพดาวเทียมและจำแนกพื้นที่','Reading satellite data and classifying land cover…'),
      zoom:L('ซูมเข้าที่สวนอีกหน่อย แล้วกดสแกนอีกครั้ง','Zoom in closer to the field, then scan again.'),
      outside:L('รุ่นนี้เปิดใช้สำหรับพื้นที่ประเทศไทย','This version covers Thailand.'),
      timeout:L('ดาวเทียมตอบช้า ลองซูมเข้าแล้วสแกนอีกครั้ง','The satellite source took too long. Zoom in and try again.'),
      unavailable:L('เปิดข้อมูลพื้นที่นี้ไม่ได้ ลองซูมเข้าและสแกนอีกครั้ง','No satellite data could be read for this area. Zoom in and try again.'),
      empty:L('พื้นที่นี้ไม่มีข้อมูลที่โมเดลอ่านได้','No usable satellite pixels in this area.'),
    })[status]??'';
    if(!result)return;
    const names=labels();
    $('.obstacle-key').innerHTML=[...COVER_COLORS,UNKNOWN_COLOR].map((rgb,i)=>
      `<span><i style="background:${color(rgb)}"></i>${names[i]}</span>`).join('');
    $('.obstacle-inspect').textContent=inspectMode?L('กลับไปวางหมุด','Back to placing pins'):L('แตะจุดเพื่ออ่านผล','Inspect a point');
    $('.obstacle-inspect').setAttribute('aria-pressed',String(inspectMode));
    $('.obstacle-sources summary').textContent=L('ที่มาและข้อจำกัดของผลสแกน','Scan sources and limits');
    $('.obstacle-sources p').innerHTML=
      `${L('โมเดล FiledLink จำแนกพื้นที่ 10 ม. จากข้อมูลรายปี','FiledLink classifies 10 m land-cover cells from annual data')} ${result.year}.
      ${L('อาคารหลังเล็ก กำแพงแคบ และชนิดของอาคารอาจแยกไม่ได้','Small buildings and thin walls may be missed. Building types are unavailable.')}
      <a href="https://developers.google.com/earth-engine/datasets/catalog/GOOGLE_SATELLITE_EMBEDDING_V1_ANNUAL" target="_blank" rel="noopener">AlphaEarth</a>
      ${L('ผลิตโดย Google และ Google DeepMind','Foundations Satellite Embedding dataset is produced by Google and Google DeepMind.')}`;
    renderPoint();
  }

  function renderPoint(){
    const output=$('.obstacle-picked');
    if(!result)return;
    if(!point){
      output.textContent=inspectMode?L('แตะพื้นที่สีบนแผนที่เพื่อดูประเภทพื้นที่และความสูง','Tap a colored area to see its land cover and elevation.'):'';
      return;
    }
    const i=coverCell(result,point);
    if(i<0||result.classes[i]===NO_COVER){
      output.textContent=L('จุดนี้อยู่นอกผลสแกนหรือไม่มีข้อมูล','This point is outside the scan or has no satellite data.');
      return;
    }
    const score=result.scores[i],name=labels()[score>=MIN_MODEL_SCORE?result.classes[i]:5];
    const elevation=terrainLoading?L('กำลังอ่านความสูง…','Reading elevation…'):
      terrainDescription(sample,point)||L('ยังอ่านความสูงไม่ได้','Elevation is unavailable.');
    output.replaceChildren(Object.assign(document.createElement('strong'),{textContent:name}),
      Object.assign(document.createElement('span'),{textContent:elevation}));
  }

  function clear(){
    revision++;
    worker?.postMessage({id:revision});
    terrainWorker?.postMessage({id:revision,box:null});
    const map=getViewer();
    if(map?.getLayer(LAYER))map.removeLayer(LAYER);
    if(map?.getSource(LAYER))map.removeSource(LAYER);
    marker?.remove();marker=undefined;
    result=image=point=sample=undefined;
    inspectMode=terrainLoading=false;status='idle';
    render();
  }

  function setInspect(enabled){
    if(enabled)prepareInspection();
    inspectMode=enabled;
    render();
  }

  function scan(){
    const map=getViewer();
    if(!map?.getSource('field-plan'))return;
    const b=map.getBounds(),box=[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()];
    const grid=coverGrid(box);
    clear();
    if(!grid){
      const {lng,lat}=map.getCenter();
      status=lng<97||lng>106||lat<5.5||lat>21?'outside':'zoom';
      render();return;
    }
    worker??=new Worker(new URL('./obstacle-worker.js',import.meta.url));
    worker.onmessage=({data})=>{
      if(data.id!==revision)return;
      if(data.error){
        if(data.diagnostic)console.warn('Satellite obstacle scan',data.diagnostic);
        status=data.error;render();return;
      }
      if(!data.result.known){status='empty';render();return;}
      result=data.result;
      image=overlayImage(result);
      status='ready';
      restore();
      setInspect(true);
      elevation(revision,box);
    };
    worker.onerror=()=>{worker.terminate();worker=undefined;status='unavailable';render();};
    status='loading';render();
    worker.postMessage({id:revision,grid,useExample});
  }

  function elevation(id,box){
    terrainLoading=true;
    renderPoint();
    terrainWorker??=new Worker(new URL('./terrain-worker.js',import.meta.url));
    terrainWorker.onmessage=async({data})=>{
      if(data.id!==revision)return;
      try{
        if(!data.error){
          projection??=import('./vendor/terrain/proj4.js').then(()=>globalThis.proj4)
            .catch(error=>{projection=undefined;throw error;});
          const proj4=await projection;
          if(id!==revision)return;
          sample=createTerrainSampler(data.grids,proj4);
        }
      } catch {
        sample=undefined;
      } finally {
        if(id===revision){terrainLoading=false;renderPoint();}
      }
    };
    terrainWorker.onerror=()=>{terrainWorker.terminate();terrainWorker=undefined;terrainLoading=false;renderPoint();};
    terrainWorker.postMessage({id,box});
  }

  $('.obstacle-scan').onclick=scan;
  $('.obstacle-clear').onclick=clear;
  $('.obstacle-inspect').onclick=()=>setInspect(!inspectMode);
  document.addEventListener('filedlink-languagechange',render);
  render();
  return {
    restore(){
      restore();render();
      if(startExample){
        startExample=false;
        getViewer()?.once('idle',()=>{if(location.hash==='#planner'&&status==='idle')scan();});
      }
    },
    leave(){if(inspectMode)setInspect(false);},
    inspect(p){
      if(!inspectMode||!result)return false;
      point=p;
      const map=getViewer();
      if(map){
        if(!marker){
          const element=document.createElement('span');
          element.className='obstacle-pick-pin';
          element.setAttribute('aria-hidden','true');
          marker=new window.maplibregl.Marker({element}).setLngLat([p.lon,p.lat]).addTo(map);
        }else marker.setLngLat([p.lon,p.lat]);
      }
      renderPoint();return true;
    },
  };
}
