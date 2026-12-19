'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { directory, discover, catalogRequest, mapProject } = require('../agent/catalog');
const { resume } = require('../agent/codex');
const { openStore, handle, profilesFrom } = require('../agent/bridge');
const cwd = __dirname;
const other = path.resolve(__dirname, '../tools');
function thread(fields = {}) {
  const id = randomUUID();
  return { id, sessionId: id, cwd, source: 'cli', name: 'Пример 🛰', updatedAt: 123, ...fields };
}

function setup(t, data, configured = []) {
  const db = openStore(':memory:');
  t.after(() => db.close());
  const q = { chat: randomUUID(), title: 'Чат проверки' };
  const rpc = (method, params) => {
    if (method === 'thread/list') return { data, nextCursor: null };
    assert.equal(method, 'thread/read');
    assert.equal(params.includeTurns, false);
    return { thread: data.find(p => p.id === params.threadId) };
  };
  const run = (op, args, mock = rpc) => catalogRequest(db, configured, { ...q, op, ...args }, mock);
  return { db, q, run, rpc };
}

test('paged index deduplicates IDs, excludes child, invalid and temporary threads and discards preview', async t => {
  const a = thread({ preview: 'sensitive', turns: [{ text: 'secret' }] });
  const b = thread({ name: null });
  const { run } = setup(t, []);
  const res = await run('preview', {}, (op, params) => {
    assert.equal(op, 'thread/list');
    assert.ok(params.useStateDbOnly && params.currentAccountOnly && !params.archived);
    return !params.cursor ? { data: [a, thread({ source: 'exec' }), thread({ parentThreadId: a.id }),
      thread({ attachedToThreadId: a.id }), thread({ forkedFromId: a.id }), thread({ ephemeral: true }),
      thread({ sessionId: randomUUID() }), thread({ cwd: path.join(cwd, 'missing-folder') })], nextCursor: 'page2' }
      : { data: [a, b], nextCursor: null };
  });
  assert.equal(res.projects.length, 1);
  assert.equal(res.options.length, 2);
  assert.equal(res.options[0].session, 'Пример 🛰');
  assert.equal(res.options[1].session, 'Без названия');
  assert.ok(!/secret|sensitive/.test(JSON.stringify(res)));
  await assert.rejects(discover(() => ({ data: [], nextCursor: 'loop' }), []), /CATALOG/);
  await assert.rejects(discover(() => ({ data: [a, { ...a, cwd: other }] }), []), /CATALOG/);
});

test('manual path is canonical, persistent, not a thread and cannot override a destination', async t => {
  const { run, db } = setup(t, []);
  for (const bad of ['..', 'X:', '\\\\server\\share', 'C:\\foo:bar', 'C:\\..\\Windows', __filename, 'C:\\temp\nbad']) {
    assert.throws(() => directory(bad), /INVALID_DIRECTORY/);
  }
  for (const dir of [cwd, cwd.toUpperCase(), cwd + '\\']) {
    const r = await run('addProject', { directory: dir });
    assert.equal(r.projects.length, 1);
    assert.equal(r.options.length, 0);
  }
  assert.equal(db.prepare('SELECT count(*) n FROM manual_projects').get().n, 1);
  assert.equal((await run('preview')).projects[0].cwd, cwd);
  await assert.rejects(run('addProject', { directory: path.resolve(cwd, '../demo/Alpha') }), /DEMO/);
  await assert.rejects(run('bind', { directory: cwd }), /INVALID/);
  await assert.rejects(run('bind', { target: 'unknown' }), /STALE_TARGET/);
});

