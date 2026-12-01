const hsts = 'max-age=31536000';
const permissions = 'camera=(), microphone=(), geolocation=(self), payment=(), usb=()';
const csp = [
  "default-src 'self'", "base-uri 'self'", "object-src 'none'", "frame-ancestors 'none'",
  "form-action 'self'", "script-src 'self' blob:", "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://tiles.openfreemap.org https://gistdaportal.gistda.or.th https://tiles.mapterhorn.com",
  "connect-src 'self' https://tiles.openfreemap.org https://gistdaportal.gistda.or.th https://uxtmgdlyqcvcsmgsyopk.supabase.co https://storage.googleapis.com https://tiles.mapterhorn.com",
].join('; ');

export function apiError(status, error, message, headers = {}) {
  return Response.json({status, error, message}, {status, headers:{'Cache-Control':'private, no-store', ...headers}});
}

export function protect(response, url) {
  const headers = new Headers(response.headers);
  if (url.protocol === 'https:') headers.set('Strict-Transport-Security', hsts);
  headers.set('X-Content-Type-Options','nosniff');
  headers.set('X-Frame-Options','DENY');
  headers.set('Referrer-Policy','strict-origin-when-cross-origin');
  headers.set('Permissions-Policy',permissions);
  headers.set('Content-Security-Policy-Report-Only',csp);
  headers.set('X-Robots-Tag','noindex, nofollow');
  if (url.pathname.startsWith('/api/') || url.pathname === '/health') headers.set('Cache-Control','private, no-store');
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}

export function textResponse(content, status, type = 'text/plain; charset=utf-8') {
  return new Response(content,{status,headers:{'Content-Type':type,'Cache-Control':'private, no-store'}});
}
