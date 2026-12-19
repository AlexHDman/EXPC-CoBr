'use strict';

// Run locally with the exact root thread ID and both absolute directories.
// No chat binding, turn, new thread or fallback to a title search.
const fs = require('node:fs');
const path = require('node:path');
const { openStore, profilesFrom, uuid } = require('../agent/bridge');
const { mapProject } = require('../agent/catalog');
const { withServer } = require('../agent/codex');
const root = path.resolve(__dirname, '..');
const local = path.join(root, '.local');

async function run() {
  const [threadId, from, to] = process.argv.slice(2);
  if (process.argv.length !== 5 || !uuid.test(threadId)) {
    throw Error('Usage: node tools/map-project.js THREAD_ID OLD_DIRECTORY NEW_DIRECTORY');
  }
  const file = path.join(local, 'profiles.json');
  const input = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) : [];
  const configured = Array.isArray(input) && !input.length ? [] : profilesFrom(input);
  const db = openStore(path.join(local, 'bridge.sqlite'));
  try {
    const result = await withServer(root, ({ rpc }) => mapProject(db, configured, rpc, threadId, from, to),
      undefined, 45000);
    console.log('Verified', result.threadId.slice(-8), result.cwd);
  } finally { db.close(); }
}

run().catch(err => {
  console.error(/^(?:[A-Z_]+|RPC_[a-z/]+_-?\d+|Usage: node tools\/map-project.js .+)$/.test(err.message)
    ? err.message : 'MAPPING_FAILED');
  process.exitCode = 1;
});
