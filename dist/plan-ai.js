import {buildBriefInput,terrainCheck} from './advisor-context.js?v=20261203-height';
import {localServices} from './runtime.js';
import {language, t} from './i18n.js';
import {linkOutcome} from './visual-advice-model.js';
import {formatLinkDistance} from './signal-overview-model.js';

const L = (th,en) => language === 'en' ? en : th;
const fmt = meters => formatLinkDistance(meters, L('th-TH','en'));
const topics = {
  priority:['ควรเริ่มดูตรงไหน','Where should I start?'],
  placement:['ควรย้ายตัวรับไหม','Should I move it?'],
  test:['ทดสอบยังไง','How do I test it?'],
};
const sections = {
  issue:['สิ่งที่เห็นจากแผน','What stands out'],
  nextStep:['สิ่งที่ควรทำต่อ','Your next step'],
  verification:['วิธีเช็กที่สวน','Verify in the field'],
};
const statuses = {
  outside:['หมุดอยู่นอกขอบสวน','Outside the field'],
  range:['เกินช่วงประเมิน','Outside the model range'],
  unknown:['ข้อมูลอุปกรณ์หรือระดับพื้นที่ยังไม่ครบ','Radio or elevation data incomplete'],
  blocked:['มีสิ่งกีดขวางตามแผน','An obstacle crosses the path'],
  tight:['แนวสัญญาณมีช่องว่างน้อย','Limited space around the path'],
  weak:['ส่วนเผื่อสัญญาณต่ำ','Low estimated signal margin'],
  trial:['น่าลองทดสอบหน้างาน','Ready for a field test'],
};
const actions = {
  outside:['เช็กขอบสวนและตำแหน่งหมุดให้ตรงกับจุดติดตั้ง','Match the field boundary and pin to the installation point.'],
  range:['ทดสอบจุดนี้ด้วยบอร์ดก่อนตัดสินใจว่าจะเพิ่มตัวรับหรือย้ายหมุด','Test this point with your boards before deciding whether to add a receiver or move a pin.'],
  unknown:['ตรวจความไวรับในค่าตั้งอุปกรณ์และสถานะระดับพื้นที่','Check receiver sensitivity in Device settings and the elevation status.'],
  blocked:['ลองขยับตัวรับไปให้พ้นแนวสิ่งบัง หรือทดสอบเสาที่สูงขึ้น','Try moving the receiver to a clearer path or testing a taller pole.'],
  tight:['ลองเพิ่มความสูงเสาเพื่อให้รอบแนวสัญญาณโล่งขึ้น','Try a taller pole to give the signal path more clearance.'],
  weak:['เช็กเสาอากาศและค่ากำลังส่ง แล้วลองระยะที่สั้นลง','Check antenna and radio settings, then try a shorter link.'],
  trial:['ใช้ตำแหน่งที่วางไว้เป็นจุดเริ่มต้นของการทดสอบ','Start a field test with the planned placements.'],
};
const obstacleNames = {trees:['แนวไม้','Tree cover'], building:['อาคารหรือกำแพง','Building or wall'], greenhouse:['โรงเรือน','Greenhouse']};
function baseline(data) {
  const link = data.links[data.focus-1];
  if (!link) return null;
  const change = data.comparison;
  const test = change?.preview ? null : link.measuredTest;
  const name = `Node ${data.focus}`;
  const score = link.score == null ? '' : ` · ${link.score}/10`;
  const obstacle = obstacleNames[link.obstacle?.type];
  const receiver=data.placement?.receiver,target=data.placement?.sensorTarget;
  const placementIssue=receiver?.inNoGo?L('ตัวรับอยู่ในเขตห้ามติดตั้ง','The receiver is inside a restricted area'):
    receiver?.status==='blocked'?L('ตำแหน่งตัวรับติดข้อจำกัดหน้างาน','The receiver site has a recorded installation constraint'):
    target?.status==='blocked'?L('จุดวัดหรือความยาวสายเกินค่าที่กำหนด','The sensor target or cable length is outside its limit'):
    receiver?.status==='review'||receiver?.status==='unknown'?L('ยังไม่ได้ยืนยันไฟ อินเทอร์เน็ต และทางเข้าที่ตัวรับ','Power, internet and access at the receiver have not been confirmed'):
    target&&!target.marked?L('ยังไม่ได้ปักจุดที่ต้องการวัดหรือเช็กระยะสาย','The intended measurement point and cable reach have not been marked'):
    '';
  const placementAction=receiver?.inNoGo||receiver?.status==='blocked'
    ?L('เลือกจุดตัวรับนอกเขตห้ามติดตั้งและตรวจไฟ อินเทอร์เน็ต ทางเข้า และความสูงเสา','Choose a receiver site outside restricted areas and check power, internet, access and feasible mast height')
    :target?.status==='blocked'
        ?L('ปรับตำแหน่ง Node หรือจุดหัววัด แล้วเผื่อความยาวตามทางเดินสายจริง','Adjust the node or probe point, then allow extra cable for the actual route')
        :receiver?.status==='review'||receiver?.status==='unknown'
          ?L('ไปสำรวจจุดตัวรับและยืนยันไฟ อินเทอร์เน็ต ทางเข้า และความสูงเสาก่อนติดตั้ง','Survey the receiver site and confirm power, internet, access and feasible mast height before installation')
          :target&&!target.marked
            ?L('ปักจุดที่ต้องการวัด แล้วตั้งความยาวสายจากเส้นทางติดตั้งจริง','Mark the intended measurement point and set cable length for the real installation route')
            :null;
  const risk = `${name}${score} · ${fmt(link.distanceM)} · ${link.unknownReason==='canopy'?L('ต้องตรวจพุ่มต้นไม้และผลรับส่งจริง','Tree cover needs a field check'):L(...statuses[link.status])}`;
  const previous = test ? L(
    `ผลที่บันทึกไว้คือ ${test.received}/${test.sent} แพ็กเก็ต ทดสอบซ้ำด้วยตำแหน่งและการตั้งค่าเดิม`,
    `The recorded test received ${test.received}/${test.sent} packets. Repeat with the same placements and radio settings.`,
  ) : L(
    `ส่ง 100 แพ็กเก็ตที่ ${name} แล้วบันทึกว่าตัวรับได้กี่ครั้ง`,
    `Send 100 packets at ${name} and record how many arrive at the receiver.`,
  );
  const distanceChange = change && `${fmt(change.distanceBeforeM)} → ${fmt(change.distanceAfterM)}`;
  const movement = change && [
    change.moveM && L(`ย้ายตัวรับ ${fmt(change.moveM)}`,`move the receiver ${fmt(change.moveM)}`),
    change.raiseM && L(`ยกตัวรับ ${fmt(change.raiseM)}`,`raise it by ${fmt(change.raiseM)}`),
  ].filter(Boolean).join(L(' และ ',' and '));
  return {
    issue:(link.canopy&&link.unknownReason==='canopy'?risk+' · '+(link.canopy.calibration==='calibrated'&&!link.canopy.scoringApplied
      ?L('มีผลปรับเทียบ แต่แนวนี้ยังมีส่วนที่ไม่ครอบคลุม จึงยังไม่ใช้คะแนน','A field fit exists, but this path has unmodeled contact, so the estimate is withheld.')
      :L(`แนวผ่านพุ่มรวม ${link.canopy.depthM} ม. ${link.canopy.calibration==='calibrated'?'ใช้ค่าจากผลวัดภาคสนาม':'ยังไม่มีค่าสูญเสียจากผลวัดจริง'}`,`The direct path crosses ${link.canopy.depthM} m of entered crowns; ${link.canopy.calibration==='calibrated'?'a field-fitted loss is available':'foliage loss is uncalibrated'}.`)) : obstacle ? `${risk}. ${L(...obstacle)} · ${fmt(link.obstacle.heightM)}.` : risk)+(placementIssue?' · '+placementIssue:''),
    nextStep:(receiver?.inNoGo||receiver?.status==='blocked'||target?.status==='blocked'?placementAction:null)??(data.topic === 'placement' && movement
      ? L(`${change.preview?'แบบที่กำลังลองคือ':'ลอง'}${movement} โดยคงเซนเซอร์ไว้จุดเดิม · ระยะ ${name} ${distanceChange}`,`${change.preview?'Your preview':'Try this layout'}: ${movement}, keeping sensors in place. Planned distance for ${name}: ${distanceChange}.`)
      : data.topic === 'test' ? L('วางบอร์ดที่ตำแหน่งและความสูงในแผน ใช้ค่าตั้งเดียวกันทุกครั้ง','Place the boards at the planned locations and heights. Use the same settings for each run.')
      : change?.preview && link.status==='trial' ? L(`ลองส่งจากจุดเดิมด้วยความสูงที่ทดลอง ตัวรับ ${data.receiverHeightM} ม. และจุดวัด ${link.heightM} ม.`,`Try a packet test with the receiver at ${data.receiverHeightM} m and the sensor at ${link.heightM} m.`)
      : placementAction??L(...actions[link.status])),
    verification:previous,
  };
}

