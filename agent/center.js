'use strict';
const path = require('node:path');
const { digest, uuid } = require('./bridge');
const { verifyThread, withServer } = require('./codex');

// Keep queue receipts authoritative. Reading a result never rewrites a receipt,
// triggers a new turn, acknowledges delivery or alters an existing binding.
function setup(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS center_jobs(
    delivery INTEGER PRIMARY KEY REFERENCES deliveries(id),project TEXT,cwd TEXT,stamp TEXT,
    created INTEGER NOT NULL,body TEXT,state TEXT,turnId TEXT,inputId TEXT,
    answerId INTEGER,changed INTEGER NOT NULL,seen INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS center_answers(
    id INTEGER PRIMARY KEY,thread TEXT NOT NULL,turnId TEXT NOT NULL,itemId TEXT NOT NULL,
    chat TEXT NOT NULL,target TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,
    seen INTEGER NOT NULL DEFAULT 0,UNIQUE(thread,turnId),UNIQUE(thread,itemId));
    CREATE INDEX IF NOT EXISTS center_pending ON center_jobs(answerId,state);`);
}

function rememberJob(db,id,profile,text,chat,manual) {
  setup(db);
  const row = manual ? db.prepare('SELECT stamp FROM destinations WHERE target=? AND threadId=? AND cwd=? AND selection IS NOT NULL')
    .get(profile.key,profile.threadId,profile.cwd) : db.prepare('SELECT stamp FROM binding_details WHERE chat=? AND threadId=? AND cwd=?')
    .get(chat,profile.threadId,profile.cwd);
  if (!row) throw Error('STALE_TARGET');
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
  LEFT JOIN queue_events q ON q.delivery=d.id `;
const bound = ` LEFT JOIN destinations z ON z.target=d.target AND z.threadId=d.thread AND z.stamp=j.stamp AND z.cwd=j.cwd
  LEFT JOIN bindings b ON b.chat=d.chat AND b.target=d.target
  LEFT JOIN binding_details x ON x.chat=d.chat AND x.threadId=d.thread AND x.cwd=j.cwd AND x.stamp=j.stamp
  LEFT JOIN project_routes m ON m.threadId=d.thread `;
const valid = '(z.target IS NOT NULL OR (b.target IS NOT NULL AND x.chat IS NOT NULL)) AND (m.cwd IS NULL OR m.cwd=j.cwd)';
const fields = `d.id,d.chat,d.target,d.thread,d.mode,d.status,d.hash,d.updated,q.queueId,
  j.project,j.cwd,j.created,j.changed,j.state,j.inputId,j.turnId,j.answerId,j.seen`;

function current(db,id) {
  return db.prepare('SELECT '+fields+source+bound+' WHERE '+valid+' AND d.id=?').get(id);
}

function pending(db) {
  return db.prepare('SELECT '+fields+source+bound+` WHERE `+valid+` AND q.queueId IS NOT NULL
    AND d.status IN ('queued','delivered') AND j.answerId IS NULL
    AND coalesce(j.state,'') != 'failed' ORDER BY d.id DESC`).all()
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
      finals.push({id:i.id,position,text:i.text,at:i.completedAtMs});
    }
  }
  return {id:t.id,status:t.status,inputs,finals,end:t.completedAt*1000};
}

async function history(rpc,thread,jobs) {
  const from = Math.min(...jobs.map(j=>j.created))-2000;
  const turns = [];
  let cursor;
  // A queued correction can land in a turn that began before the receipt.
  // Require coverage through the start of that turn, never just the latest reply.
  for (let n=0;n<20;n++) {
    const page = await rpc('thread/turns/list',{threadId:thread,itemsView:'full',sortDirection:'desc',limit:5,cursor});
    for (const t of page.data) {
      if (positive(t.completedAt) && t.completedAt*1000 < from) return turns;
      turns.push(summarize(t,thread));
    }
    if (!page.nextCursor) return turns;
    if (page.nextCursor===cursor) break;
    cursor=page.nextCursor;
  }
  throw Error('INCOMPLETE');
}

function match(j,turns,status) {
  const matches = [];
  for (const t of turns) for (const input of t.inputs) {
    if (input.hash === j.hash && positive(input.at) && input.at >= j.created-2000) matches.push({t,input});
  }
  if (!matches.length) return {state:j.turnId?'unknown':null};
  if (matches.length!==1) return {state:'unknown'};
  const {t,input} = matches[0];
  if (!input.id || (j.turnId && (j.turnId!==t.id || j.inputId!==input.id))) return {state:'unknown'};
  const link = {turnId:t.id,inputId:input.id,input:input.text};
  if (['failed','interrupted'].includes(t.status)) return {...link,state:'failed'};
  if (t.status==='inProgress' && status?.type==='active') {
    const decision = status.activeFlags?.some(x=>['waitingOnApproval','waitingOnUserInput'].includes(x));
    return {...link,state:decision?'decision':'running'};
  }
  const final = t.finals[0];
  if (t.status!=='completed' || t.finals.length!==1 || final.position<=input.position ||
      (positive(final.at) && final.at<input.at)) return {...link,state:'unknown'};
  return {...link,state:'completed',final,at:positive(final.at)?final.at:t.end,inputs:t.inputs};
}

