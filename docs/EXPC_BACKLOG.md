# CoBr 1.4 · Known limits / Ограничения

ChatGPT links are checked for format only. A Codex destination requires App Server verification. Desktop writer locks can delay folder recovery. Verify the package before sending. The final multi-chat check on live ChatGPT pages was not independently repeated during release testing.

Для ссылки ChatGPT проверяется формат. Сессию Codex подтверждает App Server. Блокировка записи Desktop может задержать восстановление каталога. Перед отправкой проверь итоговый пакет. При подготовке релиза повторная проверка нескольких живых страниц ChatGPT не проводилась.

## Moved directories / Перенос каталога

A Desktop project can point at a new folder while its thread still reports the old working directory. Even an idle thread with an empty queue may have an active writer. Recovery stops with `BUSY` and keeps the binding intact. There is no automatic retry. Once Desktop releases the writer, confirm the original thread UUID and the exact old and new paths. The utility backs up SQLite before applying the change.

Проект в Desktop может уже указывать на новую папку, а его сессия всё ещё использовать прежний рабочий каталог. Даже при пустой очереди сессия может удерживать блокировку записи. При `BUSY` привязка сохраняется. После освобождения сессии сверь исходный UUID и оба пути. Перед изменением утилита создаёт резервную копию SQLite.

Run from the registered host root. Replace placeholders with the confirmed values. Run `--apply` only after reviewing `--check`.

Запускай из корня зарегистрированного агента. Подставь подтверждённые значения. Применяй `--apply` только после проверки вывода `--check`.

```powershell
node tools/map-project.js --list
node tools/map-project.js --check '<Thread UUID>' '<old path>' '<new path>'
node tools/map-project.js --apply '<Thread UUID>' '<old path>' '<new path>'
```

Refresh the panel and verify the UUID and working directory before sending. Further recovery improvements are deferred to 1.1.

После обновления панели проверь UUID и рабочий каталог до отправки. Дальнейшие улучшения восстановления отложены до 1.1.

## Other limits / Другие ограничения

- The sidebar reads the active saved ChatGPT conversation from the visible DOM. Site changes and unloaded messages can affect extraction. Inspect the preview before sending.
- A matching receipt confirms queueing. If delivery cannot be established, check the selected Desktop thread before trying again. A queue ID and a turn ID are distinct.
- The local history contains plaintext. Keep `.local` private. Do not attach databases, personal conversation identifiers or diagnostic data to public issues.
- Browser rendering and offline receiver tests are separate from end-to-end testing in a signed-in browser.
