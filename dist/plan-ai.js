import {localServices} from './runtime.js';
import {language, t} from './i18n.js';
import {distance} from './model.js';
import {matchingTest} from './advisor-model.js';
import {linkOutcome} from './visual-advice-model.js';
import {formatLinkDistance} from './signal-overview-model.js';
import {insideNoGo,nodeTargetStatus,receiverSiteStatus} from './placement-model.js';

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
const round = number => Number.isFinite(number) ? Math.round(number*10)/10 : null;
const terrainCheck = a => a?.terrainStatus==='ready'&&a.minimum<0
  ? {fromReceiverM:round(a.d*a.worst.t),heightAboveGroundM:round(a.worst.surface-a.worst.terrain)} : null;

export function buildBriefInput(plan, focusedNodeId, proposal, topic, locale, question = '') {
  const links = plan.nodes.map(node => {
    const {analysis,status} = linkOutcome(plan,node);
    const obstruction = plan.obstacles.find(item => item.id === analysis.obstructions?.[0]?.id);
    const measured = plan.tests.filter(test => matchingTest(test,plan,node)).sort((a,b) => Date.parse(b.time)-Date.parse(a.time))[0];
    return {
      status,distanceM:Math.round(analysis.d),marginDb:round(analysis.modeledMargin),clearanceM:status==='unknown'?null:round(analysis.minimum),heightM:node.height,
      ...(status==='unknown'?{unknownReason:analysis.radioState!=='ready'?'radio':analysis.terrainStatus!=='ready'?'terrain':'canopy'}:{}),
      ...((plan.trees?.length??0)>0&&analysis.canopy?{canopy:{depthM:round(analysis.canopy.depthM),directTrees:analysis.canopy.hits.length,nearbyTrees:analysis.canopy.possibleFresnelTrees.length,
        calibration:analysis.canopy.calibration,attenuationDb:round(analysis.canopy.attenuationDb),scoringApplied:analysis.canopyUsable}}:{}),
      ...(analysis.terrainStatus==='ready'&&analysis.minimum<0?{terrainRisk:terrainCheck(analysis)}:{}),
      obstacle:obstruction ? {type:obstruction.category,heightM:obstruction.height} : null,
      measuredTest:measured ? {sent:measured.sent,received:measured.received} : null,
    };
  });
  const order = Object.keys(statuses);
  let index = plan.nodes.findIndex(node => node.id === focusedNodeId);
  if (index < 0 && links.length) {
    index = links.reduce((first,link,i) => {
      const rank = order.indexOf(link.status), previous = order.indexOf(links[first].status);
      return rank < previous || (rank === previous && link.distanceM > links[first].distanceM) ? i : first;
    }, 0);
  }
  const node = plan.nodes[index];
  const trial = proposal?.afterLinks?.[index];
  const receiverSite=plan.receiverSites?.find(site=>site.id===plan.gateway.siteId);
  const receiverStatus=insideNoGo(plan.gateway,plan.noGoAreas)?'blocked':receiverSite?receiverSiteStatus(receiverSite,plan.gateway).status:'unknown';
  const target=node?nodeTargetStatus(node,plan):null;
  return {
    language:locale,topic,receiverHeightM:plan.gateway.height,focus:index >= 0 ? index+1 : null,links,
    ...(node?{placement:{receiver:{surveyed:Boolean(receiverSite),inNoGo:insideNoGo(plan.gateway,plan.noGoAreas),status:receiverStatus,
      power:receiverSite?.power??'unknown',backhaul:receiverSite?.backhaul??'unknown',access:receiverSite?.access??'unknown',
      mastHeightM:round(plan.gateway.height),mastLimitM:round(receiverSite?.mastLimitM??null)},
      sensorTarget:{marked:Boolean(node.target),status:target.status,distanceM:round(target.distanceM),
        targetZoneRadiusM:round(node.targetZoneRadiusM),maxCableLengthM:round(node.maxCableLengthM)}}}:{}),
    ...(question ? {question} : {}),
    comparison:proposal&&node ? {
      readyBefore:proposal.readyBefore,readyAfter:proposal.readyAfter,moveM:Math.round(proposal.moveM),raiseM:round(proposal.raiseM),
      distanceBeforeM:Math.round(distance(proposal.before,node)),distanceAfterM:Math.round(distance(proposal.after,node)),
      ...(proposal.preview ? {preview:true} : {}),
      ...(trial ? {statusAfter:trial.status,clearanceAfterM:trial.status==='unknown'?null:round(trial.analysis.minimum),terrainRisk:terrainCheck(trial.analysis)} : {}),
    } : null,
  };
}

function baseline(data) {
  const link = data.links[data.focus-1];
  if (!link) return null;
  const change = data.comparison;
  const test = link.measuredTest;
  const name = `Node ${data.focus}`;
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
  const risk = `${name} · ${fmt(link.distanceM)} · ${link.unknownReason==='canopy'?L('ต้องตรวจพุ่มต้นไม้และผลรับส่งจริง','Tree cover needs a field check'):L(...statuses[link.status])}`;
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
      : placementAction??L(...actions[link.status])),
    verification:previous,
  };
}

