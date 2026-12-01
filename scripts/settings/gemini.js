const el = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
let lang = params.get('lang') === 'en' ? 'en' : 'th';
let state = '', busy = false;
const copy = {
  title:['เชื่อม Gemini','Connect Gemini'],
  intro:['วางคีย์จาก Google AI Studio เพื่อทดสอบคำตอบสั้น ๆ และบันทึกบนเครื่องนี้','Paste your Google AI Studio key to test a short reply and save the connection on this computer.'],
  'key-label':['คีย์ Gemini API','Gemini API key'],
  google:['เปิด Google AI Studio','Open Google AI Studio'],
  connect:['ทดสอบและเชื่อม','Test and connect'],
  back:['กลับไปเช็กสัญญาณ','Return to Check signal'],
  checking:['กำลังทดสอบกับ Gemini…','Testing a reply from Gemini…'],
  success:['Gemini ตอบกลับแล้ว กลับไปถามจากแผนได้เลย','Gemini replied. Your field advisor is ready.'],
  connected:['เครื่องนี้เชื่อมกับ Gemini แล้ว','Gemini is connected on this computer.'],
  invalid_gemini_key:['Google ใช้คีย์นี้ไม่ได้ ตรวจว่าคัดลอกมาครบและคีย์ยังเปิดใช้งานอยู่','Google could not use this key. Check that it is complete and still active.'],
  gemini_access_denied:['คีย์นี้ไม่มีสิทธิ์ใช้โมเดล ตรวจสิทธิ์ Gemini API ของโปรเจกต์','This key cannot access the model. Check Gemini API access in the Google project.'],
  quota:['โควตา Google ของโปรเจกต์นี้เต็ม ลองอีกครั้งเมื่อโควตาคืน','This Google project has reached its quota. Try again when quota is available.'],
  model_unavailable:['โปรเจกต์นี้ยังเรียกโมเดลที่ใช้กับ FiledLink ไม่ได้','The model used by FiledLink is unavailable for this project.'],
  key_save_failed:['Google ตอบแล้ว แต่บันทึกคีย์บนเครื่องไม่สำเร็จ ตรวจสิทธิ์โฟลเดอร์ของผู้ใช้','Google replied, but FiledLink could not save the key. Check write access to your local user settings.'],
  setup_busy:['กำลังเชื่อมจากอีกแท็บ ลองใหม่อีกครั้ง','A connection is being saved in another tab. Try again shortly.'],
  gemini_busy:['Google ไม่ว่างชั่วคราว ลองอีกครั้งในอีกสักครู่','Google is busy. Try again shortly.'],
  gemini_timeout:['หมดเวลารอคำตอบจาก Google ลองอีกครั้ง','Google took too long to respond. Try again.'],
  gemini_unavailable:['เชื่อมต่อ Google ไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองใหม่','Could not reach Google. Check the connection and try again.'],
};
const back = new URL('../',location.href);
for (const key of ['example','view']) {
  const value = params.get(key);
  if (value && /^[a-z0-9-]{1,24}$/i.test(value)) back.searchParams.set(key,value);
}
back.hash = 'advisor';
el('back').href = back;
function render() {
  document.documentElement.lang = lang;
  const i = lang === 'en' ? 1 : 0;
  for (const name of ['title','intro','key-label','google','connect','back']) el(name).textContent = copy[name][i];
  document.title = copy.title[i] + ' · FiledLink';
  el('state').textContent = state ? (copy[state] ?? copy.gemini_unavailable)[i] : '';
  for (const button of document.querySelectorAll('[data-language]')) button.setAttribute('aria-pressed',String(button.dataset.language === lang));
  el('connect').disabled = busy;
}
for (const button of document.querySelectorAll('[data-language]')) button.onclick = () => { lang=button.dataset.language; render(); };
render();
fetch('/api/plan-brief',{cache:'no-store',signal:AbortSignal.timeout(9000)}).then(r=>r.json()).then(r=>{
  if (!busy && !state && r.available) { state='connected'; render(); }
}).catch(()=>{});
document.querySelector('form').addEventListener('submit',async event=>{
  event.preventDefault();
  if (busy) return;
  busy=true; state='checking'; render();
  try {
    const request = fetch('/api/settings/gemini',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({key:el('gemini-key').value.trim()}),signal:AbortSignal.timeout(35000)});
    el('gemini-key').value='';
    const response = await request;
    const result = await response.json();
    state = response.ok && result.available ? 'success' : (result.error ?? 'gemini_unavailable');
    if (state === 'success' && typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel('filedlink-gemini');
      channel.postMessage('connected'); channel.close();
    }
  } catch { state='gemini_unavailable'; }
  finally {busy=false; render();}
});
