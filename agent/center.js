'use strict';
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { digest, uuid, destination } = require('./bridge');
const { verifyThread, withServer } = require('./codex');

// Keep queue receipts authoritative. Reading a result never rewrites a receipt,
// triggers a new turn, acknowledges delivery or alters an existing binding.
// A Desktop turn can contain several request/answer pairs. Preserve old IDs,
// read flags and references while replacing only the turn-wide constraint.
function migrateAnswers(db) {
  const old=()=>/UNIQUE\s*\(\s*thread\s*,\s*turnId\s*\)/i.test(
    db.prepare("SELECT sql FROM sqlite_master WHERE name='center_answers'").get()?.sql || '');
  if (!old()) return;
  const own=!db.isTransaction;
  if(own) db.exec('BEGIN IMMEDIATE');
  try {
    if (old()) {
      db.exec(`CREATE TABLE center_answers_new(
        id INTEGER PRIMARY KEY,thread TEXT NOT NULL,turnId TEXT NOT NULL,itemId TEXT NOT NULL,
        chat TEXT NOT NULL,target TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,
        seen INTEGER NOT NULL DEFAULT 0,UNIQUE(thread,itemId));
        INSERT INTO center_answers_new SELECT * FROM center_answers;`);
      if(db.prepare('SELECT * FROM center_answers EXCEPT SELECT * FROM center_answers_new LIMIT 1').get())
        throw Error('HISTORY_MIGRATION');
      db.exec('DROP TABLE center_answers; ALTER TABLE center_answers_new RENAME TO center_answers');
    }
    if(own) db.exec('COMMIT');
  } catch(e){if(own) db.exec('ROLLBACK');throw e;}
}
function setup(db) {
  migrateAnswers(db);
  db.exec(`CREATE TABLE IF NOT EXISTS center_jobs(
    delivery INTEGER PRIMARY KEY REFERENCES deliveries(id),project TEXT,cwd TEXT,stamp TEXT,
    created INTEGER NOT NULL,body TEXT,state TEXT,turnId TEXT,inputId TEXT,
    answerId INTEGER,changed INTEGER NOT NULL,seen INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS center_answers(
    id INTEGER PRIMARY KEY,thread TEXT NOT NULL,turnId TEXT NOT NULL,itemId TEXT NOT NULL,
    chat TEXT NOT NULL,target TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,
    seen INTEGER NOT NULL DEFAULT 0,UNIQUE(thread,itemId));
    CREATE TABLE IF NOT EXISTS packet_routes(
      delivery INTEGER PRIMARY KEY REFERENCES deliveries(id), packetId TEXT UNIQUE NOT NULL,
      chat TEXT NOT NULL,thread TEXT NOT NULL,target TEXT NOT NULL,cwd TEXT NOT NULL,stamp TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS center_checks(
      delivery INTEGER PRIMARY KEY REFERENCES deliveries(id),verifiedAnswer INTEGER,
      previousAnswer INTEGER, cursor TEXT);
    CREATE INDEX IF NOT EXISTS center_pending ON center_jobs(answerId,state);`);
}

function rememberJob(db,id,profile,text,chat,manual) {
  setup(db);
  const row = manual ? destination(db,manual==='chat'?chat:undefined)
    : db.prepare('SELECT stamp FROM binding_details WHERE chat=? AND threadId=? AND cwd=?')
    .get(chat,profile.threadId,profile.cwd);
  if (!row || (manual && (row.target!==profile.key || row.threadId!==profile.threadId || row.cwd!==profile.cwd)))
    throw Error('STALE_TARGET');
  if (manual==='chat') db.prepare('INSERT INTO packet_routes(delivery,packetId,chat,thread,target,cwd,stamp) VALUES(?,?,?,?,?,?,?)')
    .run(id,randomUUID(),chat,profile.threadId,profile.key,profile.cwd,row.stamp);
  const now = Date.now();
  db.prepare(`INSERT INTO center_jobs(delivery,project,cwd,stamp,created,body,changed)
    VALUES(?,?,?,?,?,?,?)`).run(id,profile.name,profile.cwd,row.stamp,now,text,now);
}

