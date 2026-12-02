import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {demoVisit,resolveEntry} from './dist/demo-entry.js';
import {forestPlot} from './dist/field-pilot-model.js';
import {fieldTopoStyle} from './dist/forest-data.js';
import {inside} from './dist/model.js';

const origin='http://localhost:5180';
test('the normal start address, planner and signal deep links open the same three-sensor farm',()=>{
  for(const path of ['/','/#planner','/planner','/index.html','/project/','/project/#advisor','/advisor']){
    const url=resolveEntry(origin+path);
    assert.equal(url.searchParams.get('example'),'forest');
    assert.equal(url.hash,path.includes('advisor')?'#advisor':'#planner');
    assert.equal(url.pathname,new URL(origin+path).pathname);
  }
  const farm=forestPlot();
  assert.equal(farm.boundary.length,4);assert.equal(farm.nodes.length,3);
  assert.ok([farm.gateway,...farm.nodes].every(p=>inside(p,farm.boundary)));
});
test('personal plans, sensor records, other farms and explicit views retain their own routes',()=>{
  for(const path of ['/?plan=mine#planner','/?example=hill&view=3d#advisor','/?example=1#planner','/?example=forest&view=2d#planner','/#home'])
    assert.equal(resolveEntry(origin+path).href,origin+path);
  for(const path of ['/#data','/data','/#validation'])assert.equal(resolveEntry(origin+path).searchParams.get('plan'),'mine');
});
test('refresh restores one demo visit, while a new opening starts independently of previous edits',()=>{
  const values=new Map(),storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
  const history={state:{},replaceState(s){this.state=s;}};
  const first=demoVisit(history,storage,()=> 'first');
  first.write({focus:'node-3',canopy:true,plan:{nodes:[]}});
  history.state=null;first.mark(); // New in-page history entry on navigation to Check signal.
  assert.deepEqual(demoVisit(history,storage,()=>assert.fail()).read(),{focus:'node-3',canopy:true,plan:{nodes:[]}});
  history.state=null;assert.equal(demoVisit(history,storage,()=> 'second').read(),null);
});
test('the offline topographic basemap has 10-m contours at the farm and uses local data',()=>{
  const style=fieldTopoStyle();
  const contours=JSON.parse(readFileSync(new URL(style.sources.contours.data),'utf8'));
  assert.equal(style.version,8);assert.ok(contours.features.length>10);
  assert.ok(contours.features.every(f=>f.properties.metres%10===0&&f.geometry.type==='MultiLineString'));
  const boundary=forestPlot().boundary,points=new Set();
  for(const f of contours.features)for(const line of f.geometry.coordinates){
    if(line.some(([lon,lat])=>inside({lon,lat},boundary)))points.add(f.properties.metres);
  }
  assert.ok(points.size>=6);
});
