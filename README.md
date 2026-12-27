<p align="center">
  <img src="assets/EXPC-CoBr.gif" alt="EXPC CoBr — animated two-way bridge between ChatGPT and Codex" width="100%">
</p>

<h1 align="center">EXPC-CoBr — Codex Bridge</h1>

<p align="center"><strong>Connect. Speak. Build.</strong></p>
<p align="center"><a href="#english">English</a> · <a href="#русский">Русский</a></p>

---

## English

**EXPC-CoBr** is an independent Windows and Microsoft Edge integration that connects ChatGPT conversations to existing Codex Desktop sessions. Discuss a task in ChatGPT, select the exact instructions, deliver them to the correct Codex project and review the result without repeatedly switching applications.

### Workflow

| Step | Action |
| :-- | :-- |
| 1 | Choose a Codex project and thread from any saved ChatGPT conversation. |
| 2 | Select messages, individual blocks or a custom text fragment. |
| 3 | Review the outgoing Markdown package and explicitly send it. |
| 4 | Track outgoing tasks and receive Codex reports in the Edge sidebar. |
| 5 | Open the original conversation, insert the selected report as a draft, review and submit it yourself. |

### New in 1.4

- Switch between Russian and English with RU / EN next to the theme controls. Russian is the default. The sidebar remembers your choice and leaves messages and drafts in their original language.
- Compact cards put the gold Codex task badge beside the project and version. The three-line preview colors the engine value purple and shows Light in green, Medium in blue, High in gold and Extra High in red. Both themes support GenUI and legacy headings.
- Use the pencil and **By UUID** to enter a ChatGPT chat and a Codex thread independently. Paste UUIDs or full links, validate both fields, check the exact pair and click **Bind**. **Unlink** takes effect immediately for that chat. Other bindings, receipts and original reply routes are preserved.

ChatGPT links are checked for format only. A Codex destination requires App Server verification. Desktop writer locks can delay folder recovery. Verify the package before sending. The final multi-chat check on live ChatGPT pages was not independently repeated during release testing.

### New in 1.3

- Choose a named project and session from the Codex Desktop catalog, or verify a thread UUID or a **codex://threads/** link with the pencil control. Confirm the session and directory before rebinding. Renames keep the UUID link intact. Older replies keep their original return route.
- The compact sidebar uses Satin Amethyst and Satin Champagne. Gold task badges mark three-line previews of the project, model and assignment. Improved contrast and regular-weight message text make discussion easier to scan. Select just the task block to leave discussion out of the package.
- The Inbox and Outbox synchronize every three seconds while the panel is open. Keep one installation in **Distrib/extension** and use Reload for future updates.

### Current capabilities

- Choose an existing Codex Desktop thread from any saved ChatGPT chat. CoBr remembers the confirmed destination for each chat. Several chats can share a thread.
- Send a task or correction through Desktop Queue. The thread you choose determines the destination, even when the message mentions another project.
- Preview and edit messages, Markdown blocks or text fragments. Your original messages stay intact.
- The Outbox and Inbox update every three seconds while the panel is visible. Refresh checks receipts and replies without resending. A queue receipt confirms queueing only.
- Each packet retains its source chat and thread. Switching tabs cannot redirect a reply. Ambiguous replies stay unlinked. Copy selected blocks or insert them into an empty draft in the original chat.
- Satin Amethyst and Satin Champagne themes. Click the version for About and the new cobra-and-bridge icon modes **Auto / Light / Dark**.

### Project status

