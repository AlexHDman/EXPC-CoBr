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

### Current capabilities

- Native Microsoft Edge sidebar with light and dark themes.
- Your last explicitly selected destination persists across chats. Check the thread UUID before sending.
- Selection of messages and individual content blocks; editable Markdown preview.
- Native Messaging bridge and Codex Desktop queue transport without taking over an active session.
- Outgoing and incoming task panels, local SQLite history and duplicate protection.
- Read-only retrieval of existing thread results through Codex App Server; no automatic submission to ChatGPT.
- Cross-project transfer in conversation order. Message headers do not determine or block the destination.

### Project status

**0.9** · [Windows x64 ZIP](Distrib/CoBr-0.9.zip) · [SHA-256](Distrib/CoBr-0.9.zip.sha256) · [Installation and updates](Distrib/INSTALL.txt). Check the selected thread and preview before sending. A queue receipt confirms queueing only.

### Platform and privacy

Designed for Windows, Microsoft Edge and Codex Desktop. CoBr uses a local native host and a local SQLite database. Task and report text is stored locally in readable form; protect the Windows account and database accordingly. Do not publish personal conversations, session UUIDs, credentials or local bindings. The distribution excludes local databases and personal runtime data.

### Roadmap

- [x] Chat-to-Codex task delivery using existing threads.
- [x] Native Edge sidebar and selective content transfer.
- [x] Incoming/outgoing task views and report retrieval in the development build.
- [ ] Complete real two-way acceptance across projects.
- [x] Remove content-based routing and header conflicts.
- [x] Prepare the source snapshot, installation instructions and distribution.
- [ ] Extend the project dashboard and roadmap tracking.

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

### Возможности

- Штатная правая панель Microsoft Edge, светлая и тёмная темы.
- Последняя выбранная сессия сохраняется при смене чата. Перед отправкой можно проверить Thread UUID.
- Выбор блоков и редактируемый предпросмотр Markdown.
- Локальный Native Messaging и штатная очередь Codex Desktop без захвата активной сессии.
- Вкладки «Исходящие» и «Входящие», история SQLite и защита от дублирования.
- Чтение результатов через Codex App Server без возобновления сессии; без автоматической отправки в ChatGPT.
- Передача между проектами в порядке сообщений чата. Заголовки не определяют адресата и не блокируют отправку.

### Состояние проекта

**0.9** · [ZIP для Windows x64](Distrib/CoBr-0.9.zip) · [SHA-256](Distrib/CoBr-0.9.zip.sha256) · [Установка и обновление](Distrib/INSTALL.txt). Перед отправкой проверь сессию и итоговый пакет. Квитанция подтверждает только постановку в очередь.

### Платформа и конфиденциальность

Windows, Microsoft Edge и Codex Desktop. CoBr использует локальный Native Messaging и SQLite. Текст заданий и отчётов хранится локально в открытом виде; обеспечь защиту учётной записи Windows и базы данных. Не публикуй переписку, UUID личных сессий, секреты и рабочие привязки.

### Дорожная карта

- [x] Передача заданий ChatGPT → Codex в существующие сессии.
- [x] Правая панель Edge и выбор содержимого.
- [x] Исходящие, входящие и чтение отчётов в предварительной сборке.
- [ ] Полная двусторонняя ручная приёмка на нескольких проектах.
- [x] Удаление маршрутизации по тексту и конфликтов заголовков.
- [x] Подготовка исходников, инструкции и дистрибутива.
- [ ] Расширение центра управления проектами и дорожными картами.

---

### Resources / Ресурсы

- [Codex App Server documentation](https://developers.openai.com/codex/app-server/)
- [Microsoft Edge sidebar documentation](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/sidebar)
- [EXPC Frontier 2035](https://github.com/AlexHDman/EXPC-Frontier-2035) — related concepts / смежные концепции
- [Static artwork / Статическая заставка](assets/EXPC-CoBr.png)

<p align="center">EXPC · Independent project / Независимый проект<br>
Not affiliated with OpenAI or Microsoft / Не является официальным продуктом OpenAI или Microsoft.</p>
