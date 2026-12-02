import test from 'node:test';
import assert from 'node:assert/strict';
import {planBrief} from './worker/plan-brief.js';
import {geminiModel} from './worker/gemini.js';

const site = 'https://filedlink.example';
const request = body => new Request(site + '/api/plan-brief',{
  method:'POST',headers:{origin:site},
  body:JSON.stringify(body),
});
const link = {status:'blocked',distanceM:160,marginDb:41,clearanceM:-4,heightM:2};
const input = {language:'en',receiverHeightM:5,links:[link]};
const config = {localWorkspace:true,GEMINI_API_KEY:'test-key'};

test('radio questions carry the selected hardware and preserve link distance while excluding probe wiring advice',async()=>{
  const hardware={profile:'pusr-dr124-12',frequencyMHz:2400,txPowerDbm:12,modulation:'lora',rate:1,fec:2,sensitivityDbm:-140};
  const res=await planBrief(request({...input,focus:1,hardware,question:'How far is this wireless link?',
    links:[{...link,score:3,limitedBy:'path',terrainRisk:{fromReceiverM:60,heightAboveGroundM:9}}]}),config,async(_url,options)=>{
    const facts=JSON.parse(JSON.parse(options.body).contents[0].parts[0].text);
    assert.deepEqual(facts.hardware,hardware);
    assert.equal(facts.links[0].score,3);
    assert.equal(facts.recordedSoilTest,undefined);
    const advice={issue:'In the model, sensor 1 is 160 meters from the receiver and scores 3/10.',
      nextStep:'Prepare a cable long enough to reach the receiver.',verification:'Count packets at the receiver.'};
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(advice)}]}}]});
  });
  const {brief}=await res.json();
  assert.match(brief.issue,/160 meters.*3\/10/);
  assert.doesNotMatch(brief.nextStep,/cable/);
  assert.match(brief.nextStep,/mapped positions/);
});

test('a Thai soil question receives historical database values with their Bangkok receipt time',async()=>{
  const res=await planBrief(request({...input,focus:1,language:'th',question:'มีความชื้นดินล่าสุดเท่าไหร่'}),config,async(_url,options)=>{
    const facts=JSON.parse(JSON.parse(options.body).contents[0].parts[0].text);
    const record=facts.recordedSoilTest;
    assert.equal(record.source,'archived farm test');
    assert.match(record.receivedAt,/2026-10-30T20:15:10/);
    assert.equal(record.timeZone,'Asia/Bangkok');
    assert.deepEqual([record.deviceId,record.records,record.moisturePct,record.soilTempC],[1,8,27.7,27.5]);
    const advice={issue:'ข้อมูลดินที่บันทึกไว้',nextStep:'ดูเวลาที่ฐานข้อมูลรับ',verification:'เปิดข้อมูลฟาร์มเพื่อตรวจแถวล่าสุด'};
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(advice)}]}}]});
  });
  assert.equal(res.status,200);
});

test('typed obstruction directions come from the mapped receiver even if generated text swaps endpoints',async()=>{
  const terrainRisk={fromReceiverM:96.6,heightAboveGroundM:.4};
  const res=await planBrief(request({...input,focus:1,links:[{...link,terrainRisk}],question:'Where along this path do I check first?'}),config,async (_url,options)=>{
    const upstream=JSON.parse(JSON.parse(options.body).contents[0].parts[0].text);
    assert.deepEqual(upstream.links[0].terrainRisk,{location:'[MAP_POINT]',heightAboveGroundM:.4});
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({
      issue:'The East slope has a possible obstruction.',nextStep:'Inspect the terrain 97 meters from the sensor.',
      verification:'Try raising the receiver by 2 m to clear the path.',
    })}]}}]});
  });
  const {brief}=await res.json();
  assert.match(brief.issue,/From the receiver.*sensor 1.*96\.6 m/);
  assert.doesNotMatch(brief.nextStep,/from the sensor/);
  assert.match(brief.verification,/2 m/);
});

test('Thai directions use the preview receiver and never borrow an old obstruction from a cleared preview',async()=>{
  const terrainRisk={distanceM:96.6,heightAboveGroundM:.4};
  for(const tip of [null,{fromReceiverM:41.2,heightAboveGroundM:1}]){
    const comparison={preview:true,readyBefore:1,readyAfter:1,moveM:20,raiseM:0,distanceBeforeM:160,distanceAfterM:140,terrainRisk:tip};
    const response=await planBrief(request({...input,language:'th',focus:1,links:[{...link,terrainRisk}],comparison}),
      config,async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify({
        issue:'[MAP_POINT]',nextStep:'สำรวจพื้นที่จริง',verification:'นับจำนวนข้อความที่รับได้',
      })}]}}]}));
    const {brief}=await response.json();
    assert.doesNotMatch(brief.issue,/96\.6/);
    if(tip)assert.match(brief.issue,/จากตัวรับ.*41\.2 เมตร/);
    else assert.match(brief.issue,/ตรวจกราฟ/);
  }
});