test('same folder has multiple threads, rename, refresh, rebind and stale snapshots', async t => {
  const a = thread(), b = thread(), c = thread({ cwd: other });
  const data = [a,b,c];
  const { run, db, q, rpc } = setup(t, data);
  const initial = await run('preview');
  assert.equal(initial.projects.length, 2);
  const [p1, p2, p3] = initial.options;
  const first = await run('bind', { target: p1.key, revision: initial.revision });
  assert.equal(first.state, 'bound');
  assert.equal(first.current.threadId, a.id);
  a.name = 'Renamed';
  data.reverse();
  const restored = await run('preview');
  assert.equal(restored.current.session, 'Renamed');
  assert.equal(first.revision, restored.revision);
  const second = await run('rebind', { target: p2.key, revision: first.revision });
  assert.equal(second.current.threadId, b.id);
  await assert.rejects(run('unbind', { target: p1.key, revision: first.revision }), /STALE_TARGET/);
  const third = await run('rebind', { target: p3.key, revision: second.revision });
  assert.equal(third.current.cwd, other);
  const saved = db.prepare('SELECT cwd,threadId FROM binding_details WHERE chat=?').get(q.chat);
  assert.equal(saved.threadId, c.id);
  assert.equal(saved.cwd, other);
  const profiles = await discover(rpc, []);
  await assert.rejects(handle(db, profiles, { ...q, op: 'send', target: p1.key, revision: first.revision, text: 'x' },
    () => assert.fail('stale send')), /STALE_TARGET/);
  const removed = await run('unbind', { target: p3.key, revision: third.revision });
  assert.ok(!removed.current);
  assert.equal(db.prepare('SELECT count(*) n FROM binding_details').get().n, 0);
});

test('metadata disagreement prevents binding and no fallback to another session', async t => {
  const a = thread(), b = thread();
  const data = [a,b];
  const { run, rpc } = setup(t, data);
  const view = await run('preview');
  const args = { target: view.options[0].key, revision: view.revision };
  const bad = (method, params) => method === 'thread/read' ? { thread: { ...a, cwd: other } } : rpc(method, params);
  await assert.rejects(run('bind', args, bad), /WRONG_THREAD_OR_CWD/);
  assert.ok(!(await run('preview')).current);
  await run('bind', args);
  assert.equal((await run('preview', {}, bad)).state, 'missing');
  data.shift();
  const unavailable = await run('preview');
  assert.equal(unavailable.state, 'missing');
  assert.equal(unavailable.current.threadId, a.id);
  assert.ok(!(await run('unbind', { target: args.target, revision: unavailable.revision })).current);
});

test('demo directories hidden except when restoring the exact 0.3 binding and receipt', async t => {
  const demo = thread({ cwd: path.resolve(cwd, '../demo/Alpha') });
  const config = profilesFrom([{ cwd: demo.cwd, name: 'Alpha', aliases: [], threadId: demo.id }]);
  const { db, run, q } = setup(t, [demo, thread()], config);
  const fresh = await run('preview');
  assert.equal(fresh.projects.length, 1);
  assert.ok(fresh.options.every(p => !p.demo));
  db.prepare('INSERT INTO bindings VALUES(?,?,?)').run(q.chat, config[0].key, q.title.toLowerCase());
  db.prepare('INSERT INTO receipts VALUES(?,?)').run('retained', 'old');
  const restored = await run('preview');
  assert.equal(restored.state, 'bound');
  assert.equal(restored.current.threadId, demo.id);
  assert.equal(restored.current.demo, true);
  await run('unbind', { target: restored.current.key, revision: restored.revision });
  assert.equal(db.prepare('SELECT turn FROM receipts').get().turn, 'old');
  assert.equal((await run('preview')).options.length, 1);
});

test('changing target during preflight blocks reservation, even after returning to the same session', async t => {
  const { run, db, q, rpc } = setup(t, [thread(), thread()]);
  const v = await run('preview');
  const [a, b] = v.options;
  const bound = await run('bind', { target: a.key, revision: v.revision });
  const profiles = await discover(rpc, []);
  await assert.rejects(handle(db, profiles, { ...q, op: 'send', target: a.key,
    revision: bound.revision, text: 'offline' }, async (_, text, reserve) => {
    const next = await run('rebind', { target: b.key, revision: bound.revision });
    await run('rebind', { target: a.key, revision: next.revision });
    reserve();
    assert.fail('stale reservation');
  }), /STALE_TARGET/);
  assert.equal(db.prepare('SELECT count(*) n FROM receipts').get().n, 0);
});

