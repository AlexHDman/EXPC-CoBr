# CoBr 1.4 Stable · 2026-12-27

## Русский

- Переключатель RU / EN рядом с выбором темы сразу меняет язык панели. По умолчанию выбран русский. Панель запоминает язык. Текст сообщений и черновиков сохраняется без перевода.
- Золотая плашка задания стоит рядом с проектом и версией. В трёхстрочном предпросмотре модель выделена фиолетовым, Light — зелёным, Medium — синим, High — золотым, Extra High — красным. Обе темы поддерживают GenUI и прежние заголовки.
- Нажми карандаш и выбери **По UUID**. Введи UUID или полные ссылки на чат ChatGPT и сессию Codex. Каждое поле можно менять отдельно. Нажми **Проверить**, сверь пару и нажми **Привязать**. Кнопка **Разорвать связь** действует сразу для выбранного чата. Остальные привязки, квитанции и адреса возврата прежних ответов сохраняются.

## English

- Switch between Russian and English with RU / EN next to the theme controls. Russian is the default. The sidebar remembers your choice and leaves messages and drafts in their original language.
- Compact cards put the gold Codex task badge beside the project and version. The three-line preview colors the engine value purple and shows Light in green, Medium in blue, High in gold and Extra High in red. Both themes support GenUI and legacy headings.
- Use the pencil and **By UUID** to enter a ChatGPT chat and a Codex thread independently. Paste UUIDs or full links, validate both fields, check the exact pair and click **Bind**. **Unlink** takes effect immediately for that chat. Other bindings, receipts and original reply routes are preserved.

# CoBr 1.3 Stable · 2026-12-25

## Русский

- Выбери проект и сессию из каталога Codex Desktop или нажми карандаш и проверь UUID либо ссылку **codex://threads/**. Перед перепривязкой сверь сессию и каталог. Переименование сохраняет связь по UUID. Прежние ответы возвращаются в исходный чат.
- В компактной панели с темами Satin Amethyst и Satin Champagne золотая плашка отмечает задания. В трёх строках видны проект, модель и задача. Улучшены контраст и читаемость шрифта. Можно выбрать только блок задания и оставить обсуждение за пределами пакета.
- Входящие и исходящие синхронизируются каждые три секунды при открытой панели. Для единственной установки используй **Distrib/extension**. Дальнейшие обновления применяются кнопкой «Перезагрузить».

## English

- Choose a named project and session from the Codex Desktop catalog, or verify a thread UUID or a **codex://threads/** link with the pencil control. Confirm the session and directory before rebinding. Renames keep the UUID link intact. Older replies keep their original return route.
- The compact sidebar uses Satin Amethyst and Satin Champagne. Gold task badges mark three-line previews of the project, model and assignment. Improved contrast and regular-weight message text make discussion easier to scan. Select just the task block to leave discussion out of the package.
- The Inbox and Outbox synchronize every three seconds while the panel is open. Keep one installation in **Distrib/extension** and use Reload for future updates.

# CoBr 1.0 Stable · 2026-12-24

## Русский

- Стабильный выпуск для Windows x64. Задания и корректировки передаются через Desktop Queue только по действию пользователя. Защита от повторной отправки действует и после переноса каталога.

- Для перенесённых каталогов добавлена явная проверка и восстановление привязок с резервной копией SQLite. Сохраняются UUID, сообщения, квитанции и адрес возврата каждого пакета. При занятой сессии или неоднозначном каталоге перенос блокируется.
- Темы Satin Amethyst и Satin Champagne различают обновление и отправку. Значок закреплённой кнопки вращается во время запроса. Сверка каждые три секунды сохранена.

- Каталог берёт имена из Codex Desktop и учитывает несколько папок одного проекта. Сессии без доступного каталога остаются видимыми без права отправки. Обновление сохраняет подтверждённые привязки.

- Исправлен возврат после уточнений Codex. Промежуточные вопросы исключены из итоговых ответов. Сверка восстанавливает прежние ошибочные связи, хранит прогресс чтения для закреплённых ходов и повторно проверяет адресата. Добавлено копирование выбранных блоков и распознавание нового редактора ChatGPT.

- Восстановлена сверка старых квитанций. Если в завершённом ходе есть асинхронные сообщения, проверяется отдельный итоговый ответ по его позиции, времени и признаку доставки.

- На всех вкладках появилась кнопка «Обновить» с временем последней успешной проверки и сообщением об ошибке. Сверка каждые 3 секунды сохраняет черновик, выбранные блоки и прокрутку.
- Исправлены порядок реплик общей расшифровки, проверка выбора после смены идентификаторов и чтение кода внутри редактируемых блоков.

- Выбор сессии сохраняется для каждого чата. Подтверждённая привязка восстанавливается по Chat ID. Одна сессия доступна нескольким чатам.
- Перед отправкой SQLite фиксирует UUID пакета, исходный чат и целевую сессию. Ответ остаётся у исходного пакета при смене вкладки и адресата.
- Исправлено обновление списков и счётчиков после квитанции, фоновой сверки и ручного обновления. История различает несколько финальных ответов внутри одного хода. При неоднозначности автоматического возврата нет.
- Добавлены два комплекта значков, режимы Auto / Light / Dark и сведения о CoBr по нажатию на версию.
- Подготовлена поддержка дополнительного точного идентификатора Edge Add-ons. Сохраняются Native Messaging, Desktop Queue и существующая база данных.

## English

- Stable release for Windows x64. Tasks and corrections enter Desktop Queue only on explicit user action. Duplicate protection survives directory recovery.

- Explicit folder recovery verifies Desktop metadata and backs up SQLite before migrating linked chats. UUIDs, messages, receipts and reply destinations are preserved. Busy threads and ambiguous folders block migration.
- Satin Amethyst and Satin Champagne distinguish refresh from send. The fixed refresh icon spins during a real check. The three-second mailbox interval is unchanged.

- Discovery now uses Desktop names and supports multi-root projects. Missing directories leave the affected threads visible but unavailable. Refresh preserves confirmed routes.

- Fixed report matching after follow-up questions. History checks repair links to intermediate questions and retain pagination progress for pinned turns. The panel rechecks the return route, supports the current ChatGPT editor and can copy selected blocks.

- Restored historical receipt matching. When asynchronous messages precede the final reply, the bridge checks its position, timing and delivery metadata before linking it.

- The panel checks for updates every three seconds. All tabs show a manual refresh button, last successful check and errors. Selection, drafts and scroll position survive history updates.
- Fixed voice transcript ordering, selection checks after a message ID changes and code extraction from editable document blocks.

- Confirmed destinations follow the source Chat ID. Multiple chats can use the same Codex thread.
- Each new packet records its own UUID, source chat and target thread before dispatch. Later tab and destination changes cannot redirect its reply.
- Queue acknowledgments, background checks and manual refresh update the open history and badges. The inbox can retain distinct finals in a single turn. Ambiguous results stay unlinked.
- Two icon sets, Auto / Light / Dark and About are available from the version button.
- Optional exact Edge Add-ons ID registration is supported. The transport remains Native Messaging and Desktop Queue. Existing history stays in place.

## [CoBr 0.9](https://github.com/AlexHDman/EXPC-CoBr/releases/tag/v0.9)

- RU · Выбор назначения между проектами, редактируемый предпросмотр и отправка в очередь Desktop.
- EN · Manual cross-project routing, editable task preview and Desktop Queue delivery.
