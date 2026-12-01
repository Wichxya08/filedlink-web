export const geminiModel = 'gemini-3.1-flash-lite';
export const geminiModelUrl = 'https://generativelanguage.googleapis.com/v1beta/models/' + geminiModel;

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
    const options = {headers:{'x-goog-api-key':key},redirect:'error',
      signal:AbortSignal.timeout(generate ? 22000 : 7000)};
    if (generate) {
      options.method = 'POST';
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify({
        contents:[{parts:[{text:'Reply with the single word READY.'}]}],
        generationConfig:{thinkingConfig:{thinkingLevel:'minimal'},maxOutputTokens:64},
      });
    }
    const response = await upstream(geminiModelUrl + (generate ? ':generateContent' : ''),options);
    if (!response.ok) return providerFailure(response);
    const result = await response.json();
    const allowed = generate
      ? result.candidates?.[0]?.content?.parts?.some(part => !part.thought && part.text?.trim())
      : result.name === 'models/' + geminiModel && result.supportedGenerationMethods?.includes('generateContent');
    return allowed ? {available:true} : {error:'model_unavailable',status:503};
  } catch (error) {
    return error.name === 'TimeoutError' ? {error:'gemini_timeout',status:504} : {error:'gemini_unavailable',status:502};
  }
}
