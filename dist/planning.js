import {analyze,inside,xy} from './model.js';
import {analysisContext} from './experiment-context.js';
import {insideNoGo,receiverSiteStatus,nodeTargetStatus} from './placement-model.js';

// Tests and UI selections must not change the identity of the physical plan.
export function planKey(s) {
  return JSON.stringify([s.gateway,s.nodes,s.obstacles,s.boundary,s.radio,s.mode,analysisContext(s)]);
}
export function compareSites(s) {
  if (s.terrain&&s.terrain.status!=='ready') return [];
  if (!s.nodes.length || s.nodes.some(n=>!inside(n,s.boundary)||nodeTargetStatus(n,s).status==='blocked')) return [];
  const b=s.boundary, ys=b.map(p=>p.lat), xs=b.map(p=>p.lon);
  const candidates=s.receiverSites.length?s.receiverSites.map(site=>({...site,siteId:site.id})):
    Array.from({length:25},(_,index)=>({lat:Math.min(...ys)+(Math.max(...ys)-Math.min(...ys))*(Math.floor(index/5)+1)/6,
      lon:Math.min(...xs)+(Math.max(...xs)-Math.min(...xs))*((index%5)+1)/6,height:s.gateway.height,siteId:null}));
  const results=[];
  for(const p of candidates) {
    if(!inside(p,b)||insideNoGo(p,s.noGoAreas)||s.obstacles.some(o=>{const q=xy(p,o);return Math.abs(q.x)<=o.width/2&&Math.abs(q.y)<=o.width/2;})) continue;
    const candidateGateway={...s.gateway,...p,height:p.height??s.gateway.height};
    const siteStatus=p.siteId?receiverSiteStatus(p,candidateGateway):{status:'unknown',reasons:['No field checks have been recorded for this candidate.']};
    if(siteStatus.status==='blocked')continue;
    const links=s.nodes.map(n=>({id:n.id,name:n.name,...analyze(candidateGateway,n,s)}));
    if(links.some(a=>a.invalid||a.radioState!=='ready'||(a.terrainStatus&&a.terrainStatus!=='ready'))) continue;
    results.push({...p,links,siteReadiness:siteStatus.status,siteReasons:siteStatus.reasons,
      clear:links.filter(a=>a.clear&&a.modeledMargin>=0&&a.canopyUsable).length,mean:links.reduce((sum,a)=>sum+a.d,0)/links.length});
  }
  return results.sort((a,b)=>Number(b.siteReadiness==='ready')-Number(a.siteReadiness==='ready')||b.clear-a.clear||a.mean-b.mean).slice(0,3);
}
export function currentChoice(s) {
  const c=s.choice;
  return c && typeof c.key==='string' && c.key===planKey(s) && Number.isInteger(c.rank) && c.rank>=1 && c.rank<=3 ? c : null;
}
