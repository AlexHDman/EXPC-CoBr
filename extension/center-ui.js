'use strict';

const center = (() => {
  const titles = {draft:'Черновик',queued:'В очереди',running:'Выполняется',completed:'Завершено',
    failed:'Ошибка',decision:'Требуется решение',unknown:'Не подтверждён'};
  const feedback = {
    HAS_DRAFT:'В поле ChatGPT уже есть текст. Сохрани его перед вставкой.',
    NO_COMPOSER:'Поле ввода недоступно. Дождись загрузки чата.',
    CHECK_INSERT:'Проверь вставленный текст в ChatGPT. Повторной вставки не было.',
    HOST:'Нет связи с локальным агентом. Проверь Native Messaging.',
    STALE_TARGET:'Проверь привязку исходного чата и доступ к нему.',
    CHANGED:'Активная вкладка изменилась. Открой исходный чат.',
    TAB_ACCESS:'Открой CoBr на нужной вкладке или разреши доступ к chatgpt.com.'
  };
  const api = historyStore.native;
  let box='compose', offset=0, filter='', generation=0, selected, opening=false;
  const date = new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
  function count(id,n) {
    $(id).textContent=n>99?'99+':String(n);
    $(id).classList.toggle('fresh',n>0);
    $(id).title=String(n);
  }
  function counters(data) {
    if (!data) return;
    count('outCount',data.out);
    count('inCount',data.in);
  }
  function draft() {
    const hasDraft = !!$('text').value && !$('task').hidden;
    $('draftState').hidden=!hasDraft;
    count('draftCount',hasDraft?1:0);
  }
  function note(text,error=false) {
    $('boxStatus').textContent=text;
    $('boxStatus').className=error?'error':'';
  }
  function failBox(e) { note(feedback[e.message]||'Не удалось выполнить действие. Проверь доступ и привязку.',true); }
  function action(el,fn) {
    el.addEventListener('click',async e=>{
      if (!e.isTrusted || el.disabled || invalidated) return;
      try {await fn();} catch(err){failBox(err);}
    });
    return el;
  }
  function node(tag,cls,text) {
    const el=document.createElement(tag);
    if (cls) el.className=cls;
    if (text!=null) el.textContent=text;
    return el;
  }
  function button(text,fn,cls='small') {return action(node('button',cls,text),fn);}
  function controls(item,body,holder,restore) {
    const ranges=markdownBlocks(body);
    const picked=new Set(restore || ranges.map((_,i)=>i));
    const toolbar=node('div','row'),report=node('div','report'),buttons=node('div','row returnActions');
    const link=button('Открыть чат',async()=>{
      if (opening) return;
      opening=true;
      try {
        const id=await historyStore.navigate(item,[...picked]);
        if (id===activeId) {
          note('Чат открыт. Проверь блоки и нажми «Вставить выбранное».');
          update();
        }
      } finally {opening=false;}
    },'');
    const paste=button('Вставить выбранное',async()=>{
      if (opening) return;
      opening=true;
      paste.disabled=true;
      try {
        const slices=ranges.filter((_,i)=>picked.has(i));
        const text=slices.length===ranges.length?body:selectedMarkdown(body,slices);
        await historyStore.insert(item,text);
        note('Текст вставлен. Проверь и отредактируй его в ChatGPT. Отправка остаётся за тобой.');
      } finally {opening=false;update();}
    },'primary');
    const checks=[];
    function update() {
      const here=initial?.chat===item.chat;
      paste.disabled=!here || !picked.size;
      paste.title=here?'Вставить в пустое поле без отправки':'Сначала открой соответствующий чат';
      link.textContent=here?'Чат открыт':'Открыть чат';
      link.disabled=here;
      checks.forEach((check,i)=>{check.checked=picked.has(i);});
    }
    toolbar.append(button('Выбрать всё',()=>{ranges.forEach((_,i)=>picked.add(i));update();}),
      button('Очистить',()=>{picked.clear();update();}),node('span','entryMeta','Прочитано'));
    for (const [i,[a,b]] of ranges.entries()) {
      const label=node('label','unit');
      const check=node('input');
      check.type='checkbox';
      checks.push(check);
      check.addEventListener('change',e=>{
        if (e.isTrusted) {if (check.checked) picked.add(i);else picked.delete(i);}
        update();
      });
      const source=node('span','source',body.slice(a,b));
      source.dir='auto';
      label.append(check,source);
      report.append(label);
    }
    update();
    buttons.append(link,paste);
    holder.append(toolbar,report,buttons);
    return {update,link};
  }
  async function expand(item,row,head,holder,restore,go=false) {
    if (selected?.row===row) {
      selected=null;
      holder.replaceChildren();
      head.setAttribute('aria-expanded','false');
      return;
    }
    if (selected) {
      selected.head.setAttribute('aria-expanded','false');
      selected.holder.replaceChildren();
    }
    const current={row,head,holder,item};
    selected=current;
    head.setAttribute('aria-expanded','true');
    note('Загружаю…');
    const tab=box;
    const result=await historyStore.read(tab,item.id);
    if (current!==selected || box!==tab) return;
    const details=node('details','entryMeta');
    details.append(node('summary','', 'Задание № '+item.id+' · Идентификаторы'));
    for (const [name,value] of [['Папка',item.cwd],['ChatGPT',item.chat],['Thread',item.thread],['Queue',item.queueId],
      ['Turn',item.turnId],['Ввод',item.inputId],['Ответ',result.itemId]]) details.append(node('div','',name+' · '+(value||'—')));
    holder.append(details);
    if (tab==='in') {
      if (result.answerId!==item.answerId || !result.text) throw Error('STALE_TARGET');
      current.actions=controls(item,result.text,holder,restore);
    } else {
      holder.append(node('pre','report',result.text??'Текст этой ранней отправки не сохранён.'));
    }
    row.classList.remove('unread');
    counters(await api('boxRead',{id:item.id,box:tab}));
    if (current!==selected) return;
    note('');
    row.scrollIntoView({block:'nearest'});
    if (go && tab==='in' && !current.actions.link.disabled) {
      opening=true;
      try { await historyStore.navigate(item,markdownBlocks(result.text).map((_,i)=>i)); }
      finally { opening=false; }
    }
  }
  function entry(item,restore) {
    const row=node('article','entry'+(item.unread?' unread':''));
    const holder=node('div'), head=node('div','entryTitle');
    const main=button(item.project,()=>expand(item,row,head,holder,null,box==='in'),'entryName');
    main.title=box==='in'?'Перейти в исходный чат и предложить вставку':'Открыть задание';
    const time=node('time','',date.format(item.time));
    time.title=new Date(item.time).toLocaleString('ru-RU');
    const state=node('span','state',titles[item.state]||titles.unknown);
    state.dataset.state=item.state;
    const toggle=button('',()=>expand(item,row,head,holder),'icon');
    const icon=$('messagesToggle').querySelector('svg').cloneNode(true);
    toggle.append(icon);
    toggle.title='Развернуть или свернуть';
    toggle.setAttribute('aria-label',toggle.title);
    head.setAttribute('aria-expanded','false');
    const excerpt=button(item.snippet||'Текст недоступен',()=>expand(item,row,head,holder,null,box==='in'),'excerpt');
    head.append(main,time,state,toggle,excerpt);
    row.append(head,holder);
    $('feed').append(row);
    if (restore && restore.id===item.id && restore.answerId===item.answerId && restore.chat===item.chat)
      expand(item,row,head,holder,restore.selected).catch(failBox);
  }
  async function load(intent) {
    const sequence=++generation;
    selected=null;
    $('feed').replaceChildren();
    $('pager').hidden=true;
    note('Загружаю историю…');
    const page=await api('boxList',{box,offset,cwd:filter});
    if (sequence!==generation || invalidated) return;
    counters(page.counts);
    const options=new Map(page.projects.map(p=>[p.cwd,p.project||p.cwd.split('\\').at(-1)]));
    $('projectFilter').replaceChildren(new Option('Все проекты',''));
    for (const [cwd,name] of options) {
      const common=[...options.values()].filter(v=>v===name).length>1;
      $('projectFilter').add(new Option(common?name+' · '+cwd:name,cwd));
    }
    $('projectFilter').value=filter;
    $('pager').hidden=!page.more && offset===0;
    $('newer').disabled=!offset;
    $('older').disabled=!page.more;
    note(page.rows.length?'':box==='in'?'Здесь появятся подтверждённые ответы Codex.':'Здесь появится история передачи заданий.');
    for (const item of page.rows) entry(item,intent);
  }
  function switchBox(next,intent) {
    if (invalidated) return;
    generation++;
    selected=null;
    box=next;
    offset=intent?.offset||0;
    if (intent) filter='';
    for (const key of ['compose','out','in']) $(key+'Tab').setAttribute('aria-pressed',String(key===next));
    $('compose').hidden=next!=='compose';
    $('mailbox').hidden=next==='compose';
    if (next!=='compose') return load(intent);
  }
  async function update() {
    const value=await api('boxCounts');
    counters(value);
    draft();
  }
  function init() {
    for (const key of ['compose','out','in']) action($(key+'Tab'),()=>switchBox(key));
    $('projectFilter').addEventListener('change',()=>{
      filter=$('projectFilter').value;offset=0;load().catch(failBox);
    });
    action($('newer'),()=>{offset=Math.max(0,offset-40);return load();});
    action($('older'),()=>{offset+=40;return load();});
    action($('sync'),async()=>{
      $('sync').disabled=true;
      note('Проверяю ответы Codex…');
      try {
        const result=await api('boxSync');
        if (box!=='compose') await load();
        if (result.errors) note('Для части сессий статус не подтверждён. Попробуй обновить позже.',true);
      } finally { $('sync').disabled=false; }
    });
    chrome.storage.onChanged.addListener((changes,area)=>{
      if (area!=='session' || !changes.centerUpdate) return;
      const data=changes.centerUpdate.newValue;
      if (!data) return;
      const changed=Number($('inCount').title)!==data.counts.in || Number($('outCount').title)!==data.counts.out;
      counters(data.counts);
      if (box!=='compose' && !selected) load().catch(failBox);
      else if (selected && changed) note('Новые события. Обнови список кнопкой ↻.');
    });
    update().catch(()=>{});
  }
  async function restore() {
    selected?.actions?.update();
    if (!initial?.chat || !activeId || invalidated) return;
    const intent=await historyStore.locate(activeId,initial.chat);
    if (intent && !invalidated) await switchBox('in',intent);
  }
  return {init,restore,update,draft};
})();
