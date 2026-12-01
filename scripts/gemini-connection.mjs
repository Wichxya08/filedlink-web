import {checkGeminiKey} from '../worker/gemini.js';
import {saveGeminiKey} from './gemini-store.mjs';

export function createGeminiConnection(initialKey = '', {save = saveGeminiKey, upstream = fetch} = {}) {
  let key = initialKey, cached, expires = 0, pending, saving = false;
  function remember(result) {
    cached = result.available ? {available:true} : {available:false,error:result.error};
    expires = Date.now() + (cached.available ? 300000 : 20000);
    return cached;
  }
  return {
    get key() { return key; },
    async status() {
      if (!key) return {available:false};
      if (cached && Date.now() < expires) return cached;
      if (!pending) {
        const checked = key;
        pending = checkGeminiKey(checked,false,upstream).then(result => checked === key ? remember(result) : cached)
          .finally(() => { pending = undefined; });
      }
      return pending;
    },
    async connect(input) {
      if (typeof input !== 'string' || !/^[A-Za-z0-9_.-]{20,256}$/.test(input.trim())) {
        return {error:'invalid_gemini_key',status:422};
      }
      if (saving) return {error:'setup_busy',status:409};
      saving = true;
      const proposed = input.trim();
      try {
        const result = await checkGeminiKey(proposed,true,upstream);
        if (!result.available) return result;
        await save(proposed);
        key = proposed;
        return remember(result);
      } catch { return {error:'key_save_failed',status:503}; }
      finally { saving = false; }
    },
  };
}
