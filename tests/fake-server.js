'use strict';
// Invoked by the native test in its disposable Alpha folder only.
const assert = require('node:assert/strict');
const { threadId, cwd } = require('../.local/profiles.json')[0];
assert.equal(process.cwd(),cwd);
const thread = { id:threadId,sessionId:threadId,cwd,status:{type:'idle'} };
const turnId = 'turn-one';
function write(data) { console.log(JSON.stringify(data)); }
require('node:readline').createInterface({input:process.stdin}).on('line', line => {
  const {id,method,params} = JSON.parse(line);
  if (method === 'initialized') return;
  if (method !== 'initialize') assert.equal(params.threadId,threadId);
  if (method === 'thread/turns/list') {
    assert.equal(params.itemsView, 'notLoaded');
    assert.equal(params.sortDirection, 'desc');
    assert.equal(params.limit, 1);
    return write({ id, result:{ data:[{ id:turnId, status:'completed' }] } });
  }
  if (method === 'turn/start') {
    if (params.input[0].text === 'После завершения') {
      const next = 'turn-two';
      write({id,result:{turn:{id:next}}});
      write({method:'item/completed',params:{threadId,turnId:next,item:{type:'agentMessage',text:'second'}}});
      return write({method:'turn/completed',params:{threadId,turn:{id:next,status:'completed'}}});
    }
    assert.equal(params.input[0].text,'test task');
    return write({id,result:{turn:{id:turnId}}});
  }
  if (method === 'turn/steer') {
    assert.equal(params.expectedTurnId,turnId);
    if (params.input[0].text === 'Отказ') return write({id,error:{code:-32600}});
    assert.equal(params.input[0].text,'Правка');
    write({id,result:{turnId}});
    write({method:'item/completed',params:{threadId,turnId,item:{type:'agentMessage',text:'accepted'}}});
    write({method:'turn/completed',params:{threadId,turn:{id:turnId,status:'completed'}}});
    return;
  }
  assert.ok(['initialize','thread/read','thread/resume'].includes(method));
  write({id,result:{thread,cwd,approvalPolicy:'on-request',sandbox:{type:'readOnly',networkAccess:false}}});
});
