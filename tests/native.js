'use strict';
// Real Host.exe with disposable SQLite and offline thread metadata only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const manifest = require(path.join(require('./extension-dir'),'manifest.json'));
assert.equal(manifest.manifest_version,3);
const id = crypto.createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex')
  .slice(0, 32).replace(/./g, c => String.fromCharCode(97 + parseInt(c, 16)));
const origin = 'chrome-extension://' + id + '/';
const root = path.resolve(__dirname, '..');


function native(dir, msg, caller = origin, admitted = false) {
  const b = Buffer.from(JSON.stringify(msg)), n = Buffer.alloc(4);
  n.writeUInt32LE(b.length);
  const result = spawnSync(path.join(dir, 'agent/Host.exe'), [caller, '--parent-window=0'], {
    input: Buffer.concat([n, b]), windowsHide: true, timeout: 12000
  });
  if (caller !== origin && !admitted) {
    assert.equal(result.status, 2);
    assert.equal(result.stdout.length, 0);
    return;
  }
  assert.equal(result.status, 0);
  assert.equal(result.stdout.readUInt32LE(0), result.stdout.length - 4);
  return JSON.parse(result.stdout.subarray(4));
}

const tmp = path.join(root, 'tests/.tmp');
fs.mkdirSync(tmp, { recursive: true });
const dir = fs.mkdtempSync(path.join(tmp, 'Мост ! '));
fs.mkdirSync(path.join(dir, 'agent'));
fs.mkdirSync(path.join(dir, '.local'));
for (const file of ['Host.exe', 'bridge.js', 'catalog.js', 'codex.js', 'host.js', 'queue.js','center.js']) {
  fs.copyFileSync(path.join(root, 'agent', file), path.join(dir, 'agent', file));
}
const storeOrigin='chrome-extension://'+'p'.repeat(32)+'/';
native(dir,{op:'boxCounts'},storeOrigin);
fs.writeFileSync(path.join(dir,'.local/expc.codexbridge.json'), JSON.stringify({
  name:'expc.codexbridge',path:path.join(dir,'agent','Host.exe'),type:'stdio',allowed_origins:[origin,storeOrigin]
}));
// The workstation's registered launcher accepts only the fixed unpacked ID.
native(dir,{op:'boxCounts'},storeOrigin);
native(dir,{op:'boxCounts'},storeOrigin+'x');
native(dir,{op:'boxCounts'},storeOrigin.replace('pppp','bbbb'));
const profiles = ['Alpha', 'Beta'].map(name => {
  const cwd = path.join(dir, name);
  fs.mkdirSync(cwd);
  return { name, aliases: [], cwd, threadId: crypto.randomUUID() };
});
// The disposable host must never resolve a real CLI. A local node process
// receives the real Windows argv, checks every argument and replies as a CLI.
const queueFile = path.join(dir,'agent/queue.js');
const localQueue = fs.readFileSync(queueFile,'utf8').replace(/function desktopCli\(\) \{[\s\S]*?\n\}/,
  'function desktopCli() { return process.execPath; }');
