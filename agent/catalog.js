'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { normalize, digest, uuid, handle, validate, queueProof, destination } = require('./bridge');
const { verifyThread, withServer, resume } = require('./codex');
const { enqueue, desktopCli } = require('./queue.js');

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

function exclusion(t) {
  if (!uuid.test(t?.id)) return 'INVALID_ID';
  if (t.ephemeral || t.temporary || t.isTemporary) return 'EPHEMERAL';
  if (t.archived || t.archivedAt) return 'ARCHIVED';
  if (t.agentRole || t.agentNickname || t.isService || t.isTest ||
      ['service','test','temporary','automation'].includes(t.threadSource)) return 'SERVICE';
  if (t.attachedToThreadId) return 'ATTACHED';
  if (t.parentThreadId || t.source?.subAgent) return 'CHILD';
  if (t.forkedFromId) return 'FORK';
  if (t.sessionId !== t.id) return 'NOT_ROOT';
  if (t.canAcceptDirectInput === false) return 'NO_INPUT';
  if (!sourceKinds.includes(t.source)) return 'SOURCE';
}

function projectRoutes(db) {
  return new Map(db.prepare('SELECT threadId,originalCwd,cwd FROM project_routes').all().map(r => [r.threadId, r]));
}

// Both cursors are opaque. Never publish a partial catalog on an RPC error.
async function pages(rpc, method, params, visit) {
  const cursors = new Set();
  let cursor = null;
  do {
    const page = await rpc(method, { ...params, cursor, limit:50 });
    if (!Array.isArray(page?.data)) throw Error('CATALOG');
    for (const row of page.data) visit(row);
    cursor = page.nextCursor;
    if (cursor != null && (!cursor || typeof cursor !== 'string' || cursors.has(cursor))) throw Error('CATALOG');
    cursors.add(cursor);
  } while (cursor);
}

const label = s => typeof s === 'string' && !badText.test(s) && s.trim().slice(0,256);
function displayPath(s) {
  try { return localPath(s); } catch { return ''; }
}

function temporaryDirectory(cwd) {
  const relative = path.relative(require('node:os').tmpdir(), cwd);
  return !relative || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
}

async function projectList(rpc) {
  const result = new Map();
  await pages(rpc, 'project/list', {}, p=>{
    if (!label(p?.id) || !Array.isArray(p.roots)) throw Error('CATALOG');
    const roots = [...new Set(p.roots.map(r=>displayPath(r?.path))
      .filter(r=>r && !demos.has(r.toLowerCase()) && !temporaryDirectory(r)))];
    if (p.roots.length && !roots.length) return;
    const name=label(p.name);
    if(!name || p.archived || p.temporary || p.isTest || p.isService || p.ephemeral ||
       /^(?:[a-z]:[\\/]|\\\\)/i.test(name) || /^(?:test|demo|temporary|тест|демо)$/iu.test(name))return;
    const project = { id:p.id, name, roots };
    const old = result.get(p.id);
    if (old && JSON.stringify(old)!==JSON.stringify(project)) throw Error('CATALOG');
    result.set(p.id,project);
  });
  return [...result.values()];
}

