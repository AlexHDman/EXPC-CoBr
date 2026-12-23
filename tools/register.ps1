param([switch]$Remove, [switch]$CheckOnly, [ValidatePattern('\A[a-p]{32}\z')][string]$StoreExtensionId)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$name = 'expc.codexbridge'
$subkey = "Software\Microsoft\Edge\NativeMessagingHosts\$name"
$user = [Microsoft.Win32.Registry]::CurrentUser
$manifest = Join-Path $root '.local\expc.codexbridge.json'
$old = $user.OpenSubKey($subkey)
if ($old) {
    try {
        if ($old.GetValue('') -ne $manifest -or $old.ValueCount -ne 1 -or $old.SubKeyCount) {
            throw 'Existing native host is not owned by this project'
        }
    } finally { $old.Dispose() }
}
if ($Remove) {
    if ($old -and !$CheckOnly) { $user.DeleteSubKey($subkey, $true) }
    if (!$CheckOnly -and $user.OpenSubKey($subkey)) { throw 'Removal failed' }
    return
}
$exe = Join-Path $root 'agent\Host.exe'
foreach ($path in @($exe,"$root\agent\host.js","$env:ProgramFiles\nodejs\node.exe")) {
    if (!(Test-Path -LiteralPath $path -PathType Leaf)) { throw "Missing $path" }
}
$id = 'noppdmjcbfdjdpdknbncmeaalagnhcaf'
$data = [ordered]@{
    name = $name
    description = 'CodexBridge 1.0'
    path = $exe
    type = 'stdio'
    allowed_origins = @("chrome-extension://$id/")
}
# This option is local-only. Use the assigned ID from Partner Center after approval.
if ($StoreExtensionId) {
    if ($StoreExtensionId -cnotmatch '\A[a-p]{32}\z' -or $StoreExtensionId -ceq $id) { throw 'Bad Store ID' }
    $data.allowed_origins += "chrome-extension://$StoreExtensionId/"
}
if ($CheckOnly) { $data | ConvertTo-Json; return }
[void][IO.Directory]::CreateDirectory((Split-Path -Parent $manifest))
[IO.File]::WriteAllText($manifest, ($data | ConvertTo-Json), [Text.UTF8Encoding]::new($false))
$key = $user.CreateSubKey($subkey)
try {
    $key.SetValue('', $manifest, [Microsoft.Win32.RegistryValueKind]::String)
    if ($key.GetValue('') -ne $manifest) { throw 'Registration failed' }
} finally { $key.Dispose() }
Write-Host "PASS HKCU\$subkey -> $manifest" -ForegroundColor Green
