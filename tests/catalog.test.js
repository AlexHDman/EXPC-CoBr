'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { directory, discover, catalogRequest, mapProject, projectList } = require('../agent/catalog');
const { resume } = require('../agent/codex');
const { openStore, handle, profilesFrom } = require('../agent/bridge');
const cwd = __dirname;
test('temporary roots are omitted without rejecting a neighbouring project', async () => {
  const tmp = require('node:os').tmpdir();
  const next = tmp + '-not-temporary';
  const projects = await projectList(async () => ({data: [
    {id:'tmp',name:'Scratch',roots:[{path:tmp}]},
    {id:'shared',name:'Workspace',roots:[{path:path.join(tmp,'work')},{path:cwd}]},
    {id:'other',name:'Separate',roots:[{path:next}]}
  ]}));
  assert.deepEqual(projects.map(p=>p.roots), [[cwd],[next]]);
});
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
  assert.deepEqual(res.projects, []);
  assert.ok(res.options.every(o=>o.manualOnly));
  assert.equal(res.unavailable.length,7);
  assert.ok(res.unavailable.every(entry=>!entry.key));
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
    assert.equal(r.projects.length, 0);
    assert.equal(r.options.length, 0);
  }
  assert.equal(db.prepare('SELECT count(*) n FROM manual_projects').get().n, 1);
  assert.deepEqual((await run('preview')).projects, []);
  await assert.rejects(run('addProject', { directory: path.resolve(cwd, '../demo/Alpha') }), /DEMO/);
  await assert.rejects(run('bind', { directory: cwd }), /INVALID/);
  await assert.rejects(run('bind', { target: 'unknown' }), /STALE_TARGET/);
});

test('same folder has multiple threads, rename, refresh, rebind and stale snapshots', async t => {
  const a = thread(), b = thread(), c = thread({ cwd: other });
  const data = [a,b,c];
  const { run, db, q, rpc } = setup(t, data);
  const initial = await run('preview');
  assert.equal(initial.projects.length, 0);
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
  assert.equal(fresh.projects.length, 0);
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
    if (method==='thread/queue/list'||method==='thread/turns/list')return {data:[]};
    if (method === 'project/list') return {data:[{id:'mapped',name:'Mapped',roots:[{path:other}]}]};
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
  assert.deepEqual(v.projects, []);
  assert.equal(v.current,undefined);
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
  assert.equal(calls.filter(m => m === 'thread/resume').length, 2);
  assert.ok(fresh.queueProof);
  assert.equal(db.prepare('SELECT count(*) n FROM receipts').get().n, 0);
  item.cwd = path.dirname(cwd);
  const drift = await run('preview', {}, rpc);
  assert.equal(drift.state, 'missing');
  assert.equal(drift.options.length, 0);
});

