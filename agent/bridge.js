'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { deliver } = require('./codex');

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const digest = (...args) => createHash('sha256').update(JSON.stringify(args)).digest('hex');
function normalize(text) {
  return text.normalize('NFKC').toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/\s+/gu, ' ');
}

function profilesFrom(input) {
  if (!Array.isArray(input) || !input.length || input.length > 100) throw Error('CONFIG');
  const ids = new Set(), paths = new Set(), labels = new Set();
  return input.map(({ name, aliases, threadId, cwd }) => {
    if (typeof name !== 'string' || !Array.isArray(aliases) || !uuid.test(threadId)
        || ids.has(threadId) || !/^[a-z]:\\/i.test(cwd)) throw Error('CONFIG');
    const canonical = fs.realpathSync.native(cwd);
    if (!fs.statSync(canonical).isDirectory() || paths.has(canonical.toLowerCase())
        || canonical.toLowerCase() !== path.resolve(cwd).toLowerCase()) throw Error('CONFIG');
    ids.add(threadId);
    paths.add(canonical.toLowerCase());
    const names = new Set();
    for (const label of [name, ...aliases]) {
      if (typeof label !== 'string' || label.length > 150 || !normalize(label) ||
          labels.has(normalize(label))) throw Error('CONFIG');
      names.add(normalize(label));
    }
    for (const label of names) labels.add(label);
    return { name, cwd: canonical, threadId, names, key: digest(name, canonical, threadId) };
  });
}

function openStore(filename) {
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA busy_timeout=2000; PRAGMA synchronous=FULL;' +
    'CREATE TABLE IF NOT EXISTS bindings(chat TEXT PRIMARY KEY, target TEXT NOT NULL, title TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS binding_details(chat TEXT PRIMARY KEY,cwd TEXT NOT NULL,threadId TEXT NOT NULL,stamp TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS project_routes(threadId TEXT PRIMARY KEY,originalCwd TEXT NOT NULL,cwd TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS manual_projects(cwd TEXT PRIMARY KEY);' +
    'CREATE TABLE IF NOT EXISTS receipts(hash TEXT PRIMARY KEY, turn TEXT);' +
    'CREATE TABLE IF NOT EXISTS deliveries(id INTEGER PRIMARY KEY,chat TEXT,target TEXT,thread TEXT,' +
      'hash TEXT,mode TEXT,status TEXT,turn TEXT,updated INTEGER);' +
    'CREATE INDEX IF NOT EXISTS delivery_thread ON deliveries(thread,id);' +
    'CREATE TABLE IF NOT EXISTS delivery_parts(thread TEXT,part TEXT,PRIMARY KEY(thread,part));' +
    'CREATE TABLE IF NOT EXISTS queue_events(delivery INTEGER PRIMARY KEY REFERENCES deliveries(id),' +
      'queueId TEXT UNIQUE,exitCode INTEGER,confirmedAt INTEGER);' +
    'CREATE TABLE IF NOT EXISTS destinations(target TEXT PRIMARY KEY,cwd TEXT NOT NULL,' +
      'threadId TEXT NOT NULL,stamp TEXT NOT NULL,selection TEXT);' +
    'CREATE TABLE IF NOT EXISTS chat_choices(chat TEXT PRIMARY KEY,target TEXT,cwd TEXT,threadId TEXT,stamp TEXT NOT NULL);' +
    'CREATE UNIQUE INDEX IF NOT EXISTS one_destination ON destinations((1)) WHERE selection IS NOT NULL;' +
    'CREATE TABLE IF NOT EXISTS choice_guard(chat TEXT PRIMARY KEY,stamp TEXT NOT NULL);');
  // Protect pre-upgrade explicit choices without writing on every polling read.
  const missing='SELECT chat,stamp FROM chat_choices c WHERE NOT EXISTS (SELECT 1 FROM choice_guard g WHERE g.chat=c.chat)';
  if(db.prepare(missing+' LIMIT 1').get())db.exec('INSERT OR IGNORE INTO choice_guard(chat,stamp) '+missing);
  return db;
}

