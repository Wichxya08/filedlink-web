function point(lat,lon,source){lat=Number(lat);lon=Number(lon);if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>85||Math.abs(lon)>180)throw Error('range');return {lat,lon,source};}
function pair(value,source){const m=String(value??'').trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);return m?point(m[1],m[2],source):null;}
export function parseMapLink(input){
  const raw=String(input).trim();if(raw.length>12000)throw Error('invalid');
  const direct=pair(raw,'coordinates');if(direct)return direct;
  let u;try{u=new URL(raw);}catch{throw Error('invalid');}
  if(u.protocol!=='https:'||u.username||u.password||u.port)throw Error('invalid');
  if(u.hostname==='maps.app.goo.gl'||(u.hostname==='goo.gl'&&u.pathname.startsWith('/maps/')))return {short:true,url:u.href};
  const allowed=['google.com','www.google.com','maps.google.com','google.co.th','www.google.co.th','maps.google.co.th'];
  if(!allowed.includes(u.hostname)||(!u.pathname.startsWith('/maps')&&!u.hostname.startsWith('maps.')))throw Error('invalid');
  if(u.pathname.startsWith('/maps/dir'))throw Error('route');
  for(const key of ['query','q']){const p=pair(u.searchParams.get(key),'pin');if(p)return p;}
  // Prefer the selected place's coordinates over the camera centre.
  let decoded;try{decoded=decodeURIComponent(u.pathname+u.search);}catch{throw Error('invalid');}
  const pin=decoded.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if(pin)return point(pin[1],pin[2],'pin');
  const at=decoded.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if(at)return point(at[1],at[2],'view');
  for(const key of ['center','ll']){const p=pair(u.searchParams.get(key),'view');if(p)return p;}
  throw Error('missing');
}
export function fieldAt(p,s){
  const dy=300/111320,dx=300/(111320*Math.cos(p.lat*Math.PI/180));
  if(Math.abs(p.lat)+dy>85||Math.abs(p.lon)+dx>180)throw Error('range');
  return {...s,mode:'flat',origin:{lat:p.lat,lon:p.lon},choice:null,
    boundary:[{lat:p.lat-dy,lon:p.lon-dx},{lat:p.lat-dy,lon:p.lon+dx},{lat:p.lat+dy,lon:p.lon+dx},{lat:p.lat+dy,lon:p.lon-dx}],
    gateway:{...s.gateway,lat:p.lat,lon:p.lon},nodes:[],obstacles:[],tests:s.tests};
}
