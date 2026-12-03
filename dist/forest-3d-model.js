import {distance,inside,ll,xy} from './model.js';
import {coverCell,MIN_MODEL_SCORE,NO_COVER} from './obstacle-model.js';
import {createTerrainSampler,utmDefinition} from './terrain-grid.js';
import {linkOutcome} from './visual-advice-model.js';
import {estimateLinkScore} from './link-score.js';

export function forestElevation(grid,proj4){
  const decode=values=>Float32Array.from(values,v=>v===-32768?NaN:v/10);
  return createTerrainSampler([{...grid,ground:decode(grid.groundDm),surface:decode(grid.surfaceDm)}],proj4);
}

export function forestCover(grid){
  const classes=Uint8Array.from(atob(grid.classes),c=>c.charCodeAt(0));
  const scores=Uint8Array.from(atob(grid.scores),c=>c.charCodeAt(0));
  return p=>{
    const i=coverCell(grid,p);
    return i>=0&&classes[i]!==NO_COVER&&scores[i]>=MIN_MODEL_SCORE?classes[i]:null;
  };
}

function between(a,b,t){
  return {lon:a.lon+(b.lon-a.lon)*t,lat:a.lat+(b.lat-a.lat)*t};
}

export function forestLinks(plan,sample,cover,extraHeight=0,outcomes){
  const gateway={...plan.gateway,height:Math.min(100,plan.gateway.height+extraHeight)};
  const state={...plan,gateway,terrain:{status:'ready',sample}};
  return plan.nodes.map((node,index)=>{
    const {analysis:profile,status:outcome}=outcomes?.[index]??linkOutcome(state,node);
    if(profile.invalid)return {node,gateway,index,profile,status:'unknown',score:null,treeMeters:0,coverMeters:0,complete:false};
    const slices=Math.max(1,Math.ceil(profile.d/5));
    let known=0,trees=0;
    for(let i=0;i<slices;i++){
      const classification=cover(between(gateway,node,(i+.5)/slices));
      if(classification!==null)known++;
      if(classification===0)trees++;
    }
    const complete=profile.terrainStatus==='ready';
    const status=!complete||outcome==='outside'?'unknown':outcome==='trial'?'clear':outcome;
    return {node,gateway,index,status,profile,score:estimateLinkScore(profile,outcome),treeMeters:trees*profile.d/slices,
      coverMeters:known*profile.d/slices,complete};
  });
}

export function forestCells(grid,proj4,plan,cover){
  const toWgs84=proj4('EPSG:4326',utmDefinition(grid.epsg)).inverse;
  const points=[],strips=[];
  let min=Infinity,max=-Infinity,insideCells=0,classifiedCells=0,treeCells=0,lowVegetationCells=0;
  const corners=plan.boundary.map(p=>xy(p,plan.origin));
  const west=Math.min(...corners.map(p=>p.x))-95,east=Math.max(...corners.map(p=>p.x))+95;
  const south=Math.min(...corners.map(p=>p.y))-95,north=Math.max(...corners.map(p=>p.y))+95;
  for(let row=0;row<grid.height;row++)for(let col=0;col<grid.width;col++){
    const i=row*grid.width+col,ground=grid.groundDm[i]/10,surface=grid.surfaceDm[i]/10;
    const [lon,lat]=toWgs84([grid.left+(col+.5)*15,grid.top-(row+.5)*15]);
    const p={lon,lat},loc=xy(p,plan.origin);
    if(loc.x<west||loc.x>east||loc.y<south||loc.y>north)continue;
    const landCover=cover(p),tree=landCover===0,lowVegetation=landCover===3;
    if(inside(p,plan.boundary)&&grid.groundDm[i]!==-32768){
      min=Math.min(min,ground);max=Math.max(max,ground);insideCells++;
      if(landCover!==null)classifiedCells++;
      if(tree)treeCells++;
      if(lowVegetation)lowVegetationCells++;
      if(tree||lowVegetation){
        const kind=tree?'canopy-cover':'low-cover',last=strips.at(-1);
        if(last?.row===row&&last.end===col&&last.kind===kind)last.end=col+1;
        else strips.push({row,first:col,end:col+1,kind});
      }
    }
    const rise=surface-ground;
    const hasSurface=grid.groundDm[i]!==-32768&&grid.surfaceDm[i]!==-32768;
    if(hasSurface&&tree&&rise>=2)points.push({...p,ground,rise,kind:'canopy'});
    else if(hasSurface&&lowVegetation&&rise>=.6&&rise<=8)points.push({...p,ground,rise,kind:'shrub'});
  }
  const patches=strips.map(({row,first,end,kind})=>{
    const west=grid.left+first*15,east=grid.left+end*15,north=grid.top-row*15,south=north-15;
    const ring=[[west,north],[west,south],[east,south],[east,north],[west,north]].map(p=>toWgs84(p));
    return {type:'Feature',geometry:{type:'Polygon',coordinates:[ring]},properties:{kind}};
  });
  return {min,max,insideCells,classifiedCells,treeCells,lowVegetationCells,points,patches};
}