test('map rejects browser overrides, unrelated roots and redirects from an existing bound folder', async t => {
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
  const second=await run('preview',{manual:true,chat:randomUUID(),title:'WinDiag'});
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

test('project pages include empty projects and renamed, multi-root sessions without changing queue keys',async t=>{
  const a=thread(),b=thread({cwd:other}),c=thread({cwd:other,projectId:'second'});
  const {db,q,rpc,run}=setup(t,[a,b,c]);
  const base=await run('preview',{manual:'chat'});
  const bound=await run('bind',{manual:'chat',target:base.options[0].key,revision:base.revision});
  const project={id:'first',name:'Desktop title',roots:[{path:cwd},{path:other}]};
  const more={id:'second',name:'Empty folder',roots:[]};
  const load=()=>projectList((op,p)=>{
    assert.equal(op,'project/list');
    return p.cursor ? {data:[project,more]} : {data:[project],nextCursor:'2'};
  });
  const read=async()=>catalogRequest(db,[],{...q,op:'preview',manual:'chat'},rpc,await load());
  const v=await read();
  assert.equal(v.projects.length,2);
  assert.equal(v.current.displayName,project.name);
  assert.equal(v.options[0].group,v.options[1].group);
  assert.notEqual(v.options[2].group,v.options[0].group);
  assert.equal(v.options[2].cwd,other);
  assert.equal(v.current.key,bound.current.key);
  assert.equal(v.revision,bound.revision);
  project.name='Updated';
  const changed=await read();
  assert.equal(changed.current.displayName,'Updated');
  assert.equal(changed.revision,v.revision);
  assert.ok(changed.queueProof);
  await assert.rejects(projectList(()=>({data:[],nextCursor:'repeat'})),/CATALOG/);
  await assert.rejects(projectList(()=>({data:[project,{...project,name:'changed'}]})),/CATALOG/);
});

test('shared roots remain unassigned and unavailable targets cannot acquire proofs',async t=>{
  const a=thread({name:'One'}),b=thread({name:'Two',canAcceptDirectInput:false});
  const c=thread({cwd:path.join(cwd,'does-not-exist')});
  const {db,q,rpc}=setup(t,[a,b,c]);
  const projects=['One','Two'].map(id=>({id,name:id,roots:[cwd]}));
  const view=await catalogRequest(db,[],{...q,op:'preview'},rpc,projects);
  assert.equal(view.options.length,1);
  assert.equal(view.options[0].group,undefined);
  assert.deepEqual(view.unavailable.map(p=>p.reason),['NO_INPUT','DIRECTORY']);
  assert.ok(view.unavailable.every(p=>!p.key));
  const target=require('../agent/bridge').digest(path.basename(cwd),cwd,b.id);
  await assert.rejects(catalogRequest(db,[],{...q,op:'bind',revision:view.revision,target},rpc,projects),/STALE_TARGET/);
  assert.equal(db.prepare('SELECT count(*) n FROM bindings').get().n,0);
});

test('a newly listed thread appears once and a removed directory never redirects a previous choice',async t=>{
  const list=[], {db,q,rpc}=setup(t,list);
  const a=thread(),b=thread({cwd:other});
  const projects=[{id:'x',name:'Display',roots:[cwd,other]}];
  const ask=(op='preview',extra={})=>catalogRequest(db,[],{...q,manual:'chat',op,...extra},rpc,projects);
  const blank=await ask();
  assert.equal(blank.projects.length,1);
  assert.equal(blank.options.length,0);
  list.push(a,a,b);
  const v=await ask();
  assert.equal(v.options.length,2);
  const selected=await ask('bind',{target:v.options[0].key,revision:v.revision});
  a.cwd=path.join(cwd,'obsolete');
  const stale=await ask();
  assert.equal(stale.state,'missing');
  assert.equal(stale.current.threadId,a.id);
  assert.equal(stale.queueProof,undefined);
  assert.equal(stale.unavailable[0].reason,'DIRECTORY');
  a.cwd=cwd;
  const restored=await ask();
  assert.equal(restored.current.key,selected.current.key);
  assert.ok(restored.queueProof);
});

function migration(t){
  const fs=require('node:fs');
  const {digest}=require('../agent/bridge');
  const dir=fs.mkdtempSync(path.join(__dirname,'.tmp','relocation-'));
  const origin=path.join(dir,'Old folder');
  const newPath=path.join(dir,'nested','Новое имя');
  fs.mkdirSync(newPath,{recursive:true});
  const item=thread({cwd:origin,status:{type:'notLoaded'}});
  const id=item.id;
  const old=digest(path.basename(origin),origin,id),next=digest(path.basename(newPath),newPath,id);
  const db=openStore(':memory:');
  t.after(()=>db.close());
  const a=randomUUID(),b=randomUUID(),c=randomUUID();
  for(const chat of [a,b]){
    db.prepare('INSERT INTO bindings VALUES(?,?,?)').run(chat,old,'original');
    db.prepare('INSERT INTO binding_details VALUES(?,?,?,?)').run(chat,origin,id,randomUUID());
  }
  db.prepare('INSERT INTO chat_choices VALUES(?,?,?,?,?)').run(c,old,origin,id,randomUUID());
  db.prepare('INSERT INTO destinations VALUES(?,?,?,?,?)').run(old,origin,id,randomUUID(),randomUUID());
  const projects=[{id:'one',name:'Arbitrary',roots:[{path:newPath}]}];
  const turns=[];
  let moves=0;
  const rpc=(m,p)=>{
    if(m==='project/list')return {data:projects};
    if(m==='thread/list')return {data:[item]};
    assert.equal(p.threadId,id);
    if(m==='thread/read')return {thread:{...item}};
    if(m==='thread/queue/list')return {data:[]};
    if(m==='thread/turns/list')return {data:turns};
    assert.equal(m,'thread/resume');
    moves++;
    item.cwd=p.cwd;
    item.status={type:'idle'};
    return {cwd:p.cwd,thread:{...item},sandbox:{type:'readOnly',networkAccess:false},approvalPolicy:'on-request'};
  };
  const migrate=(options)=>mapProject(db,[],rpc,id,origin,newPath,options);
  const call=(chat)=>catalogRequest(db,[],{op:'preview',manual:'chat',chat,title:''},rpc);
  return {a,b,c,id,db,item,rpc,old,next,origin,newPath,projects,migrate,call,turns,moves:()=>moves};
}

test('move and rename across directories, all chat and global choices, two recoveries, duplicate barrier, return to source',async t=>{
  const {sync,request}=require('../agent/center');
  const {digest}=require('../agent/bridge');
  const f=migration(t);
  const {db,id,origin,newPath,old,next,rpc,a,b,c}=f;
  const submit=async(chat,cwd,key,text)=>{
    const profiles=[{key,cwd,threadId:id,name:path.basename(cwd)}];
    const q={chat,manual:'chat',title:'',op:'preview'};
    const view=await handle(db,profiles,q);
    const msg={...q,op:'send',text,mode:'task',target:key,revision:view.revision,
      queueProof:require('../agent/bridge').queueProof(db,chat,key,view.revision,Date.now(),'chat')};
    const queueId=randomUUID();
    await handle(db,profiles,msg,async(profile,body,reserve)=>{
      assert.equal(profile.threadId,id);assert.equal(profile.cwd,cwd);assert.equal(body,text);
      reserve();
      return {status:'queued',exitCode:0,queueId};
    });
    f.turns.unshift({id:randomUUID(),status:'completed',itemsView:'full',completedAt:Math.ceil(Date.now()/1000),items:[
      {type:'userMessage',id:randomUUID(),startedAtMs:Date.now(),content:[{type:'text',text}]},
      {type:'agentMessage',phase:'final_answer',id:randomUUID(),text:'Answer '+text,completedAtMs:Date.now()+1}
    ]});
  };
  const server=(_,fn)=>fn({rpc});
  const fs=require('node:fs');
  // Only this disposable fixture directory is moved.
  fs.mkdirSync(origin);
  await submit(a,origin,old,'before');
  await sync(db,server);
  await submit(c,origin,old,'delayed');
  fs.renameSync(origin,path.join(path.dirname(origin),'retired'));
  const receipts=()=>db.prepare('SELECT * FROM receipts ORDER BY hash').all();
  const before=receipts();
  const packet=db.prepare('SELECT packetId FROM packet_routes WHERE delivery=1').get();
  assert.ok((await f.call(a)).state==='missing');
  await f.migrate({checkOnly:true});
  assert.equal(f.moves(),0);
  assert.ok((await f.migrate()).changed);
  assert.ok((await f.migrate()).already);
  assert.equal(f.moves(),1);
  assert.deepEqual(receipts(),before);
  assert.equal((await request(db,{op:'boxReturn',id:1})).packetId,packet.packetId);
  assert.equal(db.prepare('SELECT target FROM destinations').get().target,next);
  for(const chat of [a,b,c]){
    const v=await f.call(chat);
    assert.ok(v.queueProof && v.current.key===next && v.current.cwd===newPath && v.current.threadId===id);
  }
  await assert.rejects(submit(a,newPath,next,'before'),/DUPLICATE/);
  await submit(b,newPath,next,'after');
  assert.equal((await sync(db,server)).errors,0);
  for(const [i,chat] of [a,c,b].entries()){
    const r=await request(db,{op:'boxReturn',id:i+1});
    assert.equal(r.chat,chat);assert.equal(r.thread,id);
  }
  assert.equal(db.prepare('SELECT count(*) n FROM center_answers').get().n,3);
  assert.equal(db.prepare('SELECT target FROM deliveries WHERE hash=?').get(digest(id,'after')).target,next);
});

test('rollback on final route write, recover even when server persisted the new cwd',async t=>{
  const f=migration(t);
  const snapshot=()=>['project_routes','binding_details','bindings','chat_choices','destinations'].map(table=>
    f.db.prepare('SELECT * FROM '+table).all());
  const before=snapshot();
  f.db.exec("CREATE TRIGGER abort_move BEFORE INSERT ON project_routes BEGIN SELECT RAISE(ABORT,'TEST_ABORT'); END");
  await assert.rejects(f.migrate(),/TEST_ABORT/);
  assert.deepEqual(snapshot(),before);
  assert.equal(f.item.cwd,f.newPath);
  f.db.exec('DROP TRIGGER abort_move');
  assert.ok((await f.migrate()).changed);
});

test('ambiguous owner, mismatched project, foreign key, changed binding and active thread cannot migrate',async t=>{
  const f=migration(t);
  f.projects.push({...f.projects[0],id:'two'});
  await assert.rejects(f.migrate(),/AMBIGUOUS_DIRECTORY/);
  f.projects.pop();
  f.item.projectId='alien';
  await assert.rejects(f.migrate(),/PROJECT_MISMATCH/);
  f.item.projectId=null;
  f.item.status.type='active';
  await assert.rejects(f.migrate(),/BUSY/);
  f.item.status.type='idle';
  f.db.prepare('UPDATE bindings SET target=? WHERE chat=?').run('wrong',f.a);
  await assert.rejects(f.migrate(),/CONFLICT/);
  f.db.prepare('UPDATE bindings SET target=? WHERE chat=?').run(f.old,f.a);
  assert.equal(f.moves(),0);
  await assert.rejects(f.migrate({activate:()=>{
    f.item.cwd=f.newPath;
    f.db.prepare('UPDATE binding_details SET stamp=? WHERE chat=?').run(randomUUID(),f.a);
  }}),/CONFLICT/);
  assert.equal(f.db.prepare('SELECT count(*) n FROM project_routes').get().n,0);
});

test('notLoaded cannot redirect a pending queue item or an in-progress Desktop turn',async t=>{
  const f=migration(t);
  for (const method of ['thread/queue/list','thread/turns/list']) {
    const rpc=(op,args)=>op===method?{data:[{status:'inProgress'}]}:f.rpc(op,args);
    await assert.rejects(mapProject(f.db,[],rpc,f.id,f.origin,f.newPath),/BUSY/);
  }
  assert.equal(f.moves(),0);
  assert.equal(f.db.prepare('SELECT count(*) n FROM project_routes').get().n,0);
});
