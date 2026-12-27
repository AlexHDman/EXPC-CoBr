'use strict';

const panelCopy = {
  "Разорвать связь": "Unlink",
  "Связка сохранена": "Binding saved",
  "Введи UUID чата или ссылку https://chatgpt.com/c/UUID.": "Enter a chat UUID or https://chatgpt.com/c/UUID.",
  "Введи полный UUID или ссылку codex://threads/UUID.": "Enter a full UUID or codex://threads/UUID link.",
  "Сессия с этим UUID недоступна в текущем аккаунте, архивирована или не поддерживает прямой ввод.": "Thread unavailable for this account, archived or closed to direct input.",
  "Сессия найдена, но её рабочая папка недоступна. Проверь путь в Codex Desktop. Привязка не изменена.": "Thread found, but its folder is unavailable. Check Codex Desktop. Binding unchanged.",
  "У каталога несколько проектов. Проверь принадлежность сессии в Desktop.": "Several projects share this folder. Verify membership in Desktop.",
  "Сессия или её рабочий каталог изменились. Проверь назначение ещё раз.": "The session or folder changed. Verify the destination again.",
  "Открой сохранённый чат на https://chatgpt.com.": "Open a saved chat at https://chatgpt.com.",
  "ChatGPT ещё формирует ответ. Дождись окончания и обнови чат кнопкой ↻.": "ChatGPT is still responding. Wait, then refresh.",
  "Беседа превышает лимит пакета. Выбери сообщения или отдельные блоки.": "Chat exceeds the package limit. Select messages or blocks.",
  "Открой CoBr значком на вкладке ChatGPT или разреши автоматическое чтение.": "Open CoBr on the ChatGPT tab or allow automatic reading.",
  "Edge не запустил чтение страницы. Обнови вкладку ChatGPT и проверь доступ расширения к сайту.": "Edge could not read the page. Reload ChatGPT and check site access.",
  "Вкладка не вернула результат чтения. Обнови ChatGPT и повтори.": "No result from the tab. Reload ChatGPT and retry.",
  "Область беседы не отображается. Вернись к тексту чата.": "Conversation hidden. Switch to the transcript.",
  "Не найдены признаки автора. Открой текст беседы. Если ответ виден, сохрани диагностику.": "No author markers found. Open the transcript or save diagnostics.",
  "Видно несколько бесед или вариантов ответа. Оставь открытым один завершённый ответ.": "Multiple conversations or variants visible. Show one completed answer.",
  "Найден промежуточный комментарий. Дождись итогового ответа.": "Intermediate comment detected. Wait for the final answer.",
  "Не удалось сопоставить ответ с ветвью ассистента. Передача остановлена.": "Assistant branch could not be verified. Transfer stopped.",
  "Виден только фрагмент беседы или кода. Перейди к концу ответа и дождись полной загрузки.": "Only part of the conversation or code is loaded. Scroll to the end and wait.",
  "Последнее сообщение от тебя. Дождись ответа ассистента.": "Your message is last. Wait for the assistant.",
  "Автор последнего сообщения не подтверждён. Отправка заблокирована.": "Last author unverified. Sending blocked.",
  "Ответ найден, но текст пока недоступен. В голосовом режиме открой расшифровку.": "Text not available yet. In voice mode, open the transcript.",
  "Ответ найден, но текст не прочитан. Если блок уже виден целиком, сохрани диагностику DOM.": "Cannot read the answer. Save DOM diagnostics if the entire block is visible.",
  "Вкладка или чат изменились. Обнови чат кнопкой ↻.": "Tab or chat changed. Refresh the chat.",
  "Выбранное сообщение недоступно. Обнови чат и выбери сообщения заново.": "Message unavailable. Refresh and select again.",
  "Codex отклонил авторизацию. Проверь подключение в Desktop.": "Codex authentication failed. Check Desktop.",
  "Нет связи с Codex. Проверь сеть и статус в Desktop.": "Cannot reach Codex. Check the network and Desktop status.",
  "Ошибка API Codex. Проверь доступность сервиса.": "Codex API error. Check service availability.",
  "Привязка изменилась. Обнови чат кнопкой ↻.": "Binding changed. Refresh the chat.",
  "Это задание уже отправлялось в данную сессию. Повтор заблокирован.": "Already sent to this thread. Duplicate blocked.",
  "Сессия занята другим клиентом. Пакет не отправлен. Повтора не будет.": "Thread busy in another client. Not sent. No automatic retry.",
  "Не удалось проверить встроенный CLI Codex Desktop. Пакет не отправлен.": "Cannot verify the bundled Desktop CLI. Not sent.",
  "Пакет не отправлен. Команда превышает лимит Windows в 32 767 единиц UTF-16. Сократи пакет.": "Not sent. Shorten the package to fit the Windows limit of 32,767 UTF-16 units.",
  "Ошибка codex queue. Проверь сессию в Desktop. Повтора не будет.": "Codex queue error. Check Desktop. No automatic retry.",
  "Результат постановки в очередь неизвестен. Проверь сессию в Desktop. Повтора не будет.": "Queue result unknown. Check Desktop. No automatic retry.",
  "Предыдущее задание изменилось. Проверь сессию и открой CoBr заново.": "Previous task changed. Check the thread and reopen CoBr.",
  "Codex отклонил корректировку. Проверь состояние задания.": "Codex rejected the correction. Check task status.",
  "Codex сообщил об ошибке выполнения. Проверь сессию.": "Codex reported a failure. Check the thread.",
  "Нет текста или его нельзя передать через аргумент Windows (NUL или повреждённый Unicode).": "Empty text or invalid Windows argument (NUL or broken Unicode).",
  "Проверь полный путь к существующему локальному каталогу без ссылок.": "Enter the full path to an existing local folder without links.",
  "Тестовый каталог исключён из рабочего списка.": "Test directory excluded from the catalog.",
  "Не удалось получить полный список Codex. Открой окно заново.": "Incomplete Codex catalog. Reopen the panel.",
  "App Server завершился. Проверь доступность локального Codex.": "App Server exited. Check local Codex availability.",
  "Время ожидания истекло. Проверь состояние сессии в Codex.": "Timed out. Check the session in Codex.",
  "Нет связи с агентом. Проверь регистрацию Native Messaging.": "Agent offline. Check Native Messaging registration.",
  "Соединение прервано. Проверь результат в Codex перед повтором.": "Connection lost. Verify the result in Codex before retrying.",
  "Каталог или сессия не совпадают с профилем.": "Folder or session does not match the profile.",
  "Codex не подтвердил безопасный режим. Отправка отменена.": "Codex did not confirm safe mode. Send canceled.",
  "Ошибка агента ·": "Agent error ·",
  "Последний пакет ·": "Last package ·",
  "Доставлено ·": "Delivered ·",
  "Поставлено в очередь ·": "Queued ·",
  "Ошибка codex queue · код": "Codex queue error · code",
  "неизвестен": "unknown",
  "Нет данных": "No data",
  "Путь недоступен": "Path unavailable",
  "UUID недоступен": "UUID unavailable",
  "Сейчас": "Current",
  "Новая": "New",
  "Проверяю UUID в Codex Desktop…": "Checking UUID in Codex Desktop…",
  "каталог недоступен": "folder unavailable",
  "путь изменился": "path changed",
  "профиль изменился": "profile changed",
  "ввод недоступен": "input unavailable",
  "ответвление": "fork",
  "временная сессия": "temporary session",
  "дочерняя сессия": "child session",
  "зависимая сессия": "dependent session",
  "не корневая сессия": "not a root thread",
  "нет прямого ввода": "no direct input",
  "Активность ·": "Activity ·",
  "Перепривязать": "Rebind",
  "Привязать": "Bind",
  "У чата несколько прежних назначений. Выбери нужную сессию.": "Multiple previous destinations. Choose a session.",
  "Сохранённое назначение недоступно. Проверь UUID и фактическую папку.": "Saved destination unavailable. Verify the UUID and folder.",
  "Нет доступных сессий ·": "No available sessions ·",
  "нет доступа": "no access",
  "Сессии без однозначного проекта ищи по пометке «общий каталог».": "Look for “shared folder” when project ownership is unclear.",
  "Нет доступных сессий. Проверь проект в Codex Desktop.": "No available sessions. Check the project in Codex Desktop.",
  "Сначала выбери проект": "Choose a project first",
  "Выбери сессию": "Choose a session",
  "Нет доступных сессий": "No available sessions",
  "недоступна": "unavailable",
  "Выбери проект": "Choose a project",
  "· тестовая привязка": "· test binding",
  "Свернуть настройки связки": "Collapse binding settings",
  "Изменить связку": "Edit binding",
  "Без названия": "Untitled",
  "Проверяю чат…": "Checking chat…",
  "Передаю в очередь Codex Desktop…": "Sending to Desktop Queue…",
  "Проверяю корректировку…": "Checking correction…",
  "Ожидаю Codex. Для уточнения открой окно снова.": "Waiting for Codex. Reopen the panel to follow up.",
  "Корректировка принята ·": "Correction accepted ·",
  "Получен ответ ·": "Reply received ·",
  "Обновляю список Codex…": "Updating Codex list…",
  "Проверяю привязку…": "Checking binding…",
  "Выбор сессии снят.": "Session selection cleared.",
  "Проектов": "Projects",
  "· Сессий": "· Sessions",
  "· код": "· code",
  "Ручной режим. Нажми значок CoBr на вкладке ChatGPT и выбери «Обновить».": "Manual mode. Click CoBr on the ChatGPT tab and select Refresh.",
  "Thread ID скопирован.": "Thread ID copied.",
  "Нажми Ctrl+C, чтобы скопировать ID.": "Press Ctrl+C to panelCopy the ID.",
  "Ищу проекты и сессии Codex…": "Finding Codex projects and sessions…",
  "Диагностика": "Diagnostics",
  "сохранена в .local": "saved in .local",
  "Не удалось сохранить диагностику": "Could not save diagnostics",
  "Выбрано блоков": "Blocks selected",
  "Сообщения": "Messages",
  "· выбрано": "· selected",
  "из": "of",
  "Готово": "Done",
  "Править": "Edit",
  "Источник недоступен. Сохрани черновик, очисти выбор и выбери сообщения заново.": "Source unavailable. Save your draft, clear selection and reselect messages.",
  "В этом чате нет подтверждённого задания CoBr для выбранной сессии.": "No confirmed CoBr task for this thread in this chat.",
  "Корректировка встанет в очередь. Момент применения определяет Codex Desktop.": "Correction will be queued. Codex Desktop determines when it applies.",
  "Задание выполняется. Доступна только корректировка через исходное соединение.": "Task running. Corrections require the original connection.",
  "Нет подтверждения результата. Проверь сессию в Codex.": "Result unconfirmed. Check the session in Codex.",
  "Незавершённый ответ исключён.": "Incomplete response excluded.",
  "Показаны только доступные сообщения. [": "Showing available messages only. [",
  "Вы": "You",
  "Ассистент": "Assistant",
  "Выбрать сообщение": "Select message",
  "Задание Codex": "Codex task",
  "Блок": "Block",
  "Свернуть сообщение": "Collapse message",
  "Показать сообщение целиком": "Show full message",
  "Сними выбор, чтобы создать новый пакет.": "Clear selection to create a new package.",
  "Чтобы изменить состав пакета, сначала нажми «Сбросить правку».": "Click “Reset edit” before changing the selection.",
  "Пакет восстановлен после [BUSY]. Повтора не было.": "Draft restored after [BUSY]. No retry.",
  "Пакет восстановлен. Проверь статус в Codex перед повтором. [": "Draft restored. Check Codex before retrying. [",
  "Других загруженных сообщений нет. Прокрути беседу выше и повтори.": "No more loaded messages. Scroll up and retry.",
  "Проверяю полноту беседы…": "Checking chat completeness…",
  "Черновик": "Draft",
  "В очереди": "Queued",
  "Выполняется": "Running",
  "Завершено": "Completed",
  "Ошибка": "Error",
  "Требуется решение": "Action required",
  "Не подтверждён": "Unconfirmed",
  "В поле ChatGPT уже есть текст. Сохрани его перед вставкой.": "The ChatGPT composer contains a draft. Save it before inserting.",
  "Поле ввода не найдено. Открой текстовый чат или скопируй выбранное кнопкой ⧉.": "Composer not found. Open text chat or panelCopy the selection with ⧉.",
  "Найдено несколько полей. Вставка отменена. Можно скопировать выбранное.": "Multiple composers found. Insertion canceled. Copy the selection instead.",
  "Edge не разрешил копирование. Выдели нужный текст и нажми Ctrl+C.": "Edge blocked copying. Select text and press Ctrl+C.",
  "Проверь вставленный текст в ChatGPT. Повторной вставки не было.": "Check the inserted text in ChatGPT. No repeat insertion.",
  "Нет связи с локальным агентом. Проверь Native Messaging.": "Cannot reach the local agent. Check Native Messaging.",
  "Проверь привязку исходного чата и доступ к нему.": "Check the original chat binding and access.",
  "Активная вкладка изменилась. Открой исходный чат.": "Active tab changed. Open the original chat.",
  "Открой CoBr на нужной вкладке или разреши доступ к chatgpt.com.": "Open CoBr on the target tab or allow chatgpt.com access.",
  "Не удалось выполнить действие. Проверь доступ и привязку.": "Action failed. Check access and binding.",
  "Открыть чат": "Open chat",
  "Чат открыт. Проверь блоки и нажми «Вставить выбранное».": "Chat open. Review blocks and click “Insert selected”.",
  "Выбранный текст скопирован.": "Selected text copied.",
  "Копировать выбранное": "Copy selected",
  "Вставить выбранное": "Insert selected",
  "Текст вставлен. Проверь и отредактируй его в ChatGPT. Отправка остаётся за тобой.": "Text inserted. Review and edit in ChatGPT before sending manually.",
  "Вставить в пустое поле без отправки": "Insert into an empty composer without sending",
  "Сначала открой соответствующий чат": "Open the matching chat first",
  "Чат открыт": "Chat open",
  "Выбрать всё": "Select all",
  "Очистить": "Clear",
  "Прочитано": "Read",
  "Загружаю…": "Loading…",
  "Задание №": "Task #",
  "· Идентификаторы": "· IDs",
  "Пакет": "Package",
  "Папка": "Folder",
  "Ввод": "Input",
  "Ответ": "Reply",
  "Текст этой ранней отправки не сохранён.": "Text unavailable for this earlier submission.",
  "Перейти в исходный чат и предложить вставку": "Open original chat and offer insertion",
  "Открыть задание": "Open task",
  "Развернуть или свернуть": "Expand or collapse",
  "Текст недоступен": "Text unavailable",
  "Загружаю историю…": "Loading history…",
  "Все проекты": "All projects",
  "Здесь появятся подтверждённые ответы Codex.": "Confirmed Codex replies will appear here.",
  "Здесь появится история передачи заданий.": "Sent tasks will appear here.",
  "История Codex получена не полностью.": "Codex history is incomplete.",
  "Не удалось проверить одну из сессий.": "Could not verify a session.",
  "Ошибка локального агента.": "Local agent error.",
  "Агент не принял запрос. Проверь версии агента и расширения.": "Request rejected. Check agent and extension versions.",
  "Агент не смог обновить структуру истории.": "Agent could not update history storage.",
  "Синхронизации ещё не было": "Not yet synced",
  "Обновлено ·": "Updated ·",
  "· проверено сессий": "· sessions checked",
  "CoBr · Не удалось включить боковую панель Edge": "CoBr · Unable to enable Edge side panel",
  "CoBr · Side Panel API недоступен в этом браузере": "CoBr · Side Panel API unavailable in this browser",
  "О CoBr и значок панели": "About CoBr and toolbar icon",
  "Тема панели": "Panel theme",
  "Светлая тема": "Light theme",
  "Тёмная тема": "Dark theme",
  "Центр заданий": "Task center",
  "Отправка": "Send",
  "Исходящие": "Outbox",
  "Входящие": "Inbox",
  "Фильтр по проекту": "Filter by project",
  "Новее": "Newer",
  "Ранее": "Earlier",
  "Автоматически читать активный чат при открытой панели.": "Read the active chat automatically while the panel is open.",
  "Читать только активный чат при открытой панели": "Read only the active chat while the panel is open",
  "Разрешить авточтение chatgpt.com": "Allow auto-read on chatgpt.com",
  "Текущая связка": "Current binding",
  "Связка подтверждена": "Binding confirmed",
  "Чат ChatGPT": "ChatGPT chat",
  "Сессия Codex": "Codex session",
  "Выбор сессии": "Select a session",
  "Из списка": "From list",
  "По UUID": "By UUID",
  "Обновить список проектов": "Refresh projects",
  "UUID сессии Codex или ссылка": "Codex thread UUID or link",
  "UUID или codex://threads/…": "UUID or codex://threads/…",
  "Проверить": "Validate",
  "Проект": "Project",
  "Сессия": "Session",
  "Показать полный Thread ID": "Show full Thread ID",
  "Копировать Thread ID": "Copy Thread ID",
  "Отмена": "Cancel",
  "Снять выбор сессии": "Clear session selection",
  "Снять привязку": "Unbind",
  "Снять выбор сессии?": "Clear session selection?",
  "Снять": "Remove",
  "Сохранить диагностику DOM без текста": "Save DOM diagnostics without text",
  "Режим передачи": "Send mode",
  "Задание": "Task",
  "Дополнение / корректировка": "Follow-up / correction",
  "Содержимое": "Content",
  "Весь чат": "Entire chat",
  "Сообщение": "Message",
  "Выбранные блоки": "Selected blocks",
  "Показать более ранние сообщения": "Show earlier messages",
  "Ранее ↑": "Earlier ↑",
  "Выбрать все": "Select all",
  "Сообщения чата": "Chat messages",
  "Добавить выделенный фрагмент": "Add selected fragment",
  "Итоговый пакет": "Final package",
  "Сбросить правку": "Reset edit",
  "Выбери одно или несколько сообщений": "Select one or more messages",
  "Последний ответ Codex": "Last Codex reply",
  "Синхронизация…": "Syncing…",
  "каждые 3 с": "every 3 s",
  "Сверить очередь, ответы и счётчики": "Check queue, replies and counters",
  "Обновить": "Refresh",
  "Передать в Codex": "Send to Codex",
  "Значок на панели Edge": "Edge toolbar icon",
  "Auto использует цветовую схему страниц. Если тема панели Edge отличается, выбери Light или Dark.": "Auto follows the page color scheme. If the Edge toolbar differs, select Light or Dark.",
  "Закрыть": "Close",
  "Авто": "Auto",
  "Светлый": "Light",
  "Тёмный": "Dark",
  "Язык": "Language",
  "Русский": "Russian",
  "Английский": "English"
};