async function discover(rpc, configured, routes = new Map(), unavailable = [], exact = null) {
  const profiles = [], rows = new Map(), paths = new Map();
  const byId = new Map(configured.map(p => [p.threadId, p]));
  const byPath = new Map(configured.map(p => [p.cwd.toLowerCase(), p]));
  const collect=t=>{
    if (typeof t?.id !== 'string' || !uuid.test(t.id) || (exact && t.id!==exact)) return;
    const prior = rows.get(t.id);
    if (prior && (prior.cwd!==t.cwd || prior.projectId!==t.projectId ||
        exclusion(prior)!==exclusion(t))) throw Error('CATALOG');
    if (!prior || prior.updatedAt < t.updatedAt) rows.set(t.id,t);
  };
  const scope={archived:false,sortKey:'updated_at',sourceKinds,modelProviders:[],currentAccountOnly:true};
  await pages(rpc,'thread/list',{...scope,useStateDbOnly:true,
    ...(exact ? {includedThreadIds:[exact]} : {})},collect);
  // The included-ID query is index-only. A non-indexed thread must also
  // appear in current-account discovery before any metadata is returned.
  if(exact && !rows.size){
    await pages(rpc,'thread/list',{...scope,useStateDbOnly:false},collect);
  }
  for (const t of rows.values()) {
    const mapping = routes.get(t.id);
    const candidate = mapping?.cwd ?? t.cwd;
    const old = byId.get(t.id);
    let reason = exclusion(t);
    if (!reason && mapping && ![mapping.originalCwd, mapping.cwd].some(d =>
      d.toLowerCase() === displayPath(t.cwd).toLowerCase())) reason='ROUTE_CHANGED';
    if (!reason && !paths.has(candidate)) {
      try { paths.set(candidate, directory(candidate)); } catch { paths.set(candidate, null); }
    }
    const cwd = paths.get(candidate);
    if (!reason && !cwd) reason='DIRECTORY';
    if (!reason && old && old.cwd!==cwd) reason='CONFIG_CHANGED';
    const entry = { threadId:t.id, session:label(t.name) || 'Без названия',
      projectId:t.projectId || null, updatedAt:Number.isSafeInteger(t.updatedAt) ? t.updatedAt : null };
    if (reason) {
      if (demos.has(displayPath(t.cwd).toLowerCase())) continue;
      unavailable.push({ ...entry, cwd:displayPath(reason==='DIRECTORY'?candidate:t.cwd), reason });
      continue;
    }
    const lower = cwd.toLowerCase();
    const preset = byPath.get(lower);
    const demo = demos.has(lower);
    if (demo && !old) continue;
    // These names and keys are transport identities. Desktop display names can change.
    const name = preset?.name || path.basename(cwd) || cwd;
    profiles.push({ ...entry, cwd, name, demo,
      ...(mapping ? { originalCwd: mapping.originalCwd } : {}),
      names:preset?.names || new Set([normalize(name)].filter(Boolean)),
      key:old?.key || digest(name,cwd,t.id) });
  }
  return profiles;
}

// Names and project membership are presentation metadata. Only Desktop
// projects may be listed. Unassigned threads remain addressable by UUID.
function membership(projects,p) {
  // A verified relocation can retain its Desktop project root.
  // Never guess between two different projects that claim those roots.
  const paths=[p.cwd,p.originalCwd].filter(Boolean).map(d=>d.toLowerCase());
  const exact=p.projectId ? projects.filter(q=>q.id===p.projectId) :
    projects.filter(q=>q.roots.some(d=>paths.includes(d.toLowerCase())));
  const project=exact.length===1 ? exact[0] : null;
  return {project,ambiguous:exact.length>1,displayName:project?.name ||
    (exact.length>1?'Общий каталог':p.projectId?'Проект недоступен':'Без проекта')};
}

function groupCatalog(projects,profiles,unavailable,view) {
  const byId=new Map(profiles.map(p=>[p.threadId,p]));
  const groups=projects.map(p=>({name:p.name,cwd:p.roots[0]||'',group:'project/'+p.id}));
  for (const item of [...view.options,...unavailable]) {
    const p=byId.get(item.threadId) || item;
    const {project,displayName,ambiguous}=membership(projects,p);
    item.displayName=displayName;
    if(project && p.cwd && !temporaryDirectory(p.cwd) &&
       !['SERVICE','CHILD','EPHEMERAL','ATTACHED','FORK','NOT_ROOT','SOURCE','ARCHIVED'].includes(item.reason))item.group='project/'+project.id;
    else item.manualOnly=true;
    if(ambiguous)item.ambiguous=true;
    if(item.allowed)item.name=displayName;
  }
  if(view.current){
    const opt=view.options.find(p=>p.key===view.current.key);
    if(opt)Object.assign(view.current,opt);
    else {
      const prior=membership(projects,{cwd:view.current.cwd||''});
      view.current.displayName=prior.displayName;
      view.current.session ||= unavailable.find(p=>p.threadId===view.current.threadId)?.session;
    }
  }
  return groups.sort((a,b)=>a.name.localeCompare(b.name,'ru') || a.cwd.localeCompare(b.cwd,'ru'));
}

