import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createLocalServer } from './local-server.mjs';
import { readGeminiKey } from './gemini-store.mjs';

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 12)) {
  console.error('FiledLink requires Node.js 22.12 or newer.');
  process.exit(1);
}
const settings = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(settings)) process.loadEnvFile(settings);
const port = Number(process.env.PORT || 5180);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('PORT must be a number between 1 and 65535.');
  process.exit(1);
}
const savedKey = await readGeminiKey().catch(() => {
  console.warn('The saved Gemini connection could not be opened. You can reconnect from Check signal.');
  return '';
});
const server = createLocalServer({geminiKey: savedKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY});
server.on('error', error => {
  console.error(error.code === 'EADDRINUSE'
    ? 'The port is in use. Close the existing server or set another PORT in .env.'
    : 'FiledLink could not start: ' + error.code);
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
  const url = 'http://localhost:' + port + '/';
  console.log('FiledLink is ready at ' + url + '\nKeep this window open. Press Ctrl+C to stop.');
  if (process.argv.includes('--open') && process.platform === 'win32') {
    const browser = spawn('explorer.exe',[url],{detached:true,stdio:'ignore',windowsHide:true});
    browser.once('error', () => console.log('Open ' + url + ' in your browser.'));
    browser.unref();
  }
});
