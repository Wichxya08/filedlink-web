import {planBrief} from './plan-brief.js';
import {apiError,protect,textResponse} from './http.js';
import {notifications} from './notifications.js';
import {hillsideDemo} from './hillside-demo.js';

const pageRoutes = new Set(['/planner','/advisor','/data','/guide','/validation','/recommendations']);
const legalRoutes = new Set(['/privacy','/terms']);

async function route(request,env,url) {
  const read = request.method === 'GET' || request.method === 'HEAD';
  if (url.pathname === '/api/plan-brief') return planBrief(request,env);
  if (url.pathname === '/api/settings/gemini' && env.localWorkspace && env.connectGemini) {
    if (request.method !== 'POST') return apiError(405,'method_not_allowed','Use POST.',{Allow:'POST'});
    if (request.headers.get('origin') !== url.origin) return apiError(403,'invalid_origin','Same-origin requests only.');
    if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return apiError(415,'invalid_type','Use JSON.');
    const data = await request.json().catch(() => null);
    const result = await env.connectGemini(data?.key);
    return result.available ? Response.json({available:true}) : apiError(result.status,result.error,'Could not connect Gemini.');
  }
  if (url.pathname === '/api/demo/hillside') return hillsideDemo(request);
  if (/^\/api\/notifications(?:\/[^/]+)?$/.test(url.pathname)) return notifications(request,env,url);
  if (url.pathname.startsWith('/api/')) return apiError(404,'not_found','API route not found.');
  if (!read) return textResponse('Method not allowed.',405);
  if (url.pathname === '/health') return Response.json({status:'ok'});
  if (url.pathname === '/robots.txt') return textResponse('User-agent: *\nDisallow: /\n',200);
  if (url.pathname === '/sitemap.xml') return textResponse('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"/>',200,'application/xml; charset=utf-8');
  if (legalRoutes.has(url.pathname)) {
    return env.ASSETS.fetch(new Request(new URL(url.pathname + '.html',url),request));
  }
  const canonical = url.pathname.replace(/\/$/,'');
  if (pageRoutes.has(canonical) && canonical !== url.pathname) {
    return Response.redirect(new URL(canonical + url.search,url),301);
  }
  if (pageRoutes.has(url.pathname)) {
    return env.ASSETS.fetch(new Request(new URL('/',url),request));
  }
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request,env){
    const url=new URL(request.url);
    try {
      const response=await route(request,env,url);
      if (request.method === 'HEAD') return protect(new Response(null,{status:response.status,headers:response.headers}),url);
      return protect(response,url);
    } catch {
      console.error(JSON.stringify({event:'request_failed',surface:url.pathname.startsWith('/api/')?'api':'page'}));
      const response=url.pathname.startsWith('/api/')?apiError(500,'internal_error','The request could not be completed.'):textResponse('Internal server error.',500);
      return protect(response,url);
    }
  },
};
