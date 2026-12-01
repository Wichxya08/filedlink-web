import {analyze,distance,inside} from './model.js';
import {sameAnalysisContext} from './experiment-context.js';

function geometry(p){return p&&[p.id,p.lat,p.lon,p.height];}
export function matchingTest(test,s,n){
  return test.real===true && matchingSetup(test,s,n);
}
export function matchingSetup(test,s,n){
  const p=test.snapshot;
  return test.nodeId===n.id && p &&
    JSON.stringify(geometry(p.gateway))===JSON.stringify(geometry(s.gateway)) &&
    JSON.stringify(geometry(p.node))===JSON.stringify(geometry(n)) &&
    JSON.stringify(p.radio)===JSON.stringify(s.radio) && p.mode===s.mode &&
    JSON.stringify(p.obstacles)===JSON.stringify(s.obstacles) && sameAnalysisContext(p,s);
}
export function assessPlan(s,target=95){
  target=Number.isFinite(target)?Math.min(100,Math.max(1,target)):95;
  return s.nodes.map(n=>{
    const a=analyze(s.gateway,n,s),outside=!inside(n,s.boundary)||!inside(s.gateway,s.boundary);
    const neighbours=s.nodes.filter(p=>p.id!==n.id).map(p=>({name:p.name,d:distance(n,p)})).sort((x,y)=>x.d-y.d);
    const scenarios=[2,4,6].filter(add=>s.gateway.height+add<=100).map(add=>{
      const height=s.gateway.height+add,r=analyze({...s.gateway,height},n,s);
      return {add,height,clear:!r.invalid&&r.clear&&r.radioState==='ready'&&r.modeledMargin>=0&&r.canopyUsable&&
        (!r.terrainStatus||r.terrainStatus==='ready'),minimum:r.invalid?null:r.minimum,margin:r.invalid?null:r.modeledMargin};
    });
    const tests=s.tests.filter(t=>matchingTest(t,s,n)).sort((x,y)=>Date.parse(y.time)-Date.parse(x.time));
    const latest=tests[0]||null,pdr=latest?100*latest.received/latest.sent:null;
    // Physical issues remain visible even when a manually recorded test passed.
    const status=outside||a.invalid?'invalid':a.radioState!=='ready'||a.terrainStatus&&a.terrainStatus!=='ready'||!a.canopyUsable?'unknown':
      a.blocked?'blocked':!a.clear?'clearance':a.modeledMargin<0?'margin':'trial';
    return {node:n,analysis:a,outside,nearest:neighbours[0]||null,scenarios,latest,pdr,target,status,
      evidence:latest?(pdr>=target?'met':'below'):'none',matchingTests:tests.length};
  });
}
