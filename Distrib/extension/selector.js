'use strict';

// No instructions, author labels or role-specific transformations.
// The exact same packet is shown in the preview and passed to Native Messaging.
function packageText(items) {
  return items.map(m=>m.text).join('\n\n---\n\n');
}

async function fingerprint(author, text) {
  const bytes = new TextEncoder().encode(JSON.stringify([author, text]));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map(n => n.toString(16).padStart(2,'0')).join('');
}

// Strip only an entire plain-text task container, before manual editing.
function taskPayload(text) {
  const parts = [];
  let cursor = 0;
  for (const [a,b] of markdownBlocks(text)) {
    const match = /^(\x60{3,})(?:text|plaintext|plain|txt)?\n([\s\S]*)\n\1$/i.exec(text.slice(a,b));
    if (!match || !taskPreviews(match[2]).length) continue;
    parts.push(text.slice(cursor,a),match[2]);
    cursor = b;
  }
  return parts.length ? parts.join('') + text.slice(cursor) : text;
}

const composer = (() => {
  let mode = 'task', dirty = false, stale = false, selectedKeys = new Set();
  let savedKey, draft, editing = false, ready = false;
  const expanded = new Set();
  const spans = new Map();
  let scope = 'single', reading = false;
  const list = () => initial.messages;
  const pinned = new Map();
  const sourceText = m => pinned.get(m.key) ?? m.text;
  const payload = () => dirty ? $('text').value : assemble();
  const chosen = () => list().filter(m => selectedKeys.has(m.key) || spans.has(m.key))
    .map(m => ({...m,text:taskPayload(selectedKeys.has(m.key) ? sourceText(m) : selectedMarkdown(sourceText(m),spans.get(m.key)))}));
  const assemble = () => packageText(chosen());
  const base = () => preview.prior?.queueId || preview.prior?.turn;
  const keyFor = () => 'draft:' + initial.chat + '/' + (preview.current?.key || '-');
  function enabled() {
    return !stale && !editing && !reading && !!chosen().length && !!payload().length &&
      (mode !== 'correction' ? !preview.prior?.active : !!preview.prior);
  }
  function update() {
    center.draft();
    const items = chosen();
    const blocks = scope === 'blocks';
    const units = blocks ? items.reduce((n,m)=>n+(spans.get(m.key)?.length || messageBlocks(m.text).length),0) : items.length;
    $('listTitle').textContent = blocks ? 'Выбрано блоков' : 'Сообщения';
    $('count').textContent = blocks ? '· ' + units : '· выбрано ' + items.length + ' из ' + list().length;
    for (const id of ['whole','single','blocks']) $(id).setAttribute('aria-pressed',String(scope === id));
    $('fragment').hidden = !blocks;
    $('all').hidden = scope === 'whole';
    $('earlier').hidden = initial.limit === 0 || scope === 'whole';
    $('job').setAttribute('aria-pressed', String(mode === 'task'));
    $('correction').setAttribute('aria-pressed', String(mode === 'correction'));
    $('text').readOnly = !editing;
    $('changeText').setAttribute('aria-pressed', String(editing));
    $('changeText').querySelector('span').textContent = editing ? 'Готово' : 'Править';
    $('changeText').disabled = !items.length || stale;
    $('resetText').hidden = !dirty;
    const notes = [];
    if (stale) notes.push('Источник недоступен. Сохрани черновик, очисти выбор и выбери сообщения заново.');
    if (mode === 'correction' && !preview.prior) notes.push('В этом чате нет подтверждённого задания CoBr для выбранной сессии.');
    if (mode === 'correction' && preview.queueProof && preview.prior) notes.push('Корректировка встанет в очередь. Момент применения определяет Codex Desktop.');
    if (preview.prior?.active) notes.push('Задание выполняется. Доступна только корректировка через исходное соединение.');
    if (preview.lostPort || preview.last?.status === 'unknown') notes.push('Нет подтверждения результата. Проверь сессию в Codex.');
    if (initial.streaming) notes.push('Незавершённый ответ исключён.');
    else if (initial.warning) notes.push('Показаны только доступные сообщения. [' + initial.warning + ']');
    $('notice').textContent = notes.join(' ');
    $('send').disabled = locked || !$('settings').hidden || preview.state !== 'bound' ||
      selected()?.key !== preview.current?.key || !enabled();
  }
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS(svg.namespaceURI,'use');
    use.setAttribute('href','#' + name);
    svg.setAttribute('aria-hidden','true');
    svg.append(use);
    return svg;
  }
  function row(m, index) {
    const div = document.createElement('div');
    div.className = 'message ' + m.author;
    const author = m.author === 'user' ? 'Вы' : 'Ассистент';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = selectedKeys.has(m.key);
    box.indeterminate = spans.has(m.key);
    box.disabled = scope === 'whole';
    box.setAttribute('aria-label','Выбрать сообщение ' + (index + 1) + ' · ' + author);
    const toggle = document.createElement('button');
    const head = document.createElement('span');
    head.className = 'row';
    head.append(icon(m.author === 'user' ? 'person' : 'assistant'), author);
    head.append(icon('arrow'));
    const text = document.createElement('span');
    text.dir = 'auto';
    const previews = taskPreviews(sourceText(m));
    function taskCard(lines) {
      const card = document.createElement('span');
      card.className = 'taskCard';
      const tag = document.createElement('span');
      tag.className = 'taskTag';
      tag.append(icon('clipboardList'), 'Задание Codex');
      const summary = document.createElement('span');
      summary.className = 'excerpt';
      for (const line of lines) {
        if (summary.childNodes.length) summary.append('\n');
        const part = document.createElement('span');
        if (line.startsWith('PROJECT:')) part.className = 'taskProject';
        if (/^(ENGINE|REASONING):/.test(line)) part.className = 'taskEngine';
        if (part.className === 'taskEngine') {
          const fields = /^(ENGINE: )(.+?)(?= \| REASONING: |$)/.exec(line);
          const effort = /REASONING: (Extra High|High|Medium|Light)$/i.exec(line);
          const value = (name,content) => {
            const span = document.createElement('span');
            span.className = name;
            span.textContent = content;
            part.append(span);
          };
          if (fields) {
            part.append(fields[1]);
            value('modelValue',fields[2]);
          }
          part.append(line.slice(fields?.[0].length || 0,effort ? -effort[1].length : undefined));
          if (effort) value('effort-'+effort[1].toLowerCase().replace(' ', '-'),effort[1]);
        } else part.textContent = line;
        summary.append(part);
      }
      card.append(summary,tag);
      return card;
    }
    const body = document.createElement('div');
    body.className = 'parts';
    const blocks = scope === 'blocks';
    if (blocks) {
      m={...m,text:sourceText(m)};
      for (const [a,b] of messageBlocks(m.text)) {
        const unit = document.createElement('div');
        unit.className = 'unit';
        const check = document.createElement('input');
        check.type = 'checkbox';
        check.setAttribute('aria-label','Блок ' + (body.childElementCount + 1) + ' · ' + author);
        const source = document.createElement('span');
        source.className = 'source';
        source.dir = 'auto';
        source.dataset.index = index;
        source.dataset.start = a;
        const ranges = selectedKeys.has(m.key) ? [[a,b]] :
          (spans.get(m.key) || []).filter(([l,r])=>l < b && r > a);
        check.checked = ranges.some(([l,r])=>l <= a && r >= b);
        check.indeterminate = !check.checked && !!ranges.length;
        let pos = a;
        for (const [l,r] of ranges) {
          const left = Math.max(l,a), right = Math.min(b,r);
          const highlight = document.createElement('mark');
          highlight.textContent = m.text.slice(left,right);
          source.append(m.text.slice(pos,left),highlight);
          pos = right;
        }
        source.append(m.text.slice(pos,b));
        check.addEventListener('change', event => {
          if (!event.isTrusted || !canChange()) { draw(); return; }
          const active = selectedKeys.has(m.key) ? messageBlocks(m.text) : spans.get(m.key) || [];
          selectedKeys.delete(m.key);
          const next = active.filter(([l,r])=>r<=a || l>=b);
          if (check.checked && !ranges.length) next.push([a,b]);
          if (next.length) spans.set(m.key,mergeSpans(next));
          else {spans.delete(m.key);pinned.delete(m.key);}
          draw();
          rebuild();
        });
        unit.append(check,source);
        body.append(unit);
      }
    }
    function expand(open) {
      toggle.setAttribute('aria-expanded', String(open));
      toggle.title = open ? 'Свернуть сообщение' : 'Показать сообщение целиком';
      text.hidden = blocks && open && !previews.length;
      body.hidden = !blocks || !open;
      text.className = previews.length ? 'taskPreview' : 'excerpt';
      if (previews.length) {
        text.replaceChildren(...previews.map(taskCard));
        if (open && !blocks) {
          const full=document.createElement('span');
          full.className='excerpt';
          full.textContent=m.text;
          text.append(full);
        }
      }
      else text.textContent = open ? m.text : m.text.split('\n',3).join('\n');
      if (open) expanded.add(m.key); else expanded.delete(m.key);
    }
    expand(expanded.has(m.key));
    toggle.append(head,text);
    toggle.addEventListener('click', () => expand(!expanded.has(m.key)));
    box.addEventListener('change', event => {
      if (!event.isTrusted || !canChange()) { draw(); return; }
      spans.delete(m.key);
      if (box.checked) selectedKeys.add(m.key); else { selectedKeys.delete(m.key); pinned.delete(m.key); }
      if (blocks) draw();
      rebuild();
    });
    div.append(box,toggle);
    if (blocks) div.append(body);
    return div;
  }
  function draw() {
    const el = $('messages');
    const pos = el.scrollTop;
    el.replaceChildren(...list().map(row));
    $('fragment').disabled = true;
    el.scrollTop = pos;
  }
  function canChange() {
    if (dirty || stale) {
      status(stale ? 'Сними выбор, чтобы создать новый пакет.' : 'Чтобы изменить состав пакета, сначала нажми «Сбросить правку».', true);
      return false;
    }
    return !locked && !reading;
  }
  function rebuild() {
    for (const m of list()) {
      if ((selectedKeys.has(m.key) || spans.has(m.key)) && !pinned.has(m.key)) pinned.set(m.key,m.text);
    }
    $('text').value = assemble();
    dirty = editing = false;
    status('');
    update();
    remember();
  }
  function setAll(all) {
    if (locked || reading || (all && !canChange())) return;
    stale = false;
    if (!all && scope === 'whole') scope = 'single';
    spans.clear();
    pinned.clear();
    selectedKeys = new Set(all ? list().map(m => m.key) : []);
    draw();
    rebuild();
  }
  function remember(error) {
    if (!savedKey || stale) return;
    if (!chosen().length) {
      draft = null;
      return chrome.storage.session.remove(savedKey);
    }
    draft = { id:crypto.randomUUID(),error,mode,scope,dirty,editing,text:payload(),
      limit:initial.limit,path:initial.path,base:base(),format:9,
      selected:chosen().map(({key,author})=>({key,author,source:pinned.get(key),ranges:spans.get(key)})) };
    return chrome.storage.session.set({[savedKey]:draft});
  }
  async function restore() {
    const key = keyFor();
    if (ready && savedKey === key) { update(); return; }
    const previousKey=savedKey;
    const carry = ready && !!preview.current && !stale && !!chosen().length && mode==='task';
    ready = true;
    savedKey = key;
    draft = (await chrome.storage.session.get(key))[key];
    if (carry) {
      // A deliberate target change carries the visible packet. Never swap in
      // an older hidden draft for that target behind the user's back.
      await remember();
      if (previousKey.endsWith('/-')) await chrome.storage.session.remove(previousKey);
      update();
      return;
    }
    selectedKeys.clear();
    spans.clear();
    pinned.clear();
    expanded.clear();
    stale=dirty=editing=false;
    scope='single';
    mode='task';
    $('text').value='';
    if (draft) {
      if (draft.limit===0 || draft.limit>initial.limit) {
        try {
          const page=await snapshot(draft.limit);
          if (sameChat(page)) initial=page;
        } catch { stale=true; }
      }
      mode=draft.mode;
      scope=draft.scope || 'single';
      const claimed=new Set();
      for (const stored of draft.selected) {
        const mapped=resolveKey(list(),stored);
        if (!mapped || claimed.has(mapped)) stale=true;
        const m={...stored,key:mapped || stored.key};
        claimed.add(m.key);
        pinned.set(m.key,m.source);
        if (m.ranges) { spans.set(m.key,m.ranges); expanded.add(m.key); }
        else selectedKeys.add(m.key);
      }
      stale ||= draft.format!==9 || draft.path!==initial.path || !sourcesAvailable(initial) ||
        (mode==='correction' && base()!==draft.base);
      dirty=draft.dirty;
      editing=!stale && !!draft.editing;
      $('text').value=draft.text;
      if (!stale && !dirty && assemble()!==draft.text) stale=true;
    }
    draw();
    update();
    const first=$('messages').querySelector('input:checked');
    $('messages').scrollTop=first ? first.parentElement.offsetTop-$('messages').offsetTop : $('messages').scrollHeight;
  }
  // Rehydration can replace voice/message IDs. Never substitute new text
  // for the preview or match a different author merely by row position.
  function resolveKey(messages,source) {
    const same=messages.find(m=>m.key===source.key && (!source.author || m.author===source.author));
    if (same) return same.key;
    const exact=messages.filter(m=>m.author===source.author && m.text===source.source);
    if (exact.length===1) return exact[0].key;
  }
  function sourcesAvailable(page) {
    const used=new Set();
    for(const key of [...selectedKeys,...spans.keys()]){
      const author=list().find(m=>m.key===key)?.author;
      const mapped=resolveKey(page.messages,{key,author,source:pinned.get(key)});
      if (!mapped || used.has(mapped)) return false;
      used.add(mapped);
    }
    return true;
  }
  function reportDraft() {
    if (!draft?.error || stale) return;
    status(draft.error==='BUSY' ? 'Пакет восстановлен после [BUSY]. Повтора не было.' :
      'Пакет восстановлен. Проверь статус в Codex перед повтором. [' + draft.error + ']', true);
  }
  async function earlier() {
    if (reading || !initial.limit) return;
    reading = true;
    update();
    $('earlier').disabled = true;
    try {
      const next = await snapshot(Math.min(120, initial.limit + 3), true);
      if (!sameChat(next)) throw Error('CHANGED');
      const previous = list();
      const at = next.messages.findIndex(m => previous.some(p => p.key === m.key && p.part === m.part));
      if (at < 0 || !sourcesAvailable(next)) {
        throw Error('INCOMPLETE');
      }
      initial = next;
      draw();
      update();
      await remember();
      $('messages').scrollTop = 0;
      status(next.messages.length > previous.length ? '' : 'Других загруженных сообщений нет. Прокрути беседу выше и повтори.');
    } catch (err) { status(messages[err.message] || messages.INCOMPLETE, true); }
    finally { reading = false; $('earlier').disabled = false; update(); }
  }
  async function changeScope(value) {
    if (value === scope || !canChange()) return;
    if (value === 'whole') {
      reading = true;
      $('task').inert = true;
      update();
      status('Проверяю полноту беседы…');
      try {
        const page = await snapshot(0);
        if (!sameChat(page)) throw Error('CHANGED');
        initial = page;
      } catch (e) {
        status(messages[e.message] || messages.INCOMPLETE,true);
        return;
      } finally { reading = false; $('task').inert = false; update(); }
    }
    scope = value;
    pinned.clear();
    spans.clear();
    expanded.clear();
    selectedKeys.clear();
    if (scope === 'whole') selectedKeys = new Set(list().map(m=>m.key));
    if (scope==='blocks' && list().length) expanded.add(list().at(-1).key);
    panel('messagesToggle','selection',true);
    draw();
    $('messages').scrollTop = 0;
    rebuild();
  }
  function init() {
    click('messagesToggle', () => panel('messagesToggle','selection',$('selection').hidden));
    click('earlier', earlier);
    click('all', () => setAll(true));
    click('none', () => setAll(false));
    for (const id of ['whole','single','blocks']) click(id,()=>changeScope(id));
    document.addEventListener('selectionchange', () => {
      if (scope === 'blocks') $('fragment').disabled = locked || !panelSelection($('messages')).length;
    });
    $('fragment').addEventListener('mousedown',e=>e.preventDefault());
    click('fragment',()=>{
      if (!canChange()) return;
      const ranges = panelSelection($('messages'));
      if (!ranges.length) return;
      for (const [index,a,b] of ranges) {
        const key = list()[index].key;
        if (!selectedKeys.has(key)) spans.set(key,mergeSpans([...(spans.get(key)||[]),[a,b]]));
      }
      window.getSelection().removeAllRanges();
      draw();
      rebuild();
    });
    for (const [button,value] of [['job','task'],['correction','correction']]) {
      click(button, () => { if (mode !== value && canChange()) { mode = value; rebuild(); } });
    }
    click('changeText', () => {
      editing = !editing;
      update();
      remember();
      if (editing) $('text').focus();
    });
    click('resetText', () => { if (!stale) rebuild(); });
    $('text').addEventListener('input', () => {
      dirty = $('text').value !== assemble();
      update();
      remember();
    });
  }
  async function outgoing() {
    if (!enabled()) throw Error('INVALID_TASK');
    const text = payload();
    if (text.length>32767) throw Error('QUEUE_LENGTH');
    await remember('PENDING');
    const parts = await Promise.all(chosen().map(m=>spans.has(m.key) ? fingerprint(m.author,m.text) : m.part));
    return { text, mode, parts, draftId: draft.id,
      ...(preview.queueProof ? {queueProof:preview.queueProof} : {}),
      ...(mode === 'correction' ? { base: base(), active: preview.prior.active } : {}) };
  }
  function queued(result, packet) {
    preview.prior = {queueId:result.queueId,active:false};
    preview.used = [...(preview.used || []), ...packet.parts];
    draft = null;
    mode = 'task';
    setAll(false);
  }
  return { init, restore, redraw(){draw();update();}, reportDraft, update, sourcesAvailable, outgoing, remember, enabled, queued };
})();
