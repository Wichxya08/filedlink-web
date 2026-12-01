import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker/index.js';
import {notifications} from './worker/notifications.js';
import {receiptNotices} from './dist/receipt-notices.js';

const base='https://filedlink.example';
const assets={fetch:request=>new Response('page',{status:new URL(request.url).pathname==='/'?200:404})};

test('direct page, canonical redirect, errors and health are routed with appropriate headers',async()=>{
  const get=path=>worker.fetch(new Request(base+path),{ASSETS:assets});
  const page=await get('/advisor');
  assert.equal(page.status,200);
  assert.equal(page.headers.get('X-Frame-Options'),'DENY');
  assert.equal(page.headers.get('Strict-Transport-Security'),'max-age=31536000');
  assert.ok(page.headers.has('Content-Security-Policy-Report-Only'));
  assert.equal((await get('/advisor/')).status,301);
  assert.equal((await get('/unknown')).status,404);
  assert.deepEqual(await (await get('/api/missing')).json(),{status:404,error:'not_found',message:'API route not found.'});
  assert.equal((await get('/health')).headers.get('Cache-Control'),'private, no-store');
  assert.equal((await worker.fetch(new Request(base+'/health',{method:'HEAD'}),{})).body,null);
});

test('notification listing forwards the user token and validated filters to RLS',async()=>{
  const headers={Authorization:'Bearer fixture-access-token-123'};
  const env={SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_PUBLISHABLE_KEY:'fixture-key'};
  const id='00000000-0000-0000-0000-000000000001';
  const created_at='2026-11-11T08:00:00.123456+00:00';
  const request=new Request(base+'/api/notifications?read=unread&limit=1',{headers});
  const result=await notifications(request,env,new URL(request.url),async(url,opts)=>{
    assert.equal(url.hostname,'fixture.supabase.co');
    assert.equal(url.searchParams.get('read_at'),'is.null');
    assert.equal(url.searchParams.get('limit'),'2');
    assert.equal(opts.headers.Authorization,headers.Authorization);
    return Response.json([{id,created_at},{id:'second',created_at}]);
  });
  assert.equal((await result.json()).nextCursor,`${created_at}|${id}`);
  const bad=new Request(base+'/api/notifications?limit=51',{headers});
  assert.equal((await notifications(bad,env,new URL(bad.url),()=>assert.fail())).status,400);
});

test('notification reads require a farm session and writes reject cross-site origins',async()=>{
  const env={SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_PUBLISHABLE_KEY:'fixture-key'};
  const path='/api/notifications/00000000-0000-0000-0000-000000000001';
  const noAuth=new Request(base+path);
  assert.equal((await notifications(noAuth,env,new URL(noAuth.url),()=>assert.fail())).status,401);
  const cross=new Request(base+path,{method:'PATCH',headers:{
    Authorization:'Bearer fixture-access-token-123',Origin:'https://other.example',
  }});
  assert.equal((await notifications(cross,env,new URL(cross.url),()=>assert.fail())).status,400);
});

test('sensor freshness alerts only on stale or recovered transitions for known devices',()=>{
  const time=1_000_000;
  const initial=receiptNotices([{device:'1',time:time-180001},{device:'',time:0}],new Map(),time);
  assert.equal(initial.stale,1);
  const next=receiptNotices([{device:'1',time:time-180001}],initial.next,time);
  assert.equal(next.stale,0);
  const recovered=receiptNotices([{device:'1',time}],next.next,time);
  assert.equal(recovered.restored,1);
});
