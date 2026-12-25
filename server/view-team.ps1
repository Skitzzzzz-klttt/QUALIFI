$ErrorActionPreference = 'Stop'
Write-Host 'QUALIFI | Live team registrations | Read only' -ForegroundColor Cyan
if (-not (Get-Command node.exe -ErrorAction SilentlyContinue) -or -not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
    throw 'Install Node.js 24 with npm, then launch again.'
}
if ([int](node.exe -p 'parseInt(process.versions.node)') -lt 24) {
    throw 'This project uses Node.js 24 or newer.'
}
if ([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() |
    Where-Object { $_.Port -eq 4300 -and $_.Address.ToString() -in @('127.0.0.1','0.0.0.0','::') }) {
    Write-Host 'Port 4300 is already in use. If your viewer is open, use its current window or close it first.' -ForegroundColor Yellow
    exit 1
}
foreach ($folder in @($PSScriptRoot, (Join-Path $PSScriptRoot '../client'))) {
    if (-not (Test-Path -LiteralPath (Join-Path $folder 'node_modules'))) {
        Write-Host 'Installing dependencies from the project lockfile for first use...'
        npm.cmd --prefix $folder ci --include=dev
        if ($LASTEXITCODE -ne 0) { throw 'Dependency setup failed. Check your internet connection and retry.' }
    }
}
npm.cmd --prefix (Join-Path $PSScriptRoot '../client') run build:viewer
if ($LASTEXITCODE -ne 0) { throw 'Viewer build failed.' }
do {
    node (Join-Path $PSScriptRoot 'dev/atlas-preflight.mjs') qualifi.if8vubc.mongodb.net qualifi_team
    if ($LASTEXITCODE -eq 0) { break }
    if ((Read-Host 'Check Atlas Network Access. Type R to retry or press Enter to finish') -ne 'R') { return }
} while ($true)
do {
    $databaseUser = (Read-Host 'Your Atlas reader username (owner can press Enter for qualifi_viewer)').Trim()
    if (-not $databaseUser) { $databaseUser = 'qualifi_viewer' }
    if ($databaseUser -cnotmatch '^qualifi_([a-z0-9][a-z0-9_-]{0,39}_)?viewer$') {
        Write-Host 'Use your assigned reader name, e.g. qualifi_timothy_viewer.' -ForegroundColor Yellow
        continue
    }
    $password = Read-Host "Atlas database password for $databaseUser" -AsSecureString
    try {
        if ($password.Length -eq 0) { return }
        $credential = [System.Net.NetworkCredential]::new($databaseUser, $password)
        $bytes = [Text.Encoding]::UTF8.GetBytes($credential.Password)
        [Convert]::ToBase64String($bytes) | node (Join-Path $PSScriptRoot 'dev/team-viewer.mjs') $databaseUser |
            ForEach-Object {
                Write-Host $_
                if ($_ -like 'Local access key*') {
                    try { Start-Process 'http://127.0.0.1:4300/' }
                    catch { Write-Host 'Open http://127.0.0.1:4300/ in your browser.' }
                }
            }
        if ($LASTEXITCODE -eq 0) { return }
    } finally {
        $password.Dispose()
        $credential = $null
        if ($null -ne $bytes) { [Array]::Clear($bytes, 0, $bytes.Length) }
    }
} while ((Read-Host 'Type R to retry or press Enter to finish') -eq 'R')