function parseThreadRef(value){
  const raw=value.trim().replace(/^codex:\/\/threads\//i,'').toLowerCase();
  if(!uuid.test(raw))throw Error('INVALID_UUID');
  return raw;
}

// Lock confirmation to what was displayed. A changed path, identity or
// destination label requires another review, even with the same UUID.
function choiceProof(chat,revision,p,projects) {
  const m=membership(projects,p);
  return digest('choice',chat,revision,p.threadId,p.cwd,p.key,m.project?.id,m.displayName,p.session);
}

function routeKey(configured,id,cwd) {
  const preset=configured.find(p=>p.cwd.toLowerCase()===cwd.toLowerCase());
  return digest(preset?.name || path.basename(cwd) || cwd,cwd,id);
}

function missing(cwd) {
  try { fs.lstatSync(cwd); return false; }
  catch (e) { return e.code==='ENOENT'; }
}

function routeSnapshot(db,id,oldKey,newKey,from,to) {
  const prior=projectRoutes(db).get(id);
  const done=prior?.cwd===to && prior.originalCwd===from;
  if (prior && !done && prior.cwd!==from) throw Error('CONFLICT');
  const expected=done?to:from, key=done?newKey:oldKey;
  const has=table=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table);
  const snapshot=[prior];
  function check(sql,extra){
    const rows=db.prepare(sql).all(id,oldKey,newKey);
    for(const row of rows) {
      if(row.thread!==id || row.target!==key || ('cwd' in row && row.cwd!==expected) ||
          (extra && !extra(row))) throw Error('CONFLICT');
    }
    snapshot.push(rows);
    return rows.length;
  }
  const bindings=check(`SELECT b.chat,b.target,x.threadId AS thread,x.cwd,x.stamp FROM bindings b
    LEFT JOIN binding_details x USING(chat) WHERE x.threadId=? OR b.target IN (?,?) ORDER BY b.chat`);
  if(db.prepare('SELECT 1 FROM binding_details x LEFT JOIN bindings b USING(chat) WHERE x.threadId=? AND b.chat IS NULL').get(id))
    throw Error('CONFLICT');
  const choices=check('SELECT chat,target,cwd,threadId AS thread,stamp FROM chat_choices WHERE threadId=? OR target IN (?,?) ORDER BY chat');
  const destinations=check('SELECT target,cwd,threadId AS thread,stamp,selection FROM destinations WHERE threadId=? OR target IN (?,?) ORDER BY target');
  const deliveries=check('SELECT id,thread,target,chat,status FROM deliveries WHERE thread=? OR target IN (?,?) ORDER BY id',
    r=>!['active','pending'].includes(r.status));
  if(has('center_jobs')) check(`SELECT d.id,d.target,d.thread,j.cwd FROM deliveries d JOIN center_jobs j ON j.delivery=d.id
    WHERE d.thread=? OR d.target IN (?,?) ORDER BY d.id`);
  if(has('packet_routes')) check(`SELECT k.delivery,k.thread,k.target,k.cwd,k.chat,d.chat AS source,d.thread AS owner
    FROM packet_routes k LEFT JOIN deliveries d ON d.id=k.delivery WHERE k.thread=? OR k.target IN (?,?) ORDER BY k.delivery`,
    r=>r.chat===r.source && r.owner===id);
  if(has('center_answers')) check('SELECT id,thread,target,chat FROM center_answers WHERE thread=? OR target IN (?,?) ORDER BY id');
  const linked=bindings+choices+destinations+deliveries;
  if(!done && linked && !missing(from)) throw Error('CONFLICT');
  return {done,linked,signature:digest(snapshot),has};
}

function recoveryRoot(projects,selected,from) {
  const owners=projects.filter(p=>p.roots.some(r=>r.toLowerCase()===selected.cwd.toLowerCase()));
  if(owners.length>1)throw Error('AMBIGUOUS_DIRECTORY');
  const owner=owners[0];
  if(!owner || (selected.projectId && selected.projectId!==owner.id) ||
    projects.some(p=>p!==owner && p.roots.some(r=>r.toLowerCase()===from.toLowerCase()))) throw Error('PROJECT_MISMATCH');
  return owner.id;
}

