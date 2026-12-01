import {spawn} from 'node:child_process';
import {mkdir,readFile,rename,rm,writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {dirname,join} from 'node:path';
import {randomUUID} from 'node:crypto';

const windows = process.platform === 'win32';
const config = windows ? process.env.LOCALAPPDATA || join(homedir(),'AppData','Local')
  : process.env.XDG_CONFIG_HOME || join(homedir(),'.config');
const filename = join(config,'FiledLink',windows ? 'gemini.dpapi' : 'gemini.key');

// Pass secrets on a private pipe. Only encrypted bytes are written to disk on Windows.
function windowsProtection(value, decrypt) {
  const operation = decrypt
    ? "$bytes=[Convert]::FromBase64String($inputText);$out=[Security.Cryptography.ProtectedData]::Unprotect($bytes,$null,'CurrentUser');[Console]::Write([Text.Encoding]::UTF8.GetString($out))"
    : "$bytes=[Text.Encoding]::UTF8.GetBytes($inputText);$out=[Security.Cryptography.ProtectedData]::Protect($bytes,$null,'CurrentUser');[Console]::Write([Convert]::ToBase64String($out))";
  const command = "$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security;$inputText=[Console]::In.ReadToEnd();" + operation;
  return new Promise((resolve,reject) => {
    const executable = join(process.env.SystemRoot || 'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
    const child = spawn(executable,['-NoProfile','-NonInteractive','-Command',command],
      {stdio:['pipe','pipe','ignore'],windowsHide:true,timeout:10000});
    let result = '';
    child.stdout.setEncoding('utf8').on('data', chunk => { result += chunk; });
    child.on('error', () => reject(Error('Credential storage is unavailable')));
    child.stdin.on('error', () => reject(Error('Credential storage is unavailable')));
    child.on('close', code => code === 0 && result.trim()
      ? resolve(result.trim()) : reject(Error('Credential storage is unavailable')));
    child.stdin.end(value,'utf8');
  });
}

export async function readGeminiKey(path = filename) {
  let value;
  try { value = await readFile(path,'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return ''; throw error; }
  return windows ? windowsProtection(value.trim(),true) : value.trim();
}

export async function saveGeminiKey(key,path = filename) {
  const value = windows ? await windowsProtection(key,false) : key;
  await mkdir(dirname(path),{recursive:true,mode:0o700});
  const temp = path + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp,value,{mode:0o600,flag:'wx'});
    await rename(temp,path);
  } finally { await rm(temp,{force:true}); }
}
