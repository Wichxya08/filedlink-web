importScripts('./vendor/terrain/geotiff.js','./vendor/terrain/proj4.js');

const reader=import('./terrain-reader.js').then(({createTerrainReader})=>createTerrainReader({
  fromUrl:self.GeoTIFF.fromUrl,proj4:self.proj4,
}));
let current;
self.onmessage=async ({data:{id,box}})=>{
  current?.abort();
  if (!box) return;
  const job=new AbortController();
  current=job;
  const timeout=setTimeout(()=>{job.abort();self.postMessage({id,error:true});},30000);
  try {
    const load=await reader;
    const grids=await load(box,job.signal);
    if (!job.signal.aborted) self.postMessage({id,grids},grids.flatMap(grid=>[grid.ground.buffer,grid.surface.buffer]));
  } catch (error) {
    const diagnostic=self.location.hostname==='127.0.0.1'?String(error?.cause??error):undefined;
    if (!job.signal.aborted) self.postMessage({id,error:true,diagnostic});
  } finally { clearTimeout(timeout); }
};
