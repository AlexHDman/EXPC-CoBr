'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { commandUnits, queueArgs, resultOf } = require('../agent/queue.js');
const { openStore, handle, queueProof, digest } = require('../agent/bridge');
const { confirmSeen } = require('../tools/confirm-delivery');

test('Desktop CLI argument vector has an exact ID, no resume, no shell, no truncation', () => {
  const exe = 'C:\\Program Files\\WindowsApps\\sample\\codex.exe', id = randomUUID();
  const text = 'Задача 🌐\r\n\x60\x60\x60js\n  f("a")\n\x60\x60\x60\n%COMSPEC% ! & | ^ $() \\';
  assert.deepEqual(queueArgs(exe,id,text),['queue','--thread',id,'--message',text]);
  assert.deepEqual(queueArgs(exe,id,'--resume'),['queue','--thread',id,'--message=--resume']);
  assert.throws(() => queueArgs(exe,'project',text),/WRONG_THREAD/);
  for (const s of ['\ud800','\0','']) assert.throws(() => queueArgs(exe,id,s),/INVALID_TASK/);
  const n = 32767-commandUnits(exe,queueArgs(exe,id,text));
  const full = 'x'.repeat(n)+text;
  assert.equal(commandUnits(exe,queueArgs(exe,id,full)),32767);
  // Appending one letter removes the extra escaping of the trailing backslash.
  assert.equal(commandUnits(exe,queueArgs(exe,id,full+'x')),32767);
  for (const more of ['xx','"','🚀','\\']) assert.throws(() => queueArgs(exe,id,full+more),/QUEUE_LENGTH/);
});

test('CreateProcessW boundary with real node argv, quotes, slashes, newlines and surrogate pairs', () => {
  const script = 'process.stdout.write(process.argv[1])';
  const args = ['-e',script,'🌍\r\n! "A" \\\\"\\\t\\'];
  args[2] = 'Z'.repeat(32767 - commandUnits(process.execPath,args)) + args[2];
  assert.equal(commandUnits(process.execPath,args),32767);
  const opts = {encoding:'utf8',timeout:5000,windowsHide:true,shell:false};
  const ok = spawnSync(process.execPath,args,opts);
  assert.equal(ok.status,0);
  assert.ok(ok.stdout === args[2]);
  args[2] = 'x' + args[2];
  const no = spawnSync(process.execPath,args,opts);
  assert.equal(no.error?.code,'ENAMETOOLONG');
});

test('only a unique acknowledged ID and matching thread, zero exit and no signal qualify', () => {
  const id=randomUUID(), queueId=randomUUID();
  const stdout = 'Queued message ' + queueId + ' for thread ' + id + '.\r\n';
  const expected = {status:'queued',queueId,exitCode:0};
  assert.deepEqual(resultOf({status:0,stdout},id),expected);
  assert.deepEqual(resultOf({status:0,stderr:stdout},id),expected);
  assert.deepEqual(resultOf({status:0,stdout:stdout.replace(' for thread','\r\nfor thread')},id),expected);
  for (const proc of [{status:0},{status:0,stdout:stdout.repeat(2)},{status:1,stdout},
    {status:0,stdout:stdout.replace(id,randomUUID())},{status:0,stdout:stdout.replace(queueId,'n/a')},
    {status:0,signal:'SIGTERM',stdout},{status:null,error:Error('timeout')}]) {
    assert.throws(() => resultOf(proc,id), /QUEUE_UNKNOWN/);
  }
  assert.throws(() => resultOf({status:7,stderr:'sensitive'},id), e => e.message === 'QUEUE_EXIT' && e.exitCode === 7);
});

