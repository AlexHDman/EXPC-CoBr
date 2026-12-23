'use strict';
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const { once } = require('node:events');
const path = require('node:path');
const fs = require('node:fs');

const policy = { sandbox: 'read-only', approvalPolicy: 'on-request' };
const cli = path.join(process.env.APPDATA, 'npm/node_modules/@openai/codex/node_modules',
  '@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/bin/codex.exe');

function verifyIdentity(t, profile) {
  if (!t || t.id !== profile.threadId || t.sessionId !== t.id || t.forkedFromId ||
      t.ephemeral || t.parentThreadId || t.attachedToThreadId || t.canAcceptDirectInput === false ||
      (profile.originalCwd && !['cli', 'appServer', 'vscode'].includes(t.source))) {
    throw Error('WRONG_THREAD_OR_CWD');
  }
}

function verifyCwd(cwd, expected) {
  try {
    if (typeof cwd === 'string' && path.isAbsolute(cwd) &&
        path.resolve(cwd).toLowerCase() === expected.toLowerCase() &&
        fs.realpathSync.native(cwd).toLowerCase() === expected.toLowerCase() && fs.statSync(cwd).isDirectory()) return;
  } catch { /* Missing or inaccessible destination. */ }
  throw Error('WRONG_THREAD_OR_CWD');
}

function verifyThread(t, profile) {
  verifyIdentity(t, profile);
  verifyCwd(t.cwd, profile.cwd);
}

function verifyPolicy(r) {
  if (r.sandbox?.type !== 'readOnly' || r.sandbox.networkAccess !== false ||
      r.approvalPolicy !== policy.approvalPolicy) throw Error('UNSAFE_POLICY');
}

function rejectRequest({ id, method }) {
  if (['item/commandExecution/requestApproval', 'item/fileChange/requestApproval'].includes(method)) {
    return { id, result: { decision: 'decline' } };
  }
  return { id, error: { code: -32601, message: 'Interactive request unavailable' } };
}

// One private stdio server per operation. Never share a parser across threads.
async function withServer(cwd, operation, executable = cli, timeout = 180000, projectApi = false) {
  if (!fs.existsSync(executable)) throw Error('CLI_MISSING');
  const child = spawn(executable, ['app-server', '--stdio'], {
    cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore']
  });
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const stream = lines[Symbol.asyncIterator]();
  const closed = once(child, 'close').catch(() => {});
  let serial = 0, expired = false;
  const timer = setTimeout(() => { expired = true; child.kill(); }, timeout);
  child.stdin.on('error', () => lines.close());
  function write(msg) {
    child.stdin.write(JSON.stringify(msg) + '\n');
  }
  async function read() {
    for (;;) {
      const line = await stream.next();
      if (line.done) throw Error(expired ? 'TIMEOUT' : 'CODEX_CLOSED');
      const msg = JSON.parse(line.value);
      if (msg.method && msg.id != null) {
        write(rejectRequest(msg));
        continue;
      }
      return msg;
    }
  }
  async function rpc(method, params) {
    const id = ++serial;
    write({ id, method, params });
    for (;;) {
      const msg = await read();
      if (msg.id !== id) continue;
      if (msg.error) {
        if (/already has an active writer/i.test(msg.error.message)) throw Error('BUSY');
        throw Error('RPC_' + method + '_' + msg.error.code);
      }
      return msg.result;
    }
  }
  async function turn(threadId, text, beforeStart = () => {}, cwd, started) {
    beforeStart();
    const response = await rpc('turn/start', { threadId, cwd, input: [{ type: 'text', text }] });
    const id = response.turn?.id;
    if (!id) throw Error('NO_TURN');
    let answer = '', pending, active = true;
    // One reader on the owning connection, one outstanding steer at a time.
    function steer(profile, body, reserve) {
      if (!active || pending || profile.threadId !== threadId) throw Error('BUSY');
      verifyCwd(profile.cwd, profile.cwd);
      reserve();
      return new Promise((resolve, reject) => {
        pending = { n: ++serial, resolve, reject };
        write({ id: pending.n, method: 'turn/steer', params: {
          threadId, expectedTurnId: id, input: [{ type: 'text', text: body }]
        } });
      });
    }
    try {
      started?.(id, steer);
      for (;;) {
        const event = await read();
        if (pending && event.id === pending.n) {
          if (event.error) pending.reject(Error('STEER_REJECTED'));
          else if (event.result?.turnId !== id) pending.reject(Error('NO_RESULT'));
          else pending.resolve({ turnId: id, steered: true });
          pending = null;
          continue;
        }
        const { method, params: p } = event;
        if (p?.threadId !== threadId) continue;
        if (method === 'item/completed' && p.turnId === id && p.item.type === 'agentMessage'
            && p.item.phase !== 'commentary') answer = p.item.text;
        if (method !== 'turn/completed' || p.turn?.id !== id) continue;
        if (p.turn.status !== 'completed') throw Error('TURN_FAILED');
        if (!answer) throw Error('NO_RESULT');
        if (Buffer.byteLength(answer) > 120000) throw Error('RESULT_TOO_LARGE');
        return { turnId: id, answer };
      }
    } finally {
      active = false;
      pending?.reject(Error('NO_RESULT'));
    }
  }
  try {
    const info = await rpc('initialize', { clientInfo: { name: 'expc_codexbridge', title: 'CodexBridge', version: '0.1' },
      ...(projectApi ? { capabilities: { experimentalApi:true } } : {}) });
    write({ method: 'initialized', params: {} });
    return await operation({ rpc, turn, codexHome:info?.codexHome });
  } finally {
    clearTimeout(timer);
    child.stdin.end();
    lines.close();
    child.stdout.resume();
    const stop = setTimeout(() => child.kill(), 3000);
    await closed;
    clearTimeout(stop);
  }
}

