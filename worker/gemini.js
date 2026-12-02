export const geminiModel = 'gemini-3.5-flash-lite';
const models = [geminiModel,'gemini-3.5-flash'];
const baseUrl = 'https://generativelanguage.googleapis.com/v1beta/models/';

// Keep both attempts inside the caller's deadline. Never retry credentials or quota.
export async function requestGemini(key, payload, signal, upstream = fetch) {
  const body = payload ? JSON.stringify(payload) : undefined;
  const headers = {'x-goog-api-key':key};
  if (payload) headers['Content-Type']='application/json';
  for (const [index,model] of models.entries()) {
    signal.throwIfAborted();
    const last = index===models.length-1;
    const attempt = last ? signal : AbortSignal.any([signal,AbortSignal.timeout(payload ? 15000 : 3500)]);
    let response;
    try {
      response = await upstream(baseUrl+model+(payload ? ':generateContent' : ''),{
        method:payload?'POST':'GET',redirect:'error',headers,body,signal:attempt,
      });
    } catch (error) {
      if (last || signal.aborted || error?.name!=='TimeoutError') throw error;
      continue;
    }
    if (last || ![404,502,503,504].includes(response.status)) return {response,model};
    const retry = response.headers.get('retry-after');
    const delay = retry===null ? 0 : /^\d+$/.test(retry) ? Number(retry)*1000 : Date.parse(retry)-Date.now();
    if (!Number.isFinite(delay) || delay>2000) return {response,model};
    await response.body?.cancel();
    if (delay>0) await new Promise(resolve=>setTimeout(resolve,delay));
  }
}

export async function providerFailure(response) {
  if (response.status === 429) return {error:'quota',status:429};
  if (response.status === 503) return {error:'gemini_busy',status:503};
  if (response.status === 404) return {error:'model_unavailable',status:503};
  if ([400,401,403].includes(response.status)) {
    const data = await response.json().catch(() => null);
    const invalid = data?.error?.details?.some(item => /API_KEY_(INVALID|EXPIRED|DISABLED)/.test(item.reason ?? ''));
    if (invalid || response.status === 401) return {error:'invalid_gemini_key',status:422};
    if (response.status === 403) return {error:'gemini_access_denied',status:403};
  }
  return {error:'gemini_unavailable',status:502};
}

// A button press checks actual generation. Background status checks only read model metadata.
export async function checkGeminiKey(key, generate, upstream = fetch) {
  try {
    const payload = generate ? {
        contents:[{parts:[{text:'Reply with the single word READY.'}]}],
        generationConfig:{thinkingConfig:{thinkingLevel:'minimal'},maxOutputTokens:64},
      } : null;
    const {response,model} = await requestGemini(key,payload,AbortSignal.timeout(generate ? 32000 : 7000),upstream);
    if (!response.ok) return providerFailure(response);
    const result = await response.json();
    const allowed = generate
      ? result.candidates?.[0]?.content?.parts?.some(part => !part.thought && part.text?.trim())
      : result.name === 'models/' + model && result.supportedGenerationMethods?.includes('generateContent');
    return allowed ? {available:true} : {error:'model_unavailable',status:503};
  } catch (error) {
    return error.name === 'TimeoutError' ? {error:'gemini_timeout',status:504} : {error:'gemini_unavailable',status:502};
  }
}
