import {calibratedCanopyLoss,radioCalibrationKey} from './canopy-calibration.js';
export const MAX_TREES=300;
const radians=Math.PI/180;
const metric=(p,o)=>({x:(p.lon-o.lon)*111320*Math.cos(o.lat*radians),y:(p.lat-o.lat)*111320});
const geographic=(x,y,o)=>({lat:o.lat+y/111320,lon:o.lon+x/(111320*Math.cos(o.lat*radians))});

export function newTree(position,id) {
  return {id,name:'Tree',...position,height:8,crownBase:2,crownRadiusX:3.5,crownRadiusY:3.5,
    rotation:0,trunkRadius:.15,density:'medium',wetness:'unknown',source:'assumed',surveyedAt:null,uncertaintyM:2};
}

export function validateTrees(trees=[]) {
  if(!Array.isArray(trees)||trees.length>MAX_TREES)throw Error('A plan supports up to 300 individual trees.');
  for(const tree of trees){
    if(!tree||typeof tree!=='object')throw Error('Check each tree record.');
    tree.uncertaintyM??=2;
    tree.surveyedAt??=null;
    const bounded=(key,min,max)=>Number.isFinite(tree[key])&&tree[key]>=min&&tree[key]<=max;
    if(typeof tree.id!=='string'||!tree.id||tree.id.length>79||typeof tree.name!=='string'||tree.name.length>40||
      !bounded('lat',-85,85)||!bounded('lon',-180,180)||!bounded('height',.5,80)||
      !bounded('crownBase',0,79)||tree.height-tree.crownBase<.2||
      !bounded('crownRadiusX',.2,30)||!bounded('crownRadiusY',.2,30)||
      !bounded('rotation',0,360)||!bounded('trunkRadius',.01,2)||!bounded('uncertaintyM',0,10)||
      (tree.source==='surveyed'&&!Number.isFinite(Date.parse(tree.surveyedAt??'')))||
      (tree.surveyedAt!==null&&tree.surveyedAt!==undefined&&(!Number.isFinite(Date.parse(tree.surveyedAt))||tree.source!=='surveyed'))||
      !['sparse','medium','dense'].includes(tree.density)||!['dry','wet','unknown'].includes(tree.wetness)||
      !['assumed','surveyed'].includes(tree.source))throw Error('Check tree height, crown size, position and source.');
  }
  if(new Set(trees.map(tree=>tree.id)).size!==trees.length)throw Error('Duplicate tree identifiers.');
  return trees;
}

// Intersect a finite 3D segment with an ellipsoid. Parameters are distances in metres.
export function ellipsoidInterval(from,to,center,radii,rotation=0) {
  const angle=rotation*radians,cos=Math.cos(angle),sin=Math.sin(angle);
  const local=p=>{const x=p.x-center.x,y=p.y-center.y;return {x:(x*cos+y*sin)/radii.x,y:(-x*sin+y*cos)/radii.y,z:(p.z-center.z)/radii.z};};
  const a=local(from),b=local(to),v={x:b.x-a.x,y:b.y-a.y,z:b.z-a.z};
  const A=v.x*v.x+v.y*v.y+v.z*v.z,B=2*(a.x*v.x+a.y*v.y+a.z*v.z),C=a.x*a.x+a.y*a.y+a.z*a.z-1;
  if(A<1e-14)return C<=0?[0,1]:null;
  const discriminant=B*B-4*A*C;
  if(discriminant<0)return null;
  const root=Math.sqrt(Math.max(0,discriminant));
  const start=Math.max(0,(-B-root)/(2*A)),end=Math.min(1,(-B+root)/(2*A));
  return end-start>1e-10?[start,end]:null;
}

export function unionIntervals(intervals) {
  const result=[];
  for(const [start,end] of intervals.slice().sort((a,b)=>a[0]-b[0])){
    const last=result.at(-1);
    if(last&&start<=last[1]+1e-10)last[1]=Math.max(last[1],end);
    else result.push([start,end]);
  }
  return result;
}

