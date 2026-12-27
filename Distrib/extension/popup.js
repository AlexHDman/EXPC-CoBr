'use strict';
const $ = id => document.getElementById(id);
const messages = {
  INVALID_CHAT_UUID:'Введи UUID чата или ссылку https://chatgpt.com/c/UUID.',
  INVALID_UUID:'Введи полный UUID или ссылку codex://threads/UUID.',
  THREAD_UNAVAILABLE:'Сессия с этим UUID недоступна в текущем аккаунте, архивирована или не поддерживает прямой ввод.',
  THREAD_DIRECTORY:'Сессия найдена, но её рабочая папка недоступна. Проверь путь в Codex Desktop. Привязка не изменена.',
  AMBIGUOUS_DIRECTORY:'У каталога несколько проектов. Проверь принадлежность сессии в Desktop.',
  WRONG_THREAD_OR_CWD:'Сессия или её рабочий каталог изменились. Проверь назначение ещё раз.',
  CHAT: 'Открой сохранённый чат на https://chatgpt.com.',
  STREAM: 'ChatGPT ещё формирует ответ. Дождись окончания и обнови чат кнопкой ↻.',
  CHAT_LIMIT: 'Беседа превышает лимит пакета. Выбери сообщения или отдельные блоки.',
  TAB_ACCESS: 'Открой CoBr значком на вкладке ChatGPT или разреши автоматическое чтение.',
  INJECT: 'Edge не запустил чтение страницы. Обнови вкладку ChatGPT и проверь доступ расширения к сайту.',
  NO_RESULT: 'Вкладка не вернула результат чтения. Обнови ChatGPT и повтори.',
  NO_MAIN: 'Область беседы не отображается. Вернись к тексту чата.',
  NO_ROLE: 'Не найдены признаки автора. Открой текст беседы. Если ответ виден, сохрани диагностику.',
  AMBIGUOUS: 'Видно несколько бесед или вариантов ответа. Оставь открытым один завершённый ответ.',
  NO_FINAL: 'Найден промежуточный комментарий. Дождись итогового ответа.',
  OWNERSHIP: 'Не удалось сопоставить ответ с ветвью ассистента. Передача остановлена.',
  INCOMPLETE: 'Виден только фрагмент беседы или кода. Перейди к концу ответа и дождись полной загрузки.',
  WAIT_REPLY: 'Последнее сообщение от тебя. Дождись ответа ассистента.',
  NO_ASSISTANT: 'Автор последнего сообщения не подтверждён. Отправка заблокирована.',
  NO_BODY: 'Ответ найден, но текст пока недоступен. В голосовом режиме открой расшифровку.',
  EMPTY_BODY: 'Ответ найден, но текст не прочитан. Если блок уже виден целиком, сохрани диагностику DOM.',
  CHANGED: 'Вкладка или чат изменились. Обнови чат кнопкой ↻.',
  SOURCE_MISSING: 'Выбранное сообщение недоступно. Обнови чат и выбери сообщения заново.',
  AUTH: 'Codex отклонил авторизацию. Проверь подключение в Desktop.',
  NETWORK: 'Нет связи с Codex. Проверь сеть и статус в Desktop.',
  API: 'Ошибка API Codex. Проверь доступность сервиса.',
  STALE_TARGET: 'Привязка изменилась. Обнови чат кнопкой ↻.',
  DUPLICATE: 'Это задание уже отправлялось в данную сессию. Повтор заблокирован.',
  BUSY: 'Сессия занята другим клиентом. Пакет не отправлен. Повтора не будет.',
  DESKTOP_CLI: 'Не удалось проверить встроенный CLI Codex Desktop. Пакет не отправлен.',
  QUEUE_LENGTH: 'Пакет не отправлен. Команда превышает лимит Windows в 32 767 единиц UTF-16. Сократи пакет.',
  QUEUE_EXIT: 'Ошибка codex queue. Проверь сессию в Desktop. Повтора не будет.',
  QUEUE_UNKNOWN: 'Результат постановки в очередь неизвестен. Проверь сессию в Desktop. Повтора не будет.',
  STALE_CORRECTION: 'Предыдущее задание изменилось. Проверь сессию и открой CoBr заново.',
  STEER_REJECTED: 'Codex отклонил корректировку. Проверь состояние задания.',
  TURN_FAILED: 'Codex сообщил об ошибке выполнения. Проверь сессию.',
  INVALID_TASK: 'Нет текста или его нельзя передать через аргумент Windows (NUL или повреждённый Unicode).',
  INVALID_DIRECTORY: 'Проверь полный путь к существующему локальному каталогу без ссылок.',
  DEMO: 'Тестовый каталог исключён из рабочего списка.',
  CATALOG: 'Не удалось получить полный список Codex. Открой окно заново.',
  CODEX_CLOSED: 'App Server завершился. Проверь доступность локального Codex.',
  TIMEOUT: 'Время ожидания истекло. Проверь состояние сессии в Codex.',
  HOST: 'Нет связи с агентом. Проверь регистрацию Native Messaging.',
  DISCONNECTED: 'Соединение прервано. Проверь результат в Codex перед повтором.',
  WRONG_THREAD_OR_CWD: 'Каталог или сессия не совпадают с профилем.',
  UNSAFE_POLICY: 'Codex не подтвердил безопасный режим. Отправка отменена.'
};
let initial, preview, cached, locked = false;
function status(text, error = false) {
  delete $('status').dataset.queueId;
  $('status').className = error ? 'error' : '';
  $('status').textContent = text;
}
function fail(error) {
  const code = error.message;
  if (code === 'CHAT' || code === 'TAB_ACCESS') {
    $('send').disabled = $('bind').disabled = true;
    status(messages[code]);
    return;
  }
  $('diagnose').hidden = !['NO_ROLE','NO_ASSISTANT','NO_BODY','NO_MAIN','EMPTY_BODY','AMBIGUOUS',
    'WAIT_REPLY','STREAM','NO_FINAL','OWNERSHIP','INCOMPLETE','NO_RESULT'].includes(code);
  status(messages[code] || (/^[A-Z_]+$|^RPC_[a-z/]+_-\d+$/.test(code)
    ? 'Ошибка агента · ' + code : messages.HOST), true);
  if (Object.hasOwn(messages, code)) $('status').textContent += ' [' + code + ']';
  $('send').disabled = $('bind').disabled = true;
}
// Only the visible panel observes its own Edge window. No persistent
// content script, background reader or global tabs permission.
const access = { origins: ['https://chatgpt.com/*'] };
const readers = new Map();
chrome.runtime.onConnect.addListener(port => {
  const reader = readers.get(port.name);
  if (reader && !invalidated && !document.hidden && port.sender.tab?.id === reader.tab &&
      port.sender.frameId === 0 && !reader.port) {
    reader.port = port;
    port.postMessage(true);
  }
});
let windowId, activeId, activePath, invalidated = false;
function refresh() {
  if (invalidated) return;
  invalidated = locked = true;
  for (const reader of readers.values()) reader.port?.disconnect();
  $('send').disabled = true;
  document.querySelector('main').hidden = true;
  setTimeout(() => location.reload(), 120);
}
async function activeTab() {
  if (document.hidden || invalidated) throw Error('CHANGED');
  const [tab] = await chrome.tabs.query({ active: true,
    ...(windowId == null ? {currentWindow:true} : {windowId}) })
    .catch(() => { throw Error('TAB_ACCESS'); });
  if (invalidated || document.hidden || (activeId != null && activeId !== tab?.id)) throw Error('CHANGED');
  windowId ??= tab?.windowId;
  activeId ??= tab?.id;
  if (!tab?.url || !Number.isInteger(tab.id)) throw Error('TAB_ACCESS');
  const url = new URL(tab.url);
  if (url.origin !== 'https://chatgpt.com') throw Error('CHAT');
  activePath ??= url.pathname;
  if (activePath !== url.pathname) throw Error('CHANGED');
  return tab;
}
async function snapshot(limit = 3, earlier = false) {
  const tab = await activeTab();
  const url = new URL(tab.url);
  const route = chatRoute(tab);
  if (!sameChat(route)) throw Error('CHANGED');
  const channel = crypto.randomUUID();
  const reader = {tab:tab.id};
  readers.set(channel,reader);
  let injection;
  try {
    [injection] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: capture,
      args: [{ list: true, limit, earlier, whole: limit === 0, channel, path:url.pathname }] })
      .catch(() => { throw Error('INJECT'); });
  } finally {
    reader.port?.disconnect();
    readers.delete(channel);
  }
  if (!injection?.result) throw Error('NO_RESULT');
  if (injection.result.error) throw Error(injection.result.error);
  if (injection.result.path !== url.pathname) throw Error('CHANGED');
  const data = injection.result;
  if (!data.messages?.length) throw Error('EMPTY_BODY');
  for (const m of data.messages) m.part = await fingerprint(m.author, m.text);
  await activeTab();
  return { tabId: tab.id, chat: route.chat, limit, ...data };
}
function sameChat(next) {
  return ['tabId', 'chat', 'path'].every(k => next[k] === initial[k]);
}
async function call(op, more = {}) {
  const msg = { op, manual:'chat', chat:initial.chat, title:'', ...more };
  const response = op === 'send' ? await chrome.runtime.sendMessage(msg)
    : await chrome.runtime.sendNativeMessage('expc.codexbridge', msg);
  if (!response?.ok) {
    const err = Error(response?.error || 'HOST');
    if (['AUTH','NETWORK','API'].includes(response?.reason)) err.reason=response.reason;
    if (Number.isInteger(response?.exitCode)) err.exitCode = response.exitCode;
    throw err;
  }
  return response;
}
function showAnswer(answer) {
  $('answer').textContent = answer || '';
  $('result').hidden = !answer;
}
function queueStatus(info, previous = false) {
  if (info?.queueId && ['queued','delivered'].includes(info.status)) {
    status((previous ? 'Последний пакет · ' : '') +
      (info.status === 'delivered' ? 'Доставлено · ' : 'Поставлено в очередь · ') + info.queueId);
    $('status').dataset.queueId=info.queueId;
  } else if (info?.status === 'failed') {
    status('Ошибка codex queue · код ' + (info.exitCode ?? 'неизвестен'), true);
  } else if (['pending','unknown'].includes(info?.status)) {
    status(messages.QUEUE_UNKNOWN, true);
  }
}
const timeFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
const time = p => p.updatedAt ? timeFormat.format(new Date(p.updatedAt * 1000)) : 'Нет данных';
const groupOf = p => p.group || p.cwd;
let byId=false, resolved, pair, lookup=0;
function endpoint(value, prefix, error) {
  const id=value.trim().replace(prefix,'').toLowerCase();
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id))throw Error(error);
  return id;
}
const chatId=()=>endpoint($('chatRef').value,/^https:\/\/chatgpt\.com\/c\//i,'INVALID_CHAT_UUID');
const codexId=()=>endpoint($('threadRef').value,/^codex:\/\/threads\//i,'INVALID_UUID');
function selected(){
  if($('settings').hidden && preview?.state==='bound')return preview.current;
  if(byId)return resolved;
  return preview.options.find(p=>!p.manualOnly && p.key===$('thread').value && groupOf(p)===$('project').value);
}

function compareChoice(p){
  function describe(id,label,entry){
    const box=$(id);
    box.replaceChildren();
    if(!entry)return;
    const head=document.createElement('strong');
    head.textContent=label+' · '+[...new Set([entry.displayName || entry.name,entry.session].filter(Boolean))].join(' / ');
    box.append(head,document.createTextNode('\n'+(entry.cwd||'Путь недоступен')+'\n'+(entry.threadId||'UUID недоступен')));
  }
  const context=byId ? pair?.view : preview;
  const changed=p && (context?.state!=='bound'||p.key!==context?.current?.key);
  describe('was','Сейчас',context?.current);
  describe('willBe','Новая',changed?p:null);
  $('compare').hidden=!(context?.current||changed);
  $('cancelChoice').hidden=!changed;
}

function modeUUID(value){
  byId=value;
  lookup++;
  resolved=undefined;
  pair=undefined;
  $('chatRef').value=value ? initial.chat : '';
  $('threadRef').value=value ? preview.current?.threadId || '' : '';
  $('catalogFields').hidden=value;
  $('uuidRow').hidden=!value;
  $('fromCatalog').setAttribute('aria-pressed',String(!value));
  $('byUuid').setAttribute('aria-pressed',String(value));
  $('resolveId').disabled=false;
  if(preview)selectSession();
}

async function resolveId(){
  const ticket=++lookup;
  pair=undefined;
  const current=()=>ticket===lookup && byId && !invalidated && !$('settings').hidden;
  resolved=undefined;
  selectSession();
  $('resolveId').disabled=true;
  $('hint').className='';
  $('hint').textContent='Проверяю UUID в Codex Desktop…';
  try{
    const chat=chatId(), ref=codexId();
    if(!sameChat(chatRoute(await activeTab())))throw Error('CHANGED');
    const result=await call('resolve',{chat,threadRef:ref});
    if(!current())return;
    if(!sameChat(chatRoute(await activeTab())))throw Error('CHANGED');
    if(!current())return;
    if(chat===initial.chat && (result.revision!==preview.revision || result.current?.key!==preview.current?.key))throw Error('STALE_TARGET');
    if(!result.resolved?.allowed || !result.resolved.choiceProof)throw Error('THREAD_UNAVAILABLE');
    if(result.resolved.threadId!==ref || !result.resolved.cwd)throw Error('WRONG_THREAD_OR_CWD');
    pair={chat,view:result};
    $('chatRef').value=chat;
    $('threadRef').value=ref;
    resolved=result.resolved;
    selectSession();
  }catch(err){
    if(current()){
      $('hint').className='error';
      $('hint').textContent=messages[err.message] || messages.CATALOG;
    }
  }finally{
    if(current())$('resolveId').disabled=false;
  }
}
const unavailableReasons = {
  DIRECTORY:'каталог недоступен', ROUTE_CHANGED:'путь изменился', CONFIG_CHANGED:'профиль изменился',
  NO_INPUT:'ввод недоступен', FORK:'ответвление', EPHEMERAL:'временная сессия',
  CHILD:'дочерняя сессия', ATTACHED:'зависимая сессия', NOT_ROOT:'не корневая сессия', SOURCE:'нет прямого ввода'
};

function panel(button, block, open) {
  $(button).setAttribute('aria-expanded', String(open));
  $(block).hidden = !open;
}

function selectSession() {
  const p = selected();
  const group=$('project').value;
  const project=preview.projects.find(x=>groupOf(x)===group);
  const cwd=p?.cwd || project?.cwd || '';
  $('path').textContent=cwd;
  $('folderRow').hidden=!cwd;
  $('project').title=cwd;
  const blocked=(preview.unavailable || []).filter(o=>groupOf(o)===group);
  const bound = preview.state === 'bound';
  const editing = !$('settings').hidden;
  const unchanged = bound && p?.key === preview.current.key;
  $('send').disabled = locked || editing || !unchanged || !composer.enabled();
  const context=byId ? pair?.view : preview;
  $('bind').disabled = locked || !p?.allowed || !context || (context.state==='bound' && p.key===context.current?.key);
  $('pairSource').hidden=!byId || !pair;
  $('pairSource').textContent=byId && pair ? 'https://chatgpt.com/c/'+pair.chat : '';
  $('unlink').hidden=!context?.current || (byId && context.current.threadId!==p?.threadId);
  $('session').value = p?.threadId || '';
  $('timeRow').hidden = !p;
  $('activity').textContent = p ? 'Активность · ' + time(p) : '';
  $('thread').title = p?.session || '';
  panel('details', 'idRow', false);
  $('bind').textContent = 'Привязать';
  $('bind').title = 'Привязать';
  compareChoice(p);
  const issue = preview.ambiguous && !p ? 'У чата несколько прежних назначений. Выбери нужную сессию.' : preview.state === 'busy' && p?.key === preview.current?.key ? messages.BUSY :
    preview.state === 'missing' && !p ? 'Сохранённое назначение недоступно. Проверь UUID и фактическую папку.' :
    byId ? '' :
    group && blocked.length && !preview.options.some(o=>groupOf(o)===group) ?
      'Нет доступных сессий · '+[...new Set(blocked.map(o=>unavailableReasons[o.reason] || 'нет доступа'))].join(', ') :
    project?.shared && $('thread').disabled ? 'Сессии без однозначного проекта ищи по пометке «общий каталог».' :
    group && $('thread').disabled ? 'Нет доступных сессий. Проверь проект в Codex Desktop.' : '';
  $('hint').className = issue ? 'error' : '';
  $('hint').textContent = issue;

}

function selectProject(key) {
  const group = $('project').value;
  const list = preview.options.filter(p => !p.manualOnly && groupOf(p) === group);
  const blocked = (preview.unavailable || []).filter(p => !p.manualOnly && groupOf(p) === group);
  const thread = $('thread');
  thread.replaceChildren();
  thread.disabled = !list.length && !blocked.length;
  if (!list.some(p => p.key === key) || list.length !== 1) thread.add(new Option(!group ? 'Сначала выбери проект' :
    list.length ? 'Выбери сессию' : 'Нет доступных сессий', ''));
  for (const p of list) {
    const shared = list.some(o => o !== p && o.session === p.session);
    const label = shared ? p.session + ' · ' + time(p) + ' · ' + p.threadId.slice(-8) : p.session;
    thread.add(new Option(label, p.key));
  }
  for (const p of blocked) {
    const option = new Option(p.session+' · '+p.threadId.slice(-8)+' · '+(unavailableReasons[p.reason] || 'недоступна'),'');
    option.disabled=true;
    thread.add(option);
  }
  if (key && list.some(p => p.key === key)) thread.value = key;
  selectSession();
}

function resetSelection(cwd, key) {
  const projects = [...preview.projects];
  const select = $('project');
  select.replaceChildren(new Option('Выбери проект', ''));
  for (const p of projects) {
    const common = projects.some(o => o !== p && o.name.toLowerCase() === p.name.toLowerCase());
    select.add(new Option(p.demo ? p.name + ' · тестовая привязка' : common ? p.name + ' · ' + p.cwd : p.name, groupOf(p)));
  }
  const options = [...preview.options,...(preview.unavailable || [])];
  const target = key && options.find(p=>p.key===key);
  const groups = new Set(options.filter(p=>p.cwd===cwd).map(groupOf));
  const matches = projects.filter(p=>p.cwd===cwd);
  const saved = projects.find(p=>groupOf(p)===cwd);
  select.value = target ? groupOf(target) : saved ? groupOf(saved) :
    groups.size===1 ? [...groups][0] : matches.length===1 ? groupOf(matches[0]) : '';
  selectProject(key);
}

// Refresh only the open picker. A late reply must never restore a stale
// choice, mutate the editable packet or change the confirmed destination.
let loadingCatalog;
function refreshCatalog() {
  if (byId) return;
  if (loadingCatalog) return loadingCatalog;
  if (locked || invalidated || document.hidden || !preview || $('settings').hidden || $('route').hidden) return;
  const old=preview;
  loadingCatalog=(async()=>{
    const result=await call('preview');
    if (byId || old!==preview || locked || invalidated || document.hidden || $('settings').hidden) return;
    if (old.revision!==result.revision || old.current?.key!==result.current?.key) throw Error('STALE_TARGET');
    const signature=v=>JSON.stringify([v.projects,v.options,v.unavailable,v.state]);
    if (signature(old)===signature(result)) return;
    const group=$('project').value, key=selected()?.key;
    preview=result;
    renderDestination(result);
    resetSelection(group,key);
  })().catch(err=>{
    if (old===preview && !locked && !invalidated) status(messages[err.message] || messages.CATALOG,true);
  }).finally(()=>{loadingCatalog=null;});
  return loadingCatalog;
}

function edit(open) {
  panel('edit', 'settings', open);
  $('edit').title = open ? 'Свернуть настройки связки' : 'Изменить связку';
  $('edit').setAttribute('aria-label',$('edit').title);
  modeUUID(false);
  if (!open) resetSelection(preview.current.cwd, preview.current.key);
  showAnswer(open ? '' : cached);
}

function renderDestination(data) {
  const current=data.current;
  $('boundName').textContent = current ? current.session || 'Без названия' : '';
  $('boundName').title = current ? [...new Set([current.session,current.displayName,current.cwd,current.threadId].filter(Boolean))].join('\n') : '';
  $('summary').hidden = $('edit').hidden = data.state!=='bound';
  $('verified').toggleAttribute('hidden', data.state!=='bound');
  $('unlink').hidden = !current;
}

async function render(data, keepOpen = false, previous) {
  // A stale 'active' row after a crash is not evidence of a live connection.
  if (data.state === 'bound' && data.prior?.active) {
    const port = await chrome.runtime.sendMessage({ op: 'activeTurn', chat: initial.chat,
      target: data.current.key, base: data.prior.turn, revision: data.revision }).catch(() => null);
    if (!port?.available) {
      data.prior = null;
      data.lostPort = true;
    }
  }
  preview = data;
  const bound = data.state === 'bound';
  renderDestination(data);
  $('route').hidden = $('send').hidden = false;
  $('task').inert=true;
  $('task').hidden = !initial.messages.length;
  const match = data.current;
  const key = data.added ? null : previous ? previous.key : match?.key;
  resetSelection(data.added || (previous ? previous.cwd : match?.cwd), key);
  cached = '';
  if (bound && !data.queueProof) {
    const storageKey = initial.chat + '/' + data.current.key;
    cached = (await chrome.storage.session.get(storageKey))[storageKey] || '';
  }
  edit(!bound || keepOpen);
  try { await composer.restore(); } finally { $('task').inert=false; }
}

function click(id, handler) {
  $(id).addEventListener('click', event => {
    if (event.isTrusted && !locked && !event.currentTarget.disabled) handler();
  });
}

async function act(op) {
  const p = selected();
  const manual=byId && ['bind','rebind','unbind'].includes(op);
  const context=manual ? pair?.view : preview;
  if(!context)return;
  const chat=manual ? pair.chat : initial.chat;
  const target = op === 'unbind' ? context.current.key : p?.key;
  const revision = context.revision;
  locked = true;
  const controls = [...document.querySelectorAll('#route button,#route input,#route select,#task button,#task input,#text,#send')].filter(el => !el.disabled);
  for (const el of controls) el.disabled = true;
  status('Проверяю чат…');
  try {
    if (!sameChat(chatRoute(await activeTab()))) throw Error('CHANGED');
    if (op === 'send') {
      if (preview.state !== 'bound' || !$('settings').hidden || target !== preview.current.key) throw Error('STALE_TARGET');
      // Validate only this chat's selection. The frozen preview supplies the bytes.
      const now = await snapshot(initial.limit ? 120 : 0);
      if (!sameChat(now)) throw Error('CHANGED');
      if (!composer.sourcesAvailable(now)) throw Error('SOURCE_MISSING');
      const fresh = await call('preview');
      if (!fresh.queueProof || fresh.state!=='bound' || fresh.revision!==revision ||
          fresh.current?.key!==target || fresh.current.cwd!==p.cwd || fresh.current.threadId!==p.threadId)
        throw Error('STALE_TARGET');
      preview.queueProof=fresh.queueProof;
      const packet = await composer.outgoing();
      await activeTab();
      status(packet.queueProof ? 'Передаю в очередь Codex Desktop…' :
        packet.active ? 'Проверяю корректировку…' : 'Ожидаю Codex. Для уточнения открой окно снова.');
      const result = await call('send', { target, revision, ...packet });
      if (packet.queueProof) {
        if (result.status !== 'queued' || !result.queueId || result.exitCode !== 0) throw Error('QUEUE_UNKNOWN');
        for (const el of controls) el.disabled = false;
        locked = false;
        composer.queued(result, packet);
        queueStatus(result);
        center.update().catch(()=>{});
        return;
      }
      showAnswer(result.answer);
      status((result.steered ? 'Корректировка принята · ' : 'Получен ответ · ') + result.turnId.slice(-8));
      if (result.answer) $('result').scrollIntoView({ block: 'nearest' });
      return;
    }
    const refresh = op === 'preview';
    status(refresh ? 'Обновляю список Codex…' : 'Проверяю привязку…');
    if(manual && (chatId()!==chat || codexId()!==p?.threadId || (op==='unbind' && p.threadId!==context.current.threadId)))throw Error('STALE_TARGET');
    const verifying=byId && (op==='bind'||op==='rebind');
    if(verifying && (!p?.choiceProof || p.threadId!==$('threadRef').value))throw Error('STALE_TARGET');
    const result = await call(op, refresh ? {} : { chat, target, revision,
      ...(verifying ? {threadRef:p.threadId} : {}),
      ...(op!=='unbind' && p?.choiceProof ? {choiceProof:p.choiceProof} : {}) });
    for (const el of controls) el.disabled = false;
    if (!refresh && op!=='unbind' && (result.current?.key!==target || result.current.threadId!==p.threadId ||
        result.current.cwd!==p.cwd)) throw Error('STALE_TARGET');
    if (refresh && preview.current?.key !== result.current?.key) throw Error('STALE_TARGET');
    locked = false;
    if(chat!==initial.chat){
      modeUUID(false);
      resetSelection(preview.current?.cwd,preview.current?.key);
      if(preview.state==='bound')edit(false);
      status(op==='unbind'?'Выбор сессии снят.':'Связка сохранена');
      return;
    }
    await render(result, refresh, op === 'preview' ? p || {cwd:$('project').value} : null);
    const desktop=result.projects.filter(row=>row.group?.startsWith('project/')).length;
    status(op === 'unbind' ? 'Выбор сессии снят.' : op === 'preview'
      ? 'Проектов ' + desktop + ' · Сессий ' + result.options.filter(o => !o.demo && !o.manualOnly).length : '');
  } catch (error) {
    if (op==='send') center.update().catch(()=>{});
    if (op === 'send' && !invalidated) {
      for (const el of controls) el.disabled = false;
      locked = false;
      if (error.message === 'BUSY') await composer.remember('BUSY');
      composer.update();
      const code = Number.isInteger(error.exitCode) ? ' · код ' + error.exitCode : '';
      const reason=Object.hasOwn(messages,error.message)?error.message:'HOST';
      status((messages[error.reason] || messages[reason]) + ' [' + reason + code + ']', true);
      return;
    }
    for (const el of controls) el.disabled=false;
    locked=false;
    if(byId && (op==='bind'||op==='rebind')){
      resolved=undefined;
      selectSession();
    }
    fail(error);
  }
}

let sourcePending=false;
async function refreshSource(automatic=false){
  if(sourcePending || locked || invalidated || document.hidden)return;
  if(automatic && (initial?.limit!==3 || !initial?.chat || $('composeTab').getAttribute('aria-pressed')==='false'))return;
  // Refresh an empty selection without discarding a pinned draft, changes
  // to the target picker, or the user's scroll position.
  if (!preview || (!automatic && $('task').hidden)) {if(!automatic)refresh();return;}
  const activeDraft=()=>!!$('text').value || !$('text').readOnly || !!$('messages').querySelector('input:checked');
  if (activeDraft() || (!automatic && !$('settings').hidden) || $('task').inert) return;
  sourcePending=true;
  const original=initial;
  const top=$('scroll').scrollTop, position=$('messages').scrollTop;
  try {
    const next=await snapshot(initial.limit);
    if (locked || invalidated || initial!==original || activeDraft() || (!automatic && !$('settings').hidden) || !sameChat(next)) return;
    if(automatic && next.messages.length===original.messages.length &&
        next.messages.every((m,i)=>m.key===original.messages[i].key && m.part===original.messages[i].part))return;
    initial=next;
    $('task').hidden=false;
    displayChat(next.title);
    $('diagnose').hidden=true;
    if ($('status').className==='error' && !original.messages.length) status('');
    composer.redraw();
    $('messages').scrollTop=position;
    $('scroll').scrollTop=top;
  } catch(e) {if(!automatic)status(messages[e.message] || messages.HOST,true);}
  finally {sourcePending=false;}
}
function displayChat(title) {
  $('chat').textContent = title || 'ChatGPT';
  $('chat').title = $('chat').textContent + ' · ' + initial.chat.slice(-8);
}
function theme(name) {
  document.documentElement.dataset.theme = name;
  for (const mode of ['light','dark']) $(mode+'Theme').setAttribute('aria-pressed', String(name===mode));
}
async function init() {
  $('aboutVersion').textContent = $('version').textContent = 'v.' + chrome.runtime.getManifest().version;
  $('version').addEventListener('click',async()=>{
    $('iconMode').value=(await chrome.storage.local.get('iconMode')).iconMode||'auto';
    $('about').showModal();
  });
  $('iconMode').addEventListener('change',()=>chrome.storage.local.set({iconMode:$('iconMode').value}));
  // In Edge an invisible offscreen document can retain the previous
  // scheme after a browser-only appearance change. The visible panel can
  // publish the actual CSS scheme without a timer or page permission.
  const media=matchMedia('(prefers-color-scheme: dark)');
  const announce=()=>chrome.storage.session.set({panelScheme:{dark:media.matches,at:Date.now()}});
  media.addEventListener('change',announce);
  document.addEventListener('visibilitychange',()=>{if (!document.hidden) announce();});
  chrome.storage.onChanged.addListener((c,area)=>{if (area==='local' && c.iconMode?.newValue==='auto') announce();});
  announce();
  $('grant').addEventListener('click', async e => {
    if (!e.isTrusted) return;
    const ok = await chrome.permissions.request(access).catch(()=>false);
    if (ok) refresh();
    else status('Ручной режим. Нажми значок CoBr на вкладке ChatGPT и выбери «Обновить».');
  });
  chrome.tabs.onActivated.addListener(tab => {
    if (tab.windowId === windowId && tab.tabId !== activeId) refresh();
  });
  chrome.tabs.onUpdated.addListener((id,change) => {
    if (id !== activeId) return;
    if (initial && !invalidated && change.title && !change.url) {
      displayChat(change.title.replace(/^ChatGPT\s+[-–—|]\s+|\s+[-–—|]\s+ChatGPT$/gi,'').trim());
    }
    if (change.status === 'loading' || (change.url && new URL(change.url).pathname !== activePath) ||
        (change.status === 'complete' && !initial && $('status').textContent)) refresh();
  });
  chrome.permissions.onRemoved.addListener(refresh);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      for (const reader of readers.values()) reader.port?.disconnect();
    } else refresh();
  });
  $('access').hidden = await chrome.permissions.contains(access);
  theme((await chrome.storage.local.get('theme')).theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  for (const next of ['light','dark']) $(next+'Theme').addEventListener('click', event => {
    if (!event.isTrusted) return;
    theme(next);
    chrome.storage.local.set({ theme: next });
  });
  center.init();
  // ChatGPT source and Codex destination are independent.
  initial = {...chatRoute(await activeTab()),messages:[],limit:3};
  if (!initial.title) initial.title='ChatGPT';
  displayChat(initial.title);
  $('project').addEventListener('change', () => selectProject());
  $('thread').addEventListener('change', selectSession);
  click('edit', () => { status(''); edit($('settings').hidden); refreshCatalog(); });
  click('details', () => panel('details', 'idRow', $('idRow').hidden));
  click('copyId', async () => {
    try {
      await navigator.clipboard.writeText($('session').value);
      status('Thread ID скопирован.');
    } catch {
      $('session').select();
      status('Нажми Ctrl+C, чтобы скопировать ID.');
    }
  });
  click('reload', () => act('preview'));
  click('fromCatalog', () => modeUUID(false));
  click('byUuid', () => { modeUUID(true); $('threadRef').focus(); });
  click('resolveId', resolveId);
  for(const id of ['chatRef','threadRef']) $(id).addEventListener('input', () => {
    pair=undefined;
    lookup++;
    resolved=undefined;
    $('resolveId').disabled=false;
    selectSession();
  });
  click('cancelChoice', () => {
    modeUUID(false);
    resetSelection(preview.current?.cwd,preview.current?.key);
    if(preview.state==='bound')edit(false);
  });
  click('bind', () => act((byId?pair?.view:preview)?.current ? 'rebind' : 'bind'));
  click('unlink', () => act('unbind'));
  click('send', () => act('send'));
  status('Ищу проекты и сессии Codex…');
  // Returning a report only requires the binding and the destination editor.
  // A missing or still streaming ChatGPT transcript must not block the inbox.
  center.restore().catch(()=>{});
  preview = await call('preview');
  let readError;
  try {
    const data=await snapshot();
    if (!sameChat(data)) throw Error('CHANGED');
    initial=data;
    displayChat(data.title);
    $('diagnose').hidden = !['NO_ROLE','NO_BODY','EMPTY_BODY','NO_ASSISTANT'].includes(initial.warning);
  } catch(e) { readError=e; }
  composer.init();
  await render(preview);
  const sourceTimer=setInterval(()=>refreshSource(true),3000);
  window.addEventListener('pagehide',()=>clearInterval(sourceTimer),{once:true});
  const catalogTimer=setInterval(refreshCatalog,30000);
  window.addEventListener('pagehide',()=>clearInterval(catalogTimer),{once:true});
  status('');
  if (preview.queueProof) queueStatus(preview.last, true);
  composer.reportDraft();
  if (readError) {
    const bindDisabled=$('bind').disabled;
    fail(readError);
    $('bind').disabled=bindDisabled;
  }
}
$('diagnose').addEventListener('click', async event => {
  if (!event.isTrusted) return;
  $('diagnose').disabled = true;
  try {
    const tab = await activeTab();
    if (!sameChat(chatRoute(tab))) throw Error('CHANGED');
    const [probe] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: inspectStructure });
    if (!probe?.result) throw Error('NO_RESULT');
    const result = await chrome.runtime.sendNativeMessage('expc.codexbridge', { op: 'domCounts', counts: probe.result });
    if (!result?.ok) throw Error('HOST');
    $('diagnose').textContent = 'Диагностика ' + chrome.runtime.getManifest().version + ' сохранена в .local';
  } catch {
    $('diagnose').textContent = 'Не удалось сохранить диагностику';
  }
});
init().catch(error => { $('chat').textContent = 'ChatGPT'; fail(error); });
