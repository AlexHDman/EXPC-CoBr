'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {openStore,destination}=require('../agent/bridge');
const {projectList,catalogRequest}=require('../agent/catalog');
const {request}=require('../agent/center');
const cwd=__dirname, other=path.resolve(cwd,'../tools');

function setup(t) {
  const db=openStore(':memory:');
  t.after(()=>db.close());
  function make(cwd,name){
    const id=randomUUID();
    return {id,sessionId:id,source:'vscode',cwd,name};
  }
  const a=make(cwd,'One'), b=make(other,'Two');
  const projects=[{id:randomUUID(),name:'Desktop label',roots:[cwd]}];
  const state={rows:[a,b],chat:randomUUID(),title:'Original',projects};
  const rpc=async(method,args)=>{
    if(method==='thread/list'){
      assert.equal(args.archived,false);
      assert.equal(args.currentAccountOnly,true);
      return {data:state.rows};
    }
    assert.equal(method,'thread/read');
    assert.equal(args.includeTurns,false);
    if(state.busy)throw Error('BUSY');
    return {thread:state.read || state.rows.find(v=>v.id===args.threadId)};
  };
  const call=(op='preview',args={})=>catalogRequest(db,[],{
    op,chat:state.chat,manual:'chat',title:state.title,...args
  },rpc,projects);
  const resolve=threadRef=>call('resolve',{threadRef});
  const confirm=v=>call(v.current?'rebind':'bind',{
    revision:v.revision,target:v.resolved.key,choiceProof:v.resolved.choiceProof,threadRef:v.resolved.threadId
  });
  const route=()=>request(db,{op:'boxRoute',chat:state.chat});
  return {db,state,a,b,call,resolve,confirm,route};
}

test('UUID and deep link validate without writing, confirmed choice supersedes legacy only for this chat',async t=>{
  const {db,state,a,b,call,resolve,confirm,route}=setup(t);
  const first=await resolve(a.id.toUpperCase());
  db.prepare("INSERT INTO bindings VALUES(?,?,?)").run(state.chat,first.resolved.key,'legacy');
  db.prepare("INSERT INTO binding_details VALUES(?,?,?,?)").run(state.chat,cwd,a.id,randomUUID());
  const view=await resolve('codex://threads/'+b.id);
  assert.equal(view.projects.length,1);
  assert.equal(view.resolved.manualOnly,true);
  assert.equal(view.resolved.displayName,'Без проекта');
  assert.equal(view.current.threadId,a.id);
  assert.equal((await route()).thread,a.id);
  assert.equal(db.prepare('SELECT count(*) n FROM chat_choices').get().n,0);
  const after=await confirm(view);
  assert.ok(after.queueProof);
  assert.equal((await route()).thread,b.id);
  assert.equal(db.prepare('SELECT threadId FROM binding_details').get().threadId,a.id);
  await assert.rejects(confirm(view),/STALE_TARGET/);
  state.title='Renamed source';
  b.name='Renamed session';
  state.projects.splice(0);
  const renamed=await call();
  assert.equal(renamed.state,'bound');
  assert.equal(renamed.current.session,b.name);
  assert.equal(renamed.revision,after.revision);
  assert.equal(renamed.projects.length,0);
  db.exec('DELETE FROM chat_choices');
  assert.equal((await call()).ambiguous,true);
  assert.deepEqual(await route(),{});
  assert.equal((await call()).queueProof,undefined);
  assert.equal((await confirm(await resolve(b.id))).current.threadId,b.id);
});

test('disappearing session and cwd relocation cannot redirect even when the old path still exists',async t=>{
  const {state,a,b,resolve,confirm,call}=setup(t);
  const old=await confirm(await resolve(a.id));
  state.rows=[b];
  const absent=await call();
  assert.equal(absent.state,'missing');
  assert.equal(absent.queueProof,undefined);
  await assert.rejects(resolve(a.id),/THREAD_UNAVAILABLE/);
  state.rows.push(a);
  a.cwd=other;
  const view=await resolve(a.id);
  assert.equal(view.state,'missing');
  assert.equal(view.current.cwd,cwd);
  assert.equal(view.resolved.cwd,other);
  assert.equal(view.current.threadId,view.resolved.threadId);
  assert.equal(view.queueProof,undefined);
  const restored=await confirm(view);
  assert.ok(restored.queueProof && restored.queueProof!==old.queueProof);
  assert.equal(restored.current.cwd,other);
  assert.equal(restored.current.threadId,a.id);
});

