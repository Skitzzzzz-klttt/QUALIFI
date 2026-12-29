[CmdletBinding()]
param([switch]$Offline, [switch]$App, [switch]$Api)
$ErrorActionPreference = 'Stop'
$mode = if ($Api) { 'Gmail API' } else { 'Gmail SMTP' }
$Host.UI.RawUI.WindowTitle = "QUALIFI - $mode"
function Read-QualifiSecret([string]$label) {
    do {
        $inputValue = Read-Host $label -AsSecureString
        try { $value = [System.Net.NetworkCredential]::new('', $inputValue).Password.Trim() }
        finally { $inputValue.Dispose() }
    } until ($value)
    return $value
}
Push-Location -LiteralPath $PSScriptRoot
try {
    if ($Offline) {
        & node.exe dev/check-email.mjs --offline
        exit $LASTEXITCODE
    }
    Write-Host "QUALIFI | $mode with disposable MongoDB" -ForegroundColor Cyan
    if ($Api) { Write-Host 'Use the sending-only OAuth credentials described in docs/gmail.md.' }
    else { Write-Host 'With 2-Step Verification enabled, create an app password at https://myaccount.google.com/apppasswords' }
    Write-Host 'Never enter your usual Google password. Nothing is saved in a .env file.'
    if (!$App) {
        Write-Host 'Two emails will go to your test inbox. Enter the codes here, never in chat.'
        Set-Content -LiteralPath 'gmail-check.log' -Value 'Waiting for Gmail setup' -Encoding Ascii
    }
    do {
        $sender = (Read-Host 'Gmail sender address').Trim()
    } until ($sender -match '^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z0-9-]+$')
    if (!$App) {
        do {
            $recipient = (Read-Host 'Your test inbox (Enter for the same Gmail address)').Trim()
            if (!$recipient) { $recipient = $sender }
        } until ($recipient -match '^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z0-9-]+$')
    }
    $env:GMAIL_USER = $sender
    if ($Api) {
        $env:EMAIL_PROVIDER = 'gmail-api'
        $env:GOOGLE_CLIENT_ID = Read-QualifiSecret 'Google client ID'
        $env:GOOGLE_CLIENT_SECRET = Read-QualifiSecret 'Google client secret'
        $env:GOOGLE_REFRESH_TOKEN = Read-QualifiSecret 'Google refresh token'
    } else {
        do {
            $appKey = (Read-QualifiSecret 'Google app password (16 characters, hidden)').Replace(' ', '')
            $valid = $appKey -match '^[a-zA-Z0-9]{16}$'
            if (!$valid) { Write-Host 'Only use the 16-character password generated for this app.' }
        } until ($valid)
        $env:EMAIL_PROVIDER = 'gmail-smtp'
        $env:GMAIL_APP_PASSWORD = $appKey
        $appKey = $null
    }
    if ($App) {
        $env:PASSWORD_RESET_SECRET = & node.exe -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
        if ($LASTEXITCODE -ne 0 -or $env:PASSWORD_RESET_SECRET.Length -ne 64) {throw 'Local secret generation failed.'}
        Write-Host 'Use a real test inbox you control when signing up at http://127.0.0.1:4100/'
        & node.exe dev/app-local.mjs
        exit $LASTEXITCODE
    }
    $env:QUALIFI_TEST_INBOX = $recipient
    Set-Content -LiteralPath 'gmail-check.log' -Value 'Starting Gmail test' -Encoding Ascii
    & node.exe dev/check-email.mjs
    if ($LASTEXITCODE -ne 0) { Write-Host 'Test incomplete. Keep the codes and app password private.' -ForegroundColor Yellow }
    else { Write-Host 'Both checks passed. Temporary test account removed.' -ForegroundColor Green }
} finally {
    $appKey = $null
    if (!$Offline) {
        $env:GMAIL_APP_PASSWORD = $null
        $env:GOOGLE_CLIENT_ID = $null
        $env:GOOGLE_CLIENT_SECRET = $null
        $env:GOOGLE_REFRESH_TOKEN = $null
        $env:PASSWORD_RESET_SECRET = $null
        $env:EMAIL_PROVIDER = $null
        $env:GMAIL_USER = $null
        $env:QUALIFI_TEST_INBOX = $null
        Read-Host 'Press Enter to close' | Out-Null
    }
    Pop-Location
}