function importReceipts(db) {
  setup(db);
  // 0.7 retained a hash, not the original text. Only adopt a matching
  // current UUID pair and target. Never use names to reconstruct a route.
  db.exec(`INSERT OR IGNORE INTO center_jobs(delivery,cwd,stamp,created,changed)
    SELECT d.id,x.cwd,x.stamp,d.updated,d.updated FROM deliveries d
    JOIN queue_events q ON q.delivery=d.id AND q.queueId IS NOT NULL
    JOIN bindings b ON b.chat=d.chat AND b.target=d.target
    JOIN binding_details x ON x.chat=d.chat AND x.threadId=d.thread
    WHERE d.status IN ('queued','delivered') AND NOT EXISTS(SELECT 1 FROM center_jobs WHERE delivery=d.id)`);
}

const source = ` FROM center_jobs j JOIN deliveries d ON d.id=j.delivery
  LEFT JOIN packet_routes k ON k.delivery=d.id LEFT JOIN queue_events q ON q.delivery=d.id `;
const bound = ` LEFT JOIN destinations z ON z.target=d.target AND z.threadId=d.thread AND z.stamp=j.stamp AND z.cwd=j.cwd
  LEFT JOIN bindings b ON b.chat=d.chat AND b.target=d.target
  LEFT JOIN binding_details x ON x.chat=d.chat AND x.threadId=d.thread AND x.cwd=j.cwd AND x.stamp=j.stamp
  LEFT JOIN project_routes m ON m.threadId=d.thread `;
const valid = `((k.delivery IS NOT NULL AND k.chat=d.chat AND k.thread=d.thread
  AND k.target=d.target AND k.cwd=j.cwd AND k.stamp=j.stamp)
  OR (k.delivery IS NULL AND (z.target IS NOT NULL OR (b.target IS NOT NULL AND x.chat IS NOT NULL))))
  AND (m.cwd IS NULL OR m.cwd=j.cwd)`;
const fields = `d.id,k.packetId,d.chat,d.target,d.thread,d.mode,d.status,d.hash,d.updated,q.queueId,
  j.project,j.cwd,j.created,j.changed,j.state,j.inputId,j.turnId,j.answerId,j.seen`;

function current(db,id) {
  return db.prepare('SELECT '+fields+source+bound+' WHERE '+valid+' AND d.id=?').get(id);
}

function pending(db) {
  return db.prepare('SELECT '+fields+',j.body,c.cursor,a.itemId AS savedItem, (k.delivery IS NULL AND z.target IS NULL) AS legacy'+source+bound+`
    LEFT JOIN center_checks c ON c.delivery=d.id LEFT JOIN center_answers a ON a.id=j.answerId WHERE `+valid+` AND q.queueId IS NOT NULL
    AND d.status IN ('queued','delivered') AND (j.answerId IS NULL OR (j.turnId IS NOT NULL AND j.inputId IS NOT NULL AND c.verifiedAnswer IS NOT j.answerId))
    ORDER BY d.id DESC`).all()
    .filter(j=>uuid.test(j.chat) && uuid.test(j.thread) && uuid.test(j.queueId));
}

const positive = n=>Number.isSafeInteger(n) && n>0;
function summarize(t,thread) {
  if (!t.id || !Array.isArray(t.items) || (t.itemsView && t.itemsView !== 'full')) throw Error('INCOMPLETE');
  const inputs = [], finals = [];
  for (const [position,i] of t.items.entries()) {
    if (i.type==='userMessage') {
      const parts = i.content;
      const text = Array.isArray(parts) && parts.every(p=>p.type==='text' && typeof p.text==='string')
        ? parts.map(p=>p.text).join('') : '';
      inputs.push({id:i.id,position,at:i.startedAtMs,hash:text && digest(thread,text),text});
    }
    if (i.type==='agentMessage' && i.phase==='final_answer' && i.id && typeof i.text==='string' && i.text.trim()) {
      finals.push({id:i.id,position,text:i.text,at:i.completedAtMs,delivery:i.delivery,question:Array.isArray(i.questions)?i.questions.length>0:!!i.questions,last:position===t.items.length-1});
    }
  }
  return {id:t.id,status:t.status,inputs,finals,end:t.completedAt*1000};
}