**[CoBr 1.4 Stable](https://github.com/AlexHDman/EXPC-CoBr/releases/tag/v1.4)** · [Windows x64 ZIP](https://github.com/AlexHDman/EXPC-CoBr/releases/download/v1.4/CoBr-1.4.zip) · [SHA-256](https://github.com/AlexHDman/EXPC-CoBr/releases/download/v1.4/SHA256SUMS.txt) · [Changelog](CHANGELOG.md)

### Install or update

1. Use Windows x64, Edge with Side Panel support, Node.js 26, .NET Framework 4.x, the npm Codex CLI and a signed-in Codex Desktop with `queue`. [Requirements and upgrade instructions](INSTALL.txt).
2. Compare `Get-FileHash .\CoBr-1.4.zip -Algorithm SHA256` with the checksum. Extract the ZIP to a permanent writable folder.
3. For a new installation, run `.\tools\register.ps1 -CheckOnly` in that folder, then `.\tools\register.ps1` to register the native host for the current Windows user.
4. In `edge://extensions`, enable Developer mode, choose **Load unpacked** and select `Distrib/extension`. Pin CoBr and open a saved ChatGPT chat.

Verify CoBr-1.4.zip against SHA256SUMS.txt and extract it to a permanent folder. Follow [INSTALL.txt](https://github.com/AlexHDman/EXPC-CoBr/blob/v1.4/INSTALL.txt) to register the host once and load Distrib/extension in Edge. Back up .local before upgrading. If moving from the old extension folder, switch the existing installation to the new path once. Keep one CoBr card.

### Platform and privacy

Native Messaging connects Edge to a local agent. SQLite stores readable tasks and replies. Keep the database and profiles private. Avoid secrets in tasks, which are passed as process arguments. [Privacy Policy](PRIVACY.md).

**Moved folders.** Codex Desktop may retain the thread's writer lock after its tab closes, even with an empty queue. In that case recovery returns `BUSY` and keeps the existing binding. Wait for the writer to be released, then check the original UUID and both paths before explicitly retrying recovery. [Recovery and diagnostics](docs/EXPC_BACKLOG.md).

### Roadmap

- [x] 1.0 · Bidirectional task delivery, original-chat replies and automatic mailbox synchronization.
- [x] 1.3 · UUID recovery, permanent installation and task previews.

## Русский

**EXPC-CoBr** — независимое расширение и локальный мост для Windows, связывающие чаты ChatGPT с существующими сессиями Codex Desktop. Обсуждай задачу, выбирай нужные инструкции, передавай их в правильный проект Codex и получай отчёт в той же рабочей среде.

### Рабочий процесс

| Этап | Действие |
| :-- | :-- |
| 1 | Выбор проекта и сессии Codex из любого сохранённого чата ChatGPT. |
| 2 | Выбор отдельных сообщений, блоков или выделенного фрагмента. |
| 3 | Проверка итогового пакета Markdown и подтверждение отправки. |
| 4 | Контроль исходящих заданий и получение ответов в правой панели Edge. |
| 5 | Переход в исходный чат, вставка выбранного отчёта в черновик, проверка и ручная отправка. |

### Изменения в 1.4

- Переключатель RU / EN рядом с выбором темы сразу меняет язык панели. По умолчанию выбран русский. Панель запоминает язык. Текст сообщений и черновиков сохраняется без перевода.
- Золотая плашка задания стоит рядом с проектом и версией. В трёхстрочном предпросмотре модель выделена фиолетовым, Light — зелёным, Medium — синим, High — золотым, Extra High — красным. Обе темы поддерживают GenUI и прежние заголовки.
- Нажми карандаш и выбери **По UUID**. Введи UUID или полные ссылки на чат ChatGPT и сессию Codex. Каждое поле можно менять отдельно. Нажми **Проверить**, сверь пару и нажми **Привязать**. Кнопка **Разорвать связь** действует сразу для выбранного чата. Остальные привязки, квитанции и адреса возврата прежних ответов сохраняются.

Для ссылки ChatGPT проверяется формат. Сессию Codex подтверждает App Server. Блокировка записи Desktop может задержать восстановление каталога. Перед отправкой проверь итоговый пакет. При подготовке релиза повторная проверка нескольких живых страниц ChatGPT не проводилась.

### Изменения в 1.3

- Выбери проект и сессию из каталога Codex Desktop или нажми карандаш и проверь UUID либо ссылку **codex://threads/**. Перед перепривязкой сверь сессию и каталог. Переименование сохраняет связь по UUID. Прежние ответы возвращаются в исходный чат.
- В компактной панели с темами Satin Amethyst и Satin Champagne золотая плашка отмечает задания. В трёх строках видны проект, модель и задача. Улучшены контраст и читаемость шрифта. Можно выбрать только блок задания и оставить обсуждение за пределами пакета.
- Входящие и исходящие синхронизируются каждые три секунды при открытой панели. Для единственной установки используй **Distrib/extension**. Дальнейшие обновления применяются кнопкой «Перезагрузить».

### Возможности

- Выбирай существующую сессию Codex Desktop из любого сохранённого чата ChatGPT. Каждый чат запоминает своего адресата. Несколько чатов могут работать с одной сессией.
- Передавай задания и корректировки через Desktop Queue. Адресата определяет твой выбор, даже если в тексте упомянут другой проект.
- Проверяй и редактируй сообщения, блоки Markdown и произвольные фрагменты без изменения оригиналов.
- «Исходящие» и «Входящие» обновляются каждые три секунды при открытой панели. «Обновить» сверяет квитанции и ответы без повторной отправки. Квитанция подтверждает постановку в очередь.
- Каждый пакет сохраняет исходный чат и сессию. Переключение вкладок не меняет адрес возврата. При неоднозначности ответ не привязывается автоматически. Выбранные блоки можно скопировать или вставить в пустой черновик исходного чата.
- Темы Satin Amethyst и Satin Champagne. Нажми номер версии, чтобы открыть сведения о CoBr и выбрать режим нового значка с коброй и мостом **Auto / Light / Dark**.

### Состояние проекта

**[CoBr 1.4 Stable](https://github.com/AlexHDman/EXPC-CoBr/releases/tag/v1.4)** · [ZIP для Windows x64](https://github.com/AlexHDman/EXPC-CoBr/releases/download/v1.4/CoBr-1.4.zip) · [SHA-256](https://github.com/AlexHDman/EXPC-CoBr/releases/download/v1.4/SHA256SUMS.txt) · [Изменения](CHANGELOG.md)

### Установка и обновление

1. Нужны Windows x64, Edge с боковой панелью, Node.js 26, .NET Framework 4.x, Codex CLI из npm и Codex Desktop с выполненным входом и командой `queue`. [Требования и инструкция](INSTALL.txt).
2. Сверь результат `Get-FileHash .\CoBr-1.4.zip -Algorithm SHA256` с контрольной суммой. Распакуй архив в постоянную папку с правом записи.
3. При первой установке запусти из этой папки в PowerShell `.\tools\register.ps1 -CheckOnly`, затем `.\tools\register.ps1` для регистрации локального агента у текущего пользователя Windows.
4. В `edge://extensions` включи режим разработчика, нажми «Загрузить распакованное» и выбери каталог `Distrib/extension`. Закрепи значок и открой сохранённый чат ChatGPT.

Сверь CoBr-1.4.zip с SHA256SUMS.txt и распакуй в постоянную папку. По [инструкции](https://github.com/AlexHDman/EXPC-CoBr/blob/v1.4/INSTALL.txt) зарегистрируй агент один раз и загрузи Distrib/extension в Edge. Перед обновлением сохрани копию .local. При переходе со старого пути однократно переключи установку на новую папку. Оставь одну карточку CoBr.

### Платформа и конфиденциальность

Edge связывается с локальным агентом через Native Messaging. Задания и ответы хранятся в SQLite открытым текстом. Не передавай базу и профили другим людям. Задание передаётся аргументом процесса, поэтому исключи из него секреты. [Конфиденциальность](PRIVACY.md).

**Перенос каталога.** Codex Desktop может удерживать блокировку записи даже после закрытия вкладки и при пустой очереди. В этом случае восстановление завершается с `BUSY`, прежняя привязка сохраняется. После освобождения сессии проверь исходный UUID и оба пути перед ручным повтором. [Восстановление и диагностика](docs/EXPC_BACKLOG.md).

### Дорожная карта

- [x] 1.0 · Двусторонняя связь, возврат в исходный чат и автоматическая синхронизация.
- [x] 1.3 · Восстановление по UUID, постоянная установка и карточки заданий.

---

### Resources / Ресурсы

- [Build and tests / Сборка и проверки](docs/EXPC_CHECKPOINT.md)
- [CoBr 1.3 Stable](https://github.com/AlexHDman/EXPC-CoBr/releases/tag/v1.3)
- [CoBr 1.0 Stable](https://github.com/AlexHDman/EXPC-CoBr/releases/tag/v1.0)
- [Previous release / Предыдущий релиз v0.9](https://github.com/AlexHDman/EXPC-CoBr/releases/tag/v0.9)
- [Codex App Server documentation](https://developers.openai.com/codex/app-server/)
- [Microsoft Edge sidebar documentation](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/sidebar)
- [EXPC Frontier 2035](https://github.com/AlexHDman/EXPC-Frontier-2035) — related concepts / смежные концепции
- [Static artwork / Статическая заставка](assets/EXPC-CoBr.png)

<p align="center">EXPC · Independent project / Независимый проект<br>
Not affiliated with OpenAI or Microsoft / Не является официальным продуктом OpenAI или Microsoft.</p>
