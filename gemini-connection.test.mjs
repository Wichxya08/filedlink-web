import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createGeminiConnection} from './scripts/gemini-connection.mjs';
import {readGeminiKey,saveGeminiKey} from './scripts/gemini-store.mjs';
import {createLocalServer} from './scripts/local-server.mjs';
import {geminiModel} from './worker/gemini.js';

const fixture='local_test_credential_only';
const generated=()=>Response.json({candidates:[{content:{parts:[{text:'READY'}]}}]});

test('the connection is saved only after Google generates a reply; a failed replacement retains the working key',async()=>{
  let saved, generateCount=0;
  const connection=createGeminiConnection('',{save:async value=>{saved=value;},upstream:async(url,options)=>{
    generateCount++;
    assert.match(url,/:generateContent$/);
    assert.equal(options.method,'POST');
    if(options.headers['x-goog-api-key']!==fixture)return Response.json({error:{details:[{reason:'API_KEY_INVALID'}]}},{status:400});
    return generated();
  }});
  assert.deepEqual(await connection.status(),{available:false});
  assert.deepEqual(await connection.connect(fixture),{available:true});
  assert.equal(saved,fixture);
  assert.deepEqual(await connection.status(),{available:true});
  assert.equal(generateCount,1);
  assert.equal((await connection.connect('invalid_fixture_for_testing')).error,'invalid_gemini_key');
  assert.equal(connection.key,fixture);
  assert.equal(saved,fixture);
});

test('after restart a background check confirms model support once without generating text',async()=>{
  let calls=0;
  const connection=createGeminiConnection(fixture,{upstream:async(url,options)=>{
    calls++;assert.ok(!url.includes(':generateContent'));
    assert.equal(options.headers['x-goog-api-key'],fixture);
    return Response.json({name:'models/'+geminiModel,supportedGenerationMethods:['generateContent']});
  }});
  const states=await Promise.all([connection.status(),connection.status(),connection.status()]);
  assert.ok(states.every(state=>state.available));
  assert.equal(calls,1);
});

test('a missing primary model still allows the same saved key to connect through the alternate',async()=>{
  const visited=[];
  const connection=createGeminiConnection(fixture,{save:async()=>{},upstream:async(url,options)=>{
    const name=new URL(url).pathname.split('/').pop().split(':')[0];
    visited.push([options.method,name]);
    if(name===geminiModel)return new Response(null,{status:404});
    if(options.method==='POST')return generated();
    return Response.json({name:'models/'+name,supportedGenerationMethods:['generateContent']});
  }});
  assert.deepEqual(await connection.status(),{available:true});
  assert.deepEqual(await connection.connect(fixture),{available:true});
  assert.deepEqual(visited.map(entry=>entry[0]),['GET','GET','POST','POST']);
  assert.equal(visited[1][1],visited[3][1]);
  assert.notEqual(visited[1][1],geminiModel);
});

test('the credential round-trips under the current OS user outside the served directory',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'filedlink-key-test-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'connection');
  assert.equal(await readGeminiKey(path),'');
  await saveGeminiKey(fixture,path);
  assert.equal(await readGeminiKey(path),fixture);
  if(process.platform==='win32')assert.ok(!(await readFile(path,'utf8')).includes(fixture));
  else assert.equal((await stat(path)).mode&0o777,0o600);
});

test('local settings require a same-origin JSON request and never echo a key',async t=>{
  const connection=createGeminiConnection('',{save:async()=>{},upstream:async()=>generated()});
  const server=createLocalServer({connection});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const setup=await fetch(base+'/settings/gemini');
  assert.equal(setup.status,200);
  assert.match(setup.headers.get('Content-Security-Policy'),/form-action 'none'/);
  assert.match(await setup.text(),/type="password"/);
  const post=(origin,format)=>fetch(base+'/api/settings/gemini',{method:'POST',headers:{Origin:origin,'Content-Type':format},body:JSON.stringify({key:fixture})});
  assert.equal((await post('https://unrelated.example','application/json')).status,403);
  assert.equal((await post(base,'text/plain')).status,415);
  assert.equal((await fetch(base+'/api/settings/gemini')).status,405);
  assert.equal((await fetch(base+'/gemini.dpapi')).status,404);
  assert.deepEqual(await (await post(base,'application/json')).json(),{available:true});
  assert.deepEqual(await (await fetch(base+'/api/plan-brief')).json(),{available:true});
});
