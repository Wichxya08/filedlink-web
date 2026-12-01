import {validateBoundary} from './plan-geometry.js';

const point=p=>p&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=85&&Number.isFinite(p.lon)&&Math.abs(p.lon)<=180;
const states=['yes','no','unknown'];
const backhauls=['ethernet','wifi','cellular','none','unknown'];

export function pointInPolygon(p,polygon){
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const a=polygon[i],b=polygon[j];
    const cross=(p.lon-a.lon)*(b.lat-a.lat)-(p.lat-a.lat)*(b.lon-a.lon);
    const onSegment=Math.abs(cross)<=1e-10&&p.lon>=Math.min(a.lon,b.lon)-1e-10&&p.lon<=Math.max(a.lon,b.lon)+1e-10&&
      p.lat>=Math.min(a.lat,b.lat)-1e-10&&p.lat<=Math.max(a.lat,b.lat)+1e-10;
    if(onSegment)return true;
    if((a.lat>p.lat)!==(b.lat>p.lat)&&p.lon<(b.lon-a.lon)*(p.lat-a.lat)/(b.lat-a.lat)+a.lon)inside=!inside;
  }
  return inside;
}

export function distanceMeters(a,b){
  const r=Math.PI/180,dlat=(b.lat-a.lat)*r,dlon=(b.lon-a.lon)*r;
  return 6371000*2*Math.asin(Math.min(1,Math.sqrt(Math.sin(dlat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dlon/2)**2)));
}

export function validatePlacement(plan){
  plan.receiverSites??=[];plan.noGoAreas??=[];
  if(!Array.isArray(plan.receiverSites)||plan.receiverSites.length>50||!Array.isArray(plan.noGoAreas)||plan.noGoAreas.length>30)
    throw Error('A plan supports up to 50 receiver candidates and 30 no-go areas.');
  for(const site of plan.receiverSites){
    if(!site||typeof site.id!=='string'||!site.id||site.id.length>79||typeof site.name!=='string'||site.name.length>40||
      !point(site)||!Number.isFinite(site.height)||site.height<.5||site.height>100||!states.includes(site.power)||
      !backhauls.includes(site.backhaul)||!states.includes(site.access)||!Number.isFinite(site.mastLimitM)||site.mastLimitM<1||site.mastLimitM>100)
      throw Error('Check the receiver candidate, power, internet, access and mast-height values.');
  }
  for(const area of plan.noGoAreas){
    if(!area||typeof area.id!=='string'||!area.id||area.id.length>79||typeof area.name!=='string'||area.name.length>40)
      throw Error('Check each no-go area name and identifier.');
    validateBoundary(area.polygon);
    const edgesInside=area.polygon.every((start,index)=>{
      const end=area.polygon[(index+1)%area.polygon.length],length=distanceMeters(start,end),steps=Math.max(1,Math.ceil(length/5));
      return Array.from({length:steps+1},(_,step)=>step/steps).every(t=>pointInPolygon({lat:start.lat+(end.lat-start.lat)*t,lon:start.lon+(end.lon-start.lon)*t},plan.boundary));
    });
    if(!area.polygon.every(vertex=>pointInPolygon(vertex,plan.boundary))||!edgesInside)throw Error('Keep no-go areas inside the field boundary.');
  }
  for(const node of plan.nodes){
    node.targetZoneRadiusM??=20;node.maxCableLengthM??=10;
    if(!Number.isFinite(node.targetZoneRadiusM)||node.targetZoneRadiusM<1||node.targetZoneRadiusM>500||
      !Number.isFinite(node.maxCableLengthM)||node.maxCableLengthM<.1||node.maxCableLengthM>100)
      throw Error('Set the sensor target radius between 1 and 500 m and cable limit between 0.1 and 100 m.');
    if(node.target!==null&&node.target!==undefined&&(!point(node.target)||!pointInPolygon(node.target,plan.boundary)))throw Error('Place each sensor target inside the field boundary.');
  }
  if(!plan.trees.every(tree=>pointInPolygon(tree,plan.boundary)))throw Error('Place every surveyed tree inside the field boundary.');
  if(!plan.receiverSites.every(site=>pointInPolygon(site,plan.boundary)))throw Error('Place every receiver candidate inside the field boundary.');
  return plan;
}

export function insideNoGo(point,areas=[]){
  return areas.some(area=>pointInPolygon(point,area.polygon));
}

export function receiverSiteStatus(site,gateway){
  if(!site)return {status:'unknown',reasons:['No surveyed receiver site is linked to the current position.']};
  const reasons=[];
  if(site.power==='no')reasons.push('No power');
  if(site.backhaul==='none')reasons.push('No internet backhaul');
  if(site.access==='no')reasons.push('No access');
  if(gateway.height>site.mastLimitM)reasons.push('Antenna is above the feasible mast height');
  if(reasons.length)return {status:'blocked',reasons};
  const ready=site.power==='yes'&&site.backhaul!=='none'&&site.backhaul!=='unknown'&&site.access==='yes';
  return {status:ready?'ready':'review',reasons:ready?[]:['Confirm power, internet and maintenance access on site.']};
}

export function nodeTargetStatus(node,plan){
  if(!node.target)return {status:'unknown',distanceM:null,reason:'No intended sensor point has been marked.'};
  const distanceM=distanceMeters(node,node.target);
  if(!pointInPolygon(node.target,plan.boundary))return {status:'blocked',distanceM,reason:'The intended sensor point is outside the farm boundary.'};
  if(distanceM>node.targetZoneRadiusM)return {status:'blocked',distanceM,reason:'The LoRa node is outside the chosen sensor target zone.'};
  if(distanceM>node.maxCableLengthM)return {status:'blocked',distanceM,reason:'The connecting cable is longer than the allowed limit.'};
  return {status:'ready',distanceM,reason:'The node is in the target zone and within the cable limit.'};
}

const feature=(kind,geometry,properties={})=>({type:'Feature',geometry,properties:{kind,...properties}});
function circle(point,radius,segments=36){
  const ring=Array.from({length:segments},(_,i)=>{const angle=2*Math.PI*i/segments;
    const lat=point.lat+radius*Math.sin(angle)/111320;
    const lon=point.lon+radius*Math.cos(angle)/(111320*Math.cos(point.lat*Math.PI/180));
    return [lon,lat];});
  ring.push([...ring[0]]);return ring;
}
export function placementFeatures(plan){
  return [
    ...plan.noGoAreas.flatMap(area=>[
      feature('no-go-area',{type:'Polygon',coordinates:[[...area.polygon.map(p=>[p.lon,p.lat]),[area.polygon[0].lon,area.polygon[0].lat]]]}, {id:area.id,name:area.name}),
    ]),
    ...plan.receiverSites.map(site=>feature('receiver-site',{type:'Point',coordinates:[site.lon,site.lat]},
      {id:site.id,name:site.name,power:site.power,backhaul:site.backhaul,access:site.access})),
    ...plan.nodes.flatMap(node=>node.target?[
      feature('node-target-zone',{type:'Polygon',coordinates:[circle(node.target,node.targetZoneRadiusM)]},{id:node.id}),
      feature('node-target-line',{type:'LineString',coordinates:[[node.lon,node.lat],[node.target.lon,node.target.lat]]},{id:node.id}),
      feature('node-target',{type:'Point',coordinates:[node.target.lon,node.target.lat]},{id:node.id}),
    ]:[]),
  ];
}
