'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {openStore,handle,profilesFrom,queueProof}=require('../agent/bridge');
const {sync,request}=require('../agent/center');

function setup(t) {
  const tmp=path.join(__dirname,'.tmp');
  fs.mkdirSync(tmp,{recursive:true});
  const dir=fs.mkdtempSync(path.join(tmp,'center-'));
  const file=path.join(dir,'test.sqlite');
  let db=openStore(file);
  t.after(()=>db.close());
  const profiles=profilesFrom(['Example One','ExampleTwo'].map(name=>{
    const cwd=path.join(dir,name);
    fs.mkdirSync(cwd);
    return {name,cwd,threadId:randomUUID(),aliases:[name==='ExampleTwo'?'Second Example':'One Example']};
  }));
  const histories=new Map(),threads=new Map();
  for (const p of profiles) {
    threads.set(p.threadId,{id:p.threadId,cwd:p.cwd,sessionId:p.threadId,status:{type:'notLoaded'}});
    histories.set(p.threadId,[]);
  }
  async function add(index,text,chat=randomUUID()) {
    const p=profiles[index],q={chat,title:p.name};
    const call=m=>handle(db,profiles,{...q,...m});
    let view=await call({op:'preview'});
    if (!view.current) view=await call({op:'bind',target:p.key,revision:view.revision});
    const msg={op:'send',...q,text,mode:'task',queueProof:queueProof(db,chat,p.key,view.revision),target:p.key,revision:view.revision};
    const qid=randomUUID();
    await handle(db,profiles,msg,async (dest,body,reserve)=>{
      assert.equal(dest.threadId,p.threadId);
      assert.equal(text,body);
      reserve();
      return {queueId:qid,status:'queued',exitCode:0};
    });
    const turn={id:randomUUID(),status:'completed',itemsView:'full',completedAt:Math.ceil(Date.now()/1000),items:[
      {id:randomUUID(),type:'userMessage',startedAtMs:Date.now(),content:[{type:'text',text}]},
      {id:'omit',type:'reasoning',text:'PRIVATE'},
      {id:'log',type:'commandExecution',text:'PRIVATE'},
      {id:'draft',type:'agentMessage',phase:'commentary',text:'PRIVATE'},
      {id:randomUUID(),type:'agentMessage',phase:'final_answer',text:'# '+p.name+'\n\n| A |\n| --- |\n| Ω |\n\n\x60\x60\x60js\n  run();\n\x60\x60\x60',completedAtMs:Date.now()+50}
    ]};
    histories.get(p.threadId).unshift(turn);
    return {chat,p,turn,qid,msg};
  }
  const calls=[];
  const server=async(_,op)=>op({rpc:async(method,params)=>{
    calls.push(method);
    if (method==='thread/read') return {thread:threads.get(params.threadId)};
    assert.equal(method,'thread/turns/list');
    assert.equal(params.itemsView,'full');
    const data=histories.get(params.threadId);
    const index=Number(params.cursor||0);
    return {data:data.slice(index,index+1),nextCursor:index+1<data.length?String(index+1):null};
  }});
  return {add,profiles,calls,threads,histories,run:()=>sync(db,server),box:m=>request(db,m),
    list:(box='in',cwd='')=>request(db,{op:'boxList',box,cwd}),db:()=>db,
    restart:()=>{db.close();db=openStore(file);}};
}