async function history(db,rpc,thread,jobs) {
  const from = Math.min(...jobs.map(j=>j.created))-2000;
  const turns = [];
  // A continuation is useful only after the exact input and turn are pinned.
  // Never skip unseen pages when searching for an unpinned text fingerprint.
  const saved=jobs[0].cursor;
  const save=db.prepare('INSERT INTO center_checks(delivery,cursor) VALUES(?,?) ON CONFLICT(delivery) DO UPDATE SET cursor=excluded.cursor');
  let cursor=saved || undefined, oldest=Infinity;
  const seen=new Set();
  // A queued correction can land in a turn that began before the receipt.
  // Require coverage through the start of that turn, never just the latest reply.
  for (let n=0;n<20;n++) {
    if(cursor)seen.add(cursor);
    let page;
    try {
      page=await rpc('thread/turns/list',{threadId:thread,itemsView:'full',sortDirection:'desc',limit:5,cursor});
      if(!Array.isArray(page.data) || (page.nextCursor && seen.has(page.nextCursor)))throw Error('INCOMPLETE');
    } catch(e) {
      if(saved) for(const j of jobs)if(j.cursor)save.run(j.id,null);
      throw e;
    }
    for (const t of page.data) {
      if (positive(t.completedAt)) oldest=Math.min(oldest,t.completedAt*1000);
      if (oldest < from) return {turns,oldest:0};
      turns.push(summarize(t,thread));
    }
    if (!page.nextCursor) return {turns,oldest:0};
    if(jobs.every(j=>j.inputId && turns.some(t=>t.id===j.turnId)))return {turns,oldest:0};
    cursor=page.nextCursor;
  }
  // A very old unresolved job must not block newer receipts for which
  // we have complete coverage. Never match across a truncated interval.
  for(const j of jobs)if(j.turnId && j.inputId && !turns.some(t=>t.id===j.turnId))save.run(j.id,cursor);
  return {turns,oldest};
}

function match(j,turns,status) {
  const matches = [];
  for (const t of turns) for (const input of t.inputs) {
    if (j.turnId && (j.turnId!==t.id || j.inputId!==input.id))continue;
    if (!input.hash || !positive(input.at) || input.at < j.created-2000) continue;
    // 0.7/0.8 receipts used NFC and trimmed line endings. Accept the
    // old fingerprint only for a pinned item or an imported hash-only
    // receipt. Never normalize a packet created by the current transport.
    const exact = input.hash===j.hash && (j.body==null || input.text===j.body);
    const pinned=j.turnId===t.id && j.inputId===input.id;
    const imported=j.body==null && !j.turnId && !j.inputId;
    const legacy = j.legacy && (pinned || imported) &&
      digest(j.thread,input.text.replace(/\r\n?/g,'\n').trim().normalize('NFC'))===j.hash;
    if (exact || legacy) matches.push({t,input});
  }
  if (!matches.length) return {state:j.state==='failed'?'failed':j.turnId?'unknown':null};
  if (matches.length!==1) return {state:'unknown'};
  const {t,input} = matches[0];
  if (!input.id || (j.turnId && (j.turnId!==t.id || j.inputId!==input.id))) return {state:'unknown'};
  const link = {turnId:t.id,inputId:input.id,input:input.text};
  if (t.status==='failed' || (t.status==='interrupted' && positive(t.end))) return {...link,state:'failed'};
  // A separate history reader can see a still-open Desktop turn as
  // interrupted with no end time. Never freeze that observation.
  if (t.status==='interrupted') return {...link,state:'unknown'};
  if (t.status==='inProgress' && status?.type==='active') {
    const decision = status.activeFlags?.some(x=>['waitingOnApproval','waitingOnUserInput'].includes(x));
    return {...link,state:decision?'decision':'running'};
  }
  if (t.status!=='completed') return {...link,state:'unknown'};
  // Desktop emits questions as async final_answer items. A user can then
  // answer inside the same turn. Such questions never close the packet.
  const results=t.finals.filter(f=>f.delivery!=='async' && !f.question);
  const start=results.filter(f=>f.position<input.position).at(-1)?.position ?? -1;
  const final=results.find(f=>f.position>input.position);
  if(!final || (positive(final.at) && final.at<input.at))return {...link,state:'unknown'};
  const next=t.inputs.find(i=>i.position>final.position)?.position ?? Infinity;
  if(results.some(f=>f.position>final.position && f.position<next))return {...link,state:'unknown'};
  const steps=t.finals.filter(f=>f.position>start && f.position<final.position);
  if(steps.length && (!final.last || final.delivery!==null || !positive(final.at) ||
      !positive(t.end) || Math.abs(t.end-final.at)>=1000 ||
      !steps.every(f=>f.delivery==='async' && positive(f.at) && f.at<final.at && f.id!==final.id))) {
    return {...link,state:'unknown'};
  }
  const inputs=t.inputs.filter(i=>i.position>start && i.position<final.position);
  return {...link,state:'completed',final,at:positive(final.at)?final.at:t.end,inputs,steps};
}

