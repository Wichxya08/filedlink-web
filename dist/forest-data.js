import {forestCover,forestElevation} from './forest-3d-model.js?v=20261201';
import {terrainProvenance} from './terrain-provenance.js';

async function loadJSON(url){
  const response=await fetch(url,{signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('Forest scene data unavailable');
  return response.json();
}

let terrain,cover;

export function forestTerrainSource(grid){
  return {type:'raster-dem',encoding:'mapbox',
    tiles:[new URL('./forest-terrain/',import.meta.url).href+'{z}/{x}/{y}.png'],
    tileSize:grid.tileSize,minzoom:grid.tileZoom,maxzoom:grid.tileZoom,bounds:grid.tileBounds,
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
