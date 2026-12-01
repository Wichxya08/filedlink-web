import {receiptNotices} from './receipt-notices.js';
import {language} from './i18n.js';
import {normalizeReadings, sampleReadings} from './sensor-data.js?v=20261130-readings';
import {mountSensorResults, receiptTime, recordUrl} from './sensor-results.js?v=20261130-readings';
import {hillsideDataUrl} from './hillside-example.js';
import {mountHillsideLive} from './hillside-live.js';

import {projectUrl,publishableKey} from './farm-config.js';
const refreshMs = 30000;
const L = (th, en) => language === 'en' ? en : th;

export function mountSensorPage(root, {hillside = false} = {}) {
  let client, session, timer, request, opening, snapshotRequest, snapshot;
  let receiptStates = new Map();
  const liveLink = new URLSearchParams(location.search).get('readings') === 'live';
  let mode = hillside ? 'hill' : liveLink ? 'live' : 'recorded';
  let status = 'starting', error = '', rows = [], loaded = false, checkedAt = 0, epoch = 0, busy = false;
  let snapshotError = false, demoRows;
  const active = () => location.hash === '#data';

  root.innerHTML = `<header class="sensor-heading"><h1></h1></header>
    <div class="sensor-toolbar"><div class="sensor-tabs" role="group"></div><div class="sensor-actions"></div></div>
    <p class="sensor-status" role="status"></p>
    <div class="sensor-auth" hidden></div><div class="sensor-results"></div><div class="hill-demo-host" hidden></div>`;
  const find = selector => root.querySelector(selector);
  const auth = find('.sensor-auth');
  auth.innerHTML = `<form class="paper sensor-login">
    <h2></h2><p></p><label><span></span><input name="email" type="email" autocomplete="username" required></label>
    <label><span></span><input name="password" type="password" autocomplete="current-password" required></label>
    <button class="button blue"></button>
  </form>`;
  const form = auth.querySelector('form');
  const hill = hillside ? mountHillsideLive(find('.hill-demo-host')) : null;
  const results = mountSensorResults(find('.sensor-results'));
  const tabs = find('.sensor-tabs');
  tabs.innerHTML = ['recorded','live','practice'].map(key => `<button type="button" data-mode="${key}"></button>`).join('');

  async function loadSnapshot() {
    if (snapshot || snapshotRequest) return;
    snapshotError = false;
    const controller = new AbortController();
    snapshotRequest = controller;
    const timeout = setTimeout(() => controller.abort(), 10000);
    render();
    try {
      const response = await fetch(recordUrl, {signal:controller.signal});
      if (!response.ok) throw Error('Test record unavailable');
      const data = await response.json();
      const records = normalizeReadings(data.readings);
      if (!records.length || !data.device?.name || records.length !== data.readings.length ||
          records.some(row => row.device !== String(data.device.id) || row.soil === null || row.moisture === null)) {
        throw Error('Invalid test record');
      }
      snapshot = {rows:records, device:data.device};
    } catch { snapshotError = true; }
    finally {
      clearTimeout(timeout); snapshotRequest = null;
      if (mode === 'recorded') render();
    }
  }

  function render(updateResults = true) {
    if (!active()) return;
    find('.sensor-heading h1').textContent = L('ข้อมูลเซนเซอร์', 'Sensor readings');
    tabs.setAttribute('aria-label', L('เลือกแหล่งข้อมูล','Choose a data source'));
    const labels = {
      recorded:L('ผลทดสอบจริง','Recorded test'), live:L('ข้อมูลสดจากฟาร์ม','Live farm'),
      practice:L('โหมดฝึกใช้','Practice'),
    };
    for (const button of tabs.querySelectorAll('button')) {
      const key = button.dataset.mode;
      button.textContent = labels[key];
      button.setAttribute('aria-pressed', String(mode === key || (key === 'practice' && (mode === 'hill' || mode === 'demo'))));
    }
    const button = (action, label, disabled = false) => `<button type="button" data-action="${action}" ${disabled ? 'disabled' : ''}>${label}</button>`;
    const actions = find('.sensor-actions');
    if (mode === 'live') {
      actions.innerHTML = (session || status === 'failed' ? button('refresh', L('รีเฟรช','Refresh'), !!request) : '') +
        (session ? button('signout', L('ออกจากบัญชี','Sign out'), busy) : '');
    } else if (mode === 'demo') {
      actions.innerHTML = hillside ? button('hill', L('ซ้อมกับแปลงบนเขา →','Try hillside simulation →'))
        : `<a href="${hillsideDataUrl}">${L('ซ้อมกับแปลงบนเขา →','Try hillside simulation →')}</a>`;
    } else if (mode === 'hill') {
      actions.innerHTML = button('demo', L('ดูอุปกรณ์ตัวอย่าง','Sample devices')) +
        `<a href="#planner">${L('ดูแผนที่ 3D →','View 3D map →')}</a>`;
    } else {
      actions.innerHTML = snapshotError ? button('retry-test', L('ลองโหลดอีกครั้ง','Retry loading')) : '';
    }
    auth.hidden = mode !== 'live' || status !== 'signed-out';
    form.querySelector('h2').textContent = L('เข้าสู่บัญชีฟาร์ม','Sign in to your farm');
    form.querySelector('p').textContent = L('ใช้บัญชีฟาร์มเพื่อดูค่าที่อุปกรณ์ส่งเข้ามา','Use your farm account to see incoming device readings.');
    form.querySelector('label:nth-of-type(1) span').textContent = L('อีเมล','Email');
    form.querySelector('label:nth-of-type(2) span').textContent = L('รหัสผ่าน','Password');
    form.querySelector('button').textContent = busy ? L('กำลังเข้าสู่ระบบ…','Signing in…') : L('เข้าสู่ระบบ','Sign in');
    form.querySelector('button').disabled = busy;
    const messages = {
      starting:L('กำลังเชื่อมต่อฟาร์ม…','Connecting to your farm…'),
      failed:L('เชื่อมต่อไม่ได้ กดรีเฟรชเพื่อลองอีกครั้ง','Connection unavailable. Select Refresh to retry.'),
      'signed-out':'',
      checking:L('กำลังตรวจสิทธิ์เข้าฟาร์ม…','Checking farm access…'),
      denied:L('บัญชีนี้ยังไม่มีสิทธิ์เข้าฟาร์ม','This account does not have farm access.'),
      accessError:L('ตรวจสิทธิ์เข้าฟาร์มไม่ได้ ลองรีเฟรชอีกครั้ง','Could not check farm access. Select Refresh to retry.'),
      loading:L('กำลังอ่านค่าจาก Supabase…','Fetching readings from Supabase…'),
      ready:L('ตรวจข้อมูลใหม่ทุก 30 วินาที','Checks for new readings every 30 seconds'),
      readError:loaded ? L('รีเฟรชไม่สำเร็จ กำลังแสดงค่าที่ดึงครั้งก่อน','Refresh failed. Showing the last successful fetch.')
        : L('ดึงข้อมูลไม่ได้ กดรีเฟรชเพื่อลองใหม่','Could not fetch readings. Select Refresh to retry.'),
    };
    const statusLine = find('.sensor-status');
    let message;
    if (mode === 'recorded') {
      message = snapshotError ? L('โหลดผลทดสอบไม่ได้ กรุณาลองอีกครั้ง','Could not load the recorded test. Please retry.')
        : snapshot ? L('ผลวัดดินจาก Supabase ช่วงท้ายของการทดสอบ','Soil readings saved from Supabase at the end of the test.')
        : L('กำลังโหลดผลทดสอบ…','Opening the recorded test…');
    } else if (mode === 'demo') {
      message = L('ข้อมูลจำลองสำหรับฝึกดูค่าจากอุปกรณ์','Simulated readings for exploring sample devices.');
    } else if (mode === 'live') {
      message = [error || messages[status], checkedAt ? L(`ดึงข้อมูลล่าสุด ${receiptTime(checkedAt)} ICT`, `Last fetched ${receiptTime(checkedAt)} ICT`) : ''].filter(Boolean).join(' · ');
    }
    statusLine.hidden = !message;
    statusLine.dataset.source = mode;
    if (statusLine.textContent !== (message || '')) statusLine.textContent = message || '';
    find('.sensor-results').hidden = mode === 'hill';
    hill?.setActive(mode === 'hill');
    if (mode === 'hill') { hill.render(); return; }
    if (!updateResults) return;
    if (mode === 'recorded' && snapshot) results.show(snapshot.rows,{mode,archiveDevice:snapshot.device});
    else if (mode === 'live' && loaded) results.show(rows,{mode});
    else if (mode === 'demo') results.show(demoRows ??= sampleReadings(),{mode});
    else results.clear();
  }

  function activate() {
    if (!active()) return;
    render();
    if (mode === 'recorded') loadSnapshot();
    if (mode === 'live') open();
  }

  function changeMode(next) {
    if (mode === next) return;
    stop(); mode = next; error = '';
    results.reset(); results.clear();
    activate();
  }

  function stop() {
    clearTimeout(timer);
    request?.abort();
    request = null;
  }
  function schedule() {
    clearTimeout(timer);
    if (active() && mode === 'live' && !document.hidden && ['ready', 'readError'].includes(status)) {
      timer = setTimeout(refresh, refreshMs);
    }
  }
  async function refresh() {
    if (!active() || mode !== 'live' || !session || request) return;
    clearTimeout(timer);
    const controller = new AbortController();
    const scope = epoch;
    request = controller;
    const timeout = setTimeout(() => controller.abort(), 12000);
    if (!loaded) status = 'checking';
    render(false);
    try {
      const membership = await client.rpc('is_farm_member').abortSignal(controller.signal);
      if (scope !== epoch || request !== controller) return;
      if (membership.error || membership.data !== true) {
        receiptStates = new Map();
        loaded = false; rows = []; checkedAt = 0;
        status = membership.error ? 'accessError' : 'denied';
        return;
      }
      if (!loaded) { status = 'loading'; render(false); }
      const readings = await client.rpc('util_test_mock').abortSignal(controller.signal);
      if (scope !== epoch || request !== controller) return;
      if (readings.error) throw readings.error;
      rows = normalizeReadings(readings.data);
      loaded = true;
      checkedAt = Date.now();
      const notice = receiptNotices(rows,receiptStates,checkedAt);
      receiptStates = notice.next;
      if (notice.stale || notice.restored) {
        const parts = [];
        if (notice.stale) parts.push(L(`ยังไม่มีข้อมูลใหม่จาก ${notice.stale} อุปกรณ์ใน 3 นาที`,`No recent readings from ${notice.stale} device(s) in 3 minutes.`));
        if (notice.restored) parts.push(L(`ได้รับข้อมูลใหม่จาก ${notice.restored} อุปกรณ์อีกครั้ง`,`New readings resumed from ${notice.restored} device(s).`));
        window.dispatchEvent(new CustomEvent('filedlink-notice',{detail:parts.join(' · ')}));
      }
      status = 'ready';
    } catch {
      if (scope === epoch && request === controller) status = 'readError';
    } finally {
      clearTimeout(timeout);
      if (scope === epoch && request === controller) {
        request = null;
        render();
        schedule();
      }
    }
  }

  async function open() {
    if (!active() || mode !== 'live') return;
    if (client) { if (session) await refresh(); else render(); return; }
    if (opening) return;
    status = 'starting';
    render();
    opening = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const timeout = setTimeout(() => { script.remove(); reject(new Error('Script timed out')); }, 12000);
      script.src = new URL('./vendor/supabase.js', import.meta.url);
      script.onload = () => { clearTimeout(timeout); resolve(); };
      script.onerror = () => { clearTimeout(timeout); script.remove(); reject(new Error('Script unavailable')); };
      document.head.append(script);
    });
    try {
      await opening;
      client = window.supabase.createClient(projectUrl, publishableKey, {
        auth: { detectSessionInUrl: false },
      });
      client.auth.onAuthStateChange((_event, next) => {
        const changed = next?.user?.id !== session?.user?.id || status === 'starting';
        session = next;
        if (!changed) return;
        epoch++;
        receiptStates = new Map();
        stop();
        rows = []; loaded = false; checkedAt = 0;
        if (mode === 'live') { results.reset(); results.clear(); }
        error = '';
        status = session ? 'checking' : 'signed-out';
        render();
        setTimeout(refresh, 0);
      });
    } catch {
      status = 'failed';
      render();
    } finally {
      opening = null;
    }
  }

  root.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    const source = button.dataset.mode;
    if (source) {
      if (source === 'practice') {
        if (mode !== 'hill' && mode !== 'demo') changeMode(hillside ? 'hill' : 'demo');
      } else changeMode(source);
    }
    if (button.dataset.action === 'retry-test') await loadSnapshot();
    if (button.dataset.action === 'demo' || button.dataset.action === 'hill') {
      changeMode(button.dataset.action);
      tabs.querySelector('[data-mode="practice"]')?.focus();
    }
    if (button.dataset.action === 'refresh') { error = ''; await open(); }
    if (button.dataset.action === 'signout' && !busy) {
      busy = true; error = ''; render(false);
      try {
        const result = await client.auth.signOut({ scope: 'local' });
        if (result.error) throw result.error;
      } catch { error = L('ออกจากระบบไม่สำเร็จ ลองอีกครั้ง', 'Could not sign out. Try again.'); }
      finally { busy = false; render(); }
    }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!client || busy) return;
    const fields = new FormData(form);
    busy = true; error = ''; render(false);
    try {
      const result = await client.auth.signInWithPassword({ email: fields.get('email').trim(), password: fields.get('password') });
      if (result.error) error = result.error.code === 'invalid_credentials'
        ? L('อีเมลหรือรหัสผ่านไม่ถูกต้อง', 'Email or password is incorrect.')
        : L('เข้าสู่ระบบไม่ได้ ลองอีกครั้ง', 'Could not sign in. Try again.');
      else form.reset();
    } catch { error = L('เชื่อมต่อไม่ได้ ลองอีกครั้ง', 'Connection failed. Try again.'); }
    finally { busy = false; render(false); }
  });
  window.addEventListener('hashchange', () => {
    if (active()) activate();
    else {stop(); hill?.setActive(false);}
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearTimeout(timer);
    else if (active() && mode === 'live' && session) refresh();
  });
  document.addEventListener('filedlink-languagechange', () => render());
  activate();
}
