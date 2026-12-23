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

- Choose an existing Codex Desktop thread from any saved ChatGPT chat. CoBr remembers the confirmed destination for each chat. Several chats can share a thread.
- Send a task or correction through Desktop Queue. The thread you choose determines the destination, even when the message mentions another project.
- Preview and edit messages, Markdown blocks or text fragments. Your original messages stay intact.
- The Outbox and Inbox update every three seconds while the panel is visible. Refresh checks receipts and replies without resending. A queue receipt confirms queueing only.
- Each packet retains its source chat and thread. Switching tabs cannot redirect a reply. Ambiguous replies stay unlinked. Copy selected blocks or insert them into an empty draft in the original chat.
- Satin Amethyst and Satin Champagne themes. Click the version for About and the new cobra-and-bridge icon modes **Auto / Light / Dark**.

### Project status

**[CoBr 1.0 Stable](https://github.com/AlexHDman/EXPC-CoBr/releases/tag/v1.0)** · [Windows x64 ZIP](https://github.com/AlexHDman/EXPC-CoBr/releases/download/v1.0/CoBr-1.0.zip) · [SHA-256](https://github.com/AlexHDman/EXPC-CoBr/releases/download/v1.0/SHA256SUMS.txt) · [Changelog](CHANGELOG.md)

### Install or update

1. Use Windows x64, Edge with Side Panel support, Node.js 26, .NET Framework 4.x, the npm Codex CLI and a signed-in Codex Desktop with `queue`. [Requirements and upgrade instructions](INSTALL.txt).
2. Compare `Get-FileHash .\CoBr-1.0.zip -Algorithm SHA256` with the checksum. Extract the ZIP to a permanent writable folder.
3. For a new installation, run `.\tools\register.ps1 -CheckOnly` in that folder, then `.\tools\register.ps1` to register the native host for the current Windows user.
4. In `edge://extensions`, enable Developer mode, choose **Load unpacked** and select `extension`. Pin CoBr and open a saved ChatGPT chat.

For an upgrade, close the panel and back up the program and private `.local` directory. Replace the program folders in place, preserve `.local` and reload the existing Edge extension.

### Platform and privacy

Native Messaging connects Edge to a local agent. SQLite stores readable tasks and replies. Keep the database and profiles private. Avoid secrets in tasks, which are passed as process arguments. [Privacy Policy](PRIVACY.md).

**Moved folders.** Codex Desktop may retain the thread's writer lock after its tab closes, even with an empty queue. In that case recovery returns `BUSY` and keeps the existing binding. Wait for the writer to be released, then check the original UUID and both paths before explicitly retrying recovery. [Recovery and diagnostics](docs/EXPC_BACKLOG.md).

### Roadmap

- [x] 1.0 · Bidirectional task delivery, original-chat replies and automatic mailbox synchronization.
- [ ] 1.1 · Follow up on recovery of locked threads after directory moves.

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

- Выбирай существующую сессию Codex Desktop из любого сохранённого чата ChatGPT. Каждый чат запоминает своего адресата. Несколько чатов могут работать с одной сессией.
- Передавай задания и корректировки через Desktop Queue. Адресата определяет твой выбор, даже если в тексте упомянут другой проект.
- Проверяй и редактируй сообщения, блоки Markdown и произвольные фрагменты без изменения оригиналов.
- «Исходящие» и «Входящие» обновляются каждые три секунды при открытой панели. «Обновить» сверяет квитанции и ответы без повторной отправки. Квитанция подтверждает постановку в очередь.
- Каждый пакет сохраняет исходный чат и сессию. Переключение вкладок не меняет адрес возврата. При неоднозначности ответ не привязывается автоматически. Выбранные блоки можно скопировать или вставить в пустой черновик исходного чата.
- Темы Satin Amethyst и Satin Champagne. Нажми номер версии, чтобы открыть сведения о CoBr и выбрать режим нового значка с коброй и мостом **Auto / Light / Dark**.

### Состояние проекта

**[CoBr 1.0 Stable](https://github.com/AlexHDman/EXPC-CoBr/releases/tag/v1.0)** · [ZIP для Windows x64](https://github.com/AlexHDman/EXPC-CoBr/releases/download/v1.0/CoBr-1.0.zip) · [SHA-256](https://github.com/AlexHDman/EXPC-CoBr/releases/download/v1.0/SHA256SUMS.txt) · [Изменения](CHANGELOG.md)

### Установка и обновление

1. Нужны Windows x64, Edge с боковой панелью, Node.js 26, .NET Framework 4.x, Codex CLI из npm и Codex Desktop с выполненным входом и командой `queue`. [Требования и инструкция](INSTALL.txt).
2. Сверь результат `Get-FileHash .\CoBr-1.0.zip -Algorithm SHA256` с контрольной суммой. Распакуй архив в постоянную папку с правом записи.
3. При первой установке запусти из этой папки в PowerShell `.\tools\register.ps1 -CheckOnly`, затем `.\tools\register.ps1` для регистрации локального агента у текущего пользователя Windows.
4. В `edge://extensions` включи режим разработчика, нажми «Загрузить распакованное» и выбери каталог `extension`. Закрепи значок и открой сохранённый чат ChatGPT.

При обновлении закрой панель и сохрани копию программы и приватной папки `.local`. Замени папки программы по прежнему пути, сохрани `.local` и перезагрузи расширение в Edge.

### Платформа и конфиденциальность

Edge связывается с локальным агентом через Native Messaging. Задания и ответы хранятся в SQLite открытым текстом. Не передавай базу и профили другим людям. Задание передаётся аргументом процесса, поэтому исключи из него секреты. [Конфиденциальность](PRIVACY.md).

**Перенос каталога.** Codex Desktop может удерживать блокировку записи даже после закрытия вкладки и при пустой очереди. В этом случае восстановление завершается с `BUSY`, прежняя привязка сохраняется. После освобождения сессии проверь исходный UUID и оба пути перед ручным повтором. [Восстановление и диагностика](docs/EXPC_BACKLOG.md).

### Дорожная карта

- [x] 1.0 · Двусторонняя связь, возврат в исходный чат и автоматическая синхронизация.
- [ ] 1.1 · Дальнейшая работа над восстановлением занятых сессий при переносе каталогов.

---

### Resources / Ресурсы

- [Build and tests / Сборка и проверки](docs/EXPC_CHECKPOINT.md)
- [Previous release / Предыдущий релиз v0.9](https://github.com/AlexHDman/EXPC-CoBr/releases/tag/v0.9)
- [Codex App Server documentation](https://developers.openai.com/codex/app-server/)
- [Microsoft Edge sidebar documentation](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/sidebar)
- [EXPC Frontier 2035](https://github.com/AlexHDman/EXPC-Frontier-2035) — related concepts / смежные концепции
- [Static artwork / Статическая заставка](assets/EXPC-CoBr.png)

<p align="center">EXPC · Independent project / Независимый проект<br>
Not affiliated with OpenAI or Microsoft / Не является официальным продуктом OpenAI или Microsoft.</p>
