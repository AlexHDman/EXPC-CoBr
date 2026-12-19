'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { normalize, digest, uuid, handle, validate, queueProof, destination } = require('./bridge');
const { verifyThread, withServer, resume } = require('./codex');
const { enqueue } = require('./queue.js');

const root = path.resolve(__dirname, '..');
const demos = new Set(['Alpha', 'Beta'].map(name => path.join(root, 'demo', name).toLowerCase()));
const sourceKinds = ['cli', 'vscode', 'appServer'];
const badText = /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u;

// Only local, absolute, existing directories. A manual folder can never supply
// the executable, start a session, or replace the cwd of a discovered thread.
function localPath(input) {
  if (typeof input !== 'string' || input.length > 4096 || !/^[a-z]:[\\/]/i.test(input) ||
      badText.test(input) || /[:*?"<>|]/.test(input.slice(2)) ||
      input.split(/[\\/]/).some(part => /[. ]$/.test(part))) throw Error('INVALID_DIRECTORY');
  return path.resolve(input);
}

function directory(input) {
  const resolved = localPath(input);
  try {
    const cwd = fs.realpathSync.native(resolved);
    if (cwd.toLowerCase() !== resolved.toLowerCase() || !fs.statSync(cwd).isDirectory()) throw Error();
    return cwd;
  } catch { throw Error('INVALID_DIRECTORY'); }
}

function rootThread(t) {
  return typeof t?.id === 'string' && uuid.test(t.id) && t.sessionId === t.id &&
    !t.ephemeral && !t.forkedFromId && !t.parentThreadId && !t.attachedToThreadId &&
    t.canAcceptDirectInput !== false && sourceKinds.includes(t.source);
}

function projectRoutes(db) {
  return new Map(db.prepare('SELECT threadId,originalCwd,cwd FROM project_routes').all().map(r => [r.threadId, r]));
}

async function discover(rpc, configured, routes = new Map()) {
  const profiles = new Map(), cursors = new Set(), paths = new Map();
  const byId = new Map(configured.map(p => [p.threadId, p]));
  const byPath = new Map(configured.map(p => [p.cwd.toLowerCase(), p]));
  let cursor = null;
  do {
    const page = await rpc('thread/list', { cursor, limit: 50, archived: false, sortKey: 'updated_at',
      sourceKinds, modelProviders: [], currentAccountOnly: true, useStateDbOnly: true });
    if (!Array.isArray(page?.data)) throw Error('CATALOG');
    for (const t of page.data) {
      if (!rootThread(t)) continue;
      const mapping = routes.get(t.id);
      if (mapping && ![mapping.originalCwd, mapping.cwd].some(d => d.toLowerCase() === t.cwd?.toLowerCase())) continue;
      const candidate = mapping?.cwd ?? t.cwd;
      if (!paths.has(candidate)) {
        try { paths.set(candidate, directory(candidate)); } catch { paths.set(candidate, null); }
      }
      const cwd = paths.get(candidate);
      if (!cwd) continue;
      const lower = cwd.toLowerCase();
      const old = byId.get(t.id);
      if (old && old.cwd !== cwd) continue;
      const existing = profiles.get(t.id);
      if (existing && existing.cwd !== cwd) throw Error('CATALOG');
      if (existing) continue;
      const preset = byPath.get(lower);
      const demo = demos.has(lower);
      if (demo && !old) continue;
      const name = preset?.name || path.basename(cwd) || cwd;
      const session = typeof t.name === 'string' && !badText.test(t.name) && t.name.trim()
        ? t.name.trim().slice(0, 256) : 'Без названия';
      profiles.set(t.id, { cwd, name, demo, threadId: t.id, session,
        ...(mapping ? { originalCwd: mapping.originalCwd } : {}),
        updatedAt: Number.isSafeInteger(t.updatedAt) ? t.updatedAt : null,
        names: preset?.names || new Set([normalize(name)].filter(Boolean)),
        key: old?.key || digest(name, cwd, t.id) });
    }
    cursor = page.nextCursor;
    if (cursor != null && (!cursor || typeof cursor !== 'string' || cursors.has(cursor))) throw Error('CATALOG');
    cursors.add(cursor);
  } while (cursor);
  return [...profiles.values()];
}

// Local administration only. No native/browser operation accepts a mapping.
async function mapProject(db, configured, rpc, threadId, from, to) {
  const originalCwd = localPath(from);
  const cwd = directory(to);
  if (!uuid.test(threadId) || originalCwd.toLowerCase() === cwd.toLowerCase() ||
      configured.some(p => p.threadId === threadId) ||
      [originalCwd, cwd].some(d => demos.has(d.toLowerCase()))) throw Error('INVALID');
  function check() {
    const prior = projectRoutes(db).get(threadId);
    if ((prior && (prior.cwd !== cwd || prior.originalCwd !== originalCwd)) ||
        db.prepare('SELECT 1 FROM binding_details WHERE threadId=? AND cwd<>?').get(threadId, cwd)) {
      throw Error('CONFLICT');
    }
  }
  check();
  const route = { threadId, originalCwd, cwd };
  const profiles = await discover(rpc, configured, new Map([[threadId, route]]));
  const selected = profiles.find(p => p.threadId === threadId);
  if (!selected || selected.cwd !== cwd) throw Error('WRONG_THREAD_OR_CWD');
  await resume(rpc, selected);
  db.exec('BEGIN IMMEDIATE');
  try {
    check();
    db.prepare('INSERT OR IGNORE INTO project_routes(threadId,originalCwd,cwd) VALUES(?,?,?)')
      .run(threadId, originalCwd, cwd);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return { threadId, cwd };
}

async function verifySelection(rpc, selected, binding = false) {
  if (binding && selected.originalCwd) return resume(rpc, selected);
  const { thread } = await rpc('thread/read', { threadId: selected.threadId, includeTurns: false });
  if (!rootThread(thread)) throw Error('WRONG_THREAD_OR_CWD');
  verifyThread(thread, selected);
}

async function catalogRequest(db, configured, msg, rpc) {
  validate(msg);
  if (msg.op === 'send') throw Error('INVALID');
  let added;
  if (msg.op === 'addProject') {
    added = directory(msg.directory);
    if (demos.has(added.toLowerCase())) throw Error('DEMO');
  }
  const profiles = await discover(rpc, configured, projectRoutes(db));
  const request = added ? { op: 'preview', chat: msg.chat, title: msg.title, manual: msg.manual } : msg;
  if (msg.op === 'bind' || msg.op === 'rebind') {
    const selected = profiles.find(p => p.key === msg.target);
    if (!selected) throw Error('STALE_TARGET');
    if (selected.originalCwd && !msg.manual) {
      const before = await handle(db, profiles, { op: 'preview', chat: msg.chat, title: msg.title });
      if (before.revision !== msg.revision || !!before.current !== (msg.op === 'rebind')) throw Error('STALE_TARGET');
    }
    await verifySelection(rpc, selected, !msg.manual);
  }
  const view = await handle(db, profiles, request);
  if (view.state === 'bound' && !['bind', 'rebind'].includes(msg.op)) {
    try {
      const selected = profiles.find(p => p.key === view.current.key);
      await verifySelection(rpc, selected);
    } catch (err) {
      view.state = err.message === 'BUSY' ? 'busy' : 'missing';
    }
  }
  if (view.state === 'bound' && !view.current.demo) {
    view.queueProof = queueProof(db, msg.chat, view.current.key, view.revision, Date.now(), msg.manual);
    // No other client's active turn is steerable through the desktop queue.
    if (view.prior?.active) view.prior = null;
  }
  if (added) db.prepare('INSERT OR IGNORE INTO manual_projects(cwd) VALUES(?)').run(added);
  const dirs = new Map();
  for (const p of profiles) {
    if (!p.demo) dirs.set(p.cwd.toLowerCase(), { cwd: p.cwd, name: p.name });
  }
  for (const row of db.prepare('SELECT cwd FROM manual_projects').all()) {
    let cwd;
    try { cwd = directory(row.cwd); } catch { continue; }
    if (!dirs.has(cwd.toLowerCase()) && !demos.has(cwd.toLowerCase())) {
      dirs.set(cwd.toLowerCase(), { cwd, name: path.basename(cwd) || cwd });
    }
  }
  return { ...view, projects: [...dirs.values()].sort((a, b) =>
    a.name.localeCompare(b.name, 'ru') || a.cwd.localeCompare(b.cwd, 'ru')), added };
}

async function request(db, configured, msg, live) {
  validate(msg);
  if (msg.op === 'send') {
    // Only pre-existing isolated Alpha/Beta demo bindings retain stdio turns.
    // Never fall back from a Desktop queue failure to another transport.
    if (!msg.queueProof && configured.some(p => p.key === msg.target && demos.has(p.cwd.toLowerCase()))) {
      const profiles = await withServer(root, ({ rpc }) => discover(rpc, configured, projectRoutes(db)), undefined, 20000);
      if (!profiles.some(p => p.demo && p.key === msg.target)) throw Error('STALE_TARGET');
      return handle(db, profiles, msg, undefined, live);
    }
    if (!msg.queueProof) throw Error('STALE_TARGET');
    const detail = msg.manual ? destination(db) : db.prepare('SELECT threadId,cwd FROM binding_details JOIN bindings USING(chat) ' +
      'WHERE chat=? AND target=?').get(msg.chat, msg.target);
    if (!detail || (msg.manual && detail.target!==msg.target) || !uuid.test(detail.threadId)) throw Error('STALE_TARGET');
    const { threadId } = detail;
    const cwd = directory(detail.cwd);
    const mapped = projectRoutes(db).get(threadId);
    if (demos.has(cwd.toLowerCase()) || (mapped && mapped.cwd !== cwd)) throw Error('WRONG_THREAD_OR_CWD');
    const preset = configured.find(p => p.cwd.toLowerCase() === cwd.toLowerCase());
    const name = preset?.name || path.basename(cwd) || cwd;
    const key = digest(name, cwd, threadId);
    if (key !== msg.target) throw Error('STALE_TARGET');
    const profile = { key, name, cwd, threadId, names:preset?.names || new Set([normalize(name)]) };
    return handle(db, [profile], msg, enqueue);
  }
  return withServer(root, ({ rpc }) => catalogRequest(db, configured, msg, rpc), undefined, 20000);
}
module.exports = { directory, discover, catalogRequest, request, mapProject };
