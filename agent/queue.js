'use strict';
// Only this fixed, data-free lookup runs in PowerShell. Neither the text nor
// the thread ID enters any shell. Resolve the current user's installed package.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const lookup = String.raw`$ErrorActionPreference='Stop'
$pkg = @(Get-AppxPackage -Name OpenAI.Codex | Where-Object { $_.PackageFamilyName -eq 'OpenAI.Codex_2p2nqsd0c76g0' -and $_.Status -eq 'Ok' })
if ($pkg.Count -ne 1) { exit 2 }
$exe = Join-Path $pkg[0].InstallLocation 'app\resources\codex.exe'
$sig = Get-AuthenticodeSignature -LiteralPath $exe
if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch '^CN="OpenAI OpCo, LLC",') { exit 3 }
[Console]::OutputEncoding = [Text.Encoding]::UTF8
[Console]::WriteLine($exe)`;

function desktopCli() {
  const env = { ...process.env };
  // A PS7 module path can break the Windows PowerShell 5.1 security module.
  delete env.PSModulePath;
  const ps = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
  const check = spawnSync(ps, ['-NoLogo','-NoProfile','-NonInteractive','-Command',lookup], {
    env, windowsHide:true, shell:false, timeout:15000, encoding:'utf8', maxBuffer:16384
  });
  const exe = check.stdout?.replace(/^\uFEFF/, '').trim();
  if (check.status !== 0 || !exe || !/^[A-Z]:\\[^\r\n"]+\\app\\resources\\codex\.exe$/i.test(exe)) {
    throw Error('DESKTOP_CLI');
  }
  return exe;
}

// Account for libuv's Windows escaping, argv[0], spaces and terminating NUL.
// The command itself is always passed as an argument vector.
function commandUnits(exe, args) {
  function units(s) {
    if (!s) return 2;
    if (!/[ \t"]/.test(s)) return s.length;
    let extra = 2, slashes = 0;
    for (const c of s) {
      if (c === '"') extra += slashes + 1;
      slashes = c === '\\' ? slashes + 1 : 0;
    }
    return s.length + extra + slashes;
  }
  return [exe,...args].reduce((n,s) => n + units(s) + 1, 0);
}

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
function queueArgs(exe, id, text) {
  if (typeof id !== 'string' || !uuid.test(id)) throw Error('WRONG_THREAD_OR_CWD');
  if (typeof text !== 'string' || !text.length || text.includes('\0') || !text.isWellFormed()) throw Error('INVALID_TASK');
  // A user-edited packet may begin with '-' (lists, rules or option-like text).
  const args = ['queue','--thread',id,...(text.startsWith('-') ? ['--message=' + text] : ['--message',text])];
  if (commandUnits(exe, args) > 32767) throw Error('QUEUE_LENGTH');
  return args;
}

function resultOf(proc, threadId) {
  // Never reflect raw stderr, stdout or spawn exceptions to the browser.
  const exitCode = Number.isInteger(proc.status) ? proc.status : null;
  const lines = [proc.stdout, proc.stderr].flatMap(stream => (stream || '')
    .replace(/\r?\n[ \t]*(?=for thread )/gi, ' ').split(/\r?\n/))
    .filter(line => /^\s*Queued message\b/i.test(line));
  const ack = lines.length === 1 &&
    /^\s*Queued message ([0-9a-f-]{36})\s+for thread ([0-9a-f-]{36})\.\s*$/i.exec(lines[0]);
  if (!proc.error && !proc.signal && exitCode === 0 && ack &&
      uuid.test(ack[1].toLowerCase()) && ack[2].toLowerCase() === threadId) {
    return { status:'queued', queueId:ack[1].toLowerCase(), exitCode };
  }
  const definiteError = !proc.error && !proc.signal && exitCode !== null && exitCode !== 0 && !lines.length;
  const error = Error(definiteError ? 'QUEUE_EXIT' : 'QUEUE_UNKNOWN');
  error.exitCode = exitCode;
  // Only classify a definite transport failure. Never echo raw diagnostics.
  if (definiteError) {
    const stderr=proc.stderr || '';
    if (/\b(?:401|403|unauthorized|unauthenticated|not logged in|login required)\b/i.test(stderr)) error.reason='AUTH';
    else if (/\b(?:network error|econnrefused|enotfound|connection refused|dns error|connection timed out)\b/i.test(stderr)) error.reason='NETWORK';
    else if (/\b(?:api error|http [45]\d\d|429)\b/i.test(stderr)) error.reason='API';
  }
  throw error;
}

function enqueue(profile, text, reserve) {
  const exe = desktopCli();
  const args = queueArgs(exe, profile.threadId, text);
  reserve();
  let proc;
  try {
    proc = spawnSync(exe, args, { shell:false, windowsHide:true, encoding:'utf8',
      timeout:30000, maxBuffer:65536, stdio:['ignore','pipe','pipe'] });
  } catch { throw Error('QUEUE_UNKNOWN'); }
  return resultOf(proc, profile.threadId);
}

module.exports = { desktopCli, queueArgs, commandUnits, resultOf, enqueue };