async function fixture(t) {
  const db = openStore(':memory:');
  t.after(()=>db.close());
  const threadId=randomUUID(), name='Alpha', cwd=__dirname;
  const profile={ name,cwd,threadId,key:digest(name,cwd,threadId),names:new Set(['alpha']) };
  const q={ chat:randomUUID(),title:name };
  const call=(msg,send=()=>assert.fail('unexpected transport'))=>handle(db,[profile],msg,send);
  const preview=()=>call({...q,op:'preview'});
  const target=profile.key;
  const { revision }=await call({...q,op:'bind',target,revision:(await preview()).revision});
  const msg={...q,op:'send',mode:'task',revision,target,text:'A\r\n    B',
    queueProof:queueProof(db,q.chat,target,revision),parts:['1'.repeat(64)]};
  return {db,msg,threadId,call,preview};
}

test('queue ID distinct from turn, correction checks latest queued message, only explicit confirmation is delivery',async t=>{
  const {db,msg,threadId,call,preview}=await fixture(t);
  const send = (p,text,reserve) => {
    assert.equal(p.threadId,threadId);
    reserve();
    return {status:'queued',queueId:randomUUID(),exitCode:0};
  };
  const a = await call(msg,send);
  assert.equal((await preview()).last.status,'queued');
  assert.equal(db.prepare('SELECT turn FROM receipts').get().turn,null);
  assert.throws(()=>confirmSeen(db,randomUUID(),a.queueId),/NO_MATCH/);
  assert.throws(()=>confirmSeen(db,threadId,randomUUID()),/NO_MATCH/);
  confirmSeen(db,threadId,a.queueId);
  assert.equal((await preview()).last.status,'delivered');
  assert.throws(()=>confirmSeen(db,threadId,a.queueId),/NO_MATCH/);
  await assert.rejects(call(msg),/DUPLICATE/);
  const edit={...msg,mode:'correction',base:a.queueId,active:false,text:'поправка'};
  await assert.rejects(call({...edit,active:true}),/INVALID/);
  const b = await call(edit,send);
  assert.equal((await preview()).prior.queueId,b.queueId);
  await assert.rejects(call({...edit,text:'stale'}),/STALE_CORRECTION/);
});

test('stale or tampered preview, changed binding and browser-selected arguments rejected before dispatch',async t=>{
  const {db,msg,call}=await fixture(t);
  const expired=queueProof(db,msg.chat,msg.target,msg.revision,Date.now()-305000);
  const tampered = msg.queueProof.slice(0,-1) + (msg.queueProof.endsWith('a') ? 'b' : 'a');
  for (const extra of [{revision:'bad'},{queueProof:expired},{queueProof:tampered},
    {threadId:randomUUID()},{exe:'foo'},{resume:true}]) {
    await assert.rejects(call({...msg,...extra}),/INVALID|STALE_TARGET/);
  }
  await assert.rejects(call(msg,(p,text,reserve)=>{
    db.prepare('UPDATE binding_details SET stamp=?').run(randomUUID());
    reserve();
  }),/STALE_TARGET/);
  assert.equal(db.prepare('SELECT count(*) n FROM receipts').get().n,0);
});

test('ambiguous and nonzero exits preserve receipts and statuses across retry attempts',async t=>{
  const {msg,call,preview}=await fixture(t);
  for (const [proc,error,status] of [[{status:0},/QUEUE_UNKNOWN/,'unknown'],[{status:9},/QUEUE_EXIT/,'failed']]) {
    const attempt = {...msg,text:status};
    await assert.rejects(call(attempt,(p,text,reserve)=>{reserve();return resultOf(proc,p.threadId);}),error);
    const r=await preview();
    assert.equal(r.last.status,status);
    assert.equal(r.last.exitCode,proc.status);
    assert.equal(r.prior,null);
    await assert.rejects(call(attempt),/DUPLICATE/);
  }
});
test('failures are classified without transmitting raw CLI stderr',()=>{
  for(const [stderr,reason] of [['HTTP 401','AUTH'],['ECONNREFUSED','NETWORK'],['HTTP 429','API']]){
    assert.throws(()=>resultOf({status:1,stderr:stderr+' private'},randomUUID()),
      e=>e.message==='QUEUE_EXIT' && e.reason===reason && !JSON.stringify(e).includes('private'));
  }
});
