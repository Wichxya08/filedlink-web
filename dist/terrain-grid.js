const signed = value => value < 0 ? `m${-value}` : String(value);
const group = value => value < 0 ? signed(value) : `p${value}`;

export function terrainTiles([west,south,east,north]) {
  const tiles=[];
  for (let lat=Math.floor(south);lat<=Math.floor(north);lat++) {
    for (let lon=Math.floor(west);lon<=Math.floor(east);lon++) {
      const tile=`w${signed(lon)}s${signed(lat)}`;
      const folder=`${group(10*Math.floor(lat/10))}_${group(10*Math.floor(lon/10))}`;
      tiles.push({tile,folder,box:[Math.max(west,lon),Math.max(south,lat),Math.min(east,lon+1),Math.min(north,lat+1)]});
    }
  }
  return tiles;
}

export function terrainRegion(plan,focus) {
  const points=[...plan.boundary,plan.gateway,...plan.nodes];
  const extent=locations=>[
    Math.min(...locations.map(p=>p.lon)),Math.min(...locations.map(p=>p.lat)),
    Math.max(...locations.map(p=>p.lon)),Math.max(...locations.map(p=>p.lat)),
  ];
  let box=extent(points);
  const span=([w,s,e,n])=>Math.max(e-w,n-s);
  if (span(box)>.085) box=extent(focus?[plan.gateway,focus]:[plan.gateway]);
  if (span(box)>.085 || box[0]<-179 || box[2]>=180 || box[1]<-60 || box[3]>=84) return null;
  return box;
}

export const padTerrainRegion=([w,s,e,n])=>[w-.0015,s-.0015,e+.0015,n+.0015];
export const coversTerrainRegion=(outer,inner)=>Boolean(outer&&inner&&outer[0]<=inner[0]&&outer[1]<=inner[1]&&outer[2]>=inner[2]&&outer[3]>=inner[3]);

export function terrainSections(samples) {
  const sections=[];
  samples.forEach((point,index)=>{
    const last=sections.at(-1);
    if (last&&last.known===point.hasElevation) {
      last.points.push(point);
    } else {
      const boundary=index?(samples[index-1].t+point.t)/2:0;
      if(last)last.to=boundary;
      sections.push({known:point.hasElevation,from:boundary,to:1,points:[point]});
    }
  });
  return sections;
}

export function utmDefinition(epsg) {
  const band=Math.floor(epsg/100),zone=epsg%100;
  if (![326,327].includes(band)||zone<1||zone>60) throw Error('Unsupported terrain projection');
  return `+proj=utm +zone=${zone} ${band===327?'+south ':''}+datum=WGS84 +units=m +no_defs`;
}

export function createTerrainSampler(grids,proj4) {
  const readers=grids.map(grid=>({grid,project:proj4('EPSG:4326',utmDefinition(grid.epsg)).forward}));
  const cache=new Map();
  return ({lat,lon})=>{
    const key=`${lat.toFixed(7)},${lon.toFixed(7)}`;
    if (cache.has(key)) return cache.get(key);
    let sample=null;
    for (const {grid,project} of readers) {
      const [w,s,e,n]=grid.box;
      if (lon<w || lon>e || lat<s || lat>n) continue;
      const [x,y]=project([lon,lat]);
      const col=Math.floor((x-grid.left)/15),row=Math.floor((grid.top-y)/15);
      if (col<0||row<0||col>=grid.width||row>=grid.height) continue;
      const i=row*grid.width+col,ground=grid.ground[i],surface=grid.surface[i];
      if (Number.isFinite(ground)&&Number.isFinite(surface)&&ground>=-500&&ground<10000&&surface>=-500&&surface<10000) {
        sample={ground,surface:Math.max(ground,surface)};
        break;
      }
    }
    if (cache.size>=24000) cache.clear();
    cache.set(key,sample);
    return sample;
  };
}
