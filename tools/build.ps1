$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $compiler /nologo /reference:System.Web.Extensions.dll /platform:x64 /optimize+ /warnaserror+ /target:exe "/out:$root\agent\Host.exe" "$root\agent\Host.cs"
if ($LASTEXITCODE -ne 0) { throw 'Host build failed' }
Get-FileHash -LiteralPath "$root\agent\Host.exe" -Algorithm SHA256
