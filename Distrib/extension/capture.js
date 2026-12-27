'use strict';

// executeScript serializes this function. No page hooks, storage, or page JS.
async function capture(options = {}) {
  const path = location.pathname;
  if (location.origin !== 'https://chatgpt.com') return { error: 'CHAT' };
  // The isolated reader has a lifetime tied to this exact panel request.
  // Closing the panel cancels even an in-progress whole-chat traversal.
  let cancelled = false;
  if (options.channel) {
    if (options.path !== path || document.hidden) return {error:'CHANGED'};
    const port = chrome.runtime.connect({name:options.channel});
    const ready = await new Promise(resolve=>{
      const timeout = setTimeout(()=>resolve(false),1500);
      port.onMessage.addListener(value=>{ clearTimeout(timeout); resolve(value === true); });
      port.onDisconnect.addListener(()=>{
        void chrome.runtime.lastError;
        cancelled = true;
        clearTimeout(timeout);
        resolve(false);
      });
    });
    if (!ready) { port.disconnect(); return {error:'CHANGED'}; }
  }
  const group = '[data-turn-key],[data-turn-id],[data-talvt-turn-state]';
  const units = '[data-chatgpt-search-unit-key]';
  const role = '[data-message-role],[data-message-author-role],[data-turn="assistant"],[data-turn="user"],[data-conversation-role]';
  const user = '[data-message-role="user"],[data-message-author-role="user"],[data-turn="user"],' +
    '[data-conversation-role="user"],[data-chatgpt-search-unit-key$=":user"],' +
    '[data-user-message-bubble],[data-user-transcript],.bg-user-message,.rich-text-user-turn';
  const assistantUnit = '[data-chatgpt-search-unit-key$=":assistant"]';
  const response = '[data-response-body]';
  const styled = '[data-markdown-text-style="assistant-message"]';
  const bodySelector = '[data-assistant-markdown-root],[data-assistant-markdown],.markdown,' + styled;
  const transcript = '[data-assistant-transcript],[data-voice-transcript],[data-message-content]';
  const interim = '[data-phase="commentary"],[data-message-phase="commentary"],[data-spacing="activity"],' +
    '[data-testid^="cot-"],[data-streaming-response-status],[data-message-role="tool"],[data-is-reasoning="true"]';
  const busy = '[aria-busy="true"],[data-is-streaming="true"],[data-streaming="true"],.result-streaming,' +
    '[data-is-final="false"],[data-transcript-status="partial"],[data-message-status="in_progress"],' +
    '[data-message-status="streaming"],[data-talvt-turn-state]:not([data-talvt-turn-state="complete"])';
  const incomplete = '[data-virtualized-placeholder],[data-placeholder="true"],[data-skeleton],.cm-gap,.cm-virtualLine';
  const hidden = '[hidden],[aria-hidden="true"],[inert],template';
  const editor = '[contenteditable="true"],[contenteditable="plaintext-only"],[contenteditable=""]';
  const ui = 'button,svg,script,style,input,select,nav,aside,form,[role="toolbar"],#prompt-textarea,' +
    '[data-testid*="composer"],[data-message-content-controls],[data-message-actions],[data-assistant-message-actions]';
  const controls = ui + ',[role="button"],textarea,' + editor;
  let skip = [controls, hidden, user, interim].join(',');
  const visible = el => {
    if (el.closest(hidden) || getComputedStyle(el).visibility === 'hidden') return false;
    return el.getClientRects().length > 0 || (getComputedStyle(el).display === 'contents' &&
      [...el.children].some(visible));
  };
  const all = (el, selector) => [...el.querySelectorAll(selector)].filter(visible);
  const within = (el, selector) => el.matches(selector) ? [el, ...all(el, selector)] : all(el, selector);
  const outer = nodes => nodes.filter(el => !nodes.some(other => other !== el && other.contains(el)));
  const after = (el, prior) => !!(prior.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
  const voice = '[data-assistant-transcript],[data-voice-transcript]';
  const signal = [group, role, user, assistantUnit, response, styled, voice, interim].join(',');
  const otherAuthor = ['data-message-author-role', 'data-message-role', 'data-conversation-role']
    .map(attr => '[' + attr + ']:not([' + attr + '="assistant"])').join(',');
  const ids = el => (el?.getAttribute('data-chatgpt-search-message-ids') || '').split(/[\s,]+/).filter(Boolean);

  // A turn may contain both authors. Resolve the newest mounted turn first,
  // then its final assistant branch. Never search backwards for a usable answer.
  function resolve(main, entries) {
    const tail = entries.at(-1);
    const turn = tail.closest(group);
    const area = turn || main;
    const markers = turn ? entries.filter(el => turn.contains(el)) : entries;
    const lastUser = markers.filter(el => el.matches(user)).at(-1);
    const later = el => !lastUser || after(el, lastUser);
    const authors = markers.filter(el => el.matches(role + ',' + assistantUnit) && !el.closest(skip) && later(el));
    const author = authors.at(-1);
    const unit = authors.filter(el => el.matches(assistantUnit) && (turn || el.contains(tail))).at(-1);
    if (tail.closest(user)) return { error: 'WAIT_REPLY' };
    if (tail.closest(busy) || area.closest(busy) || (turn && all(turn, busy).length)) return { error: 'STREAM' };
    if (turn && (turn.matches(incomplete) || all(turn, incomplete).length)) return { error: 'INCOMPLETE' };
    if (tail.closest(interim)) return { error: 'NO_FINAL' };
    if (author && !author.matches(assistantUnit)) {
      const d = author.dataset;
      if ((d.messageRole || d.messageAuthorRole || d.conversationRole || d.turn) !== 'assistant') {
        return { error: 'NO_ASSISTANT' };
      }
    }

    // Search metadata can belong to a sibling row. Join only within this pair.
    // A typed transcript identifies the assistant by itself. A generic
    // voice caption still requires a verified role or a conversation unit.
    const spoken = tail.closest('[data-assistant-transcript]');
    const owner = unit || author || (spoken && later(spoken) && !spoken.closest(skip) ? spoken : null);
    const keys = ids(unit);
    const foreign = markers.filter(el => el.matches('[data-chatgpt-search-unit-key$=":user"]')).flatMap(ids);
    let root = owner;
    if (unit?.hasAttribute('data-chatgpt-search-message-ids')) {
      if (!keys.length) return { error: 'NO_BODY' };
      if (keys.some(k => foreign.includes(k))) return { error: 'OWNERSHIP' };
      const bodies = markers.filter(el => el.matches(response) && later(el) && !el.closest(skip) &&
        keys.includes(el.dataset.responseBody) && (turn || unit.contains(el)) &&
        (!el.closest(units) || el.closest(units) === unit));
      if (bodies.length !== 1) return { error: bodies.length ? 'AMBIGUOUS' : 'OWNERSHIP' };
      root = bodies[0];
    } else if (turn && (!owner || (!owner.matches(bodySelector + ',' + transcript + ',' + response) &&
        !owner.querySelector(bodySelector + ',' + transcript + ',' + response)))) {
      // A role heading can precede a sibling answer. Style by itself in
      // unowned text or a user bubble is never an author declaration.
      const candidates = markers.filter(el => el.matches(response + ',' + styled + ',' + voice) &&
        !el.closest(skip) && later(el) && (!owner || after(el, owner)));
      const roots = outer(candidates);
      if (roots.length > 1) return { error: 'AMBIGUOUS' };
      const separate = !lastUser || lastUser.closest('[data-chatgpt-search-unit-key$=":user"]');
      if (roots.length && (owner || (separate && turn.dataset.talvtTurnState === 'complete' &&
          roots[0].matches(response) && within(roots[0], styled).length))) root = roots[0];
    }
    if (!root) return { error: lastUser ? 'WAIT_REPLY' : 'NO_ROLE' };
    if (root.closest(skip) || root.closest(otherAuthor) || root.closest(units + ':not(' + assistantUnit + ')') ||
        all(root, user).length) return { error: 'OWNERSHIP' };
    if (!turn && !root.contains(tail)) return { error: 'NO_BODY' };
    if (!root.contains(tail) && after(tail, root) && tail.matches(response + ',' + styled + ',' + voice)) {
      return { error: 'OWNERSHIP' };
    }
    if (root.closest(busy) || all(root, busy).length) return { error: 'STREAM' };
    if (root.matches(incomplete) || all(root, incomplete).length) return { error: 'INCOMPLETE' };
    const roots = selector => outer(within(root, selector).filter(el => !el.closest(skip)));
    const containers = roots(response);
    if (containers.length > 1) return { error: 'AMBIGUOUS' };
    if (containers.some(el => foreign.includes(el.dataset.responseBody))) return { error: 'OWNERSHIP' };
    let bodies = roots(bodySelector);
    if (!bodies.length) bodies = roots(transcript);
    if (!bodies.length && root.querySelector(writing) && owner && !root.querySelector(interim)) bodies=[root];
    if (!bodies.length && containers.length && !containers[0].querySelector(interim)) bodies = containers;
    if (!bodies.length) return { error: root.querySelector(interim) ? 'NO_FINAL' : 'NO_BODY' };
    if (containers.length && bodies.some(el => !containers[0].contains(el) && !el.contains(containers[0]))) {
      return { error: 'OWNERSHIP' };
    }
    if (bodies.some(el => el.closest(otherAuthor) || all(el, otherAuthor).some(n => !n.closest(interim)))) {
      return { error: 'OWNERSHIP' };
    }
    const message = JSON.stringify([tail.closest('[data-turn-key]')?.dataset.turnKey,
      tail.closest('[data-turn-id]')?.dataset.turnId, unit?.dataset.chatgptSearchUnitKey,
      owner?.dataset.messageId, owner?.id, containers[0]?.dataset.responseBody, keys]);
    return { bodies, message, boxRoot: containers[0] || (owner && root) };
  }

  const codeSelector = 'pre,.cm-content,[data-is-code-block-view="true"]';
  function codeText(el) {
    const lines = all(el, '.cm-line').filter(n => !n.closest(skip));
    if (lines.length) return lines.map(n => [...n.childNodes].filter(child => child.nodeName !== 'BR')
      .map(plain).join('')).join('\n');
    const code = all(el, 'code').find(n => !el.contains(n.closest(skip))) || el;
    function plain(n) {
      if (n.nodeType === Node.TEXT_NODE) return n.data;
      if (n.nodeType !== Node.ELEMENT_NODE || n.matches(skip) ||
          getComputedStyle(n).display === 'none' || getComputedStyle(n).visibility === 'hidden') return '';
      return n.tagName === 'BR' ? '\n' : [...n.childNodes].map(plain).join('');
    }
    // The enclosing document can itself be editable. Restrict exclusion
    // to descendants of this code node after its owner has been verified.
    return plain(code).replace(/\r\n?/g, '\n');
  }
  function fenceFor(s, min) {
    return '`'.repeat(Math.max(min, ...(s.match(/`+/g) || []).map(run => run.length + 1)));
  }

  function table(node) {
    const rows = [...node.rows].filter(visible).map(row => [...row.cells].filter(visible).map(cell =>
      format(cell).trim().replace(/\|/g, '\\|').replace(/\n+/g, '<br>')));
    if (!rows.length) return '';
    const width = Math.max(...rows.map(row => row.length));
    rows.splice(1, 0, Array(width).fill('---'));
    return '\n\n' + rows.map(row => '| ' + row.concat(Array(width - row.length).fill('')).join(' | ') + ' |').join('\n') + '\n\n';
  }

  // A writing block may be a sibling of the styled Markdown inside the same
  // response. Only its own outer control may be read, never arbitrary UI.
  const writing = '[data-writing-block],[data-testid*="writing-block"]';
  const boxSelector = '.ProseMirror,.tiptap,[role="textbox"],textarea[readonly],[role="button"],' +
    writing + ',' + editor + ',[class*="overflow-y"],[class*="overflow-auto"],[style*="overflow"]';
  function messageBoxes(root, codeNodes) {
    const result = new Map();
    if (!root) return result;
    const exclude = [ui, hidden, user, interim, otherAuthor, codeSelector, units + ':not(' + assistantUnit + ')'].join(',');
    const scrolls = el => /^(auto|scroll)$/.test(getComputedStyle(el).overflowY);
    const candidates = all(root, boxSelector).filter(el => {
      const documentBlock=el.closest(writing);
      const container=el.closest(response);
      if ((!root.matches(response) && (!documentBlock || !root.contains(documentBlock))) ||
          el.closest(exclude) || (container && container!==root) || el.querySelector(otherAuthor + ',' + response) ||
          (codeNodes.some(code => el.contains(code)) && !documentBlock) || el.parentElement.closest(editor)) return false;
      if (el.querySelector(incomplete)) return false;
      if (el.matches('textarea')) return el.readOnly;
      if (el.matches('[role="button"]')) return scrolls(el) && !!el.querySelector('p');
      if (el.matches(editor) && el.querySelector('p')) {
        for (let parent = el.parentElement; parent !== root; parent = parent.parentElement) {
          if (scrolls(parent)) return true;
        }
      }
      return scrolls(el) || el.closest(writing) || el.matches('.ProseMirror,.tiptap,[role="textbox"]');
    });
    // Nested scroll viewport and editor describe one task. Prefer the editor
    // so the viewport's title and controls cannot become part of the task.
    const boxes = candidates.filter(el => !candidates.some(inner => inner !== el && el.contains(inner)));
    for (const el of boxes) {
      const text = el.matches('textarea') ? el.value : format(el, el).replace(/\n$/, '');
      if (!text) continue;
      const fallback = el.matches('textarea[readonly],[aria-readonly="true"]') || !!el.closest(writing) ||
        (el.matches('.ProseMirror,.tiptap') && !!el.querySelector('p'));
      if (fallback || scrolls(el) || el.matches('[role="textbox"]') || el.matches(editor)) result.set(el, text);
    }
    return result;
  }

  const taskBox = text => /^\s*PROJECT:[^\n]+\r?\nENGINE:[^\n]+\r?\nTASK:\s*\S/iu.test(text);
  // Reconstruct Markdown from the answer only. Never execute or follow links.
  function format(node, box, replacements) {
    if (replacements?.has(node)) return '\n\n' + replacements.get(node) + '\n\n';
    if (node.nodeType === Node.TEXT_NODE) return node.data;
    if (node.nodeType !== Node.ELEMENT_NODE || (node !== box && node.matches(skip)) ||
        getComputedStyle(node).display === 'none' || getComputedStyle(node).visibility === 'hidden') return '';
    const tag = node.tagName;
    if (tag === 'BR') return box && node.matches('.ProseMirror-trailingBreak') ? '' : '\n';
    if (tag === 'HR') return '\n\n---\n\n';
    // Ignore the language toolbar next to a code block. A literal label inside
    // the message or the code is user content and must remain byte-for-byte.
    const next = node.nextElementSibling;
    if (next && /^(?:Обычный текст|Plain text)$/iu.test(node.textContent.trim()) &&
        (next.matches(codeSelector+',code') || next.matches('p') && next.firstElementChild?.matches('code')) &&
        taskBox(next.textContent)) return '';
    if (node.nextElementSibling?.matches(codeSelector) &&
        (node.matches('[data-code-block-header],[data-testid="code-block-language"]') ||
         (node.querySelector('button,[role="button"]') &&
          /^(?:Обычный текст|Plain text)$/iu.test(node.firstElementChild?.textContent.trim())))) return '';
    if (node.matches(codeSelector)) {
      const code = codeText(node);
      const source = node.querySelector('code') || node;
      const lang = source.dataset.codeLanguage || node.dataset.codeLanguage ||
        source.className.match(/\blanguage-([\w.+#-]+)/)?.[1] || '';
      const fence = fenceFor(code, 3);
      return '\n\n' + fence + (/^[\w.+#-]+$/.test(lang) ? lang : '') + '\n' +
        code + (code.endsWith('\n') ? '' : '\n') + fence + '\n\n';
    }
    const pre = tag === 'DIV' && node.querySelector(':scope > pre');
    if (pre && node.querySelector(':scope > [data-message-content-controls]')) return format(pre);
    if (tag === 'TABLE') return table(node);
    if (tag === 'UL' || tag === 'OL') {
      let index = node.hasAttribute('start') ? node.start : 1;
      const items = all(node, ':scope > li').map(li => {
        if (li.hasAttribute('value')) index = li.value;
        const prefix = tag === 'UL' ? '- ' : (index++) + '. ';
        return prefix + format(li).trim().replace(/\n(?=.)/g, '\n' + ' '.repeat(prefix.length));
      });
      return '\n\n' + items.join('\n') + '\n\n';
    }
    const parts = [...node.childNodes].map(child => format(child, box, replacements)).filter(Boolean);
    const body = parts.map((s, i) => i && parts[i-1].endsWith('\n\n') ? s.replace(/^\n\n/, '') : s).join('');
    if (tag === 'CODE') {
      if (taskBox(body)) return body;
      const fence = fenceFor(body, 1);
      const pad = /^`|`$/.test(body) ? ' ' : '';
      return fence + pad + body + pad + fence;
    }
    if (tag === 'A' && node.hasAttribute('href')) {
      let url;
      try { url = new URL(node.href); } catch { return body; }
      if (!/^https?:$/.test(url.protocol) || url.username || url.password ||
          /(?:[?&#])(?:[^=&#]*(?:token|signature|password|secret)|key|code|sig|auth)=/i.test(url.href)) return body;
      return '[' + body.replace(/([[\]])/g, '\\$1') + '](' + url.href.replace(/\(/g, '%28').replace(/\)/g, '%29') + ')';
    }
    if (tag === 'STRONG' || tag === 'B') return '**' + body + '**';
    if (tag === 'EM' || tag === 'I') return '*' + body + '*';
    if (/^H[1-6]$/.test(tag)) return '\n\n' + '#'.repeat(Number(tag[1])) + ' ' + body + '\n\n';
    if (tag === 'P' && box) return body.endsWith('\n') ? body : body + '\n';
    if (tag === 'P') return '\n\n' + body + '\n\n';
    if (tag === 'DIV' && body && !body.endsWith('\n')) return body + '\n';
    if (tag === 'BLOCKQUOTE') return '\n\n> ' + body.trim().replace(/\n/g, '\n> ') + '\n\n';
    return body;
  }

  function assistant(main, entries) {
    const { bodies, message, boxRoot, error } = resolve(main, entries);
    if (error) return { error };
    const codeNodes = outer(bodies.flatMap(el => within(el, codeSelector)).filter(el => !el.closest(skip)));
    if (codeNodes.some(el => el.querySelector('.cm-gap,.cm-virtualLine') ||
        (el.matches('[data-is-code-block-view="true"]') && !el.querySelector('pre,code,.cm-line')))) {
      return { error: 'INCOMPLETE' };
    }
    if (boxRoot && all(boxRoot,writing).some(block=>block.querySelector(incomplete))) return {error:'INCOMPLETE'};
    const boxes = messageBoxes(boxRoot, codeNodes);
    const parts = bodies.map(el => ({ el, text: !el.childElementCount && !el.matches(skip+','+codeSelector)
      ? el.textContent : format(el, null, boxes).replace(/^\n\n|\n\n?$/g,'') }));
    for (const [el, text] of boxes) {
      if (!bodies.some(body => body.contains(el) || el.contains(body))) parts.push({ el, text });
    }
    parts.sort((a,b) => after(a.el, b.el) ? 1 : -1);
    const formatted = parts.map(p => p.text).filter(Boolean).join('\n\n');
    return formatted ? { text:formatted, message, anchor:parts[0].el } : { error: 'EMPTY_BODY' };
  }

  // Only explicitly user-owned message bodies qualify. Never read a composer
  // or use a whole mixed-author turn as text. Restore the assistant filter
  // synchronously before resolving any other node.
  function userText(el) {
    const foreign = '[data-assistant-transcript],' + assistantUnit + ',' + response + ',' + styled + ',[data-conversation-role="assistant"],' +
      '[data-message-role="assistant"],[data-message-author-role="assistant"],[data-turn="assistant"]';
    if (el.closest([controls, interim, foreign, incomplete, '[data-transcript-status="partial"]'].join(',')) ||
        el.matches(busy) ||
        all(el, [busy, incomplete, foreign].join(',')).length) return '';
    const bodies = outer(within(el, '[data-user-message-bubble],.bg-user-message,.rich-text-user-turn,' +
      '[data-user-transcript],[data-voice-transcript],[data-message-content]'));
    if (!bodies.length && /^H[1-6]$/.test(el.tagName)) return '';
    const prior = skip;
    try {
      skip = [controls, hidden, interim, foreign, '[data-conversation-role="user"]:is(h1,h2,h3,h4,h5,h6)'].join(',');
      return (bodies.length ? bodies : [el]).filter(n => !n.closest(skip))
        .map(n => n.childElementCount ? format(n).replace(/^\n+|\n+$/g, '') : n.textContent).filter(Boolean).join('\n\n');
    } finally { skip = prior; }
  }

  const limit = options.whole ? Infinity : Math.max(1, Math.min(120, Number(options.limit) || 3));
  // ChatGPT can change /c/... before replacing the previous transcript.
  // Remember DOM identities in the tab's isolated JS world only. No text,
  // browser storage, listeners or changes to the page are needed.
  const origins = options.channel && (globalThis.coBrRows ??= new WeakMap());
  let moved = false, chatScroll;
  function transcriptScroller(row) {
    let scroller = row?.parentElement;
    while (scroller && !(scroller.scrollHeight > scroller.clientHeight &&
      /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
    return scroller || document.scrollingElement;
  }
  function collect(main, entries, streaming) {
    const rows = outer(entries.filter(el => el.matches([group, role, user, assistantUnit, '[data-assistant-transcript]'].join(',')) &&
      !el.closest(interim)));
    const items = [], counts = { user: 0, assistant: 0 };
    if (options.whole) chatScroll = transcriptScroller(rows[0]);
    let lastError;
    const add = (el, author, text, id) => {
      if (!text && options.whole && !/^H[1-6]$/.test(el.tagName)) lastError = 'INCOMPLETE';
      if (!text || counts[author] >= limit) return;
      const turn = el.closest('[data-turn-key],[data-turn-id]');
      // A regenerated body can replace its child ID while the turn stays mounted.
      const turnId = turn?.dataset.turnId || turn?.dataset.turnKey;
      const key = JSON.stringify(turnId ? [author, turnId] :
        [author, el.dataset.messageId || el.dataset.chatgptSearchUnitKey || el.id, id]);
      items.push({ el, author, key, text });
      counts[author]++;
    };
    for (let i = rows.length - 1; i >= 0 && Math.min(counts.user, counts.assistant) < limit; i--) {
      const row = rows[i];
      const markers = entries.filter(el => row.contains(el));
      for (const el of outer(markers.filter(n => n.matches(user))).reverse()) {
        add(el, 'user', userText(el), ids(el));
      }
      if (counts.assistant >= limit || (streaming && i === rows.length - 1)) continue;
      const result = assistant(main, markers);
      if (result.error) {
        if (i === rows.length - 1 && ['OWNERSHIP','AMBIGUOUS'].includes(result.error)) return result;
        if (!lastError && result.error !== 'WAIT_REPLY') lastError = result.error;
        continue;
      }
      // A shared voice turn precedes both of its children in DOM order.
      // Anchor the answer to its own content, never to the parent of the user.
      const anchor = markers.some(el=>el.matches(user)) ? result.anchor :
        markers.filter(el => el.matches(response + ',' + styled + ',' + assistantUnit)).at(-1) || row;
      add(anchor, 'assistant', result.text, result.message);
    }
    if (options.earlier && !moved && Math.min(counts.user, counts.assistant) < limit) {
      moved = true;
      // One bounded request to the transcript scroll container. No page
      // buttons, private endpoints or automatic navigation.
      const scroller = transcriptScroller(rows[0]);
      if (scroller?.scrollTop > 0) {
        scroller.scrollTop = Math.max(0, scroller.scrollTop - Math.max(scroller.clientHeight * 2, 600));
        return { error: 'INCOMPLETE' };
      }
    }
    if (!items.length) return { error: streaming ? 'STREAM' : lastError || 'NO_ROLE' };
    if (origins) {
      for (const item of items) {
        const walker = document.createTreeWalker(item.el,NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode())) {
          if (!node.data.trim() || node.parentElement.closest(ui + ',' + hidden + ',' + interim)) continue;
          if (origins.has(node) && origins.get(node) !== path) return {error:'INCOMPLETE'};
          origins.set(node,path);
          break;
        }
      }
    }
    const seen = new Map();
    for (const item of items) {
      const occurrence = seen.get(item.key) || 0;
      seen.set(item.key, occurrence + 1);
      item.key += ':' + occurrence;
    }
    items.sort((a,b) => after(a.el, b.el) ? 1 : -1);
    const messages = items.map(({ el, ...m }) => m);
    const title = document.title.replace(/^ChatGPT\s+[-–—|]\s+|\s+[-–—|]\s+ChatGPT$/gi, '').trim();
    const partial = all(main, options.whole ? '[data-virtualized-placeholder],[data-skeleton],[data-virtualized-tail="true"]' :
      '[data-testid="scroll-to-bottom-button"],[data-virtualized-tail="true"]').length;
    return { path, title, messages, streaming: streaming || lastError === 'STREAM',
      warning: partial ? 'INCOMPLETE' : lastError };
  }

  // During hydration, unmounting the current turn can expose an older one
  // for longer than the quiet interval. Do not accept a regression in order.
  const earlier = new WeakSet();
  const earlierKeys = new Set();
  let sawTurn = false;
  function read() {
    if (cancelled || location.pathname !== path || (options.channel && document.hidden)) return { error: 'CHANGED' };
    const mains = outer(all(document, 'main,[role="main"],[data-conversation-transcript],[data-rail-chat-transcript]'));
    if (!mains.length) return { error: 'NO_MAIN' };
    const streaming = !!all(document, 'button[data-testid="stop-button"],button[data-testid="stop-generating-button"]').length;
    if (!options.list && streaming) {
      return { error: 'STREAM' };
    }
    const threads = mains.map(main => ({ main, entries: all(main, signal).filter(el => !el.closest(controls)) }))
      .filter(thread => thread.entries.length);
    if (threads.length > 1) return { error: 'AMBIGUOUS' };
    if (!threads.length) return { error: 'NO_ROLE' };
    const { main, entries } = threads[0];
    if (options.list && (options.earlier || options.whole)) return collect(main, entries, streaming);
    const turns = entries.filter(el => el.matches('[data-turn-key],[data-turn-id]'));
    const latest = turns.at(-1);
    const turnKey = el => el.dataset.turnKey || el.dataset.turnId;
    if (latest) {
      sawTurn = true;
      if (earlier.has(latest) || earlierKeys.has(turnKey(latest))) return { error: 'INCOMPLETE' };
      for (const node of turns) {
        if (node === latest || node.contains(latest)) continue;
        earlier.add(node);
        const key = turnKey(node);
        if (key && key !== turnKey(latest)) earlierKeys.add(key);
      }
    } else if (sawTurn) return { error: 'INCOMPLETE' };
    if (options.list) return collect(main, entries, streaming);
    if (all(main, '[data-testid="scroll-to-bottom-button"],[data-virtualized-tail="true"]').length) {
      return { error: 'INCOMPLETE' };
    }
    const { error, text, message } = assistant(main, entries);
    if (error) return { error };
    const title = document.title.replace(/^ChatGPT\s+[-–—|]\s+|\s+[-–—|]\s+ChatGPT$/gi, '').trim();
    return { path, title, text, message };
  }

  // Only on explicit "whole chat". Join adjacent mounted windows by an
  // exact suffix/prefix overlap. Never silently send just the last viewport.
  if (options.list && options.whole) {
    const first = read();
    if (first.error) return first;
    if (first.streaming) return {error:'STREAM'};
    const el = chatScroll;
    const original = el.scrollTop;
    const pause = ms => new Promise(resolve => setTimeout(resolve,ms));
    const same = (a,b) => a.key === b.key && a.text === b.text && a.author === b.author;
    let joined = [];
    try {
      el.scrollTop = el.scrollHeight;
      for (let step = 0; step < 80; step++) {
        const atTop = el.scrollTop <= 1;
        if (document.hidden || location.pathname !== path) return {error:'CHANGED'};
        await pause(atTop || !step ? 450 : 140);
        const page = read();
        if (page.error) return page;
        if (page.streaming) return {error:'STREAM'};
        if (page.title !== first.title || el !== chatScroll || document.hidden) return {error:'CHANGED'};
        if (page.warning || (!step && el.scrollHeight - el.clientHeight - el.scrollTop > 2)) return {error:'INCOMPLETE'};
        const rows = page.messages;
        let overlap = Math.min(rows.length,joined.length);
        while (overlap && !rows.slice(-overlap).every((m,i)=>same(m,joined[i]))) overlap--;
        if (joined.length && !overlap) return {error:'INCOMPLETE'};
        joined = rows.concat(joined.slice(overlap));
        if (joined.length > 240 || joined.reduce((n,m)=>n + m.text.length,0) > 32767) return {error:'CHAT_LIMIT'};
        if (atTop && el.scrollTop <= 1) {
          await pause(220);
          const end = read();
          if (end.error || end.streaming || end.warning || el.scrollTop > 1 ||
              new Set(joined.map(m=>m.key)).size !== joined.length ||
              JSON.stringify(end.messages) !== JSON.stringify(rows) ||
              !first.messages.every(m=>joined.some(n=>same(m,n)))) return {error:'INCOMPLETE'};
          return {...page,messages:joined};
        }
        el.scrollTop = Math.max(0,el.scrollTop - Math.max(120,Math.floor(el.clientHeight * .8)));
      }
      return {error:'INCOMPLETE'};
    } finally {
      if (el.isConnected && location.pathname === path) el.scrollTop = original;
    }
  }
  // Bounded reread for hydration, voice transcript replacement and streaming.
  const end = performance.now() + 4000;
  let previous, since, sample;
  do {
    sample = read();
    if (['MULTIPLE', 'CHANGED'].includes(sample.error)) return sample;
    if (!sample.error && previous && sample.message === previous.message &&
        sample.text === previous.text && sample.title === previous.title &&
        (!options.list || (sample.warning === previous.warning && sample.streaming === previous.streaming &&
          JSON.stringify(sample.messages) === JSON.stringify(previous.messages)))) {
      // Allow a pending voice transcript or an empty hydrated shell to settle
      // before presenting only the earlier messages.
      const quiet = options.list && (sample.streaming || ['NO_BODY','NO_ROLE','EMPTY_BODY'].includes(sample.warning))
        ? 1000 : 450;
      if (performance.now() - since >= quiet) return sample;
    } else {
      previous = sample.error ? null : sample;
      since = performance.now();
    }
    await new Promise(resolve => setTimeout(resolve, 160));
  } while (performance.now() < end);
  return sample.error ? sample : { error: 'STREAM' };
}
