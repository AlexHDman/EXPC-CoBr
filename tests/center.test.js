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
  const profiles=profilesFrom(['EXPC Radar','WinDiag'].map(name=>{
    const cwd=path.join(dir,name);
    fs.mkdirSync(cwd);
    return {name,cwd,threadId:randomUUID(),aliases:[name==='WinDiag'?'MS Diag TOOL':'Radar EXPC']};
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

test('Radar + WinDiag, receipt identities, late correction, pagination, filters, restart and read markers',async t=>{
  const f=setup(t);
  const a=await f.add(0,'PROJECT: Radar EXPC\nfirst');
  await f.add(1,'PROJECT: MS Diag TOOL\nsecond');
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
test('shared thread routes separate answers exclusively by original delivery chat even in a single turn',async t=>{
  const f=setup(t);
  const a=await f.add(0,'first'), b=await f.add(0,'second'), c=await f.add(0,'third',a.chat);
  a.turn.items.push(...b.turn.items,...c.turn.items);
  f.histories.set(a.p.threadId,[a.turn]);
  a.turn.status='interrupted';
  a.turn.completedAt=null;
  await f.run();
  assert.ok((await f.list('out')).rows.every(r=>r.state==='unknown'));
  f.db().exec("UPDATE center_jobs SET state='failed'");
  f.restart();
  a.turn.status='completed';
  await f.run();
  await f.run();
  const rows=(await f.list()).rows;
  assert.equal(rows.length,3);
  for (const orig of [a,b,c]) {
    const r=rows.find(x=>x.queueId===orig.qid);
    assert.equal(r.itemId,orig===a?a.turn.items[4].id:orig.turn.items.at(-1).id);
    assert.equal((await f.box({op:'boxReturn',id:r.id})).chat,orig.chat);
  }
  f.db().exec("UPDATE center_answers SET chat=''");
  await assert.rejects(f.box({op:'boxReturn',id:rows[0].id}),/STALE_TARGET/);
});
test('a single final after mixed chat inputs and ambiguous multiple finals are quarantined',async t=>{
  const f=setup(t);
  const a=await f.add(0,'first'), b=await f.add(0,'second');
  a.turn.items.splice(1,0,b.turn.items[0]);
  f.histories.set(a.p.threadId,[a.turn]);
  const z=await f.add(1,'ambiguous');
  z.turn.items.push({...z.turn.items.at(-1),id:randomUUID()});
  await f.run();
  await f.run();
  assert.equal((await f.list()).rows.length,0);
  assert.ok((await f.list('out')).rows.every(r=>r.state==='unknown'));
});
test('migrate a 0.9 inbox atomically during a new reservation without losing read flags',async t=>{
  const f=setup(t);
  const a=await f.add(0,'one');
  await f.run();
  await f.box({op:'boxRead',id:1,box:'in'});
  const db=f.db();
  const before=db.prepare('SELECT * FROM center_answers').all();
  const sql=db.prepare("SELECT sql FROM sqlite_master WHERE name='center_answers'").get().sql;
  db.exec('ALTER TABLE center_answers RENAME TO previous;'+sql.replace('UNIQUE(thread,itemId)','UNIQUE(thread,itemId),UNIQUE(thread,turnId)')+
    ';INSERT INTO center_answers SELECT * FROM previous;DROP TABLE previous;');
  await f.add(0,'two',a.chat);
  assert.deepEqual(db.prepare('SELECT * FROM center_answers').all(),before);
  assert.equal(db.prepare('SELECT count(*) n FROM center_jobs').get().n,2);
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
test('new random chats are independent during active tasks, before and after changing a confirmed choice',async t=>{
  const f=setup(t);
  const [p,q]=f.profiles;
  const chats=[randomUUID(),randomUUID(),randomUUID()];
  const call=(i,op='preview',extra={},run)=>handle(f.db(),f.profiles,{op,chat:chats[i],title:'',manual:'chat',...extra},run);
  const bind=async(i,dest)=>{
    const view=await call(i);
    return call(i,view.current?'rebind':'bind',{target:dest.key,revision:view.revision});
  };
  for(const i of [0,1]){
    assert.equal((await call(i)).state,'unbound');
    const v=await bind(i,p), text=randomUUID(), chat=chats[i], queueId=randomUUID();
    const proof=queueProof(f.db(),chat,p.key,v.revision,Date.now(),'chat');
    await call(i,'send',{text,queueProof:proof,revision:v.revision,target:p.key},(dest,body,reserve)=>{
      reserve();return {queueId,status:'queued',exitCode:0};
    });
    f.histories.get(p.threadId).unshift({id:randomUUID(),status:'inProgress',items:[
      {id:randomUUID(),type:'userMessage',startedAtMs:Date.now(),content:[{type:'text',text}]},
      {id:randomUUID(),type:'agentMessage',phase:'final_answer',text:'reply-'+i,completedAtMs:Date.now()+5}
    ]});
  }
  f.threads.get(p.threadId).status.type='active';
  await f.run();
  const out=(await f.list('out')).rows;
  assert.equal(new Set(out.map(r=>r.packetId)).size,2);
  assert.ok(out.every(r=>r.state==='running'));
  assert.equal((await call(2)).state,'unbound');
  await bind(2,q);
  await bind(0,q);
  f.restart();
  for(const i of [0,1,2])assert.equal((await call(i)).current.key,[q,p,q][i].key);
  for(const turn of f.histories.get(p.threadId))turn.status='completed';
  await Promise.all([f.run(),f.run()]);
  const inbox=(await f.list()).rows;
  assert.equal(inbox.length,2);
  for(const r of inbox) {
    const route=await f.box({op:'boxReturn',id:r.id});
    assert.equal(route.chat,chats[Number(r.snippet.at(-1))]);
    assert.equal(route.thread,p.threadId);
    assert.equal(route.packetId,out.find(x=>x.chat===route.chat).packetId);
  }
  f.db().prepare('UPDATE deliveries SET chat=? WHERE id=?').run(chats[2],inbox[0].id);
  await assert.rejects(f.box({op:'boxReturn',id:inbox[0].id}),/STALE_TARGET/);
});
test('bounded history isolates an old unresolved packet instead of blocking recent results',async t=>{
  const f=setup(t);
  const a=await f.add(0,'old');
  f.db().exec('UPDATE center_jobs SET created=created-86400000');
  const data=f.histories.get(a.p.threadId);
  for(let i=0;i<23;i++)data.unshift({...a.turn,completedAt:Math.floor(Date.now()/1000)-20,id:randomUUID(),items:[]});
  const b=await f.add(0,'recent',a.chat);
  await f.run();
  const page=await f.list('out');
  assert.equal(page.rows.find(r=>r.queueId===b.qid).state,'completed');
  assert.equal(page.rows.find(r=>r.queueId===a.qid).state,'unknown');
});
test('legacy confirmed mapping, unlink, ambiguous historic choices and no fallback to global selection',async t=>{
  const f=setup(t);
  const a=await f.add(0,'old');
  const [p,q]=f.profiles;
  const call=(chat,op='preview',extra={})=>handle(f.db(),f.profiles,{op,chat,title:'',manual:'chat',...extra});
  const first=await call(a.chat);
  assert.equal(first.current.key,p.key);
  await call(a.chat,'unbind',{target:p.key,revision:first.revision});
  assert.equal((await call(a.chat)).state,'unbound');
  assert.equal(f.db().prepare('SELECT count(*) n FROM bindings').get().n,1);
  const chat=randomUUID();
  const global=(op,params={},send)=>handle(f.db(),f.profiles,{op,chat,title:'',manual:true,...params},send);
  for (const dest of [p,q]) {
    const v=await global('preview');
    const {revision}=await global(v.current?'rebind':'bind',{target:dest.key,revision:v.revision});
    assert.equal((await call(randomUUID())).state,'unbound');
    await global('send',{text:randomUUID(),target:dest.key,revision,
      queueProof:queueProof(f.db(),chat,dest.key,revision,Date.now(),true)},(_,body,reserve)=>{
      reserve();return {status:'queued',exitCode:0,queueId:randomUUID()};
    });
    if(dest===p)assert.equal((await call(chat)).current.key,p.key);
  }
  const v=await call(chat);
  assert.ok(v.ambiguous && !v.current);
  await call(chat,'bind',{target:q.key,revision:v.revision});
  assert.equal((await call(chat)).current.key,q.key);
});

test('imported digest recognizes legacy whitespace only for a single input, modern bodies stay exact',async t=>{
  const f=setup(t);
  const a=await f.add(0,'legacy');
  const b=await f.add(1,'new');
  f.db().prepare('UPDATE center_jobs SET body=NULL WHERE delivery=(SELECT delivery FROM queue_events WHERE queueId=?)').run(a.qid);
  for(const item of [a,b])item.turn.items[0].content[0].text+='\r\n';
  await f.run();
  assert.deepEqual((await f.list()).rows.map(r=>r.chat),[a.chat]);
  assert.equal((await f.box({op:'boxCounts',chat:a.chat,queueId:a.qid})).delivery,'completed');
  assert.equal((await f.box({op:'boxCounts',chat:b.chat,queueId:a.qid})).delivery,undefined);
  assert.equal((await f.box({op:'boxCounts',chat:b.chat,queueId:b.qid})).delivery,'queued');
  await assert.rejects(f.box({op:'boxCounts',queueId:b.qid}),/INVALID/);
});
test('ambiguous historical normalized digest and exact packet belonging to another chat stay isolated',async t=>{
  const f=setup(t);
  const a=await f.add(0,'old');
  const b=await f.add(0,'old\n');
  f.db().prepare('UPDATE center_jobs SET body=NULL WHERE delivery=(SELECT delivery FROM queue_events WHERE queueId=?)').run(a.qid);
  f.histories.set(a.p.threadId,[b.turn]);
  await f.run();
  assert.equal((await f.list()).rows.length,0);
  assert.ok((await f.list('out')).rows.every(r=>r.state==='unknown'));
});
test('only a confirmed terminal reply can disambiguate preceding async finals',async t=>{
  const f=setup(t);
  const {turn}=await f.add(0,'long run');
  const end=turn.items.at(-1);
  const asyncItem={...end,id:randomUUID(),text:'progress',completedAtMs:end.completedAtMs-20,delivery:'async'};
  turn.items.splice(-1,0,asyncItem,{type:'reasoning',text:'PRIVATE'});
  const none=async()=>{await f.run();assert.equal((await f.list()).rows.length,0);};
  await none(); // missing metadata
  end.delivery=null;
  turn.completedAt=Math.floor(end.completedAtMs/1000)-2;
  await none();
  turn.completedAt=Math.floor(end.completedAtMs/1000);
  turn.items.push({type:'commandExecution'});
  await none();
  turn.items.pop();
  asyncItem.delivery=null;
  await none();
  asyncItem.delivery='async';
  await f.run();await f.run();
  const rows=(await f.list()).rows;
  assert.deepEqual(rows.map(r=>r.itemId),[end.id]);
  assert.equal(rows[0].snippet,end.text);
});
test('async question, Desktop follow-up and terminal report repair an existing receipt, keeping original item',async t=>{
  const f=setup(t);
  const {turn,chat}=await f.add(0,'pending answer');
  const finish=turn.items.at(-1);
  const interim={...finish,id:randomUUID(),text:'question',delivery:'async',questions:[{}],completedAtMs:finish.completedAtMs-30};
  finish.delivery=null;
  turn.completedAt=Math.floor(finish.completedAtMs/1000);
  turn.items.splice(-1,0,interim,{id:randomUUID(),type:'userMessage',startedAtMs:finish.completedAtMs-15,content:[{type:'text',text:'choice'}]});
  const db=f.db();
  const job=(await f.list('out')).rows[0];
  db.prepare('INSERT INTO center_answers(thread,turnId,itemId,chat,target,body,created) SELECT thread,?,?,chat,target,?,? FROM deliveries WHERE id=?')
    .run(turn.id,interim.id,interim.text,interim.completedAtMs,job.id);
  db.prepare("UPDATE center_jobs SET answerId=1,state='completed',turnId=?,inputId=? WHERE delivery=?")
    .run(turn.id,turn.items[0].id,job.id);
  f.restart();
  await f.run();
  const r=await f.list();
  assert.deepEqual(r.rows.map(x=>x.itemId),[finish.id]);
  assert.equal(r.counts.in,1);
  assert.equal((await f.box({op:'boxReturn',id:job.id})).chat,chat);
  assert.equal(f.db().prepare('SELECT body FROM center_answers WHERE id=1').get().body,interim.text);
  await f.run();assert.equal((await f.list()).rows.length,1);
});
test('a question cannot masquerade as completion or bypass the cross-chat fence',async t=>{
  const f=setup(t);
  const a=await f.add(0,'one');
  const end=a.turn.items.at(-1);
  end.delivery='async';end.questions=[{}];
  await f.run();assert.equal((await f.list()).rows.length,0);
  const b=await f.add(0,'two');
  const last=b.turn.items.at(-1);
  last.delivery=null;last.completedAtMs=end.completedAtMs+100;
  a.turn.items.push(...b.turn.items);
  a.turn.completedAt=Math.floor(last.completedAtMs/1000);
  f.histories.set(a.p.threadId,[a.turn]);
  await f.run();
  assert.equal((await f.list()).rows.length,0);
});
test('a pinned delivery can resume an older page after a restart',async t=>{
  const f=setup(t);
  const a=await f.add(0,'paged');
  a.turn.status='inProgress';
  await f.run();
  a.turn.status='completed';
  f.db().exec('UPDATE center_jobs SET created=created-60000');
  a.turn.completedAt-=30;
  for(const item of a.turn.items){
    if(item.startedAtMs)item.startedAtMs-=30000;
    if(item.completedAtMs)item.completedAtMs-=30000;
  }
  const turns=f.histories.get(a.p.threadId);
  for(let n=0;n<32;n++)turns.unshift({...a.turn,id:randomUUID(),items:[]});
  await f.run();f.restart();
  const recent=await f.add(0,'newer',a.chat);
  await f.run();
  assert.deepEqual(new Set((await f.list()).rows.map(r=>r.itemId)),new Set([a.turn.items.at(-1).id,recent.turn.items.at(-1).id]));
});

test('explicit UUID recovery keeps the original receipt and return chat across directory drift',async t=>{
  const f=setup(t);
  const [p,q]=f.profiles, chat=randomUUID(), queueId=randomUUID(), text=randomUUID();
  const call=(profile,op,extra={},dispatch)=>handle(f.db(),[profile],{chat,op,title:'',manual:'chat',...extra},dispatch);
  const view=await call(p,'preview');
  const old=await call(p,'bind',{target:p.key,revision:view.revision});
  const proof=queueProof(f.db(),chat,p.key,old.revision,Date.now(),'chat');
  await call(p,'send',{text,target:p.key,revision:old.revision,queueProof:proof},(dest,body,reserve)=>{
    reserve();return {queueId,status:'queued',exitCode:0};
  });
  const receipt=()=>f.db().prepare('SELECT * FROM packet_routes JOIN queue_events USING(delivery)').get();
  const frozen=receipt();
  f.threads.get(p.threadId).cwd=q.cwd;
  f.histories.get(p.threadId).push({id:randomUUID(),status:'completed',items:[
    {id:randomUUID(),type:'userMessage',startedAtMs:Date.now(),content:[{type:'text',text}]},
    {id:randomUUID(),type:'agentMessage',phase:'final_answer',text:'Finished',completedAtMs:Date.now()+1}
  ]});
  assert.equal((await f.run()).errors,1);
  const moved=profilesFrom([{cwd:q.cwd,name:'Moved',threadId:p.threadId,aliases:[]}])[0];
  const missing=await call(moved,'preview');
  assert.equal(missing.state,'missing');
  await call(moved,'rebind',{target:moved.key,revision:missing.revision});
  f.restart();
  assert.equal((await f.run()).errors,0);
  await f.run();
  const {rows}=await f.list();
  assert.equal(rows.length,1);
  const back=await f.box({op:'boxReturn',id:rows[0].id});
  assert.equal(back.chat,chat);
  assert.equal(back.thread,p.threadId);
  assert.equal(back.packetId,frozen.packetId);
  assert.deepEqual(receipt(),frozen);
});
