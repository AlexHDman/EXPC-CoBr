# CoBr 1.3 · Privacy Policy / Конфиденциальность

**EXPC · 2026-12-25** · [Contact / Связь](https://github.com/AlexHDman/EXPC-CoBr/issues)

## Русский

При проверке UUID локальный агент сверяет метаданные сессии через Codex App Server. В SQLite хранится контрольная метка выбора каждого чата для обнаружения потери записи.

Кнопка ⧉ записывает только отмеченные блоки отчёта в системный буфер обмена. Они могут попасть в историю буфера или синхронизацию Windows в зависимости от настроек. CoBr не читает содержимое буфера.

CoBr помогает передать выбранные сообщения из ChatGPT в существующую сессию Codex Desktop и вернуть ответ в черновик. Расширение читает видимые сообщения, расшифровки, заголовок и идентификатор активного сохранённого чата при открытой панели и доступе к сайту. Для поиска вкладки возврата сравниваются адреса чатов chatgpt.com. Доступ по нажатию значка можно дополнить разрешением на этот сайт. Его можно отозвать в настройках расширения. CoBr не получает запись микрофона, пароли, cookies или токены.

Проверь пакет и адресата. Нажатие «Передать в Codex» передаёт пакет через Native Messaging установленному агенту Windows и далее в Codex Desktop. Обработка моделью зависит от настроек и условий Codex. При открытии исходного чата Edge может загрузить chatgpt.com. После подтверждения вставки текст становится доступен сайту как черновик. CoBr не нажимает отправку в ChatGPT. Не включай в пакет секреты. Локальные процессы с достаточными правами могут видеть аргументы CLI.

Параметры темы остаются в Edge. Выбор и черновики хранятся в памяти сеанса расширения. Агент хранит в `.local` на Windows открытый текст заданий и ответов, каталоги, имена, идентификаторы, квитанции, время, статусы и отпечатки для защиты от повторов. Фоновая проверка читает историю соответствующих сессий через локальный App Server. Диагностика DOM по кнопке сохраняет числовые счётчики. У EXPC нет сервера сбора переписки, рекламы или аналитики. EXPC не продаёт данные.

Данные агента остаются до удаления владельцем. Удаление расширения не стирает базу. Для удаления отключи расширение, отмени регистрацию агента по INSTALL.txt, затем удали личную папку `.local` и её копии, если история больше не нужна. Будут потеряны привязки и защита от повторов. История ChatGPT и Codex управляется отдельно. Обращайся через [проект](https://github.com/AlexHDman/EXPC-CoBr) без отправки содержимого чатов или личных данных.

## English

The local agent verifies thread UUIDs against Codex App Server metadata. SQLite stores a per-chat choice marker to detect missing selections.

The ⧉ button writes only selected report blocks to the system clipboard. Windows clipboard history or sync may retain the text depending on your settings. CoBr does not read the clipboard.

CoBr moves selected ChatGPT messages to an existing Codex Desktop thread and offers a reply as a draft. With site access and the panel open, it reads the active saved conversation's title, ID, available messages and transcripts. It compares chatgpt.com tab URLs when finding a return tab. Access is by click or optional permission for that site. Revoke it in Edge extension settings. CoBr does not access microphone recordings, cookies, passwords or tokens.

Review the packet and destination. Clicking the transfer button passes the packet via Native Messaging to the installed Windows host and Codex Desktop. Codex processing follows your account settings and service terms. Opening the source chat can load chatgpt.com. Confirming insertion makes the draft available to that site. CoBr never submits it to ChatGPT. Keep secrets out of packets. Privileged local processes may see CLI arguments.

Edge keeps theme preferences locally and drafts and selections in extension session storage. The host retains plaintext tasks, final replies, project paths, names, IDs, times, states, queue receipts and duplicate fingerprints under `.local`. Background checks read relevant thread history through the local App Server. Optional DOM diagnostics save numeric counts. EXPC does not operate a chat collection server, include advertising or analytics, or sell data.

Data stays on your device until you remove it. Removing the extension leaves the host database intact. To erase it, disable CoBr, unregister the host as described in INSTALL.txt, then remove `.local` and its backups when no longer needed. This also removes bindings and duplicate protection. Manage ChatGPT and Codex history separately. Contact the [project](https://github.com/AlexHDman/EXPC-CoBr) without including private data or conversations.