test('One + ExampleTwo, receipt identities, late correction, pagination, filters, restart and read markers',async t=>{
  const f=setup(t);
  const a=await f.add(0,'PROJECT: One Example\nfirst');
  await f.add(1,'PROJECT: Second Example\nsecond');
  a.turn.items.unshift({id:'manual',type:'userMessage',startedAtMs:Date.now()-30000,content:[{type:'text',text:'unrelated'}]});
  f.histories.get(a.p.threadId).unshift({...a.turn,id:randomUUID(),items:[]});
  assert.ok((await f.list('out')).rows.every(r=>r.state==='queued'));
  f.restart();
  assert.deepEqual(await f.run(),{checked:2,errors:0});
  assert.ok(f.calls.every(x=>['thread/read','thread/turns/list'].includes(x)));
  const box=await f.list('in',a.p.cwd);
  assert.equal(box.rows.length,1);
  const r=box.rows[0];
  assert.deepEqual([r.thread,r.chat,r.turnId,r.queueId,r.inputId,r.itemId],
    [a.p.threadId,a.chat,a.turn.id,a.qid,a.turn.items[1].id,a.turn.items.at(-1).id]);
  assert.deepEqual(box.counts,{in:2,out:2});
  assert.equal((await f.box({op:'boxItem',id:r.id,box:'in'})).text,a.turn.items.at(-1).text);
  assert.ok(!JSON.stringify(f.db().prepare('SELECT * FROM center_answers').all()).includes('PRIVATE'));
  await f.box({op:'boxRead',id:r.id,box:'in'});
  await f.box({op:'boxRead',id:r.id,box:'out'});
  f.restart();
  assert.deepEqual(await f.run(),{checked:0,errors:0});
  assert.deepEqual((await f.list()).counts,{in:1,out:1});
  assert.equal((await f.list()).rows.length,2);
  assert.equal((await f.box({op:'boxReturn',id:r.id})).chat,a.chat);
  f.db().prepare('UPDATE binding_details SET stamp=? WHERE chat=?').run(randomUUID(),a.chat);
  await assert.rejects(f.box({op:'boxReturn',id:r.id}),/STALE_TARGET/);
});
test('no guessed replies from duplicate text, missing final, wrong phase, earlier time or wrong directory',async t=>{
  const f=setup(t);
  const {p,turn}=await f.add(0,'A');
  const log=f.histories.get(p.threadId);
  log.push({...turn,id:randomUUID()});
  await f.run();
  assert.equal((await f.list('out')).rows[0].state,'unknown');
  log.pop();
  const item=turn.items.at(-1);
  item.phase=null;
  await f.run();
  assert.equal((await f.list()).rows.length,0);
  item.phase='final_answer';
  turn.items[0].startedAtMs-=20000;
  await f.run();
  assert.equal((await f.list()).rows.length,0);
  turn.items[0].startedAtMs+=20000;
  f.threads.get(p.threadId).cwd=f.profiles[1].cwd;
  assert.equal((await f.run()).errors,1);
  assert.equal((await f.list()).rows.length,0);
  f.db().exec('DELETE FROM bindings');
  f.calls.length=0;
  await f.run();
  assert.equal(f.calls.length,0);
});
test('one final per turn even with two messages in same turn, concurrent polling',async t=>{
  const f=setup(t);
  const a=await f.add(0,'A');
  const b=await f.add(0,'B',a.chat);
  f.histories.set(a.p.threadId,[a.turn]);
  a.turn.items.splice(1,0,b.turn.items[0]);
  await Promise.all([f.run(),f.run()]);
  assert.equal((await f.list()).rows.length,1);
  const out=await f.list('out');
  assert.equal(out.rows.length,2);
  assert.equal((await f.list()).rows[0].id,out.rows[0].id);
  assert.ok(out.rows.every(r=>r.answerId && r.state==='completed'));
});
test('history after the first page, Unicode report chunk boundaries and target page after navigation',async t=>{
  const f=setup(t);
  const {chat,turn,p}=await f.add(0,'first');
  const report='A'.repeat(63999)+'🧪Ω';
  turn.items.at(-1).text=report;
  await f.run();
  for (let i=0;i<40;i++) {
    // This test pages the saved mailbox. Return only each new turn from the fixture.
    f.histories.set(p.threadId,[]);
    const next=await f.add(0,'task '+i,chat);
    next.turn.items.at(-1).completedAtMs=turn.items.at(-1).completedAtMs+10000+i;
    await f.run();
  }
  assert.ok((await f.list()).more);
  const {rows}=await f.box({op:'boxList',box:'in',offset:40});
  assert.equal(rows.length,1);
  const {id}=rows[0];
  assert.equal((await f.box({op:'boxReturn',id})).offset,40);
  const chunk=offset=>f.box({op:'boxItem',id,box:'in',offset});
  assert.equal((await chunk(0)).text+(await chunk(64000)).text,report);
});
test('a later manual input in the same turn makes the reply ambiguous',async t=>{
  const f=setup(t);
  const {turn}=await f.add(0,'queued');
  turn.items.splice(-1,0,{type:'userMessage',id:'manual',startedAtMs:Date.now(),content:[{type:'text',text:'other'}]});
  await f.run();
  assert.equal((await f.list()).rows.length,0);
  assert.equal((await f.list('out')).rows[0].state,'unknown');
});
test('a shared thread never forwards one answer to two chats',async t=>{
  const f=setup(t);
  await f.add(0,'first');
  await f.add(0,'second');
  await f.run();
  assert.equal((await f.list()).rows.length,0);
  assert.ok((await f.list('out')).rows.every(r=>r.state==='unknown'));
});
test('only authoritative running, decision and failure states, invalid operations rejected',async t=>{
  const f=setup(t);
  const {turn,p}=await f.add(1,'task');
  const state=async()=>{await f.run();return (await f.list('out')).rows[0].state;};
  turn.status='inProgress';
  assert.equal(await state(),'unknown');
  const status=f.threads.get(p.threadId).status;
  status.type='active';
  assert.equal(await state(),'running');
  status.activeFlags=['waitingOnApproval'];
  assert.equal(await state(),'decision');
  assert.equal((await sync(f.db(),async()=>{throw Error('OFFLINE');})).errors,1);
  assert.equal((await f.list('out')).rows[0].state,'unknown');
  assert.equal(await state(),'decision');
  turn.status='failed';
  assert.equal(await state(),'failed');
  assert.equal((await f.list()).rows.length,0);
  for(const msg of [{op:'boxSync',threadId:p.threadId},{op:'boxRead',id:-1,box:'in'},
    {op:'boxItem',box:'invalid',id:1},{op:'boxReturn',id:1,chat:randomUUID()}]) await assert.rejects(f.box(msg),/INVALID/);
});
test('two source chats share an explicit destination, replies route by receipt after switching targets',async t=>{
  const f=setup(t);
  const db=f.db();
  const [a,b]=f.profiles;
  const chats=[randomUUID(),randomUUID()];
  const call=(i,op,args,send)=>handle(f.db(),f.profiles,{op,chat:chats[i],title:'',manual:true,...args},send);
  await call(0,'bind',{target:a.key,revision:(await call(0,'preview')).revision});
  for(const [i,chat] of chats.entries()){
    const {revision}=await call(i,'preview');
    const text='  exact\r\ntext '+i+'  ';
    await call(i,'send',{target:a.key,text,revision,queueProof:queueProof(db,chat,a.key,revision,Date.now(),true)},
      (dest,body,reserve)=>{
        assert.equal(body,text);
        assert.equal(dest.threadId,a.threadId);
        reserve();
        return {status:'queued',queueId:randomUUID(),exitCode:0};
      });
    f.histories.get(a.threadId).unshift({id:randomUUID(),status:'completed',itemsView:'full',completedAt:Math.ceil(Date.now()/1000),items:[
      {id:randomUUID(),type:'userMessage',startedAtMs:Date.now(),content:[{type:'text',text}]},
      {id:randomUUID(),type:'agentMessage',phase:'final_answer',text:'answer '+i,completedAtMs:Date.now()+5}
    ]});
  }
  await call(1,'rebind',{target:b.key,revision:(await call(1,'preview')).revision});
  f.restart();
  assert.equal((await call(0,'preview')).current.threadId,b.threadId);
  assert.deepEqual(await f.run(),{checked:1,errors:0});
  const items=(await f.list()).rows;
  assert.equal(items.length,2);
  for(const item of items){
    const result=await f.box({op:'boxReturn',id:item.id});
    assert.equal(result.chat,chats[Number(item.snippet.at(-1))]);
  }
});
