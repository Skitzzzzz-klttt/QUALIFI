[CmdletBinding(DefaultParameterSetName='Serve')]
param(
    [Parameter(ParameterSetName='Import')][switch]$ImportSamples,
    [Parameter(ParameterSetName='Serve')][switch]$StartServer,
    [Parameter(ParameterSetName='App',Mandatory=$true)][switch]$StartApp,
    [Parameter(ParameterSetName='App')][switch]$VerifyRestart,
    [Parameter(ParameterSetName='App')][ValidatePattern('^[a-zA-Z0-9_-]+$')][string]$DatabaseUser = 'qualifi_backend'
)
$ErrorActionPreference = 'Stop'
$cluster = 'qualifi.if8vubc.mongodb.net'
$database = if ($StartApp) { 'qualifi_dev' } else { 'qualifi_sample' }
if ($StartApp) {
    Write-Host 'QUALIFI | Persistent Atlas development app | qualifi_dev' -ForegroundColor Cyan
    Write-Host 'The sample database stays separate. Keep this window open while using the app.'
    if ($VerifyRestart) { Write-Host 'The restart check creates and removes one fictional test applicant.' }
    npm.cmd --prefix (Join-Path $PSScriptRoot '../client') run build:app
    if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
    node (Join-Path $PSScriptRoot 'dev/atlas-preflight.mjs') $cluster
    if ($LASTEXITCODE -ne 0) { throw 'Stopped before requesting credentials. Check the connection and retry.' }
}
if ($StartApp -and $env:QUALIFI_ATLAS_STATUS) { Add-Content -LiteralPath $env:QUALIFI_ATLAS_STATUS -Value 'Waiting for masked input' }
$password = Read-Host "Atlas database password for $DatabaseUser" -AsSecureString
if ($password.Length -eq 0) { throw 'Password required.' }
$previous = $env:MONGODB_URI
$previousPort = $env:PORT
try {
    $credential = [System.Net.NetworkCredential]::new($DatabaseUser, $password)
    $escaped = [Uri]::EscapeDataString($credential.Password)
    $env:MONGODB_URI = "mongodb+srv://${DatabaseUser}:$escaped@${cluster}/${database}?authSource=admin"
    $scriptPath = Join-Path $PSScriptRoot 'seeds/atlas.mjs'
    if ($StartApp) {
        $env:PORT = '4200'
        if ($VerifyRestart) {
            if ($env:QUALIFI_ATLAS_STATUS) { Add-Content -LiteralPath $env:QUALIFI_ATLAS_STATUS -Value 'Checking Atlas' }
            do {
                node (Join-Path $PSScriptRoot 'dev/persistence-check.mjs')
                if ($LASTEXITCODE -eq 0) { break }
                $retry = Read-Host 'Verification stopped. Type R to retry in this session, or press Enter to exit'
                if ($retry -ne 'R') { return }
            } while ($true)
        }
        node (Join-Path $PSScriptRoot 'server.mjs') --init-dev
    } elseif ($StartServer) {
        node (Join-Path $PSScriptRoot 'server.mjs')
    } elseif ($ImportSamples) {
        node $scriptPath
    } else {
        node $scriptPath --ping
    }
    if ($LASTEXITCODE -ne 0) { throw 'Atlas check failed.' }
} finally {
    $env:MONGODB_URI = $previous
    $env:PORT = $previousPort
    $password.Dispose()
    $credential = $null
    $escaped = $null
}