// Manual destinations are independent of titles and the legacy per-chat bindings.
// A new selection rotates the proof, without losing outstanding jobs on the old target.
function destination(db,chat) {
  if (chat!==undefined) {
    const explicit=db.prepare('SELECT * FROM chat_choices WHERE chat=?').get(chat);
    const guard=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='choice_guard'").get() &&
      db.prepare('SELECT stamp FROM choice_guard WHERE chat=?').get(chat);
    if (guard && guard.stamp!==explicit?.stamp) return {ambiguous:true};
    if (explicit) return explicit.target ? explicit : undefined; // unlink suppresses old suggestions
    // A packet created by a per-chat choice outlives that choice. Never
    // resurrect an older global or legacy target after external row loss.
    const saved=db.prepare('SELECT b.target,x.cwd,x.threadId,x.stamp FROM bindings b JOIN binding_details x USING(chat) WHERE b.chat=?').get(chat);
    // 0.9 had a single global selection. Reuse it only with a receipt
    // from this exact source. Conflicting historical choices need consent.
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='center_jobs'").get()) return saved;
    const used=db.prepare(`SELECT DISTINCT z.target,z.cwd,z.threadId,z.stamp FROM destinations z
      JOIN deliveries d ON d.target=z.target AND d.thread=z.threadId
      JOIN center_jobs j ON j.delivery=d.id AND j.stamp=z.stamp AND j.cwd=z.cwd
      JOIN queue_events q ON q.delivery=d.id
      WHERE d.chat=? AND d.status IN ('queued','delivered') AND q.queueId IS NOT NULL`).all(chat);
    if (used.some(r=>r.target!==(saved||used[0]).target)) return {ambiguous:true};
    const fallback=saved || used[0];
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='packet_routes'").get() &&
        db.prepare('SELECT 1 FROM packet_routes WHERE chat=? AND (thread IS NOT ? OR stamp IS NOT ? OR target IS NOT ?) LIMIT 1')
          .get(chat,fallback?.threadId??null,fallback?.stamp??null,fallback?.target??null))return {ambiguous:true};
    return fallback;
  }
  return db.prepare('SELECT * FROM destinations WHERE selection IS NOT NULL').get();
}
function route(db, profiles, chat, manual) {
  const previous = manual ? destination(db,manual==='chat'?chat:undefined) : db.prepare('SELECT target FROM bindings WHERE chat=?').get(chat);
  const old = previous?.ambiguous ? undefined : previous;
  const saved = manual ? old : db.prepare('SELECT cwd,threadId,stamp FROM binding_details WHERE chat=?').get(chat);
  const options = profiles.filter(p=>!p.demo || (!manual && p.key===old?.target));
  // The destination UUID is the identity. The old key is only a route
  // fingerprint for draft and receipt compatibility. Never follow a new cwd.
  const byId=saved?.threadId && options.find(p=>p.threadId===saved.threadId);
  const fixed = old && (byId ? (byId.key===old.target && byId.cwd===saved.cwd ? byId : undefined)
    : !saved?.threadId && options.find(p=>p.key===old.target));
  const current = fixed || (old && {key:old.target,cwd:saved?.cwd,threadId:saved?.threadId,session:byId?.session});
  const state = !old ? 'unbound' : !fixed || (saved && (saved.cwd!==fixed.cwd || saved.threadId!==fixed.threadId))
    ? 'missing' : 'bound';
  const describe = p => p && ({ name: p.name, key: p.key, cwd: p.cwd, threadId: p.threadId,
    session: p.session, updatedAt: p.updatedAt, demo: !!p.demo });
  const history = state === 'bound' ? deliveryState(db, fixed, chat) : {};
  return {
    ...history,
    state, current: describe(current), ambiguous:!!previous?.ambiguous,
    // New, unrelated catalog entries do not invalidate a confirmed destination.
    // An explicit unlink invalidates even a pre-bind preview of an empty route.
    revision: digest(chat, manual || false, previous || null, saved || null,
      manual==='chat' && !previous ? db.prepare('SELECT stamp FROM choice_guard WHERE chat=?').get(chat)?.stamp ?? null :
      manual ? null : options.map(p => p.key).sort()),
    options: options.map(p => ({ ...describe(p), allowed:true }))
  };
}

