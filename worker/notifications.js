import {apiError} from './http.js';

const uuid=/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const stamp=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/;
const columns='id,kind,message,created_at,read_at';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});

function listQuery(search) {
  const raw=search.get('limit')??'20';
  const filter=search.get('read')??'all';
  const sort=search.get('sort')??'newest';
  if(!/^\d{1,2}$/.test(raw)||Number(raw)<1||Number(raw)>50)throw Error('Invalid limit.');
  if(!['all','unread','read'].includes(filter))throw Error('Invalid read filter.');
  if(!['newest','oldest'].includes(sort))throw Error('Invalid sort.');
  const limit=Number(raw),desc=sort==='newest',direction=desc?'desc':'asc';
  const query=new URLSearchParams({select:columns,limit:String(limit+1),order:`created_at.${direction},id.${direction}`});
  if(filter!=='all')query.set('read_at',filter==='unread'?'is.null':'not.is.null');
  if(search.has('cursor')){
    const cursor=search.get('cursor');
    if(cursor.length>160)throw Error('Invalid cursor.');
    const [time,id,extra]=cursor.split('|');
    if(extra!==undefined||!stamp.test(time)||!Number.isFinite(Date.parse(time))||!uuid.test(id))throw Error('Invalid cursor.');
    const compare=desc?'lt':'gt';
    query.set('or',`(created_at.${compare}.${time},and(created_at.eq.${time},id.${compare}.${id}))`);
  }
  return {query,limit};
}

export async function notifications(request,env,url,upstream=fetch) {
  const bearer=request.headers.get('Authorization');
  if(!bearer||!/^Bearer [\w.-]{20,4096}$/.test(bearer))return apiError(401,'farm_sign_in_required','Sign in with your farm account.');
  if(!env.SUPABASE_URL||!env.SUPABASE_PUBLISHABLE_KEY)return apiError(503,'notifications_not_configured','Stored notifications are not enabled.');
  const id=url.pathname.split('/')[3];
  const method=request.method;
  if(method!==(id?'PATCH':'GET'))return apiError(405,'method_not_allowed','Method not allowed.',{Allow:id?'PATCH':'GET'});
  if(id&&(!uuid.test(id)||request.headers.get('Origin')!==url.origin))return apiError(400,'invalid_request','Invalid notification update.');
  let query,limit;
  try{
    if(id)query=new URLSearchParams({id:`eq.${id}`,read_at:'is.null',select:columns});
    else ({query,limit}=listQuery(url.searchParams));
  }catch{return apiError(400,'invalid_query','Invalid notification filters or cursor.');}
  const headers={Authorization:bearer,apikey:env.SUPABASE_PUBLISHABLE_KEY};
  try{
    const target=new URL('/rest/v1/filedlink_notifications',env.SUPABASE_URL);
    if(target.protocol!=='https:'||!target.hostname.endsWith('.supabase.co'))throw Error('Invalid database origin.');
    target.search=query.toString();
    const response=await upstream(target,{
      method,headers:id?{...headers,'Content-Type':'application/json',Prefer:'return=representation'}:headers,
      body:id?JSON.stringify({read_at:new Date().toISOString()}):undefined,
      redirect:'error',signal:AbortSignal.timeout(5000),
    });
    if(response.status===401)return apiError(401,'invalid_session','Sign in again.');
    if(response.status===403)return apiError(403,'forbidden','Access denied.');
    if(!response.ok)return apiError(503,'notifications_unavailable','Stored notifications are temporarily unavailable.');
    const rows=await response.json();
    if(!Array.isArray(rows))throw Error('Invalid database response.');
    if(id)return rows[0]?json(rows[0]):apiError(404,'not_found','Unread notification not found.');
    const items=rows.slice(0,limit),last=items.at(-1);
    return json({items,nextCursor:rows.length>limit?`${last.created_at}|${last.id}`:null});
  }catch{return apiError(503,'notifications_unavailable','Stored notifications are temporarily unavailable.');}
}
