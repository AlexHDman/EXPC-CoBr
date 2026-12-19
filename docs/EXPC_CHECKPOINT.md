# EXPC-CoBr 0.9

Release preparation · Windows x64 · Edge · Codex Desktop

The sidebar uses a manually selected Codex thread across ChatGPT conversations. A user action is required for each transfer. The queue receipt and the final response are separate events. The toolbar icon comes from [the original PNG](../assets/CoBr-icon-128.png). The sidebar keeps its existing wordmark.

[Distribution](../Distrib/CoBr-0.9.zip) · [Checksum](../Distrib/CoBr-0.9.zip.sha256) · [Installation / Установка](../Distrib/INSTALL.txt) · [Known limits](EXPC_BACKLOG.md)

## Build and offline checks

From the source root on Windows x64 with .NET Framework 4.x, PowerShell and Node.js 26 installed under Program Files, run

```powershell
.\tools\build.ps1
node --test tests/*.test.js
node tests/native.js
```

The native test uses disposable directories and replaces the CLI in a test copy. It checks the origin, framing, exact arguments, duplicates and error handling. The optional DOM suite `node tests/capture.js` uses Edge with the existing `playwright-core` QA dependency. Set `PLAYWRIGHT_CORE` to its installation folder if needed. These checks do not submit work to Codex or verify live delivery.

`tools\icons.ps1` rebuilds the smaller action icons from the original master. The 128 px file is preserved exactly. The program uses the unpacked `extension` folder and the native `agent` folder. A fresh native build can have different compiler-generated metadata. Verify the downloaded package with the supplied SHA-256 file.
