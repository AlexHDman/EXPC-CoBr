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
| 1 | Bind a ChatGPT conversation to a Codex project and thread. |
| 2 | Select messages, individual blocks or a custom text fragment. |
| 3 | Review the outgoing Markdown package and explicitly send it. |
| 4 | Track outgoing tasks and receive Codex reports in the Edge sidebar. |
| 5 | Open the original conversation, insert the selected report as a draft, review and submit it yourself. |

### Current capabilities

- Native Microsoft Edge sidebar with light and dark themes.
- Persistent conversation-to-thread bindings, using thread UUIDs rather than titles alone.
- Selection of messages and individual content blocks; editable Markdown preview.
- Native Messaging bridge and Codex Desktop queue transport without taking over an active session.
- Outgoing and incoming task panels, local SQLite history and duplicate protection.
- Read-only retrieval of existing thread results through Codex App Server; no automatic submission to ChatGPT.
- Header conflict checks to reduce accidental delivery to an unrelated project.

### Project status

**0.8 — development preview / acceptance in progress.** The local build has passed automated checks and reading existing Codex reports. Outgoing delivery has been confirmed in real use for EXPC IPBan; end-to-end delivery of new reports is still under acceptance. A known false header conflict can occur when a project name differs only by hyphens and spaces. The first accepted distribution and source snapshot will be published separately. No downloadable release or installation package is claimed yet.

### Platform and privacy

Designed for Windows, Microsoft Edge and Codex Desktop. CoBr uses a local native host and a local SQLite database. Task and report text is stored locally in readable form in the current preview; protect the Windows account and database accordingly. Do not publish personal conversations, session UUIDs, credentials or local bindings. This repository will contain public project files, not personal runtime data.

### Roadmap

- [x] Chat-to-Codex task delivery using existing threads.
- [x] Native Edge sidebar and selective content transfer.
- [x] Incoming/outgoing task views and report retrieval in the development build.
- [ ] Complete real two-way acceptance across projects.
- [ ] Resolve remaining false project-header conflicts.
- [ ] Publish the first accepted source snapshot, installation instructions and release package.
- [ ] Extend the project dashboard and roadmap tracking.

## Русский

**EXPC-CoBr** — независимое расширение и локальный мост для Windows, связывающие чаты ChatGPT с существующими сессиями Codex Desktop. Обсуждай задачу, выбирай нужные инструкции, передавай их в правильный проект Codex и получай отчёт в той же рабочей среде.

### Рабочий процесс

| Этап | Действие |
| :-- | :-- |
| 1 | Привязка чата ChatGPT к проекту и сессии Codex. |
| 2 | Выбор отдельных сообщений, блоков или выделенного фрагмента. |
| 3 | Проверка итогового пакета Markdown и подтверждение отправки. |
| 4 | Контроль исходящих заданий и получение ответов в правой панели Edge. |
| 5 | Переход в исходный чат, вставка выбранного отчёта в черновик, проверка и ручная отправка. |

### Возможности

- Штатная правая панель Microsoft Edge, светлая и тёмная темы.
- Постоянные привязки чатов к Thread UUID Codex, а не только к названию проекта.
- Выбор блоков и редактируемый предпросмотр Markdown.
- Локальный Native Messaging и штатная очередь Codex Desktop без захвата активной сессии.
- Вкладки «Исходящие» и «Входящие», история SQLite и защита от дублирования.
- Чтение результатов через Codex App Server без возобновления сессии; без автоматической отправки в ChatGPT.
- Проверка заголовков для предотвращения ошибочной маршрутизации.

### Состояние проекта

**0.8 — предварительная версия, идёт приёмка.** Локальная сборка прошла автоматические проверки и чтение существующих отчётов Codex. Отправка задания в EXPC IPBan подтверждена в реальной работе; получение новых ответов по полному двустороннему циклу ещё проверяется. Известно ложное срабатывание защиты при различиях пробелов и дефисов в названии проекта. Исходники и дистрибутив первой принятой версии будут опубликованы отдельно. Готового релиза для скачивания пока нет.

### Платформа и конфиденциальность

Windows, Microsoft Edge и Codex Desktop. CoBr использует локальный Native Messaging и SQLite. В текущей предварительной версии текст заданий и отчётов хранится локально в открытом виде; обеспечь защиту учётной записи Windows и базы данных. Не публикуй переписку, UUID личных сессий, секреты и рабочие привязки.

### Дорожная карта

- [x] Передача заданий ChatGPT → Codex в существующие сессии.
- [x] Правая панель Edge и выбор содержимого.
- [x] Исходящие, входящие и чтение отчётов в предварительной сборке.
- [ ] Полная двусторонняя ручная приёмка на нескольких проектах.
- [ ] Устранение оставшихся ложных конфликтов заголовков.
- [ ] Публикация первой принятой версии, инструкции и дистрибутива.
- [ ] Расширение центра управления проектами и дорожными картами.

---

### Resources / Ресурсы

- [Codex App Server documentation](https://developers.openai.com/codex/app-server/)
- [Microsoft Edge sidebar documentation](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/sidebar)
- [EXPC Frontier 2035](https://github.com/AlexHDman/EXPC-Frontier-2035) — related concepts / смежные концепции
- [Static artwork / Статическая заставка](assets/EXPC-CoBr.png)

<p align="center">EXPC · Independent project / Независимый проект<br>
Not affiliated with OpenAI or Microsoft / Не является официальным продуктом OpenAI или Microsoft.</p>
