# CoBr 1.3 Stable · 2026-12-25

Windows x64 · Microsoft Edge · Codex Desktop

[Release](https://github.com/AlexHDman/EXPC-CoBr/releases/tag/v1.3) · [Changelog / Изменения](../CHANGELOG.md) · [Installation / Установка](../INSTALL.txt) · [Known limits / Ограничения](EXPC_BACKLOG.md)

The stable ZIP contains the compiled host. The source tree contains the agent, native host source and the unpacked extension. To reproduce the offline checks, run from the source root with Node.js 26, PowerShell and .NET Framework 4.x on Windows x64. The temporary directory holds synthetic test data.

В ZIP включён готовый агент. Для сборки и автономных проверок из корня исходников нужны Windows x64, Node.js 26, PowerShell и .NET Framework 4.x. Временная папка служит для тестовых данных.

```powershell
.\tools\build.ps1
New-Item -ItemType Directory -Force -Path .\tests\.tmp | Out-Null
node --test tests/*.test.js
node tests/native.js
```

The native test uses disposable directories and replaces the CLI in a test copy. It checks the origin, framing, exact arguments, duplicates and error handling. The optional DOM suite `node tests/capture.js` uses Edge with the existing `playwright-core` QA dependency. Set `PLAYWRIGHT_CORE` to its installation folder if needed. These checks do not submit work to Codex or verify live delivery.

Для проверки извлечения текста запусти `node tests/capture.js` с Edge и `playwright-core`. При необходимости укажи каталог модуля в `PLAYWRIGHT_CORE`. Тесты работают с локальными примерами без отправки заданий в Codex.

The 1.3 toolbar assets are [dark](../assets/icon-dark.svg) and [light](../assets/icon-light.svg). The existing icon script is specific to 0.9. A local build can differ in compiler metadata. Verify the original archive with [SHA256SUMS.txt](../Distrib/SHA256SUMS.txt).

```text
26B7E447475A0D1CB4FEAD8F891CF41A47C470F4A9204A49AABC5D10054EDDED  CoBr-1.3.zip
```