function keepClaimsWithinEvidence(brief,data) {
  const hasTest = !data.comparison?.preview && Boolean(data.links[data.focus-1]?.measuredTest);
  const unmeasured = /(?:ทำให้)?สัญญาณ(?:ขาดช่วง|ขาดหาย|หลุด)|ส่ง(?:ข้อมูล)?ไม่ถึง|รับ(?:ข้อมูล|แพ็กเก็ต)ไม่ได้|signal (?:is|was|becomes) intermittent|packets (?:were|are) lost|cannot transmit/i;
  const movesSensor = /ย้าย(?:ตำแหน่ง)?\s*(?:เซนเซอร์|จุดวัด|โหนด)|(?:move|relocate)\s+(?:(?:the|your)\s+)?(?:sensor|node)/i;
  const fallback = baseline(data);
  const usedPlanComparison = !data.question && data.topic === 'placement' && Boolean(data.comparison);
  return Object.fromEntries(Object.keys(sections).map(key => {
    const useCalculation = (usedPlanComparison && key === 'nextStep') ||
      (data.comparison && movesSensor.test(brief[key])) || (!hasTest && unmeasured.test(brief[key]));
    return [key,useCalculation ? fallback[key] : brief[key]];
  }));
}

export function mountPlanAI({getState,getFocusedNode,getProposal,showTerrainPoint}) {
  const panel = document.getElementById('signal-ai');
  panel.innerHTML = `
    <div class="field-ai-top">
      <span class="field-ai-mark" aria-hidden="true">✦</span>
      <div><h2 tabindex="-1"></h2><p class="field-ai-context"></p></div>
    </div>
    <div class="field-ai-topics" role="group"></div>
    <form class="field-ai-compose">
      <label for="field-ai-question"></label>
      <div class="field-ai-input-row"><input id="field-ai-question" type="text" maxlength="280" autocomplete="off" aria-describedby="field-ai-question-hint"><button type="submit" class="field-ai-send"></button></div>
      <p id="field-ai-question-hint"></p>
      <a class="field-ai-connect" target="_blank" rel="noopener noreferrer" hidden></a>
    </form>
    <p class="field-ai-question-answered" hidden></p>
    <div class="field-ai-output"></div>
    <button type="button" class="field-ai-map-point" hidden></button>
    <div class="field-ai-foot"><span class="field-ai-source"></span><button type="button" class="field-ai-run"></button></div>
    <p class="field-ai-status" role="status"></p>
    <p class="field-ai-basis"></p>`;
  const $ = selector => panel.querySelector(selector);
  const status = $('.field-ai-status'), output = $('.field-ai-output'), run = $('.field-ai-run');
  const chips = $('.field-ai-topics'), compose = $('.field-ai-compose'), input = compose.querySelector('input');
  const send = $('.field-ai-send'), answered = $('.field-ai-question-answered');
  const cache = new Map();
  let topic = 'priority', question = '', enabled = false, timer, request, viewKey, planViewKey;
  const active = () => !panel.closest('.page').hidden;

  let geminiReady = false, checking = false, connectionIssue = '';
  const briefApi = new URL('./api/plan-brief',import.meta.url);

  async function checkGemini(){
    if(checking)return;
    checking=true;
    let state = 'unavailable';
    if (localServices) {
      try {
        const response = await fetch(briefApi,{headers:{Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(9500)});
        const result = response.ok ? await response.json() : {error:'gemini_unavailable'};
        connectionIssue = result.error || '';
        if (result.available) state = 'ready';
      } catch { connectionIssue = 'gemini_unavailable'; }
    }
    geminiReady = state === 'ready';
    checking=false;
    document.dispatchEvent(new CustomEvent('filedlink-gemini-status',{detail:{state}}));
    refresh();
  }

  function paint(brief, generated, data, model) {
    output.replaceChildren();
    answered.hidden = !data.question || !generated;
    answered.textContent = answered.hidden ? '' : L('คำถามของคุณ · ','Your question · ') + data.question;
    const modelName = model?.match(/^gemini-([\d.]+)-flash(-lite)?$/);
    $('.field-ai-source').textContent = generated ? (modelName ? `Gemini ${modelName[1]} Flash${modelName[2]?'-Lite':''}` : 'Gemini') : L('จากแบบจำลอง LoRa','LoRa model');
    $('.field-ai-source').dataset.generated = String(generated);
    if (!brief) {
      output.textContent = L('วางเซนเซอร์ในแผนเพื่อดูคำแนะนำ','Place a sensor to see guidance for this plan.');
      return;
    }
    for (const [key,label] of Object.entries(sections)) {
      const card = document.createElement('article');
      const heading = document.createElement('h3'), description = document.createElement('p');
      heading.textContent = key === 'issue' && data.question && generated ? L('คำตอบจาก Gemini','Gemini’s answer')
        : key === 'nextStep' && !data.question && data.topic === 'placement' && data.comparison
        ? L('ตำแหน่งจากแผนเปรียบเทียบ','Placement from the plan comparison') : L(...label);
      description.textContent = brief[key];
      card.append(heading,description);
      output.append(card);
    }
  }

  function captions(data) {
    $('h2').textContent = L('ผู้ช่วยวางแผน Gemini','Gemini field advisor');
    const node = getState().nodes[data.focus-1], link = data.links[data.focus-1];
    const risk=data.comparison?.preview?data.comparison.terrainRisk:link?.terrainRisk;
    const locate=$('.field-ai-map-point');
    locate.hidden=!risk;
    if(risk){
      const m=new Intl.NumberFormat(L('th-TH','en'),{maximumFractionDigits:1}).format(risk.fromReceiverM);
      locate.textContent=data.comparison?.preview
        ?L(`ดูจุดเสี่ยงในแผนทดลอง · ${m} ม. จากตัวรับที่ลอง →`,`See preview risk · ${m} m from the trial receiver →`)
        :L(`ดูจุดเสี่ยงบนแผนที่ · ${m} ม. จากตัวรับ →`,`See risk on map · ${m} m from the receiver →`);
      locate.onclick=()=>{
        const state=getState(),proposal=getProposal();
        const chosen=state.nodes.find(n=>n.id===node.id);
        if(!chosen)return;
        const a=proposal?.preview?proposal.afterLinks?.find(l=>l.node.id===chosen.id)?.analysis:linkOutcome(state,chosen).analysis;
        if(terrainCheck(a))showTerrainPoint(a.worst);
      };
    }
    const activeScore = data.comparison?.preview ? data.comparison.scoreAfter : link?.score;
    const activeDistance = data.comparison?.preview ? data.comparison.distanceAfterM : link?.distanceM;
    const scoreLabel = activeScore == null ? L('รอข้อมูลคะแนน','Score pending') : `${activeScore}/10`;
    $('.field-ai-context').textContent = node ? `Node ${data.focus} · ${t(node.name)} · ${fmt(activeDistance)} · ${scoreLabel}` : L('คำแนะนำตามแผนของคุณ','Guidance for your placements');
    chips.setAttribute('aria-label', L('เลือกคำถามให้ Gemini','Choose a question for Gemini'));
    for (const button of chips.querySelectorAll('button')) {
      button.textContent = L(...topics[button.dataset.topic]);
      button.setAttribute('aria-pressed', String(!question && topic === button.dataset.topic));
      button.disabled = !data.links.length;
    }
    const retryConnection = !geminiReady && Boolean(connectionIssue) &&
      !['invalid_gemini_key','gemini_access_denied'].includes(connectionIssue);
    run.disabled = !data.links.length || (!geminiReady && !retryConnection);
    run.textContent = retryConnection ? L('ลองเชื่อมต่ออีกครั้ง','Retry connection') : request ? L('หยุดรอคำตอบ','Stop waiting') : question ? L('ถามคำถามเดิมอีกครั้ง','Ask again') : L('ถาม Gemini','Ask Gemini');
    run.title = L('ใช้ระยะ ผลคำนวณ และจำนวนแพ็กเก็ตที่บันทึก','Uses distance, modeled link metrics, and recorded packet counts.');
    compose.querySelector('label').textContent = L('พิมพ์คำถามของคุณ','Ask your own question');
    input.placeholder = L('เช่น ถ้ายกตัวรับขึ้นอีก 2 เมตร จะช่วยไหม?','Would raising the receiver by 2 m help?');
    input.disabled = !data.links.length || !geminiReady;
    send.disabled = input.disabled || !input.value.trim();
    send.textContent = L('ส่งคำถาม','Send');
    const connect = $('.field-ai-connect');
    connect.hidden = !localServices || geminiReady || retryConnection;
    if(!connect.hidden){
      const setup=new URL('./settings/gemini',import.meta.url);
      setup.searchParams.set('lang',language);
      const current=new URL(location.href);
      for(const key of ['example','view']) if(current.searchParams.has(key)) setup.searchParams.set(key,current.searchParams.get(key));
      connect.href=setup.href;
      connect.textContent=L('เชื่อม Gemini บนเครื่องนี้','Connect Gemini on this computer');
    }
    $('#field-ai-question-hint').textContent = retryConnection
      ? connectionIssue==='quota' ? L('โควตา Google เต็ม ลองอีกครั้งเมื่อโควตาคืน','Google quota has been reached. Retry when quota is available.')
        : L('ยังติดต่อ Google ไม่ได้ ลองเชื่อมต่ออีกครั้งได้ที่ปุ่มด้านล่าง','Google could not be reached. Retry the connection below.')
      : !geminiReady
      ? localServices ? L('เชื่อมคีย์ครั้งเดียว แล้วกลับมาถามจากแผนนี้ได้เลย','Connect your key once, then ask about this plan.')
        : L('เปิด FiledLink บนคอมเพื่อเชื่อม Gemini','Run FiledLink locally to connect Gemini.')
      : L('ถามเรื่องจุดที่เลือก คะแนน ผลก่อน–หลัง หรือค่าดินที่บันทึกไว้','Ask about this sensor, its score, a receiver move or the recorded soil test.');
    $('.field-ai-basis').textContent = link?.measuredTest && !data.comparison?.preview
      ? L('อ้างอิงแผนและผลทดสอบที่บันทึกไว้','Based on the plan and a recorded field test.')
      : L('ประเมินจากแผน · ยืนยันผลด้วยการทดสอบที่สวน','Based on the plan · Confirm the link in the field.');
  }

  function stopPending() {
    clearTimeout(timer);
    timer = undefined;
    request?.abort();
    request = undefined;
  }

  function refresh(delay = 0, {manual = false, force = false} = {}) {
    if (!active()) {
      stopPending();
      viewKey = undefined;
      return;
    }
    const plan = getState();
    const current = buildBriefInput(plan,getFocusedNode(),getProposal(),topic,language);
    const currentPlanKey = JSON.stringify(current);
    const contextChanged = planViewKey !== undefined && planViewKey !== currentPlanKey;
    if (question && contextChanged && !force) {
      question = '';
      enabled = false;
    }
    planViewKey = currentPlanKey;
    const data = question ? {...current,question} : current;
    const key = JSON.stringify(data), cached = cache.get(key);
    if (key === viewKey && !force && (!manual || request || timer !== undefined)) {
      captions(data);
      return;
    }
    stopPending();
    viewKey = key;
    captions(data);
    paint(cached?.brief ?? baseline(data),Boolean(cached),data,cached?.model);
    status.textContent = contextChanged && !enabled && input.value.trim()
      ? L('แผนหรือจุดวัดเปลี่ยนแล้ว กดส่งเพื่อถามตามแผนล่าสุด','The layout or sensor changed. Send your question to use the current plan.') : '';
    if (!enabled || !data.links.length || !geminiReady) return;
    if (cached && !force) {
      if (manual) status.textContent = L('แสดงคำตอบ Gemini ที่บันทึกไว้ · กดถาม Gemini เพื่อขอคำตอบใหม่','Showing the saved Gemini answer. Use Ask Gemini for a fresh answer.');
      return;
    }
    if (delay === 0) {
      void ask(data,key);
      return;
    }
    timer = setTimeout(() => {
      timer = undefined;
      void ask(data,key);
    },delay);
  }

  async function ask(data,key) {
    const job = new AbortController();
    request = job;
    captions(data);
    status.textContent = L('Gemini กำลังอ่านแผนนี้…','Gemini is reviewing this plan…');
    try {
      const response = await fetch(briefApi,{
        method:'POST',headers:{'Content-Type':'application/json'},body:key,signal:job.signal,
      });
      const result = await response.json().catch(() => null);
      if (job.signal.aborted) return;
      if (!response.ok || !result?.brief) {
        enabled = false;
        const error = response.redirected || response.status === 401 ? 'sign_in_required' : result?.error;
        status.textContent = error === 'gemini_busy' ? L('Gemini ยังไม่ว่าง ข้อแนะนำด้านบนคำนวณจากแผนที่เลือก คุณลองย้ายตัวรับหรือบันทึกผลต่อได้เลย','Gemini is busy. The guidance above comes from your selected plan. You can still compare locations or record a test.')
          : error === 'quota' ? L('โควตา Gemini เต็ม ตอนนี้ใช้คำแนะนำจากแผนได้','Gemini quota reached. The plan guidance above is available.')
          : error === 'gemini_timeout' ? L('Gemini ตอบช้า ลองกดถามอีกครั้ง','Gemini took too long. Ask again to retry.')
          : error === 'model_unavailable' ? L('Google ยังเปิดรุ่นที่ใช้ตอบคำถามไม่ได้ ลองถามใหม่ได้','The Gemini models are currently unavailable. You can ask again.')
          : ['invalid_gemini_key','gemini_access_denied'].includes(error) ? L('Google ยังไม่อนุญาตให้ใช้คีย์นี้กับโมเดล ลองเชื่อมคีย์ใหม่','Google could not use this key with the model. Reconnect it on this computer.')
          : error === 'sign_in_required' ? L('เปิดหน้านี้ใหม่แล้วเข้าสู่ระบบ FiledLink เพื่อถาม Gemini','Reload the page and sign in to FiledLink to use Gemini.')
          : error === 'invalid_plan' ? L('Gemini อ่านแผนนี้ไม่ได้ ลองตรวจตำแหน่งและความสูงของอุปกรณ์','Gemini could not read this plan. Check the device placements and heights.')
          : L('ตอนนี้ติดต่อ Gemini ไม่ได้ ข้อแนะนำด้านบนมาจากแผนที่เลือก','Gemini is unavailable. The guidance above comes from your selected plan.');
        if(['invalid_gemini_key','gemini_access_denied'].includes(error)) {
          geminiReady=false;
          connectionIssue=error;
          captions(data);
        }
        return;
      }
      const brief = keepClaimsWithinEvidence(result.brief,data);
      cache.set(key,{brief,model:result.model});
      if (cache.size > 16) cache.delete(cache.keys().next().value);
      paint(brief,true,data,result.model);
      status.textContent = L('Gemini อัปเดตคำตอบแล้ว','Gemini updated this answer.');
    } catch {
      if (!job.signal.aborted) {
        enabled = false;
        status.textContent = L('เชื่อม Gemini ไม่สำเร็จ ลองอีกครั้งได้','Could not reach Gemini. You can try again.');
      }
    } finally {
      if (request === job) {
        request = undefined;
        captions(data);
      }
    }
  }

  for (const key of Object.keys(topics)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.topic = key;
    button.onclick = () => { topic = key; question = ''; enabled = geminiReady; refresh(0,{manual:true}); };
    chips.append(button);
  }
  run.onclick = () => {
    if (!geminiReady) { void checkGemini(); return; }
    if (request) {
      enabled = false;
      stopPending();
      refresh(0,{manual:true});
      status.textContent = L('หยุดรอคำตอบแล้ว','Stopped waiting for Gemini.');
      return;
    }
    enabled = true;
    refresh(0,{force:true});
  };
  compose.addEventListener('input',() => { send.disabled = input.disabled || !input.value.trim(); });
  compose.addEventListener('submit',event => {
    event.preventDefault();
    const value = input.value.trim();
    if (input.disabled || !value) return;
    question = value;
    enabled = true;
    refresh(0,{force:true});
  });
  function openQuestion() {
    if (!active()) return;
    const target=input.disabled ? $('h2') : input;
    target.focus({preventScroll:true});
    compose.scrollIntoView({block:'center'});
  }
  document.getElementById('signal-ask-shortcut')?.addEventListener('click',openQuestion);
  window.addEventListener('plan-updated',() => refresh(550));
  window.addEventListener('terrain-updated',() => refresh(550));
  window.addEventListener('hashchange',() => refresh());
  window.addEventListener('signal-focus',() => refresh(400));
  window.addEventListener('signal-preview',() => refresh(750));
  document.addEventListener('filedlink-languagechange',() => refresh(400));
  if(localServices){
    if(typeof BroadcastChannel !== 'undefined'){
      const changes=new BroadcastChannel('filedlink-gemini');
      changes.onmessage=event=>{if(event.data==='connected')void checkGemini();};
    }
    document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!geminiReady)void checkGemini();});
  }
  void checkGemini();
  refresh();
  if (localServices && new URLSearchParams(location.search).get('ask')==='1') requestAnimationFrame(openQuestion);
}