function sphereInterval(from,to,center,radius) {
  return ellipsoidInterval(from,to,center,{x:radius,y:radius,z:radius});
}

function trunkInterval(from,to,center,radius,ground,top) {
  const x=from.x-center.x,y=from.y-center.y,dx=to.x-from.x,dy=to.y-from.y;
  const A=dx*dx+dy*dy,B=2*(x*dx+y*dy),C=x*x+y*y-radius*radius;
  let start=0,end=1;
  if(A<1e-14){if(C>0)return null;}
  else{
    const disc=B*B-4*A*C;if(disc<0)return null;
    start=Math.max(start,(-B-Math.sqrt(disc))/(2*A));end=Math.min(end,(-B+Math.sqrt(disc))/(2*A));
  }
  const dz=to.z-from.z;
  if(Math.abs(dz)<1e-12){if(from.z<ground||from.z>top)return null;}
  else{const a=(ground-from.z)/dz,b=(top-from.z)/dz;start=Math.max(start,Math.min(a,b));end=Math.min(end,Math.max(a,b));}
  return end-start>1e-10?[start,end]:null;
}

export function canopyProfile(gateway,node,trees,sample,frequency,groundFallback=()=>0,calibrationRecords=[],radio=null) {
  const delta=metric(node,gateway),horizontal=Math.hypot(delta.x,delta.y);
  const from={x:0,y:0,z:(sample?.(gateway)?.ground??groundFallback(gateway))+gateway.height};
  const to={...delta,z:(sample?.(node)?.ground??groundFallback(node))+node.height};
  const length=Math.hypot(horizontal,to.z-from.z);
  const maxRadius=.6*Math.sqrt(299792458/(frequency*1e6)*length/4);
  const intervals=[],hits=[],nearby=[],trunkHits=[];
  let missingGround=false;
  for(const tree of trees??[]){
    const centerXY=metric(tree,gateway),projection=horizontal?Math.max(0,Math.min(1,(centerXY.x*delta.x+centerXY.y*delta.y)/(horizontal*horizontal))):0;
    const offset=Math.hypot(centerXY.x-projection*delta.x,centerXY.y-projection*delta.y);
    if(offset>Math.max(tree.crownRadiusX,tree.crownRadiusY,tree.trunkRadius)+maxRadius)continue;
    const cell=sample?.(tree);
    if(sample&&!cell){missingGround=true;continue;}
    const ground=cell?.ground??groundFallback(tree);
    const center={...centerXY,z:ground+(tree.height+tree.crownBase)/2};
    const uncertainty=tree.uncertaintyM??0;
    const radii={x:tree.crownRadiusX+uncertainty,y:tree.crownRadiusY+uncertainty,z:(tree.height-tree.crownBase)/2+uncertainty};
    if(trunkInterval(from,to,center,tree.trunkRadius,ground,ground+tree.crownBase))trunkHits.push(tree.id);
    const interval=ellipsoidInterval(from,to,center,radii,tree.rotation);
    if(interval){intervals.push(interval);hits.push({id:tree.id,name:tree.name,source:tree.source,density:tree.density,wetness:tree.wetness,start:interval[0],end:interval[1],depthM:(interval[1]-interval[0])*length,pathLengthM:length});}
    // A bounding sphere plus the maximum 60%-Fresnel radius is conservative.
    // It flags possible contact; it is not a Fresnel-volume occupancy estimate.
    const radius=Math.max(radii.x,radii.y,radii.z)+maxRadius;
    if(interval||trunkHits.includes(tree.id)||sphereInterval(from,to,center,radius))nearby.push(tree.id);
  }
  const union=unionIntervals(intervals),depthM=union.reduce((total,[a,b])=>total+(b-a)*length,0);
  const calibrated=calibratedCanopyLoss(hits,calibrationRecords,radioCalibrationKey(radio));
  return {status:missingGround?'unknown':nearby.length?'review':'clear',depthM,intervals:union,hits,
    possibleFresnelTrees:nearby,trunkHits,missingGround,method:'ellipsoid-union-v2-uncertainty-buffer',
    attenuationDb:calibrated.attenuationDb,calibration:calibrated.status,calibrationProfiles:calibrated.profiles,
    calibrationMethod:calibrated.method,calibrationOverlap:calibrated.overlap??null};
}

