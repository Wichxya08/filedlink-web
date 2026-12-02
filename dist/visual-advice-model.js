import {analyze,inside,distance} from './model.js';
export function linkOutcome(s,n){
 const a=analyze(s.gateway,n,s);
 const status=!inside(s.gateway,s.boundary)||!inside(n,s.boundary)?'outside':a.invalid?'range':
   a.radioState!=='ready'||a.terrainStatus&&a.terrainStatus!=='ready'||!a.canopyUsable?'unknown':
   a.blocked?'blocked':!a.clear?'tight':a.modeledMargin<0?'weak':'trial';
 return {node:n,analysis:a,status,ready:status==='trial'};
}
export function previewPlan(s,{add=0,position=null}={}){
 const height=Math.min(100,Math.max(.5,s.gateway.height+Number(add||0)));
 const gateway={...s.gateway,height,...(position?{lat:position.lat,lon:position.lon}:{})};
 if(position?.siteId)gateway.siteId=position.siteId;
 else if(position && distance(s.gateway,gateway)>=0.25)delete gateway.siteId;
 const trial={...s,gateway};
 const before=s.nodes.map(n=>linkOutcome(s,n)),after=s.nodes.map(n=>linkOutcome(trial,n));
 return {trial,before,after,moved:distance(s.gateway,gateway),height,
  changed:height!==s.gateway.height||gateway.lat!==s.gateway.lat||gateway.lon!==s.gateway.lon,
  improved:after.filter((r,i)=>r.ready&&!before[i].ready).map(r=>r.node.id),
  worse:after.filter((r,i)=>!r.ready&&before[i].ready).map(r=>r.node.id)};
}

export function suggestAdjustment(s, positions = []) {
 const baseline=s.nodes.map(n=>linkOutcome(s,n));
 if(baseline.some(link=>link.status==='unknown'&&(link.analysis.radioState!=='ready'||
   link.analysis.terrainStatus&&link.analysis.terrainStatus!=='ready'||link.analysis.canopy?.missingGround)))return null;
 const ready=baseline.filter(link=>link.ready).length;
 if(ready===s.nodes.length)return null;
 const maxRaise=Math.min(10,100-s.gateway.height);
 const raises=[...new Set([0,2,4,6,8,10].map(value=>Math.min(value,maxRaise)))];
 let best=null;
 for(const position of [null,...positions]){
  const moved=position?distance(s.gateway,position):0;
  if(position&&moved<1)continue;
  for(const add of raises){
   if(!add&&!position)continue;
   const gateway={...s.gateway,height:s.gateway.height+add,...(position?{lat:position.lat,lon:position.lon}:{})};
   const trial={...s,gateway};
   const outcomes=s.nodes.map(n=>linkOutcome(trial,n));
   if(outcomes.some((link,i)=>baseline[i].ready&&!link.ready))continue;
   const next=outcomes.filter(link=>link.ready).length;
   if(next<=ready)continue;
   const better=!best||next>best.next||(next===best.next&&(
    Number(Boolean(position))<Number(Boolean(best.position))||
    Boolean(position)===Boolean(best.position)&&(add<best.add||add===best.add&&moved<best.moved)
   ));
   if(better)best={add,position,moved,ready,next,beforeLinks:baseline,afterLinks:outcomes};
  }
 }
 return best;
}
