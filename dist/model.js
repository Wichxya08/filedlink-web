import {dr124Radio,DR124_PROFILE,radioStatus} from './radio-profile.js';
import {validateBoundary} from './plan-geometry.js';
import {diffractionLoss} from './link-score.js';
import {canopyProfile,validateTrees} from './orchard-model.js';
import {validateCanopyRecords} from './canopy-calibration.js';
import {insideNoGo,validatePlacement} from './placement-model.js';

export const ORIGIN={lat:14.07,lon:100.60};
export const DEFAULT_RADIO=dr124Radio();
export function xy(p,o=ORIGIN){return {x:(p.lon-o.lon)*111320*Math.cos(o.lat*Math.PI/180),y:(p.lat-o.lat)*111320};}
export function ll(x,y,o=ORIGIN){return {lat:o.lat+y/111320,lon:o.lon+x/(111320*Math.cos(o.lat*Math.PI/180))};}
export function distance(a,b){const r=Math.PI/180,dlat=(b.lat-a.lat)*r,dlon=(b.lon-a.lon)*r;return 6371000*2*Math.asin(Math.min(1,Math.sqrt(Math.sin(dlat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dlon/2)**2)));}
export function ground(p,mode){if(mode!=='demo')return 0;const {x,y}=xy(p);return 4+24*Math.exp(-((x-25)**2/19000+(y-45)**2/42000))+4*Math.exp(-((x+230)**2/25000+(y+110)**2/16000));}
export function fresnel(f,d1,d2){return d1+d2>0?Math.sqrt((299792458/(f*1e6))*d1*d2/(d1+d2)):0;}
export function fspl(m,mhz){return 32.44+20*Math.log10(Math.max(m,1)/1000)+20*Math.log10(mhz);}
export function inside(p,polygon){let hit=false;for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){const a=polygon[i],b=polygon[j];if((a.lat>p.lat)!==(b.lat>p.lat)&&p.lon<(b.lon-a.lon)*(p.lat-a.lat)/(b.lat-a.lat)+a.lon)hit=!hit;}return hit;}
function pinCollection(plan,id){
  return ['nodes','obstacles','trees','receiverSites'].find(key=>plan[key]?.some(pin=>pin.id===id));
}

export function nextSensorName(nodes){
  const names=new Set(nodes.map(node=>node.name.trim().replace(/^Sensor\s+/i,'จุดวัด ')));
  let number=nodes.length+1;
  let name;
  do {
    name='จุดวัด '+String(number).padStart(2,'0');
    number++;
  } while(names.has(name));
  return name;
}

export function relocatePin(plan,id,{lat,lon}){
  const receiver=id===plan.gateway.id;
  const group=receiver?null:pinCollection(plan,id);
  if(!receiver&&!group)return plan;
  const point={lat,lon};
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||!inside(point,plan.boundary))throw Error('เลือกตำแหน่งใหม่ภายในขอบสวน');
  const linkedSite=group==='receiverSites'&&plan.gateway.siteId===id;
  if((receiver||linkedSite)&&insideNoGo(point,plan.noGoAreas))throw Error('ตำแหน่งนี้อยู่ในเขตห้ามติดตั้ง');
  const pin=receiver?plan.gateway:plan[group].find(pin=>pin.id===id);
  if(pin.lat===lat&&pin.lon===lon)return plan;
  const moved={...pin,...point};
  if(receiver){
    delete moved.siteId;
    return {...plan,gateway:moved};
  }
  const result={...plan,[group]:plan[group].map(other=>other.id===id?moved:other)};
  if(linkedSite)result.gateway={...plan.gateway,...point,height:moved.height};
  return result;
}

export function removePin(plan,id){
  if(id===plan.gateway.id)return plan;
  const group=pinCollection(plan,id);
  if(!group)return plan;
  const result={...plan,[group]:plan[group].filter(pin=>pin.id!==id)};
  if(group==='receiverSites'&&plan.gateway.siteId===id){
    result.gateway={...plan.gateway};
    delete result.gateway.siteId;
  }
  return result;
}
// Clip the link against the same local square used to draw an obstacle.
function obstacleInterval(g,n,o){
  const from=xy(g,o),to=xy(n,o),half=o.width/2;
  let start=0,end=1;
  for(const axis of ['x','y']){
    const delta=to[axis]-from[axis];
    if(Math.abs(delta)<1e-8){
      if(Math.abs(from[axis])>half)return null;
      continue;
    }
    const first=(-half-from[axis])/delta,last=(half-from[axis])/delta;
    start=Math.max(start,Math.min(first,last));
    end=Math.min(end,Math.max(first,last));
    if(start>end)return null;
  }
  return [start,end];
}