export function treeFootprint(tree,scale=1,segments=24) {
  const angle=tree.rotation*radians,c=Math.cos(angle),s=Math.sin(angle);
  const ring=Array.from({length:segments},(_,i)=>{
    const t=2*Math.PI*i/segments,x=tree.crownRadiusX*scale*Math.cos(t),y=tree.crownRadiusY*scale*Math.sin(t);
    const p=geographic(x*c-y*s,x*s+y*c,tree);
    return [p.lon,p.lat];
  });
  ring.push([...ring[0]]);return ring;
}

export function orchardFeatures(trees=[]) {
  return trees.flatMap(tree=>{
    const feature=(ring,properties)=>({type:'Feature',geometry:{type:'Polygon',coordinates:[ring]},properties:{id:tree.id,name:tree.name,...properties}});
    const slices=10,base=tree.crownBase,span=tree.height-base;
    const trunk={...tree,crownRadiusX:tree.trunkRadius,crownRadiusY:tree.trunkRadius};
    return [feature(treeFootprint(tree),{kind:'tree-footprint',source:tree.source}),
      feature(treeFootprint(trunk,1,12),{kind:'tree-trunk',base:0,height:base}),
      ...Array.from({length:slices},(_,i)=>{
        const middle=(i+.5)/slices,scale=Math.sqrt(1-(2*middle-1)**2);
        return feature(treeFootprint(tree,scale),{kind:'tree-crown',base:base+span*i/slices,height:base+span*(i+1)/slices,source:tree.source});
      })];
  });
}

export function orchardRows(origin,{rows=4,columns=5,spacing=9,bearing=0,defaults={}}={}) {
  if(!Number.isInteger(rows)||rows<1||!Number.isInteger(columns)||columns<1||rows*columns>100||
     !Number.isFinite(spacing)||spacing<2||spacing>40||!Number.isFinite(bearing))throw Error('Use 1–100 trees with 2–40 m spacing.');
  const angle=bearing*radians,c=Math.cos(angle),s=Math.sin(angle),trees=[];
  for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
    const x=(col-(columns-1)/2)*spacing,y=(row-(rows-1)/2)*spacing;
    trees.push({...newTree(geographic(x*c-y*s,x*s+y*c,origin),'tree-row-'+row+'-'+col),
      ...defaults,name:'Tree '+String(trees.length+1).padStart(2,'0'),source:'assumed'});
  }
  return validateTrees(trees);
}

export function treesToGeoJSON(trees=[]) {
  validateTrees(trees);
  return {type:'FeatureCollection',name:'FiledLink individual trees',features:trees.map(({lat,lon,...properties})=>
    ({type:'Feature',geometry:{type:'Point',coordinates:[lon,lat]},properties:{...properties,units:'metres',heightReference:'above-ground'}}))};
}

export function treesFromGeoJSON(data) {
  if(data?.type!=='FeatureCollection'||!Array.isArray(data.features)||data.features.length>MAX_TREES)throw Error('Use a GeoJSON FeatureCollection with up to 300 tree points.');
  const trees=data.features.map(feature=>{
    const p=feature?.properties,c=feature?.geometry?.coordinates;
    if(feature?.geometry?.type!=='Point'||!Array.isArray(c)||c.length<2||p?.units!=='metres'||p?.heightReference!=='above-ground')throw Error('Tree points must declare metre units and above-ground heights.');
    return {id:p.id,name:p.name,lon:c[0],lat:c[1],height:p.height,crownBase:p.crownBase,
      crownRadiusX:p.crownRadiusX,crownRadiusY:p.crownRadiusY,rotation:p.rotation,trunkRadius:p.trunkRadius,
      density:p.density,wetness:p.wetness,source:p.source,surveyedAt:p.surveyedAt??null,uncertaintyM:p.uncertaintyM??2};
  });
  return validateTrees(trees);
}
