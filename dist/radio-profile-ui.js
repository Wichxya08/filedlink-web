import {language} from './i18n.js';
import {DR124_PROFILE,DR124_DATASHEET,RADIO_NUMBERS,dr124Radio,radioStatus,changeRadioMode} from './radio-profile.js';

const L=(th,en)=>language==='en'?en:th;

export function mountRadioProfile({getState,applyRadio}) {
  const field=document.querySelector('#freq').closest('details');
  field.dataset.localized='';
  const controls=document.createElement('div');
  controls.className='radio-profile-controls';
  controls.innerHTML=`
    <label><span data-profile-label></span><select id="radio-profile">
      <option value="${DR124_PROFILE}">PUSR USR-DR124-12</option><option value="custom"></option></select></label>
    <div data-dr124-settings>
      <div class="two-cols"><label><span data-mode-label></span><select id="radio-modulation">
        <option value="lora">LoRa</option><option value="flrc">FLRC</option></select></label>
      <label><span data-rate-label></span><select id="radio-rate"></select></label></div>
      <label>FEC<select id="radio-fec"><option value="1">1</option><option value="2">2</option><option value="3">3</option></select></label>
      <label><span data-source-label></span><select id="radio-sensitivity-source">
        <option value="datasheet"></option><option value="documented"></option></select></label>
      <label data-evidence-field><span data-evidence-label></span><input id="radio-evidence" maxlength="240"></label>
      <label><span data-firmware-label></span><input id="radio-firmware" maxlength="80"></label>
    </div><p class="helper" data-radio-note role="status"></p>
    <a href="${DR124_DATASHEET}" target="_blank" rel="noopener" data-radio-source></a>`;
  field.querySelector('p').after(controls);
  const summary=document.createElement('div');
  summary.className='signal-radio-profile';
  summary.dataset.localized='';
  summary.innerHTML=`<div><span role="status"></span><p data-radio-mismatch hidden></p></div>
    <div class="signal-radio-actions"><button type="button" data-use-dr124 hidden></button><button type="button" data-device-settings></button></div>`;
  document.querySelector('.signal-heading').append(summary);
  const $=selector=>controls.querySelector(selector);

  function render() {
    const radio=getState().radio;
    const dr124=radio.profile===DR124_PROFILE;
    $('#radio-profile').value=dr124?DR124_PROFILE:'custom';
    $('[data-profile-label]').textContent=L('รุ่นอุปกรณ์','Device profile');
    $('#radio-profile option[value="custom"]').textContent=L('ค่ากำหนดเอง / แผนเดิม','Custom / imported settings');
    $('[data-dr124-settings]').hidden=!dr124;
    $('[data-mode-label]').textContent=L('โหมดวิทยุ','Radio mode');
    $('[data-rate-label]').textContent=L('Rate index จากอุปกรณ์','Device rate index');
    $('[data-source-label]').textContent=L('ที่มาความไวรับ','Receiver sensitivity source');
    $('#radio-sensitivity-source option[value="datasheet"]').textContent=L('ค่ามาตรฐานผู้ผลิต · LoRa rate 1','Manufacturer reference · LoRa rate 1');
    $('#radio-sensitivity-source option[value="documented"]').textContent=L('ค่าจากเอกสารหรือการวัดของคุณ','Your documented or measured value');
    $('[data-evidence-label]').textContent=L('เอกสาร/ผลทดสอบที่ใช้กับ rate และ FEC นี้','Evidence for this rate and FEC');
    $('[data-firmware-label]').textContent=L('Firmware ที่อ่านจากอุปกรณ์ (ถ้ามี)','Firmware read from the unit (optional)');
    const mode=radio.modulation??'lora';
    $('#radio-modulation').value=mode;
    const count=mode==='flrc'?6:8;
    const rate=$('#radio-rate');
    if(rate.options.length!==count)rate.replaceChildren(...Array.from({length:count},(_,i)=>new Option(String(i+1),String(i+1))));
    rate.value=String(radio.rate??1);
    $('#radio-fec').value=String(radio.fec??2);
    $('#radio-sensitivity-source').value=radio.sensitivitySource??'datasheet';
    $('[data-evidence-field]').hidden=radio.sensitivitySource!=='documented';
    $('#radio-evidence').value=radio.sensitivityEvidence??'';
    $('#radio-firmware').value=radio.firmware??'';
    for(const key of RADIO_NUMBERS) {
      const input=document.getElementById(key);
      input.value=radio[key]??'';
      input.required=key!=='sensitivity';
    }
    const frequency=document.getElementById('freq');
    frequency.min=dr124?'2400':'100';
    frequency.max=dr124?'2500':'6000';
    document.getElementById('tx').readOnly=dr124;
    document.getElementById('sensitivity').readOnly=dr124&&radio.sensitivitySource==='datasheet';
    const ready=radioStatus(radio)==='ready';
    $('[data-radio-note]').textContent=dr124
      ? L('12 dBm ±1 dB · −140 dBm ใช้เป็นค่าอ้างอิง LoRa ที่ 0.268 kbps เท่านั้น ยืนยัน rate/FEC และเสาอากาศกับอุปกรณ์จริง เกนเสาเริ่มที่ 0 dBi และสายรวม 2 dB เป็นสมมติฐานที่แก้ได้',
        '12 dBm ±1 dB. −140 dBm is a LoRa reference at 0.268 kbps. Confirm rate/FEC and the antenna assembly on the unit. The 0 dBi gains and 2 dB total cable loss are editable assumptions.')
      : L('กำลังใช้ค่าจากแผนเดิมหรือที่คุณกำหนด เลือกรุ่นอุปกรณ์เพื่อเปลี่ยนโปรไฟล์','Using imported or custom assumptions. Select a device to change the profile.');
    $('[data-radio-source]').textContent=L('เปิดสเปกผู้ผลิต ↗','Open manufacturer specifications ↗');
    $('[data-radio-source]').hidden=!dr124;
    const name=dr124?'USR-DR124-12':L('ค่ากำหนดเอง','Custom profile');
    summary.querySelector('span').textContent=ready
      ? name+' · '+radio.freq+' MHz · '+radio.tx+' dBm · '+L('ค่าประเมิน · ยืนยันหน้างาน','Planning assumptions · verify on site')
      : name+' · '+L('ต้องระบุความไวรับสำหรับโหมดนี้ก่อนให้คะแนน','Receiver sensitivity needed for this mode');
    const offerDr124=!dr124;
    const mismatch=summary.querySelector('[data-radio-mismatch]');
    mismatch.hidden=!offerDr124;
    mismatch.textContent=L('ถ้าใช้ DR124‑12 ให้เปลี่ยนโปรไฟล์เพื่อคำนวณใหม่จากสเปกของรุ่นนี้',
      'Using a DR124‑12? Switch profiles to recalculate with this model’s settings.');
    const useDr124=summary.querySelector('[data-use-dr124]');
    useDr124.hidden=!offerDr124;
    useDr124.textContent=L('ใช้ DR124‑12','Use DR124‑12');
    summary.querySelector('[data-device-settings]').textContent=L('ตั้งค่าอุปกรณ์','Device settings');
    summary.dataset.state=ready&&!offerDr124?'ready':'unknown';
  }

  $('#radio-profile').onchange=event=>{
    const radio=getState().radio;
    applyRadio(event.target.value===DR124_PROFILE?dr124Radio():{
      freq:radio.freq,tx:radio.tx,sensitivity:radio.sensitivity,
      txGain:radio.txGain,rxGain:radio.rxGain,loss:radio.loss,fade:radio.fade,
      profile:'custom',
    });
  };
  for(const [id,key] of [['radio-modulation','modulation'],['radio-rate','rate'],['radio-fec','fec']]) {
    $('#'+id).onchange=event=>applyRadio(changeRadioMode(getState().radio,{
      [key]:key==='modulation'?event.target.value:Number(event.target.value),
    }));
  }
  $('#radio-sensitivity-source').onchange=event=>{
    const radio=getState().radio,source=event.target.value;
    applyRadio({...radio,sensitivitySource:source,sensitivityEvidence:'',
      sensitivity:source==='datasheet'&&radio.modulation==='lora'&&radio.rate===1&&radio.fec===2?-140:null});
  };
  $('#radio-evidence').onchange=event=>applyRadio({...getState().radio,sensitivityEvidence:event.target.value.trim()});
  $('#radio-firmware').onchange=event=>applyRadio({...getState().radio,firmware:event.target.value.trim()});
  for(const key of RADIO_NUMBERS) {
    const input=document.getElementById(key);
    input.onchange=()=>{
      if(!input.checkValidity()){input.reportValidity();render();return;}
      applyRadio({...getState().radio,[key]:input.value===''?null:input.valueAsNumber});
    };
  }
  summary.querySelector('[data-use-dr124]').onclick=()=>{
    applyRadio(dr124Radio());
    summary.querySelector('[data-device-settings]').focus({preventScroll:true});
  };
  summary.querySelector('[data-device-settings]').onclick=()=>{
    location.hash='planner';
    document.body.classList.add('map-tools-open');
    document.querySelector('[data-map-step="place"]')?.click();
    document.querySelector('#toggle-tools')?.setAttribute('aria-expanded','true');
    field.open=true;
    requestAnimationFrame(()=>{
      field.scrollIntoView({block:'center'});
      $('#radio-profile').focus({preventScroll:true});
    });
  };
  document.addEventListener('filedlink-languagechange',render);
  render();
  return {render};
}
