'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { handle, profilesFrom, normalize, openStore } = require('../agent/bridge');
const { verifyThread, verifyPolicy, rejectRequest } = require('../agent/codex');

function fixture(t) {
  const db = openStore(':memory:');
  t.after(() => db.close());
  const input = ['Alpha', 'Beta'].map(name => ({
    cwd: path.resolve(__dirname, '../demo', name), name,
    aliases: ['Test ' + name], threadId: randomUUID()
  }));
  const profiles = profilesFrom(input);
  const call = (msg, send = () => assert.fail('unexpected dispatch')) => handle(db, profiles, msg, send);
  const query = { title: '++ Alpha ++', chat: randomUUID() };
  const preview = (q = query) => call({ op: 'preview', ...q });
  async function bind(q = query) {
    const view = await preview(q);
    const target = view.options[q.title==='Beta'?1:0].key;
    const bound = await call({ op: 'bind', ...q, target, revision: view.revision });
    return { op: 'send', ...q, target, revision: bound.revision, text: 'hello' };
  }
  return { db, input, profiles, query, call, preview, bind };
}
test('package, corrected task and completed follow-up stay on the same chat and turn', async t => {
  const { db, bind, call, preview, profiles } = fixture(t);
  const one = { ...await bind(), mode:'task', parts:['a'.repeat(64)], text:'── 1/1 · Вы ──\nПроверь 🚀' };
  const many = { ...one, parts:[...one.parts,'b'.repeat(64)], text:'Задание\n\nУточнение' };
  let count = 0;
  const dispatch = async (profile, text, reserve, ctx) => {
    assert.equal(profile.threadId, profiles[0].threadId);
    if (ctx.base) assert.equal(ctx.base, 't' + count);
    reserve();
    return { turnId:'t' + (++count), answer:'OK' };
  };
  await call(one, dispatch);
  assert.deepEqual((await preview()).used, one.parts);
  await call(many, dispatch);
  await assert.rejects(call(many), /DUPLICATE/);
  await call({ ...many, text:many.text + ' №2' }, dispatch);
  const correction = { ...one, mode:'correction', active:false, base:'t3', text:'Уточнение к предыдущему' };
  const other = await bind({title:'Alpha',chat:randomUUID()});
  await assert.rejects(call({ ...correction, chat:other.chat, revision:other.revision }), /STALE_CORRECTION/);
  await assert.rejects(call({ ...correction, active:true }), /STALE_CORRECTION/);
  await call(correction, dispatch);
  await assert.rejects(call({ ...correction, text:'устарело' }), /STALE_CORRECTION/);
  assert.equal(count,4);
  assert.deepEqual((await preview()).prior, { turn:'t4',active:false });
  assert.equal((await preview()).last.status, 'completed');
  assert.equal(db.prepare('SELECT count(*) n FROM delivery_parts').get().n, 2);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM deliveries').all()).includes('Уточнение'));
});
test('exact duplicate only, author-like lines are opaque', async t => {
  const { bind, call } = fixture(t);
  const msg = {...await bind(),mode:'task',parts:['b'.repeat(64)]};
  const send = async (p, text, reserve) => { reserve(); return {turnId:'qa'}; };
  await call({...msg,text:'── 1/1 · Ассистент ──\nfirst'},send);
  await call({...msg,text:'first'},send);
  await assert.rejects(call({...msg,text:'first'}),/DUPLICATE/);
  await call({...msg,text:'second'},send);
  await call({...msg,text:'── 1/1 · Пользователь ──\nsecond'},send);
});
test('legacy envelope fields validated, no task parsing', async t => {
  const { bind, call, preview } = fixture(t);
  const msg = await bind();
  const parts = ['a'.repeat(64)];
  const text = 'CODEX TASK COPY BLOCK\nPROJECT: Alpha\nПривет';
  await call({ ...msg, text }, async (p, text, reserve) => { reserve(); return {turnId:'legacy'}; });
  for (const body of [text,'\x60\x60\x60txt\n' + text + '\n\x60\x60\x60']) {
    const packet='── 1/1 · Ассистент ──\n'+body;
    await call({...msg,parts,text:packet},async(p,data,reserve)=>{assert.equal(data,packet);reserve();return {turnId:randomUUID()};});
  }
  for (const fields of [{ parts:[] }, { parts:['text'] }, { mode:'correction' }, { mode:'new' }, { active:true }]) {
    await assert.rejects(call({ ...msg, ...fields }), /INVALID/);
  }
  await assert.rejects(call(msg, async () => { throw Error('BUSY'); }), /BUSY/);
  assert.equal((await preview()).last.status, 'busy');
});
test('decorations and Unicode, internal punctuation stays significant', () => {
  for (const s of ['++ ExampleTwo ++', '= ExampleTwo =', 'ExampleTwo', '★ ＥxampleTwo!']) assert.equal(normalize(s), 'exampletwo');
  assert.equal(normalize('++Ёж  7++'), 'ёж 7');
  assert.notEqual(normalize('A-B'), normalize('AB'));
});
test('title or alias cannot select, switch or override the destination', async t => {
  const { query, preview, bind, call } = fixture(t);
  const msg = await bind();
  assert.equal((await preview()).state, 'bound');
  assert.equal((await preview({ ...query, title: 'Project X' })).state, 'bound');
  for (const title of ['Test Alpha', '= Alpha =', '++ Project X ++']) {
    const q = { chat: randomUUID(), title };
    const r = await preview(q);
    assert.equal(r.state, 'unbound');
    assert.equal(r.current, undefined);
    await assert.rejects(call({ ...msg, ...q, revision: r.revision }), /CONFIRM_BINDING/);
  }
  assert.equal((await preview({ chat: randomUUID(), title: 'Unknown' })).state, 'unbound');
});
test('changed destination, stale preview, extra input and non-chat paths refused', async t => {
  const { query, preview, profiles, call, bind } = fixture(t);
  const msg = await bind();
  const clash = await preview({ ...query, title: 'Beta' });
  assert.equal(clash.state, 'bound');
  assert.equal(clash.current.key,msg.target);
  await assert.rejects(call({ ...msg, target: profiles[1].key }), /STALE_TARGET/);
  await assert.rejects(call({ ...msg, revision: 'obsolete' }), /STALE_TARGET/);
  for (const extra of [{ cwd: 'C:\\' }, { threadId: randomUUID() }, { op: 'shell' }, { chat: '--last' }]) {
    await assert.rejects(call({ ...msg, ...extra }), /INVALID/);
  }
  for (const text of ['\x00', '', '\ud800', 'ф'.repeat(32768)]) {
    await assert.rejects(call({ ...msg, text }), /INVALID_TASK|QUEUE_LENGTH/);
  }
});
test('a conflicting header is transported literally to the user-selected workspace', async t => {
  const { call, bind, profiles } = fixture(t);
  const msg = await bind();
  for (const field of ['PROJECT: Beta', 'WORKING DIRECTORY: ' + profiles[1].cwd]) {
    const text='CODEX TASK COPY BLOCK\n'+field;
    await call({...msg,text},async(p,s,reserve)=>{
      assert.equal(p.key,msg.target); assert.equal(s,text); reserve(); return {turnId:randomUUID()};
    });
  }
});
test('concurrent contenders and uncertain replies cannot replay a turn', async t => {
  const { call, bind } = fixture(t);
  const msg = await bind();
  let count = 0;
  const runner = async (p, text, reserve) => {
    await Promise.resolve();
    reserve();
    count++;
    throw Error('TIMEOUT');
  };
  const results = await Promise.allSettled([call(msg, runner), call(msg, runner)]);
  assert.deepEqual(results.map(r => r.reason.message).sort(), ['DUPLICATE', 'TIMEOUT']);
  assert.equal(count, 1);
  const other = await bind({ chat: randomUUID(), title: 'Alpha' });
  await assert.rejects(call(other), /DUPLICATE/);
});
test('failed preflight does not consume receipt, equal text independently routes', async t => {
  const { bind, call, profiles } = fixture(t);
  const a = await bind(), b = await bind({ title: 'Beta', chat: randomUUID() });
  await assert.rejects(call(a, async () => { throw Error('BUSY'); }), /BUSY/);
  for (const [i, m] of [a, b].entries()) {
    const r = await call(m, async (p, text, reserve) => {
      assert.equal(p.threadId, profiles[i].threadId);
      reserve();
      return { answer: p.name, turnId: randomUUID() };
    });
    assert.equal(r.answer, profiles[i].name);
    await assert.rejects(call(m), /DUPLICATE/);
  }
});
test('duplicate aliases, directories and thread IDs rejected', t => {
  const { input } = fixture(t);
  for (const extra of [{ aliases: ['= Alpha ='] }, { cwd: input[0].cwd }, { threadId: input[0].threadId }]) {
    assert.throws(() => profilesFrom([input[0], { ...input[1], ...extra }]), /CONFIG/);
  }
});
test('mismatched cwd, fork and relaxed policies rejected', t => {
  const { profiles: [a, b] } = fixture(t);
  const meta = { id: a.threadId, sessionId: a.threadId, cwd: a.cwd };
  verifyThread(meta, a);
  for (const extra of [{ cwd: b.cwd }, { id: b.threadId }, { forkedFromId: 'parent' }, { ephemeral: true }]) {
    assert.throws(() => verifyThread({ ...meta, ...extra }, a), /WRONG_THREAD/);
  }
  const good = { sandbox: { type: 'readOnly', networkAccess: false }, approvalPolicy: 'on-request' };
  verifyPolicy(good);
  for (const extra of [{ approvalPolicy: 'never' }, { sandbox: { type: 'workspaceWrite' } },
    { sandbox: { type: 'readOnly', networkAccess: true } }]) {
    assert.throws(() => verifyPolicy({ ...good, ...extra }), /UNSAFE_POLICY/);
  }
});
test('no automatic approval of server requests', () => {
  for (const method of ['item/commandExecution/requestApproval', 'item/fileChange/requestApproval']) {
    assert.equal(rejectRequest({ id: 7, method }).result.decision, 'decline');
  }
  assert.equal(rejectRequest({ id: 8, method: 'item/tool/call' }).error.code, -32601);
});
test('worker keeps one port, no retry, exact editor and protected BUSY draft across popup instances', async () => {
  // Mock only the browser APIs, never connect to the installed native host.
  let onMessage, data, disconnect, connects = 0;
  const posted = [], stored = new Map();
  const port = {
    onMessage:{ addListener(fn) { data = fn; } },
    onDisconnect:{ addListener(fn) { disconnect = fn; } },
    postMessage(m) { posted.push(m); }, disconnect() { disconnect(); }
  };
  const runtime = {
    id:'fixture', getURL: page => 'chrome-extension://fixture/' + page,
    connectNative() { connects++; return port; },
    onMessage:{ addListener(fn) { onMessage = fn; } }
  };
  const session = {
    get:async k => ({[k]:stored.get(k)}), set:async obj => Object.entries(obj).forEach(([k,v])=>stored.set(k,v)),
    remove:async k => stored.delete(k)
  };
  const src = require('node:fs').readFileSync(path.join(require('./extension-dir'), 'worker.js'), 'utf8');
  require('node:vm').runInNewContext(src, { chrome:{runtime,storage:{session}},crypto:{randomUUID} });
  const sender = {id:runtime.id,url:runtime.getURL('popup.html')};
  const post = msg => new Promise(resolve => onMessage(msg,sender,resolve));
  const q = { op:'send', chat:'chat', target:'target', revision:'rev', mode:'task', text:'task', draftId:'first' };
  const draft = 'draft:chat/target';
  assert.equal(onMessage(q,{...sender,url:'https://chatgpt.com/'},assert.fail),false);
  const task = post(q);
  assert.ok(!('draftId' in posted[0]));
  data({event:'started',turnId:'one'});
  const edit = {...q,active:true,base:'one',mode:'correction',text:'edit',draftId:'later'};
  assert.ok((await post({...edit,op:'activeTurn'})).available);
  for (const bad of [{...q}, {...edit,base:'other'}, {...edit,chat:'other'}, {...edit,revision:'old'}, {...edit,target:'other'}]) {
    assert.equal((await post(bad)).error,'BUSY');
  }
  assert.equal(posted.length,1);
  const result = post(edit);
  assert.equal((await post(edit)).error,'BUSY');
  assert.equal(posted.length,2);
  data({event:'edit',ok:true,turnId:'one',steered:true});
  assert.ok((await result).steered);
  stored.set(draft,{id:'second',text:'Исправление'});
  assert.equal((await post({...q,draftId:'second'})).error,'BUSY');
  data({ok:true,answer:'done',turnId:'one'});
  assert.equal((await task).answer,'done');
  assert.equal(stored.get(draft).error,'BUSY');
  assert.equal(stored.get(draft).text,'Исправление');
  assert.equal(stored.get('chat/target'),'done');
  assert.equal((await post(edit)).error,'BUSY');
  assert.equal(connects,1);
  assert.equal(posted.length,2);
  stored.set(draft,{id:'queued'});
  const oldSignal=stored.get('centerDirty');
  const queued = post({...q,queueProof:'proof',draftId:'queued'});
  const id = randomUUID();
  data({ok:true,status:'queued',queueId:id,exitCode:0});
  assert.equal((await queued).queueId,id);
  assert.notEqual(stored.get('centerDirty'),oldSignal);
  assert.match(stored.get('centerDirty'),/^[0-9a-f-]{36}$/);
  assert.ok(!stored.has(draft));
  assert.equal(posted[2].queueProof,'proof');
  assert.equal(connects,2);
});