function apply(db,job,result) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const j = current(db,job.id);
    if (!j || j.queueId!==job.queueId || j.packetId!==job.packetId || j.chat!==job.chat ||
        j.thread!==job.thread || j.cwd!==job.cwd || j.target!==job.target || j.stamp!==job.stamp ||
        j.turnId!==job.turnId || j.inputId!==job.inputId || j.answerId!==job.answerId ||
        (j.answerId && (!result.final || (job.savedItem!==result.final.id &&
          !result.steps?.some(f=>f.id===job.savedItem && f.delivery==='async'))))) {
      db.exec('ROLLBACK');
      return;
    }
    let {state,turnId,inputId,final,input,at} = result;
    let answerId = null;
    if (final) {
      // A single turn may include a manual prompt followed by a queued
      // correction, or multiple receipts. Never share an answer across chats.
      const related = db.prepare('SELECT d.chat,d.target,d.hash,j.created,j.inputId,j.turnId,j.body IS NULL AND k.delivery IS NULL AS imported'+source+' WHERE d.thread=? AND q.queueId IS NOT NULL').all(j.thread);
      const same=(i,r)=>i.hash===r.hash || (r.turnId===turnId && r.inputId===i.id);
      // Never award a shared input to another chat just because an imported
      // receipt only retained its old fingerprint.
      const collision=(i,r)=>same(i,r) || (r.imported && !r.inputId && i.text &&
        digest(j.thread,i.text.replace(/\r\n?/g,'\n').trim().normalize('NFC'))===r.hash);
      const others = related.some(r=>result.inputs.some(i=>collision(i,r)) && (r.chat!==j.chat || r.target!==j.target));
      const index=result.inputs.findIndex(i=>i.id===inputId);
      const unlinked=index<0 || result.inputs.slice(index+1).some(i=>{
        if(!positive(i.at) || i.at>at)return true;
        // A local answer to an explicit Desktop question in this turn can
        // continue the task. No other chat may be represented in the group.
        const clarification=result.steps.some(f=>f.question &&
          f.position>result.inputs[index].position && f.position<i.position && f.at<=i.at);
        return !clarification && !related.some(r=>r.chat===j.chat && r.target===j.target &&
          same(i,r) && i.at>=r.created-2000);
      });
      if (!others && !unlinked && positive(at)) {
        db.prepare(`INSERT OR IGNORE INTO center_answers(thread,turnId,itemId,chat,target,body,created)
          VALUES(?,?,?,?,?,?,?)`).run(j.thread,turnId,final.id,j.chat,j.target,final.text,at);
        answerId = db.prepare(`SELECT id FROM center_answers WHERE thread=? AND turnId=? AND itemId=?
          AND chat=? AND target=? AND body=?`).get(j.thread,turnId,final.id,j.chat,j.target,final.text)?.id || null;
      }
      if (!answerId) state='unknown';
    }
    if (j.answerId && !answerId) {db.exec('ROLLBACK');return;}
    if(answerId) {
      db.prepare(`INSERT INTO center_checks(delivery,verifiedAnswer,previousAnswer) VALUES(?,?,?)
        ON CONFLICT(delivery) DO UPDATE SET verifiedAnswer=excluded.verifiedAnswer,
        previousAnswer=coalesce(center_checks.previousAnswer,excluded.previousAnswer),cursor=NULL`)
        .run(j.id,answerId,j.answerId!==answerId?j.answerId:null);
    }
    if (state!==j.state || (turnId && !j.turnId) || (answerId && answerId!==j.answerId)) {
      db.prepare(`UPDATE center_jobs SET state=?,turnId=coalesce(turnId,?),inputId=coalesce(inputId,?),
        body=coalesce(body,?),answerId=?,changed=?,seen=0 WHERE delivery=?`)
        .run(state,turnId??null,inputId??null,input??null,answerId,Date.now(),j.id);
    }
    db.exec('COMMIT');
  } catch(e) { db.exec('ROLLBACK'); throw e; }
}