test('verification refuses malformed references, hidden origins, conflicting pages and unexpected detail',async t=>{
  const {a,b,state,resolve}=setup(t);
  for(const text of ['',a.id+'?q=1','https://threads/'+a.id,'codex://other/'+a.id,a.id+'/','{'+a.id+'}'])
    await assert.rejects(resolve(text),/INVALID_UUID/);
  for(const f of [{ephemeral:true},{archived:true},{temporary:true},{isService:true},{isTest:true},
    {source:'exec'},{threadSource:'automation'},{parentThreadId:b.id},{attachedToThreadId:b.id},
    {sessionId:b.id},{canAcceptDirectInput:false},{cwd:path.join(other,randomUUID())}]){
    state.rows=[{...a,...f}];
    await assert.rejects(resolve(a.id),f.cwd?/THREAD_DIRECTORY/:/THREAD_UNAVAILABLE/);
  }
  state.rows=[a,{...a,cwd:other}];
  await assert.rejects(resolve(a.id),/CATALOG/);
  state.rows=[a];
  state.read=b;
  await assert.rejects(resolve(a.id),/WRONG_THREAD_OR_CWD/);
  state.read={...a,name:'Changed between calls'};
  await assert.rejects(resolve(a.id),/STALE_TARGET/);
});

test('shared roots require authoritative membership, displayed name and path are confirmed again',async t=>{
  const {a,state,resolve,confirm,call}=setup(t);
  state.projects.push({id:randomUUID(),name:'Other',roots:[cwd]});
  await assert.rejects(resolve(a.id),/AMBIGUOUS_DIRECTORY/);
  a.projectId=state.projects[0].id;
  const v=await resolve(a.id);
  state.projects[0].name='Changed';
  await assert.rejects(confirm(v),/STALE_TARGET/);
  const next=await resolve(a.id);
  a.cwd=other;
  await assert.rejects(confirm(next),/STALE_TARGET/);
  assert.equal((await call()).state,'unbound');
  const bound=await confirm(await resolve(a.id));
  state.projects[0].name='New name';
  const renamed=await call();
  assert.equal(renamed.current.displayName,'New name');
  assert.equal(renamed.revision,bound.revision);
  assert.ok(renamed.queueProof);
});

test('BUSY and mid-transaction failure preserve the prior selection and all other chats',async t=>{
  const {db,state,a,b,resolve,confirm,call}=setup(t);
  await confirm(await resolve(a.id));
  const first=state.chat;
  state.chat=randomUUID();
  await confirm(await resolve(a.id));
  const candidate=await resolve(b.id);
  state.busy=true;
  await assert.rejects(confirm(candidate),/BUSY/);
  assert.equal((await call()).state,'busy');
  state.busy=false;
  db.exec("CREATE TRIGGER fail BEFORE UPDATE ON choice_guard BEGIN SELECT RAISE(ABORT,'ROLLBACK_TEST'); END;");
  await assert.rejects(confirm(candidate),/ROLLBACK_TEST/);
  assert.equal(destination(db,state.chat).threadId,a.id);
  db.exec('DROP TRIGGER fail');
  await confirm(candidate);
  assert.equal(destination(db,state.chat).threadId,b.id);
  assert.equal(destination(db,first).threadId,a.id);
  assert.equal(db.prepare('SELECT count(*) n FROM deliveries').get().n,0);
});

test('only Desktop projects, one verified relocation, conflicting directory ownership blocks review',async t=>{
  const {db,state,a,resolve,call}=setup(t);
  const listed=await projectList(async()=>({data:[{id:'p',name:'Named',roots:[{path:cwd}]},
    ...['',cwd,'Test','Demo'].map(name=>({id:randomUUID(),name,roots:[]})),
    {id:'z',name:'Internal',roots:[],isService:true}]}));
  assert.deepEqual(listed.map(p=>p.name),['Named']);
  db.prepare('INSERT INTO project_routes VALUES(?,?,?)').run(a.id,cwd,other);
  a.cwd=other;
  const v=await resolve(a.id);
  assert.equal(v.resolved.group,'project/'+state.projects[0].id);
  assert.equal(v.resolved.cwd,other);
  state.projects.push({id:'different',name:'New owner',roots:[other]});
  assert.equal((await call()).options.find(o=>o.threadId===a.id).manualOnly,true);
  await assert.rejects(resolve(a.id),/AMBIGUOUS_DIRECTORY/);
});
