'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const code = fs.readFileSync(path.join(require('./extension-dir'),'blocks.js'),'utf8');
const {markdownBlocks,selectedMarkdown} = vm.runInNewContext(code+'\n({markdownBlocks,selectedMarkdown})');

test('separate headings, paragraphs, list, table and nested code fences',()=>{
  const f = '\x60'.repeat(4);
  const expected = ['## План','Обсуждение','- [документ](https://example.org/)\n- Б',
    '| A | B |\n| --- | --- |\n| 1 | 2 |',f+'js\n  a()\n\n\x60\x60\x60\n# not a heading\n\n'+f,'Вывод'];
  const text = expected.join('\n\n');
  const ranges = markdownBlocks(text);
  assert.deepEqual(Array.from(ranges,([a,b])=>text.slice(a,b)),expected);
  assert.equal(selectedMarkdown(text,ranges),text);
  assert.equal(selectedMarkdown(text,[ranges[4],ranges[0],ranges[2]]),[expected[0],expected[2],expected[4]].join('\n\n'));
});
test('merge overlapping and repeated Unicode fragments without copying omissions',()=>{
  const text = '🧪 🌐 ABC\n\nпропустить\n\nКОНЕЦ';
  assert.equal(selectedMarkdown(text,[[text.length-5,text.length],[3,8],[0,5],[3,8]]),'🧪 🌐 AB\n\nКОНЕЦ');
  assert.equal(selectedMarkdown('a\n\n\nb',[[0,1],[4,5]]),'a\n\n\nb');
});
test('whitespace and empty paragraphs cannot create phantom blocks',()=>{
  assert.equal(markdownBlocks(' \n\n\t ').length,0);
  const text = '  ~~~txt\n\n  foo\n  ~~~\n\n# Title\nBody';
  assert.deepEqual(Array.from(markdownBlocks(text),([a,b])=>text.slice(a,b)),['  ~~~txt\n\n  foo\n  ~~~','# Title','Body']);
});
