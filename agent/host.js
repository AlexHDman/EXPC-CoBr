'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { openStore, profilesFrom, validate } = require('./bridge');
const { request } = require('./catalog');

const origin = 'chrome-extension://noppdmjcbfdjdpdknbncmeaalagnhcaf/';
const local = path.join(__dirname, '../.local');

function approved(caller) {
  if (caller===origin) return true;
  if (!/^chrome-extension:\/\/[a-p]{32}\/$/.test(caller)) return false;
  try {
    const entry=JSON.parse(fs.readFileSync(path.join(local,'expc.codexbridge.json'),'utf8'));
    return entry.type==='stdio' && entry.name==='expc.codexbridge' &&
      entry.path.toLowerCase()===path.join(__dirname,'Host.exe').toLowerCase() &&
      Array.isArray(entry.allowed_origins) && entry.allowed_origins.length===2 &&
      entry.allowed_origins[0]===origin && entry.allowed_origins[1]===caller;
  } catch { return false; }
}

function receive() {
  function readExact(length) {
    const buffer = Buffer.alloc(length);
    for (let offset = 0; offset < length;) {
      const n = fs.readSync(0, buffer, offset, length - offset);
      if (!n) throw Error('BAD_FRAME');
      offset += n;
    }
    return buffer;
  }
  const length = readExact(4).readUInt32LE();
  if (length < 2 || length > 262144) throw Error('BAD_FRAME');
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readExact(length)));
}

function reply(msg) {
  const data = Buffer.from(JSON.stringify(msg));
  if (data.length > 1024 * 1024) throw Error('RESULT_TOO_LARGE');
  const header = Buffer.alloc(4);
  header.writeUInt32LE(data.length);
  process.stdout.write(Buffer.concat([header, data]));
}

function failure(error) {
  const safe = /^(?:[A-Z_]+|RPC_[a-z/]+_-?\d+)$/.test(error.message);
  return { ok: false, error: safe ? error.message : 'HOST_ERROR',
    ...(['AUTH','NETWORK','API'].includes(error.reason) ? {reason:error.reason} : {}),
    ...(Number.isInteger(error.exitCode) ? { exitCode:error.exitCode } : {}) };
}

// Only a running turn listens for follow-ups. No second app-server process.
async function listen(submit) {
  async function bytes(size) {
    const buffer = Buffer.alloc(size);
    for (let i = 0; i < size;) {
      const n = await new Promise((resolve, reject) =>
        fs.read(0, buffer, i, size - i, null, (error, count) => error ? reject(error) : resolve(count)));
      if (!n) throw Error('CLOSED');
      i += n;
    }
    return buffer;
  }
  for (;;) {
    const size = (await bytes(4)).readUInt32LE();
    if (size < 2 || size > 262144) return;
    const msg = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await bytes(size)));
    try { reply({ event: 'edit', ok: true, ...await submit(msg) }); }
    catch (err) { reply({ event: 'edit', ...failure(err) }); }
  }
}

async function run() {
  if (!approved(process.argv[2])) { process.exitCode = 2; return; }
  const msg = receive();
  if (msg?.op === 'domCounts') {
    // Fixed schema and filename. Discard everything except bounded marker counts.
    const allowed = ('main old oldRoot turnId turnKey group complete inProgress heading agentStart assistantUnit ' +
      'userUnit userBubble body assistantMd activity voice transcript code copy mdRoot actions editor article ' +
      'turnTest frame p userHeading searchIds nestedBody nestedStyle unitWithIds partial busy interim matched').split(' ');
    const counts = {};
    const boxes = ('assistantP userP editable editableP textbox readOnlyArea area writing prose inButton ' +
      'inOtherUI inMarkdown overflow overflowP shadow inlineCode').split(' ');
    if (msg.counts?.assistantP !== undefined) allowed.push(...boxes);
    for (const key of allowed) {
      const v = msg.counts?.[key];
      if (!Array.isArray(v) || v.length !== 3 ||
          !v.every(n => Number.isSafeInteger(n) && n >= 0 && n <= 1000000)) throw Error('INVALID');
      counts[key] = v;
    }
    fs.writeFileSync(path.join(local, 'dom-counts.json'), JSON.stringify(counts, null, 2));
    return reply({ ok: true });
  }
  if (typeof msg?.op==='string' && msg.op.startsWith('box')) {
    const center=require('./center');
    if (!center.validMessage(msg)) throw Error('INVALID');
    const db=openStore(path.join(local,'bridge.sqlite'));
    try { return reply({ok:true,...await center.request(db,msg)}); }
    finally { db.close(); }
  }
  validate(msg);
  // 0.3 aliases and fingerprints remain valid, but a new catalog needs no seed file.
  const file = path.join(local, 'profiles.json');
  const input = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) : [];
  const profiles = Array.isArray(input) && !input.length ? [] : profilesFrom(input);
  const db = openStore(path.join(local, 'bridge.sqlite'));
  try {
    reply({ ok: true, ...await request(db, profiles, msg, (turnId, submit) => {
      reply({ event: 'started', turnId });
      listen(submit).catch(() => {}); // Closing the port never retries or interrupts a task.
    }) });
  } finally {
    db.close();
  }
}

run().catch(error => reply(failure(error)));