async function mapProject(db, configured, rpc, threadId, from, to, options={}) {
  const originalCwd=localPath(from), cwd=directory(to);
  if (!uuid.test(threadId) || originalCwd.toLowerCase()===cwd.toLowerCase() ||
      configured.some(p=>p.threadId===threadId) ||
      [originalCwd,cwd].some(d=>demos.has(d.toLowerCase()))) throw Error('INVALID');
  const oldKey=routeKey(configured,threadId,originalCwd), key=routeKey(configured,threadId,cwd);
  const snapshot=()=>routeSnapshot(db,threadId,oldKey,key,originalCwd,cwd);
  const before=snapshot();
  const route={threadId,originalCwd,cwd};
  const candidates=await discover(rpc,configured,new Map([[threadId,route]]));
  const selected=candidates.find(p=>p.threadId===threadId);
  if(!selected || selected.key!==key || selected.cwd!==cwd)throw Error('WRONG_THREAD_OR_CWD');
  const project=await projectList(rpc);
  const owner=recoveryRoot(project,selected,originalCwd);
  const read=async()=>{
    const {thread}=await rpc('thread/read',{threadId,includeTurns:false});
    if(exclusion(thread) || thread.id!==threadId || (thread.projectId && thread.projectId!==owner))
      throw Error('WRONG_THREAD_OR_CWD');
    if(!['idle','notLoaded'].includes(thread.status?.type))throw Error('BUSY');
    return thread;
  };
  const thread=await read();
  const atSource=thread.cwd?.toLowerCase()===originalCwd.toLowerCase();
  if(!atSource || before.done)verifyThread(thread,selected);
  if(!before.done && !atSource && !before.linked)throw Error('WRONG_THREAD_OR_CWD');
  if(before.done)return {...route,changed:false,already:true};
  // A new reader can report notLoaded for a session owned by Desktop.
  // Neither its pending input nor an unfinished turn may be redirected.
  const idle=async()=>{
    const queue=await rpc('thread/queue/list',{threadId,limit:1});
    const latest=await rpc('thread/turns/list',{threadId,limit:1,sortDirection:'desc',itemsView:'notLoaded'});
    if(!Array.isArray(queue?.data) || !Array.isArray(latest?.data))throw Error('CATALOG');
    if(queue.data.length || queue.nextCursor || latest.data.some(t=>!['completed','interrupted','failed'].includes(t.status)))
      throw Error('BUSY');
  };
  await idle();
  if(options.checkOnly)return {...route,changed:false,already:false};
  if(options.activate)await options.activate(selected);
  else await resume(rpc,selected);
  // Production uses a separate short-lived writer. Check durable metadata
  // on the original read connection after that writer has closed.
  verifyThread(await read(),selected);
  await idle();
  if(recoveryRoot(await projectList(rpc),selected,originalCwd)!==owner)throw Error('PROJECT_MISMATCH');
  db.exec('BEGIN IMMEDIATE');
  try {
    const now=snapshot();
    if(now.signature!==before.signature || directory(cwd)!==cwd) throw Error('CONFLICT');
    // Change route columns only. Queue IDs, packet IDs, chat UUIDs, stamps,
    // user text, answer links and hashes used by duplicate detection stay intact.
    db.prepare('UPDATE bindings SET target=? WHERE target=? AND chat IN (SELECT chat FROM binding_details WHERE threadId=?)')
      .run(key,oldKey,threadId);
    db.prepare('UPDATE binding_details SET cwd=? WHERE threadId=?').run(cwd,threadId);
    db.prepare('UPDATE chat_choices SET target=?,cwd=? WHERE threadId=?').run(key,cwd,threadId);
    db.prepare('UPDATE destinations SET target=?,cwd=? WHERE threadId=?').run(key,cwd,threadId);
    if(now.has('center_jobs'))db.prepare('UPDATE center_jobs SET cwd=?,project=? WHERE delivery IN (SELECT id FROM deliveries WHERE thread=?)')
      .run(cwd,selected.name,threadId);
    if(now.has('packet_routes'))db.prepare('UPDATE packet_routes SET cwd=?,target=? WHERE thread=?').run(cwd,key,threadId);
    if(now.has('center_answers'))db.prepare('UPDATE center_answers SET target=? WHERE thread=?').run(key,threadId);
    db.prepare('UPDATE deliveries SET target=? WHERE thread=?').run(key,threadId);
    db.prepare(`INSERT INTO project_routes(threadId,originalCwd,cwd) VALUES(?,?,?)
      ON CONFLICT(threadId) DO UPDATE SET originalCwd=excluded.originalCwd,cwd=excluded.cwd`).run(threadId,originalCwd,cwd);
    const final=snapshot();
    if(!final.done || final.linked!==now.linked)throw Error('CONFLICT');
    db.exec('COMMIT');
  } catch(error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return {...route,changed:true};
}

async function verifySelection(rpc, selected, binding = false, review = false) {
  if (binding && selected.originalCwd) return resume(rpc, selected);
  const { thread } = await rpc('thread/read', { threadId: selected.threadId, includeTurns: false });
  if (exclusion(thread)) throw Error('WRONG_THREAD_OR_CWD');
  verifyThread(thread, selected);
  if(review && ((thread.projectId || null)!==selected.projectId ||
      (label(thread.name)||'Без названия')!==selected.session))throw Error('STALE_TARGET');
}

async function catalogRequest(db, configured, msg, rpc, projects = []) {
  validate(msg);
  if (msg.op === 'send') throw Error('INVALID');
  let added;
  if (msg.op === 'addProject') {
    added = directory(msg.directory);
    if (demos.has(added.toLowerCase())) throw Error('DEMO');
  }
  const unavailable=[], routes=projectRoutes(db);
  const resolving=msg.op==='resolve';
  const ref=msg.threadRef===undefined ? null : parseThreadRef(msg.threadRef);
  const saved=msg.manual==='chat' ? destination(db,msg.chat) : undefined;
  const profiles=await discover(rpc,configured,routes,unavailable,ref);
  if(ref){
    const selected=profiles.find(p=>p.threadId===ref && !p.demo);
    if(!selected){
      const reason=unavailable.find(p=>p.threadId===ref)?.reason;
      if(reason==='DIRECTORY')throw Error('THREAD_DIRECTORY');
      if(['ROUTE_CHANGED','CONFIG_CHANGED'].includes(reason))throw Error('WRONG_THREAD_OR_CWD');
      throw Error('THREAD_UNAVAILABLE');
    }
    if(membership(projects,selected).ambiguous)throw Error('AMBIGUOUS_DIRECTORY');
    if(resolving)await verifySelection(rpc,selected,false,true);
    else if(selected.key!==msg.target)throw Error('STALE_TARGET');
  } else if(msg.op==='preview' && saved?.threadId && uuid.test(saved.threadId) &&
      !profiles.some(p=>p.threadId===saved.threadId) && !unavailable.some(o=>o.threadId===saved.threadId)){
    // Restore by the saved UUID even if the automatic list omitted it.
    // Never change the stored choice or accept a different working directory.
    const extra=await discover(rpc,configured,routes,unavailable,saved.threadId);
    profiles.push(...extra);
  }
  const request = (added || resolving) ? { op: 'preview', chat: msg.chat, title: msg.title, manual: msg.manual } : msg;
  if (msg.op === 'bind' || msg.op === 'rebind') {
    const selected = profiles.find(p => p.key === msg.target);
    if (!selected) throw Error('STALE_TARGET');
    if(msg.manual==='chat' && membership(projects,selected).ambiguous)throw Error('AMBIGUOUS_DIRECTORY');
    if(msg.choiceProof && (
        msg.choiceProof!==choiceProof(msg.chat,msg.revision,selected,projects))) throw Error('STALE_TARGET');
    if (selected.originalCwd && !msg.manual) {
      const before = await handle(db, profiles, { op: 'preview', chat: msg.chat, title: msg.title });
      if (before.revision !== msg.revision || !!before.current !== (msg.op === 'rebind')) throw Error('STALE_TARGET');
    }
    await verifySelection(rpc, selected, !msg.manual, !!msg.choiceProof);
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
  const groups = groupCatalog(projects,profiles,unavailable,view);
  if(msg.manual==='chat'){
    const index=new Map(profiles.map(p=>[p.threadId,p]));
    for(const item of view.options)item.choiceProof=choiceProof(msg.chat,view.revision,index.get(item.threadId),projects);
  }
  const resolved=resolving ? view.options.find(o=>o.threadId===ref) : undefined;
  return { ...view, projects:groups, unavailable, added, resolved };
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
    const detail = msg.manual ? destination(db,msg.manual==='chat'?msg.chat:undefined) : db.prepare('SELECT threadId,cwd FROM binding_details JOIN bindings USING(chat) ' +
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
    // A five-minute UI proof alone cannot establish that the thread still
    // belongs to this account and directory at dispatch time.
    const profile=await withServer(root,async({rpc})=>{
      const items=await discover(rpc,configured,projectRoutes(db),[],threadId);
      const current=items.find(p=>p.threadId===threadId && p.cwd===cwd && p.key===key && !p.demo);
      if(!current)throw Error('STALE_TARGET');
      await verifySelection(rpc,current);
      let projects=[];
      try{projects=await projectList(rpc);}
      catch(e){if(!/^RPC_project\/list_-(32601|32600)$/.test(e.message))throw e;}
      return {...current,name:membership(projects,current).displayName};
    },undefined,20000,true);
    return handle(db, [profile], msg, enqueue);
  }
  // Probe the project API before any operation that could change SQLite.
  // Fall back only on a missing CLI or an unsupported method, never after a write.
  const run = (exe, fallback) => withServer(root, async ({rpc})=>{
    let projects;
    try { projects = await projectList(rpc); }
    catch (err) {
      if (!fallback || !/^RPC_project\/list_-(32601|32600)$/.test(err.message)) throw err;
    }
    return catalogRequest(db, configured, msg, rpc, projects);
  }, exe, 20000, true);
  try { return await run(undefined,false); }
  catch (err) {
    if (!/^(CLI_MISSING|RPC_project\/list_-(32601|32600))$/.test(err.message)) throw err;
    return run(desktopCli(),true);
  }
}
module.exports = { directory, discover, exclusion, projectList, catalogRequest, request, mapProject };
