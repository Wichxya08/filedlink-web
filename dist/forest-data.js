import {forestCover,forestElevation} from './forest-3d-model.js';
import {terrainProvenance} from './terrain-provenance.js';

async function loadJSON(url){
  const response=await fetch(url,{signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('Forest scene data unavailable');
  return response.json();
}

let terrain,cover;

export const forestRelief=1.35;
export const fieldBearing=-148;
export function woodlandFrame(map,plan){
  const bounds=new window.maplibregl.LngLatBounds();
  [...plan.boundary,plan.gateway,...plan.nodes].forEach(p=>bounds.extend([p.lon,p.lat]));
  const camera=map.cameraForBounds(bounds,{bearing:fieldBearing,padding:{left:42,right:42,top:42,bottom:42},maxZoom:18.65});
  return camera&&{center:[camera.center.lng,camera.center.lat],zoom:camera.zoom-.16,pitch:44,bearing:fieldBearing};
}
export function fieldTopoStyle(){
  return {
    version:8,
    sources:{contours:{type:'geojson',data:new URL('./forest-terrain/contours.geojson',import.meta.url).href,
      attribution:'GEM-15 elevation data produced by Google'}},
    layers:[
      {id:'land',type:'background',paint:{'background-color':'#d5e1c9'}},
      {id:'field-contours',type:'line',source:'contours',paint:{
        'line-color':'#768d6b','line-opacity':['interpolate',['linear'],['zoom'],13,.18,16,.45,19,.60],
        'line-width':['case',['==',['%', ['get','metres'],50],0],1.35,.7],
      }},
    ],
  };
}
export const regionalTerrain={
  type:'raster-dem',encoding:'terrarium',tileSize:512,maxzoom:12,
  tiles:['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'],
  attribution:'<a href="https://mapterhorn.com/attribution/" target="_blank" rel="noopener">Mapterhorn terrain data</a>',
};

export function coversForestField(grid,plan){
  const [west,south,east,north]=grid.box;
  return [plan.gateway,...plan.boundary,...plan.nodes].every(p=>p.lon>=west&&p.lon<=east&&p.lat>=south&&p.lat<=north);
}

export function forestTerrainSource(grid){
  return {type:'raster-dem',encoding:'mapbox',
    tiles:[new URL('./forest-terrain/',import.meta.url).href+'{z}/{x}/{y}.png'],
    tileSize:grid.tileSize,minzoom:grid.tileMinZoom??grid.tileZoom,maxzoom:grid.tileZoom,bounds:grid.tileBounds,
    attribution:'GEM-15 elevation data produced by Google'};
}

export function loadForestTerrain(){
  terrain??=Promise.all([
    loadJSON('./forest-terrain/grid.json'),
    import('./vendor/terrain/proj4.js').then(()=>globalThis.proj4),
  ]).then(async ([grid,proj4])=>{
    const provenance=await terrainProvenance([grid]);
    const sample=forestElevation(grid,proj4);
    sample.provenance=provenance;
    return {grid,proj4,sample,provenance};
  })
    .catch(error=>{terrain=undefined;throw error;});
  return terrain;
}

export function loadForestCover(){
  cover??=loadJSON('./obstacle-example.json').then(forestCover)
    .catch(error=>{cover=undefined;throw error;});
  return cover;
}
