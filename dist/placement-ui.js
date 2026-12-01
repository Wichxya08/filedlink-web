import {language} from './i18n.js';
import {insideNoGo,nodeTargetStatus,receiverSiteStatus} from './placement-model.js';

const L=(th,en)=>language==='en'?en:th;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function mountPlacementUI({getPlan,getItem,setTool,setTarget,select,applySite,commitSites,commitNoGo}){
  const toolGrid=document.querySelector('.tool-grid');
  const toolDock=document.querySelector('.map-dock-more-menu')||toolGrid;
  const addTool=(kind,icon,th,en)=>{
    const button=document.createElement('button');button.type='button';button.dataset.tool=kind;
    button.innerHTML=`<b aria-hidden="true">${icon}</b><span></span>`;button.querySelector('span').textContent=L(th,en);
    button.title=L(th,en);button.setAttribute('aria-label',L(th,en));buttonDock(button);return button;
  };
  function buttonDock(button){
    toolDock.append(button);
  }
  const siteTool=addTool('site','⌂','เพิ่มจุดติดตั้งตัวรับ','Add receiver site');
  const zoneTool=addTool('no-go','⊘','วาดเขตห้ามติดตั้ง','Draw no-go area');
  const form=document.querySelector('#item-form'),submit=form.querySelector('button[type="submit"]');
  const siteFields=document.createElement('fieldset');siteFields.id='receiver-site-fields';siteFields.hidden=true;siteFields.className='placement-fields';
  siteFields.innerHTML=`<legend></legend><p class="helper" data-site-help></p>
    <label><span data-site-power-label></span><select id="site-power"><option value="unknown"></option><option value="yes"></option><option value="no"></option></select></label>
    <label><span data-site-backhaul-label></span><select id="site-backhaul"><option value="unknown"></option><option value="ethernet"></option><option value="wifi"></option><option value="cellular"></option><option value="none"></option></select></label>
    <label><span data-site-access-label></span><select id="site-access"><option value="unknown"></option><option value="yes"></option><option value="no"></option></select></label>
    <label><span data-site-mast-label></span><input id="site-mast" type="number" min="1" max="100" step=".5" value="6"></label>`;
  form.insertBefore(siteFields,submit);
  const nodeFields=document.createElement('fieldset');nodeFields.id='sensor-target-fields';nodeFields.hidden=true;nodeFields.className='placement-fields';
  nodeFields.innerHTML=`<legend></legend><p class="helper" data-target-help></p>
    <button type="button" id="target-pick" class="button small"></button><p id="target-status" class="placement-status" aria-live="polite"></p>
    <div class="two-cols"><label><span data-zone-radius-label></span><input id="target-radius" type="number" min="1" max="500" step="1" value="20"></label>
    <label><span data-cable-limit-label></span><input id="cable-limit" type="number" min=".1" max="100" step=".1" value="10"></label></div>`;
  form.insertBefore(nodeFields,submit);

  const panel=document.createElement('details');panel.className='tool-section placement-tools';panel.open=true;
  panel.innerHTML=`<summary></summary><p class="helper" data-placement-help></p><div data-placement-current></div>
    <div class="placement-subhead" data-sites-title></div><div class="placement-list" data-sites></div>
    <div class="placement-subhead" data-zones-title></div><div class="placement-list" data-zones></div>`;
  document.querySelector('#node-list').closest('.tool-section').after(panel);

  function localize(){
    siteTool.querySelector('span').textContent=L('จุดติดตั้งตัวรับ','Receiver site');
    zoneTool.querySelector('span').textContent=L('เขตห้ามติดตั้ง','No-go area');
    siteTool.title=L('เพิ่มจุดติดตั้งตัวรับ','Add receiver site');siteTool.setAttribute('aria-label',siteTool.title);
    zoneTool.title=L('วาดเขตห้ามติดตั้ง','Draw no-go area');zoneTool.setAttribute('aria-label',zoneTool.title);
    siteFields.querySelector('legend').textContent=L('ข้อจำกัดตำแหน่งติดตั้งตัวรับ','Receiver-site checks');
    siteFields.querySelector('[data-site-help]').textContent=L('บันทึกสิ่งที่สำรวจได้จริง จุดที่ยังไม่รู้จะยังแสดงเป็น “ต้องตรวจ”','Record what you have actually checked. Unknown items stay marked for a site visit.');
    siteFields.querySelector('[data-site-power-label]').textContent=L('มีไฟเลี้ยงตรงนี้ไหม','Power available here');
    siteFields.querySelector('[data-site-backhaul-label]').textContent=L('ทางเชื่อมอินเทอร์เน็ต','Internet connection');
    siteFields.querySelector('[data-site-access-label]').textContent=L('เข้าไปดูแลอุปกรณ์ได้ไหม','Can the team access it');
    siteFields.querySelector('[data-site-mast-label]').textContent=L('เสาสูงสุดที่ตั้งได้ (ม.)','Maximum feasible mast (m)');
    [['site-power','unknown','ยังไม่ทราบ','Not checked'],['site-power','yes','มี','Available'],['site-power','no','ไม่มี','Unavailable'],
      ['site-backhaul','unknown','ยังไม่ทราบ','Not checked'],['site-backhaul','ethernet','สาย LAN','Ethernet'],['site-backhaul','wifi','Wi‑Fi','Wi‑Fi'],
      ['site-backhaul','cellular','มือถือ','Cellular'],['site-backhaul','none','ไม่มี','None'],
      ['site-access','unknown','ยังไม่ทราบ','Not checked'],['site-access','yes','เข้าได้','Accessible'],['site-access','no','เข้าไม่ได้','Not accessible']]
      .forEach(([id,value,th,en])=>siteFields.querySelector(`#${id} option[value="${value}"]`).textContent=L(th,en));
    nodeFields.querySelector('legend').textContent=L('จุดวัดและสายเซนเซอร์','Sensor target and cable');
    nodeFields.querySelector('[data-target-help]').textContent=L('เลือกจุดที่ต้องการวัดบนแผนที่ ระบบใช้ระยะเส้นตรงเบื้องต้น; เผื่อระยะเดินสายจริงและการติดตั้งด้วย','Mark where you want to measure. The map uses straight-line distance; allow extra length for the real cable route and installation.');
    nodeFields.querySelector('#target-pick').textContent=L('⌖ เลือกจุดวัดบนแผนที่','⌖ Choose target on map');
    nodeFields.querySelector('[data-zone-radius-label]').textContent=L('รัศมีพื้นที่เป้าหมาย (ม.)','Target-zone radius (m)');
    nodeFields.querySelector('[data-cable-limit-label]').textContent=L('สายยาวได้สูงสุด (ม.)','Maximum cable length (m)');
    panel.querySelector('summary').textContent=L('ตำแหน่งและข้อจำกัด','Placement checks');
    panel.querySelector('[data-placement-help]').textContent=L('วาดเขตห้ามติดตั้ง แล้วปักหมุดจุดที่มีไฟ อินเทอร์เน็ต และทางเข้าได้','Mark no-go areas, then add receiver sites with known power, internet and access.');
    panel.querySelector('[data-sites-title]').textContent=L('จุดติดตั้งตัวรับที่สำรวจแล้ว','Surveyed receiver sites');
    panel.querySelector('[data-zones-title]').textContent=L('เขตห้ามติดตั้ง','No-go areas');
  }

  function render(){
    const plan=getPlan(),item=getItem(),isSite=plan.receiverSites.some(site=>site.id===item?.id),isNode=plan.nodes.some(node=>node.id===item?.id);
    siteFields.hidden=!isSite;siteFields.querySelectorAll('input,select').forEach(field=>field.disabled=!isSite);
    nodeFields.hidden=!isNode;nodeFields.querySelectorAll('input').forEach(field=>field.disabled=!isNode);
    if(isSite){
      for(const [id,key] of [['site-power','power'],['site-backhaul','backhaul'],['site-access','access']])document.getElementById(id).value=item[key];
      document.getElementById('site-mast').value=item.mastLimitM;
    }
    if(isNode){
      document.getElementById('target-radius').value=item.targetZoneRadiusM??20;
      document.getElementById('cable-limit').value=item.maxCableLengthM??10;
      const result=nodeTargetStatus(item,plan),status=document.getElementById('target-status');
      status.dataset.state=result.status;
      const reason=result.status==='ready'?L('อยู่ในเขตเป้าหมายและสายยาวพอ','Inside the target zone and within cable reach'):
        result.distanceM>item.maxCableLengthM?L('สายยาวเกินค่าที่กำหนด','Cable exceeds the selected limit'):
          L('อุปกรณ์อยู่นอกเขตพื้นที่เป้าหมาย','Node is outside the target zone');
      status.textContent=item.target
        ?L(`${result.status==='ready'?'ผ่าน':'ตรวจเพิ่ม'} · เส้นตรง ${result.distanceM.toFixed(1)} ม. · ${reason}`,`${result.status==='ready'?'Within limits':'Needs attention'} · straight line ${result.distanceM.toFixed(1)} m · ${reason}`)
        :L('ยังไม่ได้ปักจุดที่ต้องการวัด','No intended measurement point has been marked.');
    }
    const current=plan.receiverSites.find(site=>site.id===plan.gateway.siteId),currentBlocked=insideNoGo(plan.gateway,plan.noGoAreas);
    const currentStatus=current?receiverSiteStatus(current,plan.gateway):{status:currentBlocked?'blocked':'review',reasons:[]};
    const currentBox=panel.querySelector('[data-placement-current]');currentBox.className='placement-status';currentBox.dataset.state=currentStatus.status;
    const reason=currentBlocked?L('อยู่ในเขตห้ามติดตั้ง','Inside a no-go area'):!current?L('ยังไม่ได้ผูกกับจุดติดตั้งที่สำรวจ','No surveyed site is linked yet'):
      currentStatus.status==='ready'?L('ไฟ อินเทอร์เน็ต ทางเข้า และความสูงเสาผ่านเบื้องต้น','Power, internet, access and mast height recorded'):
        L('ยังต้องตรวจไฟ อินเทอร์เน็ต ทางเข้า หรือความสูงเสา','Check power, internet, access and feasible mast height');
    currentBox.textContent=L(`ตัวรับหลัก: ${currentStatus.status==='ready'&&!currentBlocked?'ผ่าน':currentBlocked?'ติดข้อจำกัด':'ยังต้องตรวจ'} · ${reason}`,
      `Current receiver: ${currentStatus.status==='ready'&&!currentBlocked?'ready':currentBlocked?'blocked':'needs a check'} · ${reason}`);
    panel.querySelector('[data-sites]').innerHTML=plan.receiverSites.length?plan.receiverSites.map(site=>{
      const check=receiverSiteStatus(site,{...plan.gateway,height:site.height});
      const internet={ethernet:L('LAN','Ethernet'),wifi:'Wi‑Fi',cellular:L('มือถือ','Cellular'),none:L('ไม่มีเน็ต','No internet'),unknown:L('ยังไม่รู้','Not checked')};
      const siteState=check.status==='ready'?L('ผ่าน','ready'):check.status==='blocked'?L('ใช้ไม่ได้','blocked'):L('ต้องตรวจ','check');
      return `<div class="placement-row"><button type="button" data-site-select="${esc(site.id)}"><b>${esc(site.name)}</b><small>${site.power==='yes'?'⚡':site.power==='no'?'○':'?'} · ${internet[site.backhaul]} · ${site.access==='yes'?L('เข้าถึงได้','accessible'):site.access==='no'?L('เข้าไม่ได้','no access'):L('ต้องตรวจ','check access')} · ${siteState}</small></button><button type="button" data-site-use="${esc(site.id)}" aria-label="${L('ใช้ตำแหน่งนี้เป็นตัวรับหลัก','Use as main receiver')}">↗</button><button type="button" data-site-delete="${esc(site.id)}" aria-label="${L('ลบจุดติดตั้ง','Delete receiver site')}">×</button></div>`;
    }).join(''):`<p class="helper">${L('ยังไม่มีจุดติดตั้งที่สำรวจ','No receiver sites added yet.')}</p>`;
    panel.querySelector('[data-zones]').innerHTML=plan.noGoAreas.length?plan.noGoAreas.map(area=>`<div class="placement-row"><span><b>${esc(area.name)}</b><small>${area.polygon.length} ${L('มุม','corners')}</small></span><button type="button" data-zone-delete="${esc(area.id)}" aria-label="${L('ลบเขตห้ามติดตั้ง','Delete no-go area')}">×</button></div>`).join(''):`<p class="helper">${L('ยังไม่ได้วาดเขตห้ามติดตั้ง','No no-go areas drawn.')}</p>`;
    panel.querySelectorAll('[data-site-select]').forEach(button=>button.onclick=()=>select(button.dataset.siteSelect));
    panel.querySelectorAll('[data-site-use]').forEach(button=>button.onclick=()=>applySite(plan.receiverSites.find(site=>site.id===button.dataset.siteUse)));
    panel.querySelectorAll('[data-site-delete]').forEach(button=>button.onclick=()=>commitSites(plan.receiverSites.filter(site=>site.id!==button.dataset.siteDelete)));
    panel.querySelectorAll('[data-zone-delete]').forEach(button=>button.onclick=()=>commitNoGo(plan.noGoAreas.filter(area=>area.id!==button.dataset.zoneDelete)));
    siteTool.disabled=plan.receiverSites.length>=50;zoneTool.disabled=plan.noGoAreas.length>=30;
  }
  document.getElementById('target-pick').onclick=()=>{if(getItem()&&getPlan().nodes.some(node=>node.id===getItem().id))setTarget(getItem().id);};
  document.addEventListener('filedlink-languagechange',()=>{localize();render();});
  localize();render();
  return {render,readFields(item){
    if(getPlan().receiverSites.some(site=>site.id===item.id))return {power:document.getElementById('site-power').value,
      backhaul:document.getElementById('site-backhaul').value,access:document.getElementById('site-access').value,
      mastLimitM:document.getElementById('site-mast').valueAsNumber};
    if(getPlan().nodes.some(node=>node.id===item.id))return {targetZoneRadiusM:document.getElementById('target-radius').valueAsNumber,
      maxCableLengthM:document.getElementById('cable-limit').valueAsNumber};
    return {};
  }};
}
