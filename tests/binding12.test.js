'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const {openStore,destination}=require('../agent/bridge');
const {catalogRequest}=require('../agent/catalog');

function setup(t){
  const source=randomUUID(),thread=randomUUID(),different=randomUUID();
  const folder=fs.mkdtempSync(path.join(__dirname,'.tmp','binding12-'));
  const filename=path.join(folder,'routes.sqlite');
  let db=openStore(filename);
  t.after(()=>db.close());
  const row={id:thread,sessionId:thread,cwd:folder,source:'vscode',name:'Verified'};
  const decoy={...row,id:different,sessionId:different,name:'Other'};
  const state={visible:true,repair:false,details:row,reads:0,filters:0};
  const rpc=async(method,p)=>{
    if(method==='thread/list'){
      assert.equal(p.currentAccountOnly,true);
      assert.equal(p.archived,false);
      if(p.includedThreadIds){
        state.filters++;
        assert.deepEqual(p.includedThreadIds,[thread]);
        return {data:state.visible&&!state.repair?[row]:[]};
      }
      if(p.useStateDbOnly===false && state.repair && state.visible)
        return p.cursor ? {data:[row]} : {data:[decoy],nextCursor:'more'};
      return {data:[decoy]};
    }
    assert.equal(method,'thread/read');
    assert.equal(p.includeTurns,false);
    state.reads++;
    return {thread:p.threadId===thread ? state.details : decoy};
  };
  const call=(op='preview',args={})=>catalogRequest(db,[],{op,manual:'chat',chat:source,title:'',...args},rpc,[]);
  const inspect=()=>call('resolve',{threadRef:'codex://threads/'+thread.toUpperCase()});
  const bind=({resolved,revision},op='bind')=>call(op,{threadRef:thread,revision,
    choiceProof:resolved.choiceProof,target:resolved.key});
  const restart=()=>{db.close();db=openStore(filename);};
  return {state,source,thread,row,decoy,call,inspect,bind,restart,choice:()=>destination(db,source)};
}
for(const repair of [false,true]){
  test('manual-only thread survives restart and revalidation, indexed lookup '+!repair,async t=>{
    const f=setup(t);
    f.state.repair=repair;
    const empty=await f.call();
    assert.deepEqual(empty.options.map(p=>p.threadId),[f.decoy.id]);
    const v=await f.inspect();
    assert.equal(f.choice(),undefined);
    assert.equal(v.resolved.threadId,f.thread);
    assert.equal(v.resolved.cwd,f.row.cwd);
    const bound=await f.bind(v);
    assert.equal(bound.state,'bound');
    f.restart();
    const reopened=await f.call();
    assert.equal(reopened.current.threadId,f.thread);
    assert.equal(reopened.current.cwd,f.row.cwd);
    assert.equal(reopened.revision,bound.revision);
    assert.ok(reopened.queueProof);
    assert.equal(reopened.options.filter(p=>p.threadId===f.thread).length,1);
    assert.equal(f.state.filters,3);
    f.state.visible=false;
    const lost=await f.call();
    assert.equal(lost.state,'missing');
    assert.equal(lost.queueProof,undefined);
    assert.equal(f.choice().threadId,f.thread);
    await assert.rejects(f.inspect(),/THREAD_UNAVAILABLE/);
    f.state.visible=true;
    assert.equal((await f.call()).state,'bound');
  });
}
test('no proof, foreign target, stale folder and mismatched read cannot replace a working choice',async t=>{
  const f=setup(t);
  const prior=await f.call();
  const active=await f.call('bind',{target:prior.options[0].key,revision:prior.revision});
  const before=f.choice();
  const view=await f.inspect();
  assert.equal(view.revision,active.revision);
  await assert.rejects(f.call('rebind',{threadRef:f.thread,target:view.resolved.key,revision:view.revision}),/STALE_TARGET/);
  await assert.rejects(f.call('rebind',{threadRef:f.thread,target:active.current.key,
    revision:view.revision,choiceProof:view.resolved.choiceProof}),/STALE_TARGET/);
  f.state.details=f.decoy;
  await assert.rejects(f.bind(view,'rebind'),/WRONG_THREAD_OR_CWD/);
  f.state.details={...f.row,cwd:__dirname};
  await assert.rejects(f.bind(view,'rebind'),/WRONG_THREAD_OR_CWD/);
  f.state.visible=false;
  await assert.rejects(f.bind(view,'rebind'),/THREAD_UNAVAILABLE/);
  f.restart();
  assert.deepEqual(f.choice(),before);
  assert.equal((await f.call()).current.threadId,f.decoy.id);
});

test('unlink survives reopen and invalidates even a prior unbound proof',async t=>{
  const f=setup(t);
  const old=await f.inspect(),bound=await f.bind(old);
  await f.call('unbind',{target:bound.current.key,revision:bound.revision});
  f.restart();
  assert.equal(f.choice(),undefined);
  await assert.rejects(f.bind(old),/STALE_TARGET/);
  assert.equal(f.choice(),undefined);
  assert.equal((await f.bind(await f.inspect())).current.threadId,f.thread);
});
