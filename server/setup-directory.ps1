$ErrorActionPreference = 'Stop'
Write-Host 'QUALIFI | One-time owner setup for qualifi_team.registration_directory' -ForegroundColor Cyan
Write-Host 'Creates a view with name, email and registration date. Existing data and permissions stay unchanged.'
node (Join-Path $PSScriptRoot 'dev/atlas-preflight.mjs') qualifi.if8vubc.mongodb.net qualifi_team
if ($LASTEXITCODE -ne 0) { throw 'Atlas connection failed before login.' }
do {
    $password = Read-Host 'Atlas password for qualifi_render (owner setup only, Enter cancels)' -AsSecureString
    try {
        if ($password.Length -eq 0) { return }
        $credential = [System.Net.NetworkCredential]::new('qualifi_render', $password)
        $bytes = [Text.Encoding]::UTF8.GetBytes($credential.Password)
        [Convert]::ToBase64String($bytes) | node (Join-Path $PSScriptRoot 'dev/setup-directory.mjs')
        if ($LASTEXITCODE -eq 0) { return }
    } finally {
        $password.Dispose()
        $credential = $null
        if ($null -ne $bytes) { [Array]::Clear($bytes, 0, $bytes.Length) }
    }
} while ((Read-Host 'Type R to retry or press Enter to finish') -eq 'R')