function mapped(t) {
  const item = thread(), fixture = setup(t, [item]);
  const calls = [];
  let changed = false;
  function rpc(method, args) {
    calls.push(method);
    if (method === 'thread/list') return fixture.rpc(method, args);
    assert.equal(args.threadId, item.id);
    if (method === 'thread/read') {
      assert.equal(args.includeTurns, false);
      return { thread: { ...item, cwd: changed ? other : item.cwd, status: { type: changed ? 'idle' : 'notLoaded' } } };
    }
    assert.equal(method, 'thread/resume');
    assert.deepEqual(args, { threadId: item.id, cwd: other, excludeTurns: true,
      sandbox: 'read-only', approvalPolicy: 'on-request' });
    changed = true;
    return { thread: { ...item, cwd: other, status: { type: 'idle' } }, cwd: other,
      sandbox: { type: 'readOnly', networkAccess: false }, approvalPolicy: 'on-request' };
  }
  const map = (read = rpc) => mapProject(fixture.db, [], read, item.id, cwd, other);
  return { ...fixture, item, calls, map, rpc, reset() { changed = false; } };
}

test('mapping pins one root across a stale index, bind, reopen, rename and recheck', async t => {
  const { item, run, db, map, rpc, reset, calls } = mapped(t);
  await map();
  await map();
  assert.equal(db.prepare('SELECT count(*) n FROM project_routes').get().n, 1);
  assert.equal(db.prepare('SELECT count(*) n FROM bindings').get().n, 0);
  reset();
  const v = await run('preview', {}, rpc);
  assert.deepEqual(v.projects, [{ cwd: other, name: path.basename(other) }]);
  assert.equal(v.options.length, 1);
  assert.equal(v.options[0].threadId, item.id);
  assert.ok(!JSON.stringify(v).includes('originalCwd'));
  const target = v.options[0].key;
  const binding = await run('bind', { revision: v.revision, target }, rpc);
  assert.equal(binding.state, 'bound');
  item.cwd = other;
  item.name = 'Renamed';
  const fresh = await run('preview', {}, rpc);
  assert.equal(fresh.current.cwd, other);
  assert.equal(fresh.current.key, target);
  assert.equal(fresh.state, 'bound');
  assert.equal(calls.filter(m => m === 'thread/resume').length, 3);
  assert.ok(fresh.queueProof);
  assert.equal(db.prepare('SELECT count(*) n FROM receipts').get().n, 0);
  item.cwd = path.dirname(cwd);
  const drift = await run('preview', {}, rpc);
  assert.equal(drift.state, 'missing');
  assert.equal(drift.options.length, 0);
});

test('map requires approved pair, never a browser override, unrelated root or existing chat redirect', async t => {
  const { item, run, db, map, rpc, calls } = mapped(t);
  await assert.rejects(run('mapProject', { directory: other }), /INVALID/);
  await assert.rejects(mapProject(db, [], rpc, item.id, path.dirname(cwd), other), /WRONG_THREAD/);
  await assert.rejects(mapProject(db, [], rpc, randomUUID(), cwd, other), /WRONG_THREAD/);
  await assert.rejects(mapProject(db, [], rpc, item.id, cwd, path.join(cwd,'missing-folder')), /INVALID_DIRECTORY/);
  const v = await run('preview');
  await run('bind', { revision: v.revision, target: v.options[0].key });
  await assert.rejects(map(), /CONFLICT/);
  assert.ok(!calls.includes('thread/resume'));
});

