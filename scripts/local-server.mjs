import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import worker from '../worker/index.js';
import { projectUrl, publishableKey } from '../dist/farm-config.js';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const files = resolve(root);
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.pdf': 'application/pdf',
};
const localHeaders = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const assets = {
  async fetch(request) {
    let name;
    try { name = decodeURIComponent(new URL(request.url).pathname); }
    catch { return new Response('Invalid path', {status: 400}); }
    if (name.includes('\\') || name.includes('\0') || name.split('/').some(part => part.startsWith('.'))) {
      return new Response('Not found', {status: 404});
    }
    if (name === '/runtime.js') {
      return new Response('export const localServices = true;\n', {
        headers: { ...localHeaders, 'Content-Type': mime['.js'] },
      });
    }
    const file = resolve(files, '.' + (name === '/' ? '/index.html' : name));
    if (!file.startsWith(files + sep)) return new Response('Not found', {status: 404});
    try {
      return new Response(await readFile(file), {
        headers: { ...localHeaders, 'Content-Type': mime[extname(file)] ?? 'application/octet-stream' },
      });
    } catch (error) {
      if (!['ENOENT','EISDIR','ENOTDIR'].includes(error.code)) throw error;
      return new Response('Not found', {status: 404});
    }
  },
};

export function createLocalServer({geminiKey = ''} = {}) {
  const environment = { ASSETS: assets, localWorkspace: true, GEMINI_API_KEY: geminiKey,
    SUPABASE_URL: projectUrl, SUPABASE_PUBLISHABLE_KEY: publishableKey };
  const server = createServer(async (incoming, outgoing) => {
    const reject = (status, message) => outgoing.writeHead(status, localHeaders).end(message);
    try {
      const port = server.address().port;
      const host = incoming.headers.host;
      if (host !== 'localhost:' + port && host !== '127.0.0.1:' + port) return reject(403,'Local access only');
      if (!incoming.url?.startsWith('/') || incoming.url.startsWith('//') || incoming.url.includes('\\')) {
        return reject(400,'Invalid request path');
      }
      const origin = 'http://' + host;
      const method = incoming.method;
      const read = method === 'GET' || method === 'HEAD';
      const target = new URL(incoming.url, origin);
      if (target.origin !== origin) return reject(400,'Invalid request origin');
      if (!read && incoming.headers.origin !== origin) return reject(403,'Same-origin requests only');
      if (target.pathname.startsWith('/api/') && incoming.headers['sec-fetch-site'] === 'cross-site') {
        return reject(403,'Same-origin requests only');
      }
      let body;
      if (!read) {
        if (Number(incoming.headers['content-length']) > 8192) return reject(413,'Request too large');
        const parts = [];
        let length = 0;
        for await (const part of incoming) {
          length += part.length;
          if (length > 8192) return reject(413,'Request too large');
          parts.push(part);
        }
        body = Buffer.concat(parts);
      }
      const request = new Request(target, { method, headers: incoming.headers, body });
      const response = await worker.fetch(request,environment);
      outgoing.writeHead(response.status,Object.fromEntries(response.headers));
      if (!response.body) return outgoing.end();
      const stream = Readable.fromWeb(response.body);
      stream.on('error', () => outgoing.destroy());
      outgoing.on('close', () => stream.destroy());
      stream.pipe(outgoing);
    } catch {
      if (!outgoing.headersSent) reject(500,'The request could not be completed');
      else outgoing.destroy();
    }
  });
  server.requestTimeout = 35000;
  server.headersTimeout = 10000;
  return server;
}
