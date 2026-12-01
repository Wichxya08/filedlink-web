import {language} from './i18n.js';
export function installJourney({getState}) {
  const $=s=>document.querySelector(s), L=(th,en)=>language==='en'?en:th;
  const menu=$('#pin-menu'); $('.map-column').append(menu);
  const bar=document.createElement('section');bar.className='journey-bar';bar.setAttribute('aria-label','Next step');document.body.append(bar);
  const banner=document.createElement('div');banner.className='journey-context';$('.planner-top').after(banner);
  function render(){
    const s=getState(), page=location.hash.slice(1)||'home', count=s.nodes.length;
    banner.innerHTML=`<b>${L('ตำแหน่งในแผน ไม่ใช่อุปกรณ์ที่เชื่อมต่อแล้ว','Planned locations — not connected devices')}</b><span>${L('สีเหลือง = ตัวรับหลัก · สีฟ้า = จุดวัด · กรอบเขียว = พื้นที่สวน','Yellow = receiver · Blue = sensor · Green outline = field')}</span>`;
    bar.hidden=!['planner','recommendations','validation'].includes(page);
    let title='',detail='',href='',label='';
    if(page==='planner'){title=count?L(`วางแล้ว ${count} จุดวัด · ไปต่อได้เลย`,`${count} sensors placed · Ready to review`):L('ต่อไป: เพิ่มจุดวัดในสวน','Next: add a sensor to your field');detail=L('วางครบแล้ว กดปุ่มนี้เพื่อดูว่าควรปรับอะไร','When your pins are ready, check what needs adjusting.');href=count?'#advisor':'#planner';label=count?L('ตรวจแผนของฉัน →','Review my plan →'):L('＋ เพิ่มจุดวัด','＋ Add a sensor');}
    if(page==='recommendations'){title=L('เลือกตำแหน่งแล้ว ตรวจแผนอีกครั้ง','After choosing a location, review the updated plan');detail=L('การเลือกจะย้ายตัวรับหลักในแผนเท่านั้น','Choosing a location moves the planned receiver only.');href='#advisor';label=L('ตรวจแผนที่ปรับแล้ว →','Review updated plan →');}
    if(page==='validation'){title=L('บันทึกผลแล้ว กลับไปดูข้อสรุป','Saved a test? Return to your summary');detail=L('ผลที่ตรงกับตำแหน่งและความสูงปัจจุบันจะใช้ประกอบคำแนะนำ','Tests matching current positions and heights inform the advice.');href='#advisor';label=L('ดูข้อสรุปของแผน →','View plan summary →');}
    bar.innerHTML=`<div><strong>${title}</strong><small>${detail}</small></div><a class="button journey-next" href="${href}">${label}</a>`;
    if(page==='planner'&&!count)bar.querySelector('.journey-next').onclick=e=>{e.preventDefault();$('.map-dock [data-tool="node"]').click();$('#map').scrollIntoView({block:'center',behavior:'smooth'});};
    document.body.classList.toggle('has-journey',!bar.hidden);
  }
  window.addEventListener('hashchange',render);window.addEventListener('plan-updated',render);
  document.querySelectorAll('[data-lang]').forEach(b=>b.addEventListener('click',render));
  document.addEventListener('keydown',e=>{if(e.key==='Escape')document.body.classList.remove('inspector-open','map-tools-open');});
  render();
}