function keepClaimsWithinEvidence(brief,data) {
  const hasTest = Boolean(data.links[data.focus-1]?.measuredTest);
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
      <div><h2></h2><p class="field-ai-context"></p></div>
    </div>
    <div class="field-ai-topics" role="group"></div>
    <form class="field-ai-compose">
      <label for="field-ai-question"></label>
      <div class="field-ai-input-row"><input id="field-ai-question" type="text" maxlength="280" autocomplete="off" aria-describedby="field-ai-question-hint"><button type="submit" class="field-ai-send"></button></div>
      <p id="field-ai-question-hint"></p>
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

  let geminiReady = false;
  const briefApi = new URL('./api/plan-brief',import.meta.url);

  async function checkGemini(){
    let state = 'unavailable';
    if (localServices) {
      try {
        const response = await fetch(briefApi,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(6000)});
        if (response.ok && (await response.json()).available) state = 'ready';
      } catch { /* The map model keeps working when the advisor service is unavailable. */ }
    }
    geminiReady = state === 'ready';
    document.dispatchEvent(new CustomEvent('filedlink-gemini-status',{detail:{state}}));
    refresh();
  }

  function paint(brief, generated, data) {
    output.replaceChildren();
    answered.hidden = !data.question || !generated;
    answered.textContent = answered.hidden ? '' : L('คำถามของคุณ · ','Your question · ') + data.question;
    $('.field-ai-source').textContent = generated ? 'Gemini 3.1 Flash-Lite' : L('จากแบบจำลอง LoRa','LoRa model');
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
    $('.field-ai-context').textContent = node ? `Node ${data.focus} · ${t(node.name)} · ${fmt(link.distanceM)}` : L('คำแนะนำตามแผนของคุณ','Guidance for your placements');
    chips.setAttribute('aria-label', L('เลือกคำถามให้ Gemini','Choose a question for Gemini'));
    for (const button of chips.querySelectorAll('button')) {
      button.textContent = L(...topics[button.dataset.topic]);
      button.setAttribute('aria-pressed', String(!question && topic === button.dataset.topic));
      button.disabled = !data.links.length;
    }
    run.disabled = !data.links.length || !geminiReady;
    run.textContent = request ? L('หยุดรอคำตอบ','Stop waiting') : question ? L('ถามคำถามเดิมอีกครั้ง','Ask again') : L('ถาม Gemini','Ask Gemini');
    run.title = L('ใช้ระยะ ผลคำนวณ และจำนวนแพ็กเก็ตที่บันทึก','Uses distance, modeled link metrics, and recorded packet counts.');
    compose.querySelector('label').textContent = L('พิมพ์คำถามของคุณ','Ask your own question');
    input.placeholder = L('เช่น ถ้ายกตัวรับขึ้นอีก 2 เมตร จะช่วยไหม?','Would raising the receiver by 2 m help?');
    input.disabled = !data.links.length || !geminiReady;
    send.disabled = input.disabled || !input.value.trim();
    send.textContent = L('ส่งคำถาม','Send');
    $('#field-ai-question-hint').textContent = !geminiReady
      ? L('คำแนะนำจากแผนดูได้ทันที เปิดเว็บบนคอมและตั้งค่า Gemini เพื่อถามเพิ่มเติม','Map guidance is ready. To ask Gemini, run FiledLink locally with a Gemini key.')
      : L('Gemini จะใช้คำถามนี้และข้อมูลจากแผนที่กำลังดู','Gemini uses your question and the layout you’re viewing.');
    $('.field-ai-basis').textContent = link?.measuredTest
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
    paint(cached ?? baseline(data),Boolean(cached),data);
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
          : error === 'sign_in_required' ? L('เปิดหน้านี้ใหม่แล้วเข้าสู่ระบบ FiledLink เพื่อถาม Gemini','Reload the page and sign in to FiledLink to use Gemini.')
          : error === 'invalid_plan' ? L('Gemini อ่านแผนนี้ไม่ได้ ลองตรวจตำแหน่งและความสูงของอุปกรณ์','Gemini could not read this plan. Check the device placements and heights.')
          : L('ตอนนี้ติดต่อ Gemini ไม่ได้ ข้อแนะนำด้านบนมาจากแผนที่เลือก','Gemini is unavailable. The guidance above comes from your selected plan.');
        return;
      }
      const brief = keepClaimsWithinEvidence(result.brief,data);
      cache.set(key,brief);
      if (cache.size > 16) cache.delete(cache.keys().next().value);
      paint(brief,true,data);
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
  window.addEventListener('plan-updated',() => refresh(550));
  window.addEventListener('terrain-updated',() => refresh(550));
  window.addEventListener('hashchange',() => refresh());
  window.addEventListener('signal-focus',() => refresh(400));
  window.addEventListener('signal-preview',() => refresh(750));
  document.addEventListener('filedlink-languagechange',() => refresh(400));
  void checkGemini();
  refresh();
}