function apply(db,job,result) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const j = current(db,job.id);
    if (!j || j.queueId!==job.queueId || j.answerId || j.state==='failed') {
      db.exec('ROLLBACK');
      return;
    }
    let {state,turnId,inputId,final,input,at} = result;
    let answerId = null;
    if (final) {
      // A single turn may include a manual prompt followed by a queued
      // correction, or multiple receipts. Never share an answer across chats.
      const related = db.prepare('SELECT d.chat,d.target,d.hash,j.created'+source+' WHERE d.thread=? AND q.queueId IS NOT NULL').all(j.thread);
      const others = related.some(r=>result.inputs.some(i=>i.hash===r.hash) && (r.chat!==j.chat || r.target!==j.target));
      const later = result.inputs.slice(result.inputs.findIndex(i=>i.id===inputId)+1);
      const unlinked = later.some(i=>!positive(i.at) || !related.some(r=>
        r.chat===j.chat && r.target===j.target && r.hash===i.hash && i.at>=r.created-2000));
      const manual = db.prepare('SELECT 1 FROM destinations z JOIN center_jobs j ON j.stamp=z.stamp WHERE j.delivery=?').get(j.id);
      const another = !manual && db.prepare('SELECT 1 FROM binding_details WHERE threadId=? AND chat<>?').get(j.thread,j.chat);
      if (!others && !unlinked && !another && positive(at)) {
        db.prepare(`INSERT OR IGNORE INTO center_answers(thread,turnId,itemId,chat,target,body,created)
          VALUES(?,?,?,?,?,?,?)`).run(j.thread,turnId,final.id,j.chat,j.target,final.text,at);
        answerId = db.prepare(`SELECT id FROM center_answers WHERE thread=? AND turnId=? AND itemId=?
          AND chat=? AND target=? AND body=?`).get(j.thread,turnId,final.id,j.chat,j.target,final.text)?.id || null;
      }
      if (!answerId) state='unknown';
    }
    if (state!==j.state || (turnId && !j.turnId)) {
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
  let checked=0,errors=0;
  if (!groups.size) return {checked,errors};
  const handled=new Set();
  try {
    await server(path.resolve(__dirname,'..'),async ({rpc})=>{
      for (const [threadId,jobs] of groups) {
        try {
          const profile={threadId,cwd:jobs[0].cwd};
          if (jobs.some(j=>j.cwd!==profile.cwd || !current(db,j.id))) throw Error('STALE_TARGET');
          const meta=await rpc('thread/read',{threadId,includeTurns:false});
          verifyThread(meta.thread,profile);
          const turns=await history(rpc,threadId,jobs);
          const check=await rpc('thread/read',{threadId,includeTurns:false});
          verifyThread(check.thread,profile);
          for (const j of jobs) apply(db,j,match(j,turns,check.thread.status));
          checked++;
        } catch {
          errors++;
          for (const j of jobs) apply(db,j,{state:'unknown'});
        }
        handled.add(threadId);
      }
    },undefined,24000);
  } catch {
    // A failed initialization must not leave a stale "running" badge.
    for (const [threadId,jobs] of groups) if (!handled.has(threadId)) {
      errors++;
      for (const j of jobs) apply(db,j,{state:'unknown'});
    }
  }
  return {checked,errors};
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
    id:r.id,chat:r.chat,thread:r.thread,queueId:r.queueId,turnId:r.turnId,inputId:r.inputId,
    answerId:r.answerId,itemId:r.itemId,mode:r.mode,project:r.project||path.basename(r.cwd),cwd:r.cwd,
    time:inbox?r.received:r.created,state:display(r),snippet:r.snippet,unread:!(inbox?r.opened:r.seen)
  })),projects:db.prepare('SELECT DISTINCT cwd,project FROM center_jobs ORDER BY cwd').all(),
    counts:counts(db)};
}
function counts(db) {
  return {in:db.prepare('SELECT count(*) n FROM center_answers WHERE seen=0').get().n,
    out:db.prepare('SELECT count(*) n FROM center_jobs WHERE seen=0').get().n};
}

function validMessage(m) {
  if (m?.op==='boxRoute') return Object.keys(m).length===2 && typeof m.chat==='string' && uuid.test(m.chat);
  if (!m || typeof m!=='object' || !['boxSync','boxList','boxItem','boxRead','boxReturn','boxCounts'].includes(m.op)) return false;
  const allowed={boxSync:[],boxCounts:[],boxList:['box','offset','cwd'],boxItem:['id','box','offset'],boxRead:['id','box'],boxReturn:['id']};
  if (Object.keys(m).some(k=>k!=='op'&&!allowed[m.op].includes(k))) return false;
  if (allowed[m.op].includes('id') && !positive(m.id)) return false;
  if (allowed[m.op].includes('box') && !['in','out'].includes(m.box)) return false;
  if (m.offset!==undefined && (!Number.isSafeInteger(m.offset)||m.offset<0)) return false;
  return m.cwd===undefined || (typeof m.cwd==='string' && m.cwd.length<=4096);
}

async function request(db,m) {
  if (!validMessage(m)) throw Error('INVALID');
  if (m.op==='boxRoute') return db.prepare('SELECT b.target,x.threadId AS thread FROM bindings b JOIN binding_details x USING(chat) WHERE b.chat=?').get(m.chat)||{};
  if (m.op==='boxCounts') return db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='center_jobs'").get()
    ? counts(db) : {in:0,out:0};
  if (m.op==='boxSync') return {...await sync(db),counts:counts(db)};
  importReceipts(db);
  if (m.op==='boxList') return list(db,m.box,m.offset,m.cwd);
  if (m.op==='boxReturn') {
    const row=current(db,m.id);
    if (!row?.answerId || row.state!=='completed' || !uuid.test(row.chat)) throw Error('STALE_TARGET');
    const rank=db.prepare(`SELECT count(*) n FROM center_answers a JOIN center_answers target ON target.id=?
      WHERE a.created>target.created OR (a.created=target.created AND a.id>target.id)`).get(row.answerId);
    return {chat:row.chat,answerId:row.answerId,offset:40*Math.floor(rank.n/40)};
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
