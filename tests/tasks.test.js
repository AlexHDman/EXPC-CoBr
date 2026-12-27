'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const code = fs.readFileSync(path.join(require('./extension-dir'),'blocks.js'),'utf8');
const {taskPreviews,markdownBlocks,selectedMarkdown,messageBlocks} = vm.runInNewContext(
  code + '\n({taskPreviews,markdownBlocks,selectedMarkdown,messageBlocks})');
const tasks = text=>Array.from(taskPreviews(text),row=>Array.from(row));
const a = ['PROJECT: EXPC NewsBot, v0.3','ENGINE: 6.3 Astra | REASONING: Extra High','TASK: Editorial engine implementation'];
const news = a.join('\n');
const b = ['PROJECT: EXPC CoBr, v1.3',a[1],'TASK: Final light theme contrast refinement'];
const bridge = b.join('\n');
const fence = (s,lang='text',mark='\x60'.repeat(3)) => mark+lang+'\n'+s+'\n'+mark;

test('both owner samples and real three-line previews inside mixed Markdown',()=>{
  assert.deepEqual(tasks(news),[a]);
  assert.deepEqual(tasks('Обычный текст\n\n'+fence(news)+'\n\nКомментарий.'),[a]);
  assert.deepEqual(tasks('Обсуждение\n'+fence(bridge,'markdown','~~~~')+'\nИтог.'),[b]);
  assert.deepEqual(tasks('## **PROJECT:** EXPC NewsBot, v0.3\r\n\r\n- **ENGINE**: 6.3 Astra\r\n'+
    '- REASONING: Extra High\r\n### TASK: Editorial engine implementation'),[a]);
  assert.deepEqual(tasks('Проект: Проект Ω\nДвижок: 6.3\nЗадача: Сверить таблицу'),[
    ['PROJECT: Проект Ω','ENGINE: 6.3','TASK: Сверить таблицу']]);
});

test('legacy headings, former copy format and field order',()=>{
  assert.deepEqual(tasks('CODEX TASK COPY BLOCK\nСверь две темы.\nСохрани отчёт.\nSTOP'),
    [['CODEX TASK COPY BLOCK','Сверь две темы.','Сохрани отчёт.']]);
  assert.deepEqual(tasks('CODEX TASK COPY BLOCK\nPROJECT: Demo\nTASK ID / TITLE: Update\n'+
    'CURRENT ENGINE / MODEL: Astra\nCURRENT REASONING EFFORT: High'),
    [['PROJECT: Demo','ENGINE: Astra | REASONING: High','TASK: Update']]);
  for(const header of ['TASK | CoBr 1.0 | LIVE SYNC','TASK AMENDMENT — UI','CODEX TASK — CoBr 1.0','Задание для Codex']){
    assert.equal(tasks(header+'\n\nПроверь заголовок и сохрани снимок.').length,1);
  }
  assert.equal(tasks(news+'\n\nREQUIREMENTS\n- Report evidence.\nSTATUS | PASS/PARTIAL | STOP').length,1);
});

test('no report, code sample, unfinished header or ordinary conversation gets a badge',()=>{
  for (const s of [
    'Обычный текст','Мы обсуждали задание Codex и его версию.','CODEX TASK','TASK: drink water',
    'PROJECT: Demo\nENGINE: 6.3','Сравни этот код.\n'+fence('const task = 42;','js'),
    fence('const example = "\n'+news+'\n";','javascript'),fence('print("PROJECT: sample")','python'),
    'Пример кода:\n'+fence(news), 'Шаблон:\n'+news, 'STATUS | PASS\n'+news,
    'CODEX TASK — STATUS REPORT\nПроверки прошли.', news+'\nSTATUS: COMPLETED\nTests: 10/10',
    news+'\nChanges made\nSTATUS: PASS\nChecks complete.',
    'PROJECT: Demo\nTASK: Status report\nAll tests passed.',
    '## Отчёт Codex\n'+news, 'STATUS: PASS\nPROJECT: Demo\nTASK: Finished\nCOMMIT: abc'
  ]) assert.deepEqual(tasks(s),[],s);
});

test('plain task headers can be selected apart from adjacent discussion without changing the source',()=>{
  const mixed = ['Вводная',news,bridge,'Комментарий'].join('\n');
  const ranges = messageBlocks(mixed);
  assert.equal(ranges.length,4);
  assert.equal(selectedMarkdown(mixed,[ranges[1]]),news);
  assert.equal(selectedMarkdown(mixed,[ranges[2]]),bridge);
  assert.equal(selectedMarkdown(mixed,ranges),mixed);
  const wrapped=fence(mixed);
  assert.equal(messageBlocks(wrapped).length,1);
  assert.equal(selectedMarkdown(wrapped,messageBlocks(wrapped)),wrapped);
});

test('multiple tasks, separate code samples and unselected discussion stay distinct',()=>{
  assert.deepEqual(tasks(news+'\n\n'+bridge),[a,b]);
  const first=fence(news+'\n\n  **Файл** Ω\n\n  x = 1;');
  const second=fence(bridge,'md','~~~');
  const text=['До',first,'Лишний комментарий',fence('const a = 0;','ts'),second,'После'].join('\n\n');
  assert.deepEqual(tasks(text),[a,b]);
  const spans=markdownBlocks(text);
  assert.equal(selectedMarkdown(text,[spans[4]]),second);
  assert.equal(selectedMarkdown(text,[spans[4],spans[1]]),first+'\n\n'+second);
  assert.equal(selectedMarkdown(text,spans),text);
  assert.equal(selectedMarkdown('Обычный текст\nЗадание Codex',[[0,99]]),'Обычный текст\nЗадание Codex');
});

test('GenUI visual heading and copy block share a card, version and effort',()=>{
  const view='**PROJECT:** Example, v2.4\n**ENGINE:** Astra | **REASONING:** Medium\n**TASK:** Check Ω\n**EXECUTOR:** Codex | **MODE:** Test\n**STAGE:** QA';
  const body='PROJECT: Example\nVERSION: 2.4\nTASK: Check Ω\nENGINE: Astra\nREASONING: Medium\nEXECUTOR: Codex\nMODE: Test\nSTAGE: QA';
  const card=[['PROJECT: Example, v2.4','ENGINE: Astra | REASONING: Medium','TASK: Check Ω']];
  assert.deepEqual(tasks(view+'\n\n'+fence(body)),card);
  assert.deepEqual(tasks('Discussion\n'+fence(body)+'\nMore'),card);
  assert.deepEqual(tasks(view.replace('ENGINE','EN\u200bGINE')),card);
  assert.deepEqual(tasks('STATUS: PASS\n'+fence(body)),[]);
});

test('GenUI examples in numbered sections never become extra tasks or change payload',()=>{
  const header='PROJECT: Sample\nVERSION: 1.4\nTASK: Check header\nENGINE: Model\nREASONING: Medium\nEXECUTOR: Codex\nMODE: Test\nSTAGE: QA\nSTATUS: OWNER APPROVED';
  const full=fence(header+'\n01 | BASELINE\n02 | OBJECTIVE\n03 | IMPLEMENTATION\nPROJECT: old\n04 | VALIDATION\n'+news+'\n05 | DELIVERY\n06 | FINAL REPORT\nSTATUS: PASS / FAIL');
  assert.deepEqual(tasks(full),[['PROJECT: Sample, v1.4','ENGINE: Model | REASONING: Medium','TASK: Check header']]);
  assert.equal(selectedMarkdown(full,markdownBlocks(full)),full);
});
