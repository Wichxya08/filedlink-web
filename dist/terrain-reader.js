import {terrainTiles,utmDefinition} from './terrain-grid.js';

export function gemRasterUrl(folder,tile,layer) {
  const object=encodeURIComponent(`gem-15/${folder}/${tile}/${layer}/zall/mosaic.tif`);
  return `https://storage.googleapis.com/download/storage/v1/b/climate-and-sustainability/o/${object}?alt=media`;
}

export function createTerrainReader({fromUrl,proj4}) {
  const files=new Map();
  async function image(url,signal) {
    if (!files.has(url)) {
      if (files.size>=12) files.delete(files.keys().next().value);
      const open=fromUrl(url,{maxRanges:0,allowFullFile:false,credentials:'omit'},signal).then(tif=>tif.getImage());
      files.set(url,open);
      open.catch(()=>{if(files.get(url)===open)files.delete(url);});
    }
    return files.get(url);
  }

  return async function load(box,signal) {
    const results=await Promise.allSettled(terrainTiles(box).map(async ({folder,tile,box:tileBox})=>{
      const [dtm,dsm]=await Promise.all(['dtm','dsm'].map(layer=>image(gemRasterUrl(folder,tile,layer),signal)));
      const epsg=dtm.getGeoKeys().ProjectedCSTypeGeoKey;
      const [left,top]=dtm.getOrigin(), [sx,sy]=dtm.getResolution();
      const rasterWidth=dtm.getWidth(),rasterHeight=dtm.getHeight();
      if (sx!==15||sy!==-15||dsm.getWidth()!==rasterWidth||dsm.getHeight()!==rasterHeight||
          dsm.getGeoKeys().ProjectedCSTypeGeoKey!==epsg||dsm.getOrigin()[0]!==left||dsm.getOrigin()[1]!==top||
          dsm.getResolution()[0]!==sx||dsm.getResolution()[1]!==sy) throw Error('Terrain rasters use different grids');
      const project=proj4('EPSG:4326',utmDefinition(epsg));
      const [w,s,e,n]=tileBox;
      const corners=[[w,s],[w,n],[e,s],[e,n]].map(p=>project.forward(p));
      const columns=corners.map(([x])=>(x-left)/15),rows=corners.map(([,y])=>(top-y)/15);
      const x0=Math.max(0,Math.floor(Math.min(...columns))-2), y0=Math.max(0,Math.floor(Math.min(...rows))-2);
      const x1=Math.min(rasterWidth,Math.ceil(Math.max(...columns))+2), y1=Math.min(rasterHeight,Math.ceil(Math.max(...rows))+2);
      const width=x1-x0,height=y1-y0;
      if (width<1||height<1||width*height>540000) throw Error('Terrain window is outside limits');
      const options={window:[x0,y0,x1,y1],samples:[0],interleave:true,signal};
      const [ground,surface]=await Promise.all([dtm.readRasters(options),dsm.readRasters(options)]);
      return {source:{dtm:gemRasterUrl(folder,tile,'dtm'),dsm:gemRasterUrl(folder,tile,'dsm')},
        box:tileBox,epsg,left:left+x0*15,top:top-y0*15,width,height,ground,surface};
    }));
    if (signal?.aborted) throw signal.reason;
    const grids=results.filter(item=>item.status==='fulfilled').map(item=>item.value);
    if (!grids.length) throw Error('No satellite elevation was available for this area',{cause:results[0]?.reason});
    return grids;
  };
}