assert.ok(localQueue.includes('return process.execPath;') && !localQueue.includes('spawnSync(ps,'));
fs.writeFileSync(queueFile, localQueue);
fs.writeFileSync(path.join(dir, '.local/profiles.json'), JSON.stringify(profiles));
// Only the disposable copy gets an offline server. No model or browser.
fs.appendFileSync(path.join(dir, 'agent/codex.js'), [
  "module.exports.deliver = () => { throw Error('NO_SEND'); };",
  'module.exports.withServer = async (_, run) => {',
  "  const data = require('../.local/profiles.json').map(p => ({ id: p.threadId,",
  "    sessionId: p.threadId, source: 'cli', cwd: p.cwd, name: p.name, updatedAt: 120 }));",
  "  return run({ rpc: (op, params) => op === 'project/list' ? { data:[] } : op === 'thread/list' ? { data } :",
  "    { thread: data.find(t => t.id === params.threadId) } });",
  '};'
].join('\n'));
native(dir, {}, 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/');
assert.equal(native(dir, { op: 'exec' }).error, 'INVALID');
const diagnostics = path.join(dir, '.local/dom-counts.json');
const probe = fs.readFileSync(path.join(require('./extension-dir'),'diagnostics.js'), 'utf8');
const counts = Object.fromEntries([...probe.matchAll(/^    (\w+): '/gm)].map(m => [m[1], [1, 1, 0]]));
assert.equal(Object.keys(counts).length, 52);
const legacy = Object.fromEntries(Object.entries(counts).slice(0, 36));
assert.deepEqual(native(dir, { op: 'domCounts', counts: legacy }), { ok: true });
assert.deepEqual(JSON.parse(fs.readFileSync(diagnostics, 'utf8')), legacy);
assert.deepEqual(native(dir, { op: 'domCounts', counts: { ...counts, extra: 'discard' } }), { ok: true });
assert.deepEqual(JSON.parse(fs.readFileSync(diagnostics, 'utf8')), counts);
for (const v of [['unsafe', 0, 0], [0, 1, -1], [1, 2], [1, 1.1, 0], [1, 1, 1000001]]) {
  assert.equal(native(dir, { op: 'domCounts', counts: { ...counts, main: v } }).error, 'INVALID');
  assert.equal(native(dir, { op: 'domCounts', counts: { ...counts, editableP: v } }).error, 'INVALID');
}
assert.deepEqual(JSON.parse(fs.readFileSync(diagnostics, 'utf8')), counts);
console.log('Diagnostics allowlist and rejected payloads PASS');
for (const [i, p] of profiles.entries()) {
  const name = ['Alpha', 'Beta'][i];
  assert.equal(p.name, name);
  assert.equal(p.cwd, path.join(dir, name));
  const chat = crypto.randomUUID(), title = '++ ' + name + ' ++';
  const start = Date.now();
  const r = native(dir, { op: 'preview', chat, title });
  assert.equal(r.state, 'unbound');
  assert.equal(r.options.length, 2);
  assert.equal(r.options[i].threadId, p.threadId);
  const req = { chat, title, target: r.options[i].key, revision: r.revision };
  const bound = native(dir, { op: 'bind', ...req });
  assert.equal(bound.state, 'bound');
  assert.equal(native(dir, { op: 'preview', chat, title }).state, 'bound');
  const restored = native(dir, { op: 'preview', chat: crypto.randomUUID(), title: '= ' + name + ' =' });
  assert.equal(restored.state, 'unbound');
  assert.equal(native(dir, { op: 'preview', chat, title: profiles[1-i].name }).state, 'bound');
  console.log(name, 'origin, preview, persistent binding, no implicit destination, rename PASS', Date.now()-start, 'ms');
  const unbound = native(dir, { ...req, op: 'unbind', revision: bound.revision });
  assert.ok(!unbound.current && unbound.ok);
}
const qQueue = { chat:crypto.randomUUID(), title:'Alpha',manual:'chat' };
const view = native(dir, { ...qQueue, op:'preview' });
const route = native(dir, { ...qQueue, op:'bind', target:view.options[1].key, revision:view.revision });
const text = 'PROJECT: '+profiles[0].cwd+'\n# Проверка 🛠️\n\n\x60\x60\x60js\n    "текст" + "\\\\"\n\x60\x60\x60\n! %PATH% & $() | > "end"\\';
const edit = '- уточнение 蛇\n    A\tB\n';
const ids = [crypto.randomUUID(),crypto.randomUUID()];
fs.writeFileSync(path.join(dir,'agent/queue'), [
  "const assert = require('node:assert/strict');",
  'const thread = ' + JSON.stringify(profiles[1].threadId) + ';',
  'const packets = ' + JSON.stringify([text,edit]) + ';',
  'const ids = ' + JSON.stringify(ids) + ';',
  "const i=process.argv[4]==='--message'?0:1;",
  "assert.deepEqual(process.argv.slice(2),['--thread',thread,...(i ? ['--message='+packets[i]] : ['--message',packets[i]])]);",
  "console.log('Queued message '+ids[i]+' for thread '+thread+'.');"
].join('\n'));
const send = { ...qQueue, op:'send', target:view.options[1].key,revision:route.revision,queueProof:route.queueProof,mode:'task',text };
const first = native(dir,send);
assert.deepEqual(first,{ok:true,status:'queued',queueId:ids[0],exitCode:0});
assert.equal(native(dir,send).error,'DUPLICATE');
const restored = native(dir,{ ...qQueue, op:'preview' });
assert.equal(restored.last.queueId,ids[0]);
assert.equal(restored.prior.queueId,ids[0]);
const follow = { ...send, mode:'correction', base:ids[0], active:false, text:edit, queueProof:restored.queueProof };
assert.deepEqual(native(dir,follow),{ok:true,status:'queued',queueId:ids[1],exitCode:0});
const outgoing=native(dir,{op:'boxList',box:'out'});
assert.deepEqual(outgoing.rows.map(r=>r.queueId),ids.slice().reverse());
assert.equal(native(dir,{op:'boxItem',id:outgoing.rows[1].id,box:'out'}).text,text);
assert.equal(native(dir,{op:'boxSync',threadId:qQueue.chat}).error,'INVALID');
assert.equal(native(dir,{op:'boxReturn',id:outgoing.rows[0].id}).error,'STALE_TARGET');
assert.equal(native(dir,follow).error,'STALE_CORRECTION');
assert.equal(native(dir,{ ...send, text:'z'.repeat(33000) }).error,'QUEUE_LENGTH');
console.log('PASS Host.exe, queued task and correction, Unicode argv, restart, duplicate and oversize');
// Test the complete Windows argv through the compiled host. Only the disposable
// CLI is substituted. No message text, real thread IDs or personal data in output.
fs.writeFileSync(path.join(dir,'agent/queue'), [
  "const assert = require('node:assert/strict');",
  "const {text,thread,queue} = require('./expected.json');",
  "const args = process.argv.slice(2);",
  "assert.deepEqual(args.slice(0,2),['--thread',thread]);",
  "const actual=args.length===3 && args[2].startsWith('--message=')?args[2].slice(10):",
  "  args.length===4 && args[2]==='--message'?args[3]:null;",
  "assert.ok(Buffer.from(actual,'utf8').equals(Buffer.from(text,'utf8')));",
  "console.log('Queued message '+queue+' for thread '+thread+'.');"
].join('\n'));
const cases=[
  ['structured assignment','\x60\x60\x60text\nPROJECT: EXPC NewsBot, v0.3\nENGINE: 6.3 Astra | REASONING: Extra High\nTASK: Editorial engine implementation\n\n  Ω → **Markdown**\n\x60\x60\x60'],
  ['standard','CODEX TASK COPY BLOCK\nPROJECT: EXPC Codex Bridge\nTASK ID: 09\nCheck.'],
  ['unknown project','PROJECT: unknown\nWORKING DIRECTORY: Z:\\Elsewhere\nMODEL: ???\nVERSION: 000'],
  ['unstructured','  unstructured {"a": [1\n  \t'],
  ['Russian','Проверь архив. Ёж 🦔 e\u0301\n'],
  ['Markdown','## Запуск\r\n\r\n\x60\x60\x60js\r\n  const p="вход";\r\n\x60\x60\x60\r\n'],
  ['command text','--resume\nC:\\Example\\!Bridge\\ & $() | %{PATH} > "never"\\'],
  ['multiple','Первое\n\n---\n\nВторое\n  \n\n---\n\nТретье'],
  ['edited','Исправленная версия пользователя.  '],
  ['source changed','До обновления источника\n'],
  ['control and bidi','\u0001\u202eA\t\u2066Ω\u2069'],
  ['spaces','   '],
  ['decomposed','e\u0301'],
  ['composed','é']
];
for(const [i,[label,body]] of cases.entries()){
  const src={manual:'chat',chat:crypto.randomUUID(),title:i%2?'Alpha':'Beta'};
  let v=native(dir,{op:'preview',...src});
  const before=v.current;
  const dest=profiles[i%2];
  const pick=v.options.find(p=>p.threadId===dest.threadId);
  assert.equal(before,undefined);
  v=native(dir,{op:'bind',...src,target:pick.key,revision:v.revision});
  const reopen=native(dir,{op:'preview',...src,title:'other title'});
  assert.equal(reopen.current.threadId,dest.threadId);
  const queue=crypto.randomUUID();
  fs.writeFileSync(path.join(dir,'agent/expected.json'),JSON.stringify({text:body,thread:dest.threadId,queue}));
  const r=native(dir,{op:'send',...src,target:pick.key,revision:reopen.revision,queueProof:reopen.queueProof,text:body,mode:'task'});
  assert.deepEqual(r,{ok:true,status:'queued',queueId:queue,exitCode:0});
  console.log('PASS argv UTF-8 and UUID',i+1,label);
}
// Exercise the same stdio relay, JSON-RPC reader and steering guard. The
// replacement executable runs only this offline fixture from the scratch cwd.
const copy = path.join(dir,'agent/codex.js');
const source = fs.readFileSync(copy,'utf8');
const code = source.replace(/const cli = path\.join[\s\S]+?;/, 'const cli = process.execPath;')
  .replace("module.exports.deliver = () => { throw Error('NO_SEND'); };", '');
assert.ok(code.includes('const cli = process.execPath;') && !code.includes('codex.exe'));
fs.writeFileSync(copy, code);
fs.copyFileSync(path.join(__dirname,'fake-server.js'), path.join(profiles[0].cwd,'app-server'));
async function steerTest() {
  const q = { chat: crypto.randomUUID(), title: 'Alpha' };
  const prev = native(dir,{...q,op:'preview'});
  const bound = native(dir,{...q,op:'bind',target:prev.options[0].key,revision:prev.revision});
  const task = { ...q, op:'send', target:prev.options[0].key, revision:bound.revision, mode:'task', text:'test task' };
  // Treat this exact disposable Alpha directory as the pre-bound legacy demo.
  fs.appendFileSync(path.join(dir,'agent/catalog.js'), '\ndemos.add(' + JSON.stringify(profiles[0].cwd.toLowerCase()) + ');\n');
  const host = require('node:child_process').spawn(path.join(dir,'agent/Host.exe'),[origin],{windowsHide:true,timeout:12000});
  let buffer = Buffer.alloc(0);
  function write(msg) {
    const b = Buffer.from(JSON.stringify(msg)), h = Buffer.alloc(4);
    h.writeUInt32LE(b.length);
    host.stdin.write(Buffer.concat([h,b]));
  }
  const results = [];
  write(task);
  for await (const chunk of host.stdout) {
    buffer = Buffer.concat([buffer,chunk]);
    while (buffer.length >= 4 && buffer.length >= 4 + buffer.readUInt32LE()) {
      const end = 4 + buffer.readUInt32LE();
      const frame = JSON.parse(buffer.subarray(4,end));
      buffer = buffer.subarray(end);
      results.push(frame);
      if (frame.event === 'started') {
        const correction = { ...task, mode:'correction', active:true, text:'Правка', base:frame.turnId };
        write({ ...correction, base:'wrong' });
        write({ ...correction, text:'Отказ' });
        write(correction);
      } else if (!frame.event) host.stdin.end();
    }
  }
  assert.deepEqual(results.map(r=>r.error || r.event || r.answer),['started','STALE_CORRECTION','STEER_REJECTED','edit','accepted']);
  assert.equal(results[3].steered,true);
  const v = native(dir,{...q,op:'preview'});
  assert.deepEqual(v.prior,{turn:'turn-one',active:false});
  assert.equal(native(dir,task).error,'DUPLICATE');
  const follow = { ...task, mode:'correction', base:v.prior.turn, active:false, text:'После завершения' };
  const bytes = Buffer.from(JSON.stringify(follow)), hdr = Buffer.alloc(4);
  hdr.writeUInt32LE(bytes.length);
  const res = spawnSync(path.join(dir,'agent/Host.exe'), [origin],
    { input:Buffer.concat([hdr,bytes]),windowsHide:true,timeout:12000 });
  assert.equal(res.status,0);
  const frames = [];
  for (let offset = 0; offset < res.stdout.length;) {
    const end = offset + 4 + res.stdout.readUInt32LE(offset);
    frames.push(JSON.parse(res.stdout.subarray(offset+4,end)));
    offset = end;
  }
  assert.deepEqual(frames.map(r => r.event || r.answer), ['started','second']);
  assert.equal(native(dir,{ ...follow, base:'turn-two', text:'Stale external turn' }).error,'STALE_CORRECTION');
  console.log('PASS completed correction and changed latest turn blocked');
  console.log('Native tests PASS, original task + guarded steer', path.basename(dir));
}
steerTest().catch(error => { console.error(error.message); process.exitCode=1; });