async function sync(db,server=withServer) {
  importReceipts(db);
  const groups=Map.groupBy(pending(db),j=>j.thread);
  let checked=0,errors=0,reason;
  function failure(e) {
    errors++;
    const known=['TIMEOUT','STALE_TARGET','WRONG_THREAD_OR_CWD','AUTH','NETWORK','API','INCOMPLETE','CODEX_CLOSED','BUSY'];
    reason ||= known.includes(e.message)?e.message:'HISTORY';
  }
  if (!groups.size) return {checked,errors};
  const handled=new Set();
  try {
    await server(path.resolve(__dirname,'..'),async ({rpc})=>{
      for (const [threadId,jobs] of groups) {
        try {
          const meta=await rpc('thread/read',{threadId,includeTurns:false});
          // Existing receipts keep the original path. A later confirmed path
          // for this UUID permits reading history, never redirecting a packet.
          const profile={threadId,cwd:meta.thread?.cwd};
          verifyThread(meta.thread,profile);
          const verified=jobs.some(j=>j.cwd!==profile.cwd) && db.prepare("SELECT 1 FROM sqlite_master WHERE name='chat_choices'").get() && db.prepare('SELECT chat FROM chat_choices WHERE threadId=? AND cwd=? AND target IS NOT NULL')
            .all(threadId,profile.cwd).some(({chat})=>destination(db,chat)?.threadId===threadId);
          if (jobs.some(j=>!current(db,j.id) || (j.cwd!==profile.cwd && !verified))) throw Error('STALE_TARGET');
          // Check new and in-flight receipts at the head even if another
          // receipt in this thread is resuming an older history page.
          const batches=Map.groupBy(jobs,j=>j.inputId && j.turnId && j.cursor || '');
          for(const [,batch] of [...batches].sort(([a],[b])=>Number(!!a)-Number(!!b))){
            const {turns,oldest}=await history(db,rpc,threadId,batch);
            const check=await rpc('thread/read',{threadId,includeTurns:false});
            verifyThread(check.thread,profile);
            for(const j of batch){
              const pinned=j.inputId && turns.some(t=>t.id===j.turnId);
              if(j.cursor && (!oldest || pinned))db.prepare('UPDATE center_checks SET cursor=NULL WHERE delivery=?').run(j.id);
              const result=!pinned && oldest && oldest>=j.created-2000 ? {state:'unknown'} : match(j,turns,check.thread.status);
              apply(db,j,result);
            }
          }
          checked++;
        } catch (e) {
          failure(e);
          for (const j of jobs) apply(db,j,{state:'unknown'});
        }
        handled.add(threadId);
      }
    },undefined,24000);
  } catch (e) {
    // A failed initialization must not leave a stale "running" badge.
    for (const [threadId,jobs] of groups) if (!handled.has(threadId)) {
      failure(e);
      for (const j of jobs) apply(db,j,{state:'unknown'});
    }
  }
  return reason?{checked,errors,reason}:{checked,errors};
}

function display(row) {
  if (row.state) return row.state;
  if (row.status==='failed'||row.status==='rejected') return 'failed';
  return row.queueId && row.status==='queued' ? 'queued' : 'unknown';
}

function list(db,box,offset=0,cwd='') {
  const inbox = box==='in';
  const join = inbox?` JOIN center_answers a ON a.id=j.answerId
    AND j.delivery=(SELECT max(delivery) FROM center_jobs WHERE answerId=a.id) `:'';
  const where = cwd?' WHERE j.cwd=? ':'';
  // One final may close a task and its correction. Show it once, with
  // the latest receipt. Both links remain available in outgoing history.
  const order = inbox?'a.created DESC,a.id DESC':'j.created DESC,d.id DESC';
  const extra=inbox?'a.itemId,a.created AS received,a.seen AS opened,substr(a.body,1,180)':'substr(j.body,1,180)';
  const rows = db.prepare('SELECT '+fields+','+extra+' AS snippet'+source+join+where+
    ' ORDER BY '+order+' LIMIT 41 OFFSET ?').all(...(cwd?[cwd]:[]),offset);
  return {more:rows.length>40,rows:rows.slice(0,40).map(r=>({
    id:r.id,packetId:r.packetId,chat:r.chat,thread:r.thread,queueId:r.queueId,turnId:r.turnId,inputId:r.inputId,
    answerId:r.answerId,itemId:r.itemId,mode:r.mode,project:r.project||path.basename(r.cwd),cwd:r.cwd,
    time:inbox?r.received:r.created,state:display(r),snippet:r.snippet,unread:!(inbox?r.opened:r.seen)
  })),projects:db.prepare('SELECT DISTINCT cwd,project FROM center_jobs ORDER BY cwd').all(),
    counts:counts(db)};
}
function counts(db) {
  return {in:db.prepare('SELECT count(*) n FROM center_answers a WHERE seen=0 AND EXISTS(SELECT 1 FROM center_jobs j WHERE j.answerId=a.id)').get().n,
    out:db.prepare('SELECT count(*) n FROM center_jobs WHERE seen=0').get().n};
}