const pair=p=>[p.lon,p.lat];

function symbol(p,side,height,kind){
  const count=kind==='canopy'?12:kind==='shrub'?9:4;
  const radii=[.82,1,.9,.96,.79,1,.87,.98,.83,1,.91,.95];
  const coordinates=Array.from({length:count},(_,index)=>{
    const angle=(index/count)*Math.PI*2,rad=(side/2)*radii[index%radii.length];
    return pair(ll(Math.cos(angle)*rad,Math.sin(angle)*rad,p));
  });
  coordinates.push(coordinates[0]);
  return {type:'Feature',geometry:{type:'Polygon',coordinates:[coordinates]},properties:{kind,height}};
}

// One representative plant per classified cell with a resolved surface rise.
// These dimensions describe the illustration. RF analysis samples the original grid.
export function plantDimensions(p){
  const seed=Math.abs(Math.imul(Math.round(p.lon*1e6),73856093)^Math.imul(Math.round(p.lat*1e6),19349663))%65521;
  const angle=seed/65521*Math.PI*2;
  const shrub=p.kind==='shrub';
  const height=Math.min(shrub ? 4.2 : 25,Math.max(shrub ? .9 : 3,p.rise));
  const radius=shrub?Math.min(2.7,.8+.48*height):Math.min(5,.8+.47*height);
  return {height,radius,angle,tone:seed%3};
}

export function woodlandViewpoint(cells,plan){
  const trees=cells.points.filter(p=>p.kind==='canopy'&&inside(p,plan.boundary));
  const devices=[plan.gateway,...plan.nodes];
  let best,bestScore=-Infinity;
  for(const p of trees){
    const pinClearance=Math.min(24,...devices.map(n=>distance(n,p)));
    const neighbors=trees.filter(q=>q!==p&&distance(p,q)<28).length;
    const score=p.rise+.43*pinClearance+.7*neighbors-.07*distance(p,plan.origin);
    if(score>bestScore){best=p;bestScore=score;}
  }
  return {point:best,count:trees.length};
}

export function forestVegetationFeatures(cells){
  const foliage=[['#395e3d','#50844e','#80aa63'],['#315c46','#497b55','#75a46b'],['#4d673b','#63894b','#92ad61']];
  const shrubs=['#6c914e','#84a65b','#b0bb72'];
  const features=[...cells.patches];
  for(const p of cells.points){
    const {height,radius,angle,tone}=plantDimensions(p),shrub=p.kind==='shrub';
    const palette=shrub?shrubs:foliage[tone];
    const add=(at,diameter,base,top,color,part)=>{
      const f=symbol(at,diameter,top,p.kind);
      Object.assign(f.properties,{base,color,part});
      features.push(f);
    };
    if(!shrub)add(p,Math.max(.35,radius*.21),0,height*.54,'#775438','trunk');
    // Overlapping, offset lobes taper to a rounded top in the native 3D fallback.
    for(let i=0;i<4;i++){
      const dir=angle+i*Math.PI*2/3,side=i<3,offset=side?radius*.43:0;
      const at=ll(Math.cos(dir)*offset,Math.sin(dir)*offset,p);
      const low=shrub ? .04 : (side ? .34 : .48), high=side ? .78+.045*i : 1;
      const levels=[.60,1,.87,.52];
      levels.forEach((width,j)=>{
        const base=height*(low+(high-low)*j/levels.length);
        const top=height*(low+(high-low)*(j+1)/levels.length);
        add(at,radius*(side?1.18:1.42)*width,base,top,palette[j<1?0:j<3?1:2],'crown');
      });
    }
  }
  return features;
}

export function forestFeatures(plan,links,vegetation,focus){
  const features=[...vegetation];
  for(const p of [links[0]?.gateway??plan.gateway,...plan.nodes]){
    if(links.some(link=>link.complete&&(link.gateway.id===p.id||link.node.id===p.id)))features.push(symbol(p,1.4,p.height,p.id===plan.gateway.id?'gateway':'node'));
  }
  for(const link of links)features.push({type:'Feature',geometry:{type:'LineString',coordinates:[pair(link.gateway),pair(link.node)]},
    properties:{status:link.status,active:link.node.id===focus,kind:'route'}});
  const active=links.find(link=>link.node.id===focus);
  if(active?.complete&&active.profile.minimum<0){
    features.push({type:'Feature',geometry:{type:'Point',coordinates:pair(active.profile.worst)},properties:{kind:'issue'}});
  }
  return {type:'FeatureCollection',features};
}