// The receipt covers the final bytes. Part digests are advisory and never
// prevent a new combination. No message text is persisted here.
function deliveryState(db, profile, chat) {
  const from = ' FROM deliveries d LEFT JOIN queue_events e ON e.delivery=d.id ';
  const latest = db.prepare('SELECT chat,target,turn,status,queueId' + from + 'WHERE thread=? AND status IN ' +
    "('pending','active','completed','unknown','failed','queued','delivered') ORDER BY d.id DESC LIMIT 1").get(profile.threadId);
  const last = db.prepare('SELECT status,mode,updated,queueId,exitCode' + from + 'WHERE chat=? AND target=? ORDER BY d.id DESC LIMIT 1')
    .get(chat, profile.key);
  let prior = null;
  if (latest?.chat === chat && latest.target === profile.key) {
    if (latest.queueId && ['queued','delivered'].includes(latest.status)) prior = { queueId:latest.queueId, active:false };
    else if (latest.turn && ['completed','active'].includes(latest.status)) prior = { turn:latest.turn, active:latest.status === 'active' };
  }
  const used = db.prepare('SELECT part FROM delivery_parts WHERE thread=? ORDER BY rowid DESC LIMIT 2000')
    .all(profile.threadId).map(row => row.part);
  return { prior, used, last };
}

// Bind a short-lived preview to the native-only random binding stamp. No
// caller-supplied executable, directory, thread ID or session name is trusted.
function queueProof(db, chat, target, revision, issued = Date.now(), manual = false) {
  const row = manual ? destination(db,manual==='chat'?chat:undefined) : db.prepare('SELECT title,cwd,threadId,stamp FROM bindings JOIN binding_details USING(chat) ' +
    'WHERE chat=? AND target=?').get(chat,target);
  if (!row || (manual && row.target!==target) || !uuid.test(row.stamp) || !uuid.test(row.threadId)) throw Error('STALE_TARGET');
  return issued + '.' + digest('queue',row,chat,target,revision,issued);
}

function verifyProof(db, msg) {
  const issued = Number(msg.queueProof.split('.')[0]);
  const age = Date.now() - issued;
  if (!Number.isSafeInteger(issued) || age < 0 || age > 300000 ||
      msg.queueProof !== queueProof(db,msg.chat,msg.target,msg.revision,issued,msg.manual)) throw Error('STALE_TARGET');
}

function validate(msg) {
  if (!msg || typeof msg !== 'object') throw Error('INVALID');
  const { op, chat, title } = msg;
  const change = ['target', 'revision'];
  const fields = { preview: [], resolve:['threadRef'], addProject: ['directory'],
    bind:[...change,'choiceProof','threadRef'], rebind:[...change,'choiceProof','threadRef'],
    unbind: change, send: [...change, 'text', 'mode', 'parts', 'base', 'active', 'queueProof'] };
  if (typeof op !== 'string' || !Object.hasOwn(fields, op) ||
      (msg.manual !== undefined && msg.manual !== true && msg.manual !== 'chat') ||
      Object.keys(msg).some(k => !['op', 'chat', 'title', 'manual', ...fields[op]].includes(k)) ||
      typeof chat !== 'string' || !uuid.test(chat) || typeof title !== 'string') {
    throw Error('INVALID');
  }
  if (op!=='resolve' && msg.threadRef!==undefined && !msg.choiceProof)throw Error('STALE_TARGET');
  if ((op==='resolve'||msg.threadRef!==undefined) && (msg.manual!=='chat' || typeof msg.threadRef!=='string' || msg.threadRef.length>80))
    throw Error('INVALID_UUID');
  if (msg.choiceProof!==undefined && (msg.manual!=='chat' || typeof msg.choiceProof!=='string' ||
      !/^[a-f0-9]{64}$/.test(msg.choiceProof))) throw Error('STALE_TARGET');
  if (op === 'send' && ((msg.mode !== undefined && !['task','correction'].includes(msg.mode)) ||
      (msg.queueProof !== undefined && (typeof msg.queueProof !== 'string' ||
        !/^\d{13}\.[a-f0-9]{64}$/.test(msg.queueProof) || msg.active)) ||
      (msg.mode === 'correction' ? typeof msg.base !== 'string' || !msg.base || msg.base.length > 128 ||
        typeof msg.active !== 'boolean' : msg.base !== undefined || msg.active !== undefined) ||
      (msg.parts !== undefined && (!Array.isArray(msg.parts) || !msg.parts.length || msg.parts.length > 240 ||
        msg.parts.some(part => typeof part !== 'string' || !/^[a-f0-9]{64}$/.test(part)))))) throw Error('INVALID');
}