test('mapped route rejects wrong effective cwd, post-read drift, other ID, active writer or relaxed policy', async t => {
  for (const [fault, error] of [['cwd', /WRONG_THREAD/], ['absent', /WRONG_THREAD/],
    ['post', /WRONG_THREAD/], ['id', /WRONG_THREAD/], ['busy', /BUSY/], ['access', /UNSAFE_POLICY/]]) {
    const { db, map, rpc } = mapped(t);
    const bad = (op,args) => {
      const r = rpc(op,args);
      if (op === 'thread/resume') {
        if (fault === 'cwd') r.cwd = cwd;
        if (fault === 'absent') delete r.cwd;
        if (fault === 'id') r.thread.id = randomUUID();
        if (fault === 'busy') throw Error('BUSY');
        if (fault === 'access') r.sandbox.networkAccess = true;
      }
      if (fault === 'post' && op === 'thread/read' && r.thread.status.type === 'idle') r.thread.cwd = cwd;
      return r;
    };
    await assert.rejects(map(bad), error);
    assert.equal(db.prepare('SELECT count(*) n FROM project_routes').get().n, 0);
  }
});

test('stale mapping cannot resume; queue preview needs only a matching thread/read even with a writer', async t => {
  const { run, db, q, item, calls, map, rpc } = mapped(t);
  await map();
  const v = await run('preview', {}, rpc);
  const target = v.options[0].key;
  await assert.rejects(run('bind', { target, revision: 'stale' }, rpc), /STALE_TARGET/);
  assert.equal(calls.filter(m => m === 'thread/resume').length, 1);
  const binding = await run('bind', { target, revision: v.revision }, rpc);
  const busy = (op,args) => {
    if (op === 'thread/resume') throw Error('BUSY');
    return rpc(op,args);
  };
  const occupied = await run('preview', {}, busy);
  assert.equal(occupied.state,'bound');
  assert.ok(occupied.queueProof);
  const wrong = await run('preview', {}, (op,args) => {
    const result = busy(op,args);
    if (op === 'thread/read') result.thread.cwd = cwd;
    return result;
  });
  assert.equal(wrong.state,'missing');
  assert.equal(wrong.queueProof,undefined);
  assert.equal(calls.filter(m => m === 'thread/resume').length, 2);
  const profiles = await discover(rpc, [], new Map([[item.id, { originalCwd: cwd, cwd: other }]]));
  const msg = { ...q, op: 'send', text: 'test', target, revision: binding.revision };
  await assert.rejects(handle(db, profiles, msg, async p => {
    await resume(busy, p);
    assert.fail('should not start a turn');
  }), /BUSY/);
  assert.equal(db.prepare('SELECT count(*) n FROM receipts').get().n, 0);
});
test('manual destination survives chat switch and protects old bindings, stale proofs and disappearing threads',async t=>{
  const a=thread(), b=thread({cwd:other}), data=[a,b];
  const {db,q,run,rpc}=setup(t,data);
  const orig=await run('preview');
  const [aKey,bKey]=orig.options.map(p=>p.key);
  await run('bind',{target:aKey,revision:orig.revision});
  const old=db.prepare('SELECT * FROM binding_details').all();
  const source={...q,manual:true};
  const choose=async(op,target,view)=>run(op,{manual:true,target,revision:view.revision});
  const first=await choose('bind',bKey,await run('preview',source));
  data.push(thread());
  assert.equal((await run('preview',source)).revision,first.revision);
  data.pop();
  const second=await run('preview',{manual:true,chat:randomUUID(),title:'ExampleTwo'});
  assert.equal(second.current.threadId,b.id);
  const packet={...source,op:'send',target:bKey,text:'test',revision:first.revision,queueProof:first.queueProof};
  const profiles=await discover(rpc,[]);
  const noSend=()=>assert.fail('stale send');
  await assert.rejects(handle(db,profiles,{...packet,chat:randomUUID()},noSend),/STALE_TARGET/);
  const next=await choose('rebind',aKey,first);
  await choose('rebind',bKey,next);
  await assert.rejects(handle(db,profiles,packet,noSend),/STALE_TARGET/);
  data.pop();
  const missing=await run('preview',source);
  assert.equal(missing.state,'missing');
  assert.equal(missing.current.threadId,b.id);
  assert.equal(missing.queueProof,undefined);
  assert.deepEqual(db.prepare('SELECT * FROM binding_details').all(),old);
  assert.equal(db.prepare('SELECT count(*) n FROM receipts').get().n,0);
});
