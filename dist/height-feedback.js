import {estimateLinkScore} from './link-score.js';

export function syncMastSlider(slider,savedHeight,trialHeight){
  const delta=trialHeight-savedHeight;
  slider.min=Math.min(0,delta);
  slider.max=Math.max(delta,Math.min(10,100-savedHeight));
  slider.value=delta;
}

export function previewHeights(preview,language){
  const en=language==='en',unit=en?'m':'ม.';
  const parts=[(en?'Receiver ':'เสาตัวรับ ')+preview.height+' '+unit];
  if(preview.sensorHeight){
    const index=preview.trial.nodes.findIndex(n=>n.id===preview.sensorHeight.id);
    parts.push((en?'Sensor ':'จุดวัด ')+(index+1)+' · '+preview.sensorHeight.height+' '+unit);
  }
  return parts.join(' · ');
}

export function heightFeedback(link,baseline,language){
  const en=language==='en';
  const score=link&&estimateLinkScore(link.analysis,link.status);
  if(!score)return en?'Score unavailable · Check terrain coverage and radio settings.':'ยังประเมินคะแนนไม่ได้ · ตรวจข้อมูลระดับพื้นที่และการตั้งค่าวิทยุ';
  const before=baseline&&estimateLinkScore(baseline.analysis,baseline.status);
  const points=before&&before.value!==score.value?`${before.value}/10 → ${score.value}/10`:`${score.value}/10`;
  return [en?'Estimated score '+points:'คะแนนประเมิน '+points,clearanceFeedback(link,language)].filter(Boolean).join(' · ');
}

export function clearanceFeedback(link,language){
  const clearance=link?.analysis.minimum;
  if(link?.analysis.terrainStatus!=='ready'||!Number.isFinite(clearance))return '';
  const en=language==='en';
  const metres=new Intl.NumberFormat(en?'en':'th-TH',{maximumFractionDigits:2}).format(Math.abs(clearance));
  return clearance<0
    ?(en?`Needs ${metres} m more clearance`:`แนวสัญญาณยังขาดระยะเผื่อ ${metres} ม.`)
    :(en?`${metres} m of clearance to spare`:`แนวสัญญาณมีระยะเผื่อเหลือ ${metres} ม.`);
}