async function handle(db, profiles, msg, dispatch = deliver, live) {
  validate(msg);
  const { op, chat, title, target, revision, text } = msg;
  const current = () => route(db, profiles, chat, msg.manual);
  if (op==='send' && msg.manual && !msg.queueProof) throw Error('STALE_TARGET');
  if (op === 'preview') return current();
  if (op === 'addProject' || op === 'resolve') throw Error('INVALID');
  const check = () => {
    const r = current();
    if (!target) throw Error('STALE_TARGET');
    if (msg.queueProof) verifyProof(db,msg);
    else if (revision !== r.revision) throw Error('STALE_TARGET');
    if (op === 'unbind') {
      if (target !== r.current?.key) throw Error('STALE_TARGET');
      return r.state;
    }
    const choice = r.options.find(p => p.key === target);
    if (!choice || (op === 'rebind' && !r.current) ||
        (op !== 'rebind' && r.current && target !== r.current.key)) throw Error('STALE_TARGET');
    if (op === 'send' && (!r.current || r.current.key !== target)) throw Error('CONFIRM_BINDING');
    return r.state;
  };
  if (op !== 'send') {
    db.exec('BEGIN IMMEDIATE');
    try {
      const state = check();
      if (msg.manual==='chat') {
        if (state==='bound' && op==='bind') throw Error('ALREADY_BOUND');
        const p=op==='unbind'?null:profiles.find(p=>p.key===target);
        const stamp=randomUUID();
        db.prepare(`INSERT INTO chat_choices(chat,target,cwd,threadId,stamp) VALUES(?,?,?,?,?)
          ON CONFLICT(chat) DO UPDATE SET target=excluded.target,cwd=excluded.cwd,threadId=excluded.threadId,stamp=excluded.stamp`)
          .run(chat,p?.key??null,p?.cwd??null,p?.threadId??null,stamp);
        db.prepare('INSERT INTO choice_guard VALUES(?,?) ON CONFLICT(chat) DO UPDATE SET stamp=excluded.stamp').run(chat,stamp);
      } else if (msg.manual) {
        if (op==='unbind') {
          db.prepare('DELETE FROM destinations WHERE target=? AND selection IS NOT NULL').run(target);
        } else {
          if (state==='bound' && op==='bind') throw Error('ALREADY_BOUND');
          const p=profiles.find(p=>p.key===target);
          db.exec('UPDATE destinations SET selection=NULL WHERE selection IS NOT NULL');
          db.prepare(`INSERT INTO destinations(target,cwd,threadId,stamp,selection) VALUES(?,?,?,?,?)
            ON CONFLICT(target) DO UPDATE SET selection=excluded.selection`)
            .run(target,p.cwd,p.threadId,randomUUID(),randomUUID());
        }
      } else if (op === 'unbind') {
        db.prepare('DELETE FROM bindings WHERE chat=?').run(chat);
        db.prepare('DELETE FROM binding_details WHERE chat=?').run(chat);
      } else {
        if (state === 'bound' && op === 'bind') throw Error('ALREADY_BOUND');
        const p = profiles.find(p => p.key === target);
        db.prepare('INSERT INTO bindings(chat,target,title) VALUES(?,?,?) ON CONFLICT(chat) DO UPDATE SET ' +
          'title=excluded.title,target=excluded.target').run(chat, target, normalize(title));
        db.prepare('INSERT OR REPLACE INTO binding_details(chat,cwd,threadId,stamp) VALUES(?,?,?,?)')
          .run(chat, p.cwd, p.threadId, randomUUID());
      }
      const preview = current();
      db.exec('COMMIT');
      return preview;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  if (check() !== 'bound') throw Error('CONFIRM_BINDING');
  if (typeof text !== 'string' || !text.length || text.includes('\0') || !text.isWellFormed()) throw Error('INVALID_TASK');
  if (text.length>32767) throw Error('QUEUE_LENGTH');
  const profile = profiles.find(p => p.key === target);
  const task = text;
  const mode = msg.mode || 'task';
  const baseCheck = () => {
    if (mode !== 'correction') return;
    const prior = deliveryState(db, profile, chat).prior;
    if (!prior || (prior.queueId || prior.turn) !== msg.base || prior.active !== msg.active) throw Error('STALE_CORRECTION');
  };
  baseCheck();
  const hash = digest(profile.threadId, task);
  const exists = db.prepare('SELECT 1 FROM receipts WHERE hash=?');
  const checkDuplicate = () => {
    if (exists.get(hash)) throw Error('DUPLICATE');
  };
  checkDuplicate();
  let attempt;
  function record(status, turn = null) {
    if (attempt) {
      db.prepare('UPDATE deliveries SET status=?,turn=coalesce(?,turn),updated=? WHERE id=?')
        .run(status, turn, Date.now(), attempt);
    } else {
      attempt = db.prepare('INSERT INTO deliveries(chat,target,thread,hash,mode,status,turn,updated) VALUES(?,?,?,?,?,?,?,?)')
        .run(chat, target, profile.threadId, hash, mode, status, turn, Date.now()).lastInsertRowid;
      if (msg.queueProof) require('./center').rememberJob(db,attempt,profile,task,chat,msg.manual);
    }
  }
  // Commit BEFORE dispatch. A lost reply must never trigger a retry.
  const reserve = () => {
    db.exec('BEGIN IMMEDIATE');
    try {
      if (check() !== 'bound') throw Error('CONFIRM_BINDING');
      if (msg.queueProof && fs.realpathSync.native(profile.cwd).toLowerCase() !== profile.cwd.toLowerCase()) {
        throw Error('WRONG_THREAD_OR_CWD');
      }
      baseCheck();
      checkDuplicate();
      const row = db.prepare('INSERT OR IGNORE INTO receipts(hash) VALUES(?)').run(hash);
      if (!row.changes) throw Error('DUPLICATE');
      record('pending');
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };
  const parts = () => {
    const add = db.prepare('INSERT OR IGNORE INTO delivery_parts(thread,part) VALUES(?,?)');
    for (const part of msg.parts || []) add.run(profile.threadId, part);
  };
  try {
    const result = await dispatch(profile, task, reserve, {
      base: msg.base, active: msg.active,
      started(turnId, steer) {
        record('active', turnId);
        parts();
        live?.(turnId, correction => {
          if (correction?.op !== 'send' || correction.mode !== 'correction' || !correction.active ||
              correction.chat !== chat || correction.target !== target || correction.base !== turnId ||
              correction.revision !== revision) throw Error('STALE_CORRECTION');
          return handle(db, profiles, correction, (p, body, reserveEdit) => steer(p, body, reserveEdit));
        });
      }
    });
    if (msg.queueProof) {
      if (!attempt || result.status !== 'queued' || result.exitCode !== 0 || !uuid.test(result.queueId)) {
        throw Error('QUEUE_UNKNOWN');
      }
    } else if (!attempt || !result.turnId || (msg.active && (!result.steered || result.turnId !== msg.base))) throw Error('NO_RESULT');
    db.exec('BEGIN IMMEDIATE');
    try {
      if (msg.queueProof) {
        db.prepare('INSERT INTO queue_events(delivery,queueId,exitCode) VALUES(?,?,?)').run(attempt,result.queueId,0);
        record('queued');
      } else {
        db.prepare('UPDATE receipts SET turn=? WHERE hash=?').run(result.turnId, hash);
        record(result.steered ? 'steered' : 'completed', result.turnId);
      }
      parts();
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    return result;
  } catch (e) {
    if (attempt && msg.queueProof) {
      record(e.message === 'QUEUE_EXIT' ? 'failed' : 'unknown');
      db.prepare('INSERT OR IGNORE INTO queue_events(delivery,exitCode) VALUES(?,?)')
        .run(attempt, Number.isInteger(e.exitCode) ? e.exitCode : null);
      if (e.message !== 'QUEUE_EXIT') throw Error('QUEUE_UNKNOWN');
    } else if (attempt && e.message === 'STEER_REJECTED') record('rejected', msg.base);
    else if (attempt) record(e.message === 'TURN_FAILED' ? 'failed' : 'unknown');
    else if (!['DUPLICATE','STALE_TARGET','CONFIRM_BINDING','STALE_CORRECTION'].includes(e.message)) record(e.message === 'BUSY' ? 'busy' : 'rejected');
    throw e;
  }
}

module.exports = { normalize, profilesFrom, openStore, handle, validate, digest, uuid, queueProof, destination };
