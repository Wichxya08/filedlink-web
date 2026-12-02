// Build the portable map's 10-m contours from the same ground grid as both
// link profiles. Intersections use cell centres and the grid's native UTM CRS.
import {readFileSync,writeFileSync} from 'node:fs';
import '../dist/vendor/terrain/proj4.js';
import {utmDefinition} from '../dist/terrain-grid.js';

const folder=new URL('../dist/forest-terrain/',import.meta.url);
const grid=JSON.parse(readFileSync(new URL('grid.json',folder),'utf8'));
const project=globalThis.proj4(utmDefinition(grid.epsg),'EPSG:4326').forward;
const levels=new Map();
function cell(row,col){
  return [grid.left+(col+.5)*15,grid.top-(row+.5)*15,grid.groundDm[row*grid.width+col]];
}
function contour(triangle){
  const heights=triangle.map(p=>p[2]);
  if(heights.includes(-32768))return;
  for(let z=Math.ceil(Math.min(...heights)/100)*100;z<Math.max(...heights);z+=100){
    const ends=[];
    for(let i=0;i<3;i++){
      const a=triangle[i],b=triangle[(i+1)%3];
      if((a[2]>z)===(b[2]>z))continue;
      const t=(z-a[2])/(b[2]-a[2]);
      ends.push(project([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]).map(v=>Number(v.toFixed(6))));
    }
    if(ends.length!==2||ends[0].every((v,i)=>v===ends[1][i]))continue;
    if(!levels.has(z))levels.set(z,[]);
    levels.get(z).push(ends);
  }
}
for(let row=0;row<grid.height-1;row++)for(let col=0;col<grid.width-1;col++){
  const a=cell(row,col),b=cell(row,col+1),c=cell(row+1,col+1),d=cell(row+1,col);
  contour([a,b,c]);contour([a,c,d]);
}
const features=[...levels].sort(([a],[b])=>a-b).map(([z,coordinates])=>({
  type:'Feature',properties:{metres:z/10},geometry:{type:'MultiLineString',coordinates},
}));
writeFileSync(new URL('contours.geojson',folder),JSON.stringify({type:'FeatureCollection',features}));