test('a busy advisor switches models once and keeps the same plan',async()=>{
  let prior;
  const endpoints=[];
  const brief={issue:'Modeled obstruction.',nextStep:'Try a taller pole.',verification:'Count packets.'};
  const response=await planBrief(request(input),config,async (url,options)=>{
    endpoints.push(url);
    if(endpoints.length===1){prior=options;return new Response(null,{status:503,headers:{'Retry-After':'0'}});}
    assert.ok(!options.signal.aborted);
    assert.equal(options.body,prior.body);
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(brief)}]}}]});
  });
  assert.equal(endpoints.length,2);
  assert.notEqual(endpoints[0],endpoints[1]);
  const answer=await response.json();
  assert.ok(endpoints[1].endsWith('/'+answer.model+':generateContent'));
  assert.deepEqual(answer.brief,brief);
});

test('long provider backoff and quota errors do not trigger repeated requests',async()=>{
  for(const [status,expected] of [[503,'gemini_busy'],[429,'quota']]){
    let calls=0;
    const response=await planBrief(request(input),config,async()=>{
      calls++;return new Response(null,{status,headers:{'Retry-After':'120'}});
    });
    assert.equal(calls,1);
    assert.equal(response.status,status);
    assert.equal((await response.json()).error,expected);
  }
});

test('Gemini receives the selected task and numeric context without names or coordinates', async () => {
  const comparison = {readyBefore:0,readyAfter:1,moveM:96,raiseM:0,distanceBeforeM:160,distanceAfterM:82};
  const obstacle = {type:'trees',heightM:9};
  const measuredTest = {sent:100,received:91};
  const brief = {issue:'Node 1 crosses tree cover.',nextStep:'Try the proposed layout.',verification:'Count the packets that arrive.'};
  const res = await planBrief(request({...input,topic:'placement',focus:1,comparison,
    links:[{...link,obstacle,measuredTest,name:'never forward',latitude:14}]}), config, async (url, options) => {
    assert.ok(url.endsWith('/'+geminiModel+':generateContent'));
    const body = JSON.parse(options.body);
    assert.equal(body.generationConfig.thinkingConfig.thinkingLevel,'minimal');
    const facts = JSON.parse(body.contents[0].parts[0].text);
    assert.equal(facts.focus,1);
    assert.equal(facts.topic,'placement');
    assert.deepEqual(facts.comparison,comparison);
    assert.deepEqual(facts.links,[{sensor:1,...link,obstacle,measuredTest}]);
    return Response.json({candidates:[{content:{parts:[{thought:true,text:'ignored'},{text:JSON.stringify(brief)}]}}]});
  });
  assert.equal(res.status,200);
  assert.deepEqual((await res.json()).brief,brief);
});

test('invalid focus or comparison is rejected before contacting Gemini', async () => {
  const upstream = () => assert.fail('should not contact Gemini');
  const outOfRange = await planBrief(request({...input,focus:2}), config, upstream);
  const badComparison = await planBrief(request({...input,comparison:{readyBefore:0,readyAfter:3}}), config, upstream);
  assert.equal(outOfRange.status,400);
  assert.equal(badComparison.status,400);
});

test('typed questions include the current preview and reject blank or oversized text', async () => {
  const comparison = {readyBefore:0,readyAfter:1,moveM:0,raiseM:2,distanceBeforeM:160,distanceAfterM:160,
    preview:true,statusAfter:'trial',clearanceAfterM:0.5};
  const question = 'Does the extra height clear the trees?';
  const res = await planBrief(request({...input,focus:1,question:` ${question} `,comparison}), config, async (_url, options) => {
    const body = JSON.parse(options.body);
    const facts = JSON.parse(body.contents[0].parts[0].text);
    assert.equal(facts.question,question);
    assert.deepEqual(facts.comparison,comparison);
    assert.match(body.systemInstruction.parts[0].text,/answer that question directly/);
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({issue:'The preview clears the modeled path.',nextStep:'Compare the two heights.',verification:'Test both heights on site.'})}]}}]});
  });
  assert.equal(res.status,200);
  for (const invalid of [' ', 'a'.repeat(281), 12]) {
    const failed = await planBrief(request({...input,question:invalid}),config,()=>assert.fail('should not call Gemini'));
    assert.equal(failed.status,400);
  }
});