// Translate UI nodes only. Keep the original text per node for immediate switching.
(() => {
  const keys = Object.keys(panelCopy).sort((a,b)=>b.length-a.length);
  const pattern = new RegExp(keys.map(k=>k.replace(/[.*+?^$()|[\]\\]/g,'\\$&')).join('|'),'gu');
  const original = new WeakMap();
  const controls = document.querySelectorAll('.languages button');
  const compound = '#status,#syncTime,#syncError,#boxStatus,#hint,#activity,#notice,#count,#diagnose,.state';
  let language = localStorage.getItem('cobr.language')==='en'?'en':'ru';
  function render(node,attr='') {
    const el = attr ? node : node.parentElement;
    if (!el || el.matches('#chat,#boundName,#path,#answer,textarea,script,style') ||
        el.closest('.source,.report,.taskCard .excerpt') ||
        (!attr && el.matches('.entryName,.excerpt:not([data-empty]),option:not([value=""])')) ||
        (attr && el.matches('#project,#thread'))) return;
    if (!attr && el.closest('#messages') && !el.matches('.row,.taskTag')) return;
    const value = attr ? node.getAttribute(attr) : node.data;
    if (!value) return;
    const record = original.get(node) || {};
    const raw = record[attr]?.output===value ? record[attr].raw : value;
    if (!/[а-яё]/iu.test(raw)) { delete record[attr]; return; }
    const key = raw.trim();
    let output = raw;
    if (language==='en') {
      if (Object.hasOwn(panelCopy,key)) output = raw.replace(key,()=>panelCopy[key]);
      else if (el.matches(compound+',.entryMeta summary') || attr==='aria-label')
        output = raw.replace(pattern,k=>panelCopy[k]);
      else if (el.matches('#compare strong,.entryMeta div'))
        output = raw.replace(/^[^·\n]+?(?= ·)/u,k=>panelCopy[k]||k);
      else if (el.matches('option:disabled'))
        output = raw.replace(/[^·]+$/u,k=>' '+(panelCopy[k.trim()]||k.trim()));
    }
    record[attr]={raw,output};
    original.set(node,record);
    if (value!==output) {
      if (attr) node.setAttribute(attr,output);
      else node.data=output;
    }
  }
  const attrs=['title','aria-label','placeholder'];
  function visit(root) {
    if(root.nodeType===3) return render(root);
    if(root.nodeType!==1 || root.matches('.source,.report,textarea,.taskCard .excerpt'))return;
    for(const attr of attrs) if(root.hasAttribute(attr))render(root,attr);
    for(const child of root.childNodes)visit(child);
  }
  function apply(value) {
    document.documentElement.lang=language=value;
    controls.forEach(b=>b.setAttribute('aria-pressed',String(b.value===language)));
    visit(document.body);
  }
  for(const b of controls)b.addEventListener('click',()=>{
    localStorage.setItem('cobr.language',b.value);
    chrome.storage.local.set({panelLanguage:b.value});
    apply(b.value);
  });
  window.addEventListener('storage',e=>{
    if(e.key==='cobr.language')apply(e.newValue==='en'?'en':'ru');
  });
  apply(language);
  new MutationObserver(records=>{
    for(const r of records){
      if(r.attributeName)render(r.target,r.attributeName);
      else if(r.type==='characterData')render(r.target);
      else for(const child of r.addedNodes)visit(child);
    }
  }).observe(document.body,{subtree:true,childList:true,characterData:true,attributeFilter:attrs});
})();
