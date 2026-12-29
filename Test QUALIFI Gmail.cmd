@echo off
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0server\Test-Gmail.ps1" %*
