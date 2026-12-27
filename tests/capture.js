'use strict';
// Offline DOM regressions in Edge. No model calls, credentials or extension changes.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const ext = require('./extension-dir');
const capture = vm.runInNewContext(fs.readFileSync(path.join(ext, 'capture.js'), 'utf8') + '\ncapture');
const manifest = require(path.join(ext,'manifest.json'));
const url = 'https://chatgpt.com/c/00000000-0000-0000-0000-000000000011';
const reply = body => '<li data-message-role="assistant"><div data-assistant-markdown-root>' + body + '</div></li>';
const user = '<li data-message-role="user">USER INPUT</li>';
const fenced = body=>'\x60\x60\x60\n'+body+'\n\x60\x60\x60';
const wholeBlock=fenced('CODEX TASK COPY BLOCK\nA\n  B\n\nC');
const block = '<pre><code>CODEX TASK COPY BLOCK\nA\n  B\n\nC</code></pre>';
async function run() {
  for (const n of [16, 32, 48, 128]) {
    assert.equal(manifest.icons[n], manifest.action.default_icon[n]);
    const bytes = fs.readFileSync(path.join(ext, manifest.icons[n]));
    assert.equal(bytes.toString('hex', 0, 8), '89504e470d0a1a0a');
    assert.equal(bytes.readUInt32BE(16), n);
    assert.equal(bytes.readUInt32BE(20), n);
  }
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true
  });
  try {
    const page = await browser.newPage();
    await page.route('**/*', r => r.fulfill({ contentType: 'text/html', body: '<main></main>' }));
    await page.goto(url);
    await page.setContent('<main><article data-turn-key="pair"><div data-user-transcript>голос Ω</div>' +
      '<div data-message-role="assistant"><div data-voice-transcript>ответ ✨</div></div></article></main>');
    const pairList=await page.evaluate(capture,{list:true});
    assert.deepEqual(pairList.messages.map(m=>[m.author,m.text]),[['user','голос Ω'],['assistant','ответ ✨']]);
    console.log('PASS voice transcript pair in source order');
    let compared = 0;
    async function check(label, html, expected, mutate) {
      await page.setContent('<title>++ Alpha ++ - ChatGPT</title><main>' + html + '</main>');
      if (mutate) await page.evaluate(mutate);
      const result = await page.evaluate(capture);
      if (expected.error) assert.deepEqual(result, expected);
      else {
        assert.equal(result.text, expected);
        assert.equal(result.title, '++ Alpha ++');
        const view = await page.evaluate(capture, { list:true });
        const final = view.messages?.findLast(m => m.author === 'assistant');
        assert.ok(final?.text.includes(expected), 'selector lost content: ' + label);
        compared++;
      }
      console.log('PASS', label);
    }
    const list = async (html, options) => {
      await page.setContent('<title>QA</title><main>' + html + '</main>');
      const result = await page.evaluate(capture, { list: true, ...options });
      assert.ok(!result.error, result.error);
      return result.messages;
    };
    const assignment='PROJECT: Demo\nENGINE: Model | REASONING: Light\nTASK: Проверить **Ω**';
    await check('plain language and inline task wrapper',reply('<p>Обычный текст</p><p><code>'+assignment+'</code></p>'),assignment);
    const literal='Обычный текст\nЗадание Codex\n  источник Ω';
    const toolbar='<div><span>Обычный текст</span><button>Копировать</button></div>';
    await check('code toolbar excluded, literal content preserved',reply(toolbar+'<pre><code>'+literal+'</code></pre>'),fenced(literal));
    const history = Array.from({length: 5}, (_, i) => user.replace('USER INPUT', 'U' + i) + reply('A' + i)).join('');
    const recent = await list(history);
    assert.deepEqual(recent.map(m => m.text), ['U2','A2','U3','A3','U4','A4']);
    const earlier = await list(history, { limit: 6, earlier: true });
    assert.equal(earlier.length, 10);
    assert.equal(new Set(earlier.map(m => m.key)).size, 10);
    assert.deepEqual(earlier.slice(-6), recent);
    console.log('PASS last 3 per author, older messages and stable keys');
    assert.deepEqual(await list(history,{whole:true}),earlier);
    const whole = () => page.evaluate(capture,{list:true,whole:true});
    for (const [html,error] of [
      [history + '<div data-virtualized-tail="true">…</div>','INCOMPLETE'],
      [history + '<button data-testid="stop-button">stop</button>','STREAM'],
      [reply('ю'.repeat(32768)),'CHAT_LIMIT']
    ]) {
      await page.setContent('<main>'+html+'</main>');
      assert.deepEqual(await whole(),{error});
    }
    console.log('PASS whole chat beyond last 6, incomplete, streaming, UTF-16 limit');
    const listPair = '<section data-turn-key="abc" data-talvt-turn-state="complete">' +
      '<div data-chatgpt-search-unit-key="abc:user"><p data-user-message-bubble>Далее 🌍</p></div>' +
      '<div data-chatgpt-search-unit-key="abc:assistant" data-chatgpt-search-message-ids="a1">' +
      '<div data-response-body="a1"><div data-markdown-text-style="assistant-message">' +
      '<h2>План</h2>' + block + '<table><tr><th>Я</th></tr><tr><td>Ё</td></tr></table>' +
      '<a href="https://example.org">Ссылка</a></div></div></div></section>';
    const both = await list(listPair);
    assert.deepEqual(both.map(m => m.author), ['user', 'assistant']);
    assert.equal(both[0].text, 'Далее 🌍');
    assert.ok(!Object.hasOwn(both[1],'task') && both[1].text.startsWith('## План') &&
      both[1].text.includes('CODEX TASK COPY BLOCK\nA\n  B\n\nC\n' + '\x60'.repeat(3)) &&
      both[1].text.includes('| Ё |') && both[1].text.includes('[Ссылка](https://example.org/)'));
    console.log('PASS pair, complete Markdown, fenced task, table, link and Unicode');
    const speech = await list('<div data-message-author-role="user"><div data-voice-transcript>Голос 1</div></div>' +
      '<div data-message-author-role="assistant"><div data-voice-transcript>Голос 2</div></div>' +
      '<div data-message-author-role="user"><div data-transcript-status="partial">incomplete</div></div>' +
      '<div data-phase="commentary" data-message-role="assistant">draft</div>' + reply('<div aria-busy="true">draft</div>'));
    assert.deepEqual(speech.map(m => [m.author,m.text]), [['user','Голос 1'],['assistant','Голос 2']]);
    assert.deepEqual((await list(user)).map(m => m.author), ['user']);
    assert.equal((await list('<div data-user-message-bubble>    A\n  Б\n\n😀</div>'))[0].text,'    A\n  Б\n\n😀');
    assert.deepEqual((await list(reply('done') + user + reply('draft') + '<button data-testid="stop-button">Stop</button>'))
      .map(m => m.text), ['done','USER INPUT']);
    console.log('PASS transcript, partial, commentary and streaming exclusion, user only');
    await check('intro and complete fenced code', user + reply('<p>intro</p>' + block), 'intro\n\n'+wholeBlock);
    await check('old DOM, hidden copy text and latest turn', reply('obsolete') +
      '<div data-message-author-role="assistant"><div class="markdown"><p>Last<br>line<button>skip</button></p>' +
      '<div hidden>skip</div></div></div>', 'Last\nline');
    await check('formatted prose, nested roots, fences and controls', reply(
      '<div data-assistant-markdown><h2>Plan</h2><ol start="3"><li><strong>One</strong></li><li>Two</li></ol>' +
      '<div><span data-message-content-controls>Copy</span><div>python</div><pre><code data-code-language="python">if x:\n    y()</code></pre></div></div>'),
    '## Plan\n\n3. **One**\n4. Two\n\n```python\nif x:\n    y()\n```');
    await check('display contents and voice transcript', '<div style="display:contents" data-message-role="assistant">' +
      '<div data-voice-transcript><div>Голос</div><div>Строка 2</div></div></div>', 'Голос\nСтрока 2');
    await check('delayed transcript', user, 'Voice final', () => {
      setTimeout(() => {
        const el = document.createElement('div');
        el.dataset.messageRole = 'assistant';
        const body = document.createElement('div');
        body.dataset.assistantTranscript = '';
        body.textContent = 'Voice final';
        el.append(body);
        document.querySelector('main').append(el);
      }, 260);
    });
    await check('stream completes after partial text', reply('<div aria-busy="true">draft</div>'), 'Complete', () => {
      setTimeout(() => {
        const el = document.querySelector('[aria-busy]');
        el.textContent = 'Complete';
        el.setAttribute('aria-busy', 'false');
      }, 710);
    });
    await check('late replacement restarts settle period', reply('start'), 'final', () => {
      setTimeout(() => { document.querySelector('[data-assistant-markdown-root]').textContent = 'final'; }, 310);
    });
    const ask = '<section data-chatgpt-search-unit-key="q:user" data-chatgpt-search-message-ids="u">' +
      '<h4 data-conversation-role="user">You</h4><div data-user-message-bubble>' + block + '</div></section>';
    const pair = (body, state = 'complete') => '<section data-turn-key="pair" data-talvt-turn-state="' + state +
      '">' + ask + '<i data-chatgpt-agent-turn-start hidden></i>' + body + '</section>';
    const md = text => '<div data-markdown-text-style="assistant-message">' + text + '</div>';
    const unit = body => '<section data-chatgpt-search-unit-key="q:assistant" data-chatgpt-search-message-ids="t a">' +
      '<h4 data-conversation-role="assistant">ChatGPT</h4>' + body + '</section>';
    const answer = text => '<div data-response-body="a">' + md(text) + '</div>';
    const note = '<div data-spacing="activity"><div data-response-body="t">' + md(block) + '</div></div>';
    const scroll = html => '<div style="max-height:48px;overflow-y:auto">' + html + '</div>';
    const writing = html => '<div class="tiptap ProseMirror" role="textbox" contenteditable="true">' + html + '</div>';
    const lines = ['CODEX TASK COPY BLOCK', 'PROJECT: Alpha', '', '  Объект 🌐', '\tстрока',
      ...Array.from({length: 107}, (_, i) => 'Line ' + i), 'КОНЕЦ'];
    const paragraphs = lines.map(line => '<p>' + (line || '<br class="ProseMirror-trailingBreak">') + '</p>').join('');
    const box = scroll('<button>Copy</button>' + writing(paragraphs + '<div hidden>skip</div>'));
    const area = '<textarea readonly>CODEX TASK COPY BLOCK\n  Пример\n\nEnd</textarea>';
    const diagnostics = vm.runInNewContext(fs.readFileSync(path.join(ext, 'diagnostics.js'), 'utf8') + '\ninspectStructure');
    await check('scrollable writing block, 113 lines, both ends, blank and indentation',
      pair(unit(answer('<p>intro</p>' + box + '<p>after</p>'))), 'intro\n\n'+lines.join('\n')+'\n\nafter');
    const structure = await page.evaluate(diagnostics);
    assert.equal(Object.keys(structure).length, 52);
    assert.deepEqual(structure.editableP, [113,113,113]);
    assert.deepEqual(structure.overflowP, [113,113,113]);
    assert.deepEqual(structure.assistantP, [115,115,115]);
    assert.deepEqual(structure.textbox, [1,1,1]);
    assert.deepEqual(structure.prose, [1,1,1]);
    assert.ok(!JSON.stringify(structure).includes('КОНЕЦ'));
    await check('plain scroll viewport', pair(unit(answer(scroll(paragraphs)))), lines.join('\n'));
    await check('scrollable role button, ignore toolbar', pair(unit(answer(
      '<div role="button" style="overflow:auto;max-height:48px"><button>Copy</button>' + paragraphs + '</div>'))), lines.join('\n'));
    await check('readonly area in response next to styled markdown', pair(unit(
      '<div data-response-body="a">' + md('') + scroll(area) + '</div>')), 'CODEX TASK COPY BLOCK\n  Пример\n\nEnd');
    await check('writing block without standard header', pair(unit(answer(scroll(writing(
      '<p>Проверь<br>строку</p><p><br></p><p>  Результат</p>'))))), 'Проверь\nстроку\n\n  Результат');
    await check('intro does not hide an unmarked writing block', pair(unit(answer(
      '<p>Введение</p>' + scroll(writing('<p>Задача</p><p>  шаг</p>')) + '<p>После</p>'))),
    'Введение\n\nЗадача\n  шаг\n\nПосле');
    await check('editor nested in a separate viewport', pair(unit(answer(
      scroll('<div contenteditable="true">' + paragraphs + '</div>')))), lines.join('\n'));
    await check('nested response editor is independent of wording', pair(unit(answer('<p>Ответ</p>' +
      scroll('<div contenteditable="true"><p>draft</p></div>')))), 'Ответ\n\ndraft');
    await check('nested pre in scroll is counted once', pair(unit(answer(scroll(block)))), wholeBlock);
    await check('only final assistant box, no user box or interim', pair(note + unit(answer(area))).replace(block, box),
      'CODEX TASK COPY BLOCK\n  Пример\n\nEnd');
    await check('late editor replacement resets stable interval', pair(unit(answer(box))), lines.slice(0,-1).concat('Готово').join('\n'), () => {
      setTimeout(() => { document.querySelector('.ProseMirror p:last-of-type').textContent = 'Готово'; }, 230);
    });
    await check('pre and writing block stay together', pair(unit(answer(box + block))), lines.join('\n')+'\n\n'+wholeBlock);
    await check('two writing blocks', pair(unit(answer(box + area))), lines.join('\n')+'\n\nCODEX TASK COPY BLOCK\n  Пример\n\nEnd');
    await check('paired roles: ignore previous turn, user, commentary and hidden copy',
      reply('earlier') + pair(note + unit(answer('Итог 🚀'))) + '<div hidden>' + user + '</div>', 'Итог 🚀');
    await check('virtual rows: matching body in sibling', pair(unit('') + note + answer('Only final')), 'Only final');
    await check('turn id and heading without unit', '<article data-turn-id="1"><h5 data-conversation-role="assistant">AI</h5>' +
      answer('New') + '</article>', 'New');
    await check('legacy turn id and role', '<div data-turn-id="2" data-turn="assistant"><div class="markdown">Done</div></div>', 'Done');
    await check('assistant style and completed body', pair(answer('Styled final')), 'Styled final');
    await check('mixed standalone layouts prefer newest role', unit(answer('old')) + reply('new'), 'new');
    await check('visible transcript owned by assistant', '<div data-conversation-role="assistant">' +
      '<div data-voice-transcript>Привет<br>🌐</div></div>', 'Привет\n🌐');
    await check('final transcript replaces a previous draft', pair(unit(answer('Draft')), 'in_progress'), 'Итог', () => {
      setTimeout(() => {
        const old = document.querySelector('[data-turn-key]');
        const fresh = old.cloneNode(true);
        fresh.dataset.talvtTurnState = 'complete';
        fresh.querySelector('[data-response-body]').textContent = 'Итог';
        old.replaceWith(fresh);
      }, 720);
    });
    await check('Markdown and Unicode', pair(unit(answer('<h1>План</h1><ol start="4"><li>One<ul><li>子</li></ul></li></ol>' +
      '<table><tr><th>A</th><th>B</th></tr><tr><td>а|б</td><td>1<br>2</td></tr></table>' +
      '<p><a href="https://example.org/a(b)">link</a> <code>x`y</code></p>' +
      '<pre><button>Skip</button><code class="language-js">\tcode  \n\n    ```\n</code></pre>'))),
    '# План\n\n4. One\n\n   - 子\n\n| A | B |\n| --- | --- |\n| а\\|б | 1<br>2 |\n\n[link](https://example.org/a%28b%29) ``x`y``\n\n````js\n\tcode  \n\n    ```\n````');
    await check('diagnostic page', pair(unit(answer('INSIDE_MESSAGE'))), 'INSIDE_MESSAGE');
    const counts = await page.evaluate(diagnostics);
    assert.deepEqual(counts.matched, [1, 1, 1]);
    assert.deepEqual(counts.old, [0, 0, 0]);
    assert.deepEqual(counts.nestedStyle, [1, 1, 1]);
    assert.ok(Object.values(counts).every(v => v.length === 3 && v.every(Number.isSafeInteger)));
    assert.ok(!JSON.stringify(counts).includes('INSIDE_MESSAGE'));
    console.log('PASS counts only');
    await check('editor lines preserve tabs and empty rows', pair(unit(answer(
      '<div data-is-code-block-view="true"><button>copy</button><div class="cm-content">' +
      '<div class="cm-line">CODEX TASK COPY BLOCK</div><div class="cm-line"><br></div>' +
      '<div class="cm-line">\tстрока</div></div></div>'))), fenced('CODEX TASK COPY BLOCK\n\n\tстрока'));
    await check('heading and voice transcript in adjacent rows', '<section data-turn-key="v">' +
      '<h4 data-conversation-role="assistant">Voice</h4><div data-voice-transcript>Голос 🖐</div></section>', 'Голос 🖐');
    await check('previous group replaced by hydrated answer', reply('older') + pair(note + unit('')), 'Hydrated', () => {
      setTimeout(() => {
        const final = document.createElement('div');
        final.dataset.responseBody = 'a';
        final.textContent = 'Hydrated';
        document.querySelector('[data-chatgpt-search-unit-key$=":assistant"]').append(final);
      }, 830);
    });
    await check('outer key with nested state and two user/assistant rows',
      '<section data-turn-key="outer"><div data-talvt-turn-state="complete">' + ask + unit(answer('Готово')) +
      '</div></section>', 'Готово');
    await check('virtualization never regresses to older message', pair(unit(answer('older'))).replace('key="pair"', 'key="old"') +
      pair(unit(answer('draft')), 'in_progress'), { error: 'INCOMPLETE' }, () => {
      setTimeout(() => document.querySelector('[data-turn-key="pair"]').remove(), 240);
    });
    await check('untrusted links reduce to labels', reply('<p><a href="javascript:void(0)">red</a> ' +
      '<a href="https://example.org/path?sig=example">blue</a></p>'), 'red blue');
    const rejectCases = [
      ['editable user form, message controls, composer and hidden box', pair(unit(answer(
        '<form>' + box + '</form><div data-message-content-controls>' + area + '</div>' +
        '<div id="prompt-textarea">' + box + '</div><div hidden>' + box + '</div>'))), 'EMPTY_BODY'],
      ['writable textarea is not an answer', pair(unit(answer(scroll(area.replace(' readonly',''))))), 'EMPTY_BODY'],
      ['bare editable draft is not an answer', pair(unit(answer('<div contenteditable="true">draft</div>'))), 'EMPTY_BODY'],
      ['user task box only', pair('').replace(block, box), 'WAIT_REPLY'],
      ['unverified box outside answer', pair(unit(answer('')) + box), 'EMPTY_BODY'],
      ['still streaming editor', pair(unit(answer(box)), 'in_progress'), 'STREAM'],
      ['partly mounted editor', pair(unit(answer(box.replace('КОНЕЦ', '<span data-skeleton>...</span>')))), 'INCOMPLETE'],
      ['user markdown with assistant style', reply('older') + pair('<div data-user-message-bubble>' +
        answer('question') + '</div>'), 'WAIT_REPLY'],
      ['wrong response ID', pair(unit(answer('draft').replace('body="a"', 'body="x"'))), 'OWNERSHIP'],
      ['two possible bodies', pair(unit(answer('1') + answer('2'))), 'AMBIGUOUS'],
      ['activity alone', pair(note), 'NO_FINAL'],
      ['streaming with stable text', pair(unit(answer('draft')), 'in_progress'), 'STREAM'],
      ['user ID conflicts', pair(unit(answer('bad')).replace('ids="t a"', 'ids="u a"')), 'OWNERSHIP'],
      ['user ID on sibling with no assistant unit', pair(answer('bad').replace('body="a"', 'body="u"')), 'OWNERSHIP'],
      ['user heading alone cannot own an answer', '<section data-turn-key="key" data-talvt-turn-state="complete">' +
        '<h5 data-conversation-role="user">Me</h5>' + answer('bad') + '</section>', 'WAIT_REPLY'],
      ['newer unmatched body cannot revive old match', pair(unit(answer('old')) +
        answer('other').replace('body="a"', 'body="other"')), 'OWNERSHIP'],
      ['partial editor', pair(unit(answer('<pre>partial<span class="cm-gap"></span></pre>'))), 'INCOMPLETE'],
      ['no last mounted row', reply('old') + '<div data-virtualized-tail="true"></div>', 'INCOMPLETE'],
      ['unowned live captions', reply('old') + '<div data-voice-transcript>live</div>', 'NO_BODY'],
      ['user transcript', '<div data-conversation-role="user"><div data-voice-transcript>user</div></div>', 'WAIT_REPLY'],
      ['unknown new turn', reply('old') + '<div data-turn-key="unknown">loading</div>', 'NO_ROLE'],
      ['explicit non-final transcript', '<div data-conversation-role="assistant">' +
        '<div data-voice-transcript data-is-final="false">in progress</div></div>', 'STREAM'],
      ['older message followed by bare commentary', reply('old') + '<div data-message-phase="commentary">draft</div>', 'NO_FINAL'],
      ['older reply with pending user', pair(unit(answer('old'))) + pair(''), 'WAIT_REPLY'],
      ['user owns fake assistant', '<div data-message-role="user">' + reply('user copy') + '</div>', 'WAIT_REPLY'],
      ['two active conversations', reply('old') + '</main><main>' + pair(unit(answer('other'))), 'AMBIGUOUS'],
      ['no final text after activity', pair(unit('') + '<div data-phase="commentary">' + answer('draft') + '</div>'), 'NO_FINAL']
    ];
    for (let i = 0; i < rejectCases.length; i += 5) {
      await Promise.all(rejectCases.slice(i, i + 5).map(async ([label, html, error]) => {
        const probe = await browser.newPage();
        try {
          await probe.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<main>' + html + '</main>' }));
          await probe.goto(url);
          const result = await probe.evaluate(capture);
          assert.deepEqual(result, { error }, label);
          console.log('PASS', label);
        } finally { await probe.close(); }
      }));
    }
    await check('explicit voice author without a role wrapper', '<div data-assistant-transcript>Результат ✓</div>', 'Результат ✓');
    await check('multiple tasks', reply(block + block), wholeBlock+'\n\n'+wholeBlock);
    await check('no fallback to older turn', reply('old') + user, { error: 'WAIT_REPLY' });
    await check('no role inference', '<div class="markdown">unknown</div>', { error: 'NO_ROLE' });
    await check('no guess from empty assistant', reply('old') + reply(''), { error: 'EMPTY_BODY' });
    await check('stream not complete', reply('draft') + '<button data-testid="stop-button">Stop</button>', { error: 'STREAM' });
    await check('route changed during capture', reply('old'), { error: 'CHANGED' }, () => {
      setTimeout(() => history.replaceState(null, '', '/c/00000000-0000-0000-0000-000000000099'), 130);
    });
    console.log('Selector compared with completed legacy captures', compared);
  } finally { await browser.close(); }
}
run().catch(e => { console.error(e.message.slice(0, 500)); process.exitCode = 1; });
