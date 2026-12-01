importScripts('./vendor/terrain/geotiff.js','./vendor/terrain/proj4.js');

const modules=Promise.all([import('./obstacle-model.js'),import('./terrain-grid.js')]);
let metadata,example;
let active;

async function getJSON(path){
  const response=await fetch(path,{signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error(`Cannot load ${path}`);
  return response.json();
}

function overlap(a,b){
  const intersection=[Math.max(a[0],b[0]),Math.max(a[1],b[1]),Math.min(a[2],b[2]),Math.min(a[3],b[3])];
  return intersection[0]<intersection[2]&&intersection[1]<intersection[3]?intersection:null;
}

async function tileWindow(tile,box,bands,url,proj4,utmDefinition,signal){
  const project=proj4('EPSG:4326',utmDefinition(tile.epsg));
  const [w,s,e,n]=box;
  const corners=[[w,s],[w,n],[e,s],[e,n]].map(point=>project.forward(point));
  const [left,bottom]=tile.utm;
  const columns=corners.map(([x])=>(x-left)/10);
  const rows=corners.map(([,y])=>(y-bottom)/10);
  const x0=Math.max(0,Math.floor(Math.min(...columns))-1);
  const y0=Math.max(0,Math.floor(Math.min(...rows))-1);
  const x1=Math.min(8192,Math.ceil(Math.max(...columns))+1);
  const y1=Math.min(8192,Math.ceil(Math.max(...rows))+1);
  if(x0>=x1||y0>=y1)return null;
  const tif=await self.GeoTIFF.fromUrl(url(tile.name),{allowFullFile:false,maxRanges:0,credentials:'omit'},signal);
  try{
    const image=await tif.getImage();
    const origin=image.getOrigin(),resolution=image.getResolution();
    if(origin[0]!==left||origin[1]!==bottom||resolution[0]!==10||Math.abs(resolution[1])!==10||
        image.getSamplesPerPixel()!==64)throw Error('Unexpected AlphaEarth raster grid');
    const pixels=await image.readRasters({window:[x0,y0,x1,y1],samples:bands,interleave:true,signal});
    if(pixels.length!==(x1-x0)*(y1-y0)*bands.length)throw Error('Incomplete AlphaEarth raster window');
    return {project,box,left:left+10*x0,bottom:bottom+10*y0,width:x1-x0,height:y1-y0,pixels};
  }finally{await tif.close?.();}
}

function exampleWindow(fixture,grid,coverCell,NO_COVER){
  const [w,s,e,n]=grid.box;
  const [fw,fs,fe,fn]=fixture.box;
  if(w<fw||s<fs||e>fe||n>fn)return null;
  const classes=new Uint8Array(grid.width*grid.height);
  const scores=new Uint8Array(classes.length);
  const values=atob(fixture.classes),confidence=atob(fixture.scores);
  let known=0;
  for(let row=0;row<grid.height;row++)for(let col=0;col<grid.width;col++){
    const lat=n-(row+.5)/grid.height*(n-s),lon=w+(col+.5)/grid.width*(e-w);
    const cell=coverCell(fixture,{lon,lat}),i=row*grid.width+col;
    classes[i]=cell>=0?values.charCodeAt(cell):NO_COVER;
    if(classes[i]!==NO_COVER){scores[i]=confidence.charCodeAt(cell);known++;}
  }
  return {...grid,classes,scores,known,year:fixture.year};
}

async function predict(grid,signal,useExample){
  const [{alphaEarthMedia,coverCell,coverClassifier,NO_COVER},{utmDefinition}]=await modules;
  metadata??=Promise.all([getJSON('./obstacle-model.json'),getJSON('./obstacle-tile-index.json')])
    .catch(error=>{metadata=undefined;throw error;});
  const [model,tiles]=await metadata;
  if(useExample){
    example??=getJSON('./obstacle-example.json').catch(()=>{example=undefined;return null;});
    const cached=await example;
    if(cached?.modelVersion===model.version){
      const window=exampleWindow(cached,grid,coverCell,NO_COVER);
      if(window)return window;
    }
  }
  const classify=coverClassifier(model);
  const bands=model.bandIndices;
  const selected=tiles.flatMap(tile=>{
    const shared=overlap(grid.box,tile.box);
    return shared?[{tile,shared}]:[];
  });
  const files=await Promise.allSettled(selected.map(({tile,shared})=>
    tileWindow(tile,shared,bands,alphaEarthMedia,self.proj4,utmDefinition,signal)));
  const windows=files.flatMap(file=>file.status==='fulfilled'&&file.value?[file.value]:[]);
  if(!windows.length)throw Error('No AlphaEarth data for this window',{cause:files.find(f=>f.status==='rejected')?.reason});
  const {width,height,box:[w,s,e,n]}=grid;
  const classes=new Uint8Array(width*height).fill(NO_COVER);
  const scores=new Uint8Array(classes.length);
  let known=0;
  for(let row=0;row<height;row++){
    const lat=n-(row+.5)/height*(n-s);
    for(let col=0;col<width;col++){
      const lon=w+(col+.5)/width*(e-w);
      for(const tile of windows){
        const [a,b,c,d]=tile.box;
        if(lon<a||lat<b||lon>c||lat>d)continue;
        const [x,y]=tile.project.forward([lon,lat]);
        const cx=Math.floor((x-tile.left)/10),cy=Math.floor((y-tile.bottom)/10);
        if(cx<0||cy<0||cx>=tile.width||cy>=tile.height)continue;
        const [label,score]=classify(tile.pixels,(cy*tile.width+cx)*bands.length);
        if(label===NO_COVER)continue;
        const i=row*width+col;
        classes[i]=label;scores[i]=score;known++;
        break;
      }
    }
  }
  return {...grid,classes,scores,known,year:model.source.inferenceYear};
}

self.onmessage=async({data:{id,grid,useExample}})=>{
  active?.abort();
  if(!grid)return;
  const job=new AbortController();
  active=job;
  const timer=setTimeout(()=>{
    job.abort();
    self.postMessage({id,error:'timeout'});
  },80000);
  try{
    const result=await predict(grid,job.signal,useExample);
    if(!job.signal.aborted)self.postMessage({id,result},[result.classes.buffer,result.scores.buffer]);
  }catch(error){
    if(!job.signal.aborted)self.postMessage({id,error:'unavailable',
      diagnostic:self.location.hostname==='127.0.0.1'?String(error?.cause??error):undefined});
  }finally{clearTimeout(timer);}
};