async function resume(rpc, profile) {
  const { threadId, originalCwd } = profile;
  const read = () => rpc('thread/read', { threadId, includeTurns: false });
  const meta = await read();
  // Only the local mapping may recognize a former directory. Never use it
  // to run a command or accept it in a resumed thread.
  if (originalCwd && meta.thread?.cwd?.toLowerCase() === originalCwd.toLowerCase()) {
    verifyIdentity(meta.thread, profile);
    verifyCwd(profile.cwd, profile.cwd);
  } else verifyThread(meta.thread, profile);
  if (!['idle', 'notLoaded'].includes(meta.thread.status?.type)) throw Error('BUSY');
  // The other app may hold a writer even when thread/read says notLoaded.
  const r = await rpc('thread/resume', { threadId, excludeTurns: true, ...policy,
    ...(originalCwd ? { cwd: profile.cwd } : {}) });
  verifyThread(r.thread, profile);
  if (originalCwd || r.cwd !== undefined) verifyCwd(r.cwd, profile.cwd);
  verifyPolicy(r);
  if (r.thread.status?.type !== 'idle') throw Error('BUSY');
  if (originalCwd) {
    const current = await read();
    verifyThread(current.thread, profile);
    if (current.thread.status?.type !== 'idle') throw Error('BUSY');
  }
}

function deliver(profile, text, reserve, context = {}) {
  if (context.active) throw Error('BUSY');
  return withServer(profile.cwd, async ({ rpc, turn }) => {
    await resume(rpc, profile);
    if (context.base) {
      const last = await rpc('thread/turns/list', { threadId: profile.threadId, itemsView: 'notLoaded',
        sortDirection: 'desc', limit: 1 });
      if (last.data?.[0]?.id !== context.base || last.data[0].status !== 'completed') throw Error('STALE_CORRECTION');
    }
    return turn(profile.threadId, text, reserve, profile.originalCwd ? profile.cwd : undefined, context.started);
  });
}

module.exports = { deliver, withServer, resume, verifyThread, verifyPolicy, policy, rejectRequest };
