import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createLocalServer} from './scripts/local-server.mjs';

test('the downloaded website serves its planner, archived soil data and local endpoints', async t => {
  const server = createLocalServer();
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const url = path => base + path;
  for (const path of ['/','/planner','/advisor','/data','/guide','/validation','/recommendations','/privacy','/terms']) {
    const response = await fetch(url(path));
    assert.equal(response.status,200,path);
    assert.match(response.headers.get('content-type'),/text\/html/);
    await response.arrayBuffer();
  }
  for (const path of ['/vendor/maplibre/dist/maplibre-gl.js','/vendor/terrain/geotiff.js','/vendor/terrain/proj4.js',
    '/forest-terrain/grid.json','/forest-terrain/16/50710/30075.png','/forest-terrain/15/25355/15037.png',
    '/forest-terrain/14/12677/7518.png','/tree-mesh.js','/obstacle-model.json','/Field-Atlas-Flood-Guide.pdf']) {
    const response = await fetch(url(path));
    assert.equal(response.status,200,path);
    assert.ok((await response.arrayBuffer()).byteLength > 0);
  }
  const records = await (await fetch(url('/sensor-test-2026-10-30.json'))).json();
  assert.equal(records.readings.length,8);
  const latest = records.readings.toSorted((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at))[0];
  assert.equal(latest.soil_temp,27.5);
  assert.equal(latest.soil_humi,27.7);
  assert.equal((await (await fetch(url('/api/demo/hillside'))).json()).readings.length,18);
  assert.deepEqual(await (await fetch(url('/api/plan-brief'))).json(),{available:false});
  assert.equal((await fetch(url('/api/notifications'))).status,401);
  assert.match(await (await fetch(url('/runtime.js'))).text(),/localServices = true/);
  assert.match(await readFile(new URL('./dist/runtime.js',import.meta.url),'utf8'),/localServices = false/);
  assert.equal((await fetch(url('/nonexistent-route'))).status,404);
  assert.equal((await fetch(url('/.env'))).status,404);
  assert.equal((await fetch(url('/worker/plan-brief.js'))).status,404);
  const externalPost = await fetch(url('/api/plan-brief'),{method:'POST',headers:{Origin:'https://unrelated.example'},body:'{}'});
  assert.equal(externalPost.status,403);
});

test('both terrain workers load the decoder from inside a static project subdirectory', async () => {
  for (const name of ['terrain-worker.js','obstacle-worker.js']) {
    const script = await readFile(new URL('./dist/' + name,import.meta.url),'utf8');
    const paths = script.match(/^importScripts\(([^)]+)\)/)[1].matchAll(/'([^']+)'/g);
    for (const [,path] of paths) {
      assert.ok(new URL(path,'https://sample.example/project/' + name).pathname.startsWith('/project/vendor/terrain/'));
      assert.ok((await readFile(new URL('./dist/' + path,import.meta.url))).length > 0);
    }
  }
});
