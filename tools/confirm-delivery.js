'use strict';
// Local, explicit owner confirmation after seeing the message in Desktop.
// The extension has no operation for this. Never infer delivery from exit 0.
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');
const { uuid } = require('../agent/bridge');

function confirmSeen(db, thread, queueId) {
  if (!uuid.test(thread) || !uuid.test(queueId)) throw Error('INVALID');
  db.exec('BEGIN IMMEDIATE');
  try {
    const now = Date.now();
    const change = db.prepare("UPDATE deliveries SET status='delivered',updated=? WHERE thread=? AND status='queued' " +
      'AND id=(SELECT delivery FROM queue_events WHERE queueId=? AND exitCode=0 AND confirmedAt IS NULL)')
      .run(now,thread,queueId);
    if (change.changes !== 1) throw Error('NO_MATCH');
    db.prepare('UPDATE queue_events SET confirmedAt=? WHERE queueId=?').run(now,queueId);
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

if (require.main === module) {
  const [flag, thread, id, ...extra] = process.argv.slice(2);
  const file = path.resolve(__dirname, '../.local/bridge.sqlite');
  if (flag !== '--seen' || !uuid.test(thread) || !uuid.test(id) || extra.length || !fs.existsSync(file)) {
    console.error('Only after seeing the message in Desktop: --seen <thread UUID> <queue UUID>');
    process.exitCode = 2;
  } else {
    const db = new DatabaseSync(file);
    try { confirmSeen(db,thread,id); console.log('Доставлено · подтверждено владельцем · ' + id); }
    catch { console.error('Подтверждение не записано. Проверь оба ID и состояние очереди CoBr.'); process.exitCode = 1; }
    finally { db.close(); }
  }
}
module.exports = { confirmSeen };