export function analyze(g,n,state){
  const d=distance(g,n);
  if(d>5000||d<1)return {invalid:true,d,reason:d>5000?'This prototype analyzes links up to 5 km. Move the equipment closer.':'Endpoints must be at least 1 metre apart.'};
  const sample=state.terrain?.sample;
  const source=state.terrain?.status;
  const start=sample?.(g),end=sample?.(n);
  let incomplete=Boolean(source&&(!start||!end));
  const gatewayGround=start?.ground??ground(g,state.mode),nodeGround=end?.ground??ground(n,state.mode);
  const a=gatewayGround+g.height,b=nodeGround+n.height;
  const steps=sample?Math.max(30,Math.ceil(d/7.5)):120;
  const sampleAt=new Set(Array.from({length:steps+1},(_,i)=>i/steps));
  const radiusScale=.6*Math.sqrt(299792458/(state.radio.freq*1e6)*d);
  const worstT=(1-(b-a)/Math.hypot(b-a,radiusScale))/2;
  sampleAt.add(worstT);
  const crossings=[];
  const clearanceAt=(t,height)=>a+(b-a)*t-radiusScale*Math.sqrt(t*(1-t))-height;
  for(const o of state.obstacles){
    const interval=obstacleInterval(g,n,o);
    if(!interval)continue;
    const [start,end]=interval;
    const center=(start+end)/2;
    const alongPath={lat:g.lat+(n.lat-g.lat)*center,lon:g.lon+(n.lon-g.lon)*center};
    const height=(sample?.(o)?.ground??sample?.(alongPath)?.ground??ground(o,state.mode))+o.height;
    const t=Math.max(start,Math.min(end,worstT));
    const directBlocked=height>=Math.min(a+(b-a)*start,a+(b-a)*end);
    crossings.push({id:o.id,name:o.name,height:o.height,start,end,t,top:height,clearance:clearanceAt(t,height),directBlocked});
    [start,end,t].forEach(value=>sampleAt.add(value));
  }
  let minimum=Infinity,blocked=false,worst=null;
  const samples=[...sampleAt].sort((x,y)=>x-y).map(t=>{
    const p={lat:g.lat+(n.lat-g.lat)*t,lon:g.lon+(n.lon-g.lon)*t};
    const cell=sample?.(p);
    if(sample&&!cell)incomplete=true;
    const terrain=cell?.ground??ground(p,state.mode),surface=cell?.surface??terrain;
    // Endpoints use mounting height over bare ground. Nearby raster pixels average an area.
    let top=sample&&(t*d<7.5||(1-t)*d<7.5)?terrain:surface,obstacle=false;
    for(const o of crossings){
      if(t>=o.start&&t<=o.end){top=Math.max(top,o.top);obstacle=true;}
    }
    const los=a+(b-a)*t,r=fresnel(state.radio.freq,d*t,d*(1-t)),clear=los-.6*r-top;
    if((t>0&&t<1)||obstacle){
      if(clear<minimum){minimum=clear;worst={...p,t,terrain,surface,top,clear};}
      if(top>=los)blocked=true;
    }
    return {t,terrain,surface,top,los,r,clear,obstacle,hasElevation:Boolean(cell)};
  });
  const rx=state.radio.tx+state.radio.txGain+state.radio.rxGain-state.radio.loss-fspl(d,state.radio.freq);
  const radioState=radioStatus(state.radio);
  const powerToleranceDb=state.radio.profile===DR124_PROFILE?1:0;
  const margin=radioState==='ready'?rx-state.radio.sensitivity-state.radio.fade-powerToleranceDb:null;
  const obstructions=crossings.filter(o=>o.clearance<0||o.directBlocked).sort((x,y)=>Number(y.directBlocked)-Number(x.directBlocked)||x.clearance-y.clearance);
  const terrainStatus=source==='ready'&&incomplete?'incomplete':source;
  const clearance=Math.min(...samples.filter(p=>p.r>0).map(p=>(p.los-p.top)/p.r));
  const lossDb=diffractionLoss(clearance);
  const canopy=canopyProfile(g,n,state.trees,sample,state.radio.freq,p=>ground(p,state.mode),state.canopyCalibration,state.radio);
  const canopyMeasured=canopy.status==='clear'||canopy.calibration==='calibrated'&&!canopy.missingGround&&
    !canopy.trunkHits.length&&canopy.possibleFresnelTrees.every(id=>canopy.hits.some(hit=>hit.id===id));
  canopy.scoringApplied=canopyMeasured&&canopy.status!=='clear';
  const canopyLossDb=canopyMeasured?(canopy.status==='clear'?0:canopy.attenuationDb):null;
  const modeledRx=incomplete||!Number.isFinite(canopyLossDb)?null:rx-lossDb-canopyLossDb;
  const modeledMargin=radioState==='ready'&&Number.isFinite(modeledRx)?modeledRx-state.radio.sensitivity-state.radio.fade-powerToleranceDb:null;
  return {d,rx,margin,modeledRx,modeledMargin,lossDb,powerToleranceDb,radioState,
    canopy,canopyLossDb,canopyUsable:canopyMeasured,
    minimum,blocked,samples,clear:minimum>=0&&!incomplete,obstructions,worst,gatewayGround,nodeGround,
    gatewayElevationKnown:Boolean(start),nodeElevationKnown:Boolean(end),terrainStatus};
}
export function example(){return {version:1,mode:'demo',origin:{...ORIGIN},radio:{...DEFAULT_RADIO},boundary:[ll(-400,-300),ll(400,-300),ll(400,300),ll(-400,300)],gateway:{id:'gateway',name:'Gateway',...ll(-260,-150),height:6},nodes:[{id:'node-1',name:'Soil node 01',...ll(260,170),height:2,target:null,targetZoneRadiusM:20,maxCableLengthM:10},{id:'node-2',name:'Weather node 02',...ll(-220,210),height:3,target:null,targetZoneRadiusM:20,maxCableLengthM:10}],obstacles:[{id:'obstacle-1',name:'Example tree belt',...ll(25,50),height:9,width:60,category:'trees'}],trees:[],canopyCalibration:[],receiverSites:[],noGoAreas:[],tests:[]};}
export function validate(s) {
  if (!s || s.version!==1 || !['demo','flat'].includes(s.mode)) throw Error('Unsupported plan format.');
  const point=p=>p&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=85&&Number.isFinite(p.lon)&&Math.abs(p.lon)<=180;
  const item=p=>point(p)&&typeof p.id==='string'&&p.id.length<80&&typeof p.name==='string'&&p.name.length<=40&&
    Number.isFinite(p.height)&&p.height>=.5&&p.height<=100;
  if (!item(s.gateway) || !Array.isArray(s.nodes) || s.nodes.length>30 || !s.nodes.every(item) ||
      !Array.isArray(s.obstacles) || s.obstacles.length>40 || !s.obstacles.every(o=>
        item(o)&&Number.isFinite(o.width)&&o.width>=2&&o.width<=300&&['building','trees','greenhouse'].includes(o.category))) {
    throw Error('Invalid equipment or obstacle data.');
  }
  for(const node of s.nodes){node.targetZoneRadiusM??=20;node.maxCableLengthM??=10;}
  s.trees??=[];s.canopyCalibration??=[];s.receiverSites??=[];s.noGoAreas??=[];
  validateBoundary(s.boundary);
  validateTrees(s.trees);
  validateCanopyRecords(s.canopyCalibration);
  validatePlacement(s);
  const ranges={freq:[100,6000],tx:[-30,40],sensitivity:[-160,-40],txGain:[-10,30],rxGain:[-10,30],loss:[0,30],fade:[0,50]};
  for (const [key,[low,high]] of Object.entries(ranges)) {
    if (key==='sensitivity' && s.radio?.[key]===null) continue;
    if (!Number.isFinite(s.radio?.[key]) || s.radio[key]<low || s.radio[key]>high) throw Error('Invalid radio assumptions.');
  }
  if (s.radio.profile===DR124_PROFILE) {
    if (s.radio.profileVersion!==1 || radioStatus(s.radio)==='configuration' ||
        !['datasheet','documented'].includes(s.radio.sensitivitySource) ||
        typeof s.radio.sensitivityEvidence!=='string' || s.radio.sensitivityEvidence.length>240 ||
        typeof s.radio.firmware!=='string' || s.radio.firmware.length>80 ||
        s.radio.txToleranceDb!==1) throw Error('Invalid DR124-12 configuration.');
  } else if (s.radio.profile && s.radio.profile!=='custom') {
    throw Error('Unsupported radio profile.');
  }
  const ids=[s.gateway,...s.nodes,...s.obstacles,...s.trees,...s.receiverSites,...s.noGoAreas,...s.canopyCalibration].map(o=>o.id);
  if (new Set(ids).size!==ids.length) throw Error('Duplicate equipment identifiers.');
  if (!Array.isArray(s.tests) || s.tests.length>1000) throw Error('Invalid field-test collection.');
  for (const test of s.tests) {
    if (!Number.isInteger(test.sent)||test.sent<1||test.sent>1e6||!Number.isInteger(test.received)||
        test.received<0||test.received>test.sent||!Number.isFinite(Date.parse(test.time))||
        typeof test.nodeName!=='string'||test.nodeName.length>40||typeof test.notes!=='string'||
        test.notes.length>500||typeof test.real!=='boolean'||
        test.rssi!==null&&(!Number.isFinite(test.rssi)||test.rssi< -180||test.rssi>0)||
        test.snr!==null&&(!Number.isFinite(test.snr)||test.snr< -40||test.snr>40)) {
      throw Error('Invalid field-test record.');
    }
  }
  return s;
}