function validMessage(m) {
  if (m?.op==='boxRoute') return Object.keys(m).length===2 && typeof m.chat==='string' && uuid.test(m.chat);
  if (!m || typeof m!=='object' || !['boxSync','boxList','boxItem','boxRead','boxReturn','boxCounts'].includes(m.op)) return false;
  const allowed={boxSync:[],boxCounts:['chat','queueId'],boxList:['box','offset','cwd'],boxItem:['id','box','offset'],boxRead:['id','box'],boxReturn:['id']};
  if (Object.keys(m).some(k=>k!=='op'&&!allowed[m.op].includes(k))) return false;
  if(m.op==='boxCounts' && Object.keys(m).length>1 && !(typeof m.chat==='string' && uuid.test(m.chat) &&
      typeof m.queueId==='string' && uuid.test(m.queueId)))return false;
  if (allowed[m.op].includes('id') && !positive(m.id)) return false;
  if (allowed[m.op].includes('box') && !['in','out'].includes(m.box)) return false;
  if (m.offset!==undefined && (!Number.isSafeInteger(m.offset)||m.offset<0)) return false;
  return m.cwd===undefined || (typeof m.cwd==='string' && m.cwd.length<=4096);
}

async function request(db,m) {
  if (!validMessage(m)) throw Error('INVALID');
  if (m.op==='boxRoute') {
    const chosen=destination(db,m.chat);
    return chosen?.threadId ? {target:chosen.target,thread:chosen.threadId} : {};
  }
  if (m.op==='boxCounts') {
    if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='center_jobs'").get())return {in:0,out:0};
    const value=counts(db);
    if(m.queueId){
      const row=db.prepare(`SELECT j.state,d.status,q.queueId FROM center_jobs j
        JOIN deliveries d ON d.id=j.delivery JOIN queue_events q ON q.delivery=d.id
        WHERE d.chat=? AND q.queueId=?`).get(m.chat,m.queueId);
      if(row)value.delivery=display(row);
    }
    return value;
  }
  if (m.op==='boxSync') return {...await sync(db),counts:counts(db)};
  importReceipts(db);
  if (m.op==='boxList') return list(db,m.box,m.offset,m.cwd);
  if (m.op==='boxReturn') {
    const row=current(db,m.id);
    if (!row?.answerId || row.state!=='completed' || !uuid.test(row.chat) || !uuid.test(row.queueId) ||
        !db.prepare(`SELECT 1 FROM center_answers WHERE id=? AND chat=? AND target=? AND thread=? AND turnId=?`)
          .get(row.answerId,row.chat,row.target,row.thread,row.turnId)) throw Error('STALE_TARGET');
    const rank=db.prepare(`SELECT count(*) n FROM center_answers a JOIN center_answers target ON target.id=?
      WHERE EXISTS(SELECT 1 FROM center_jobs j WHERE j.answerId=a.id)
      AND (a.created>target.created OR (a.created=target.created AND a.id>target.id))`).get(row.answerId);
    return {chat:row.chat,packetId:row.packetId,thread:row.thread,turnId:row.turnId,queueId:row.queueId,inputId:row.inputId,answerId:row.answerId,offset:40*Math.floor(rank.n/40)};
  }
  const inbox=m.box==='in';
  const row=db.prepare(`SELECT j.answerId,a.itemId FROM center_jobs j LEFT JOIN center_answers a
    ON a.id=j.answerId WHERE j.delivery=?`).get(m.id);
  if (!row || (inbox && !row.answerId)) throw Error('NOT_FOUND');
  if (m.op==='boxRead') {
    if (inbox) db.prepare('UPDATE center_answers SET seen=1 WHERE id=?').run(row.answerId);
    else db.prepare('UPDATE center_jobs SET seen=1 WHERE delivery=?').run(m.id);
    return counts(db);
  }
  const column=inbox?'a.body':'j.body';
  const data=db.prepare(`SELECT substr(`+column+`,?,64000) AS text,length(`+column+`) AS total
    FROM center_jobs j LEFT JOIN center_answers a ON a.id=j.answerId WHERE j.delivery=?`).get((m.offset||0)+1,m.id);
  return {...data,itemId:row.itemId,answerId:row.answerId};
}
module.exports = {rememberJob,request,validMessage,sync,match,summarize};
