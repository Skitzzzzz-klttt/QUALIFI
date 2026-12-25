@echo off
setlocal DisableDelayedExpansion
title QUALIFI - Live registration viewer
pushd "%~dp0" || exit /b 1
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File ".\server\view-team.ps1"
set "result=%errorlevel%"
popd
if not "%result%"=="0" (
    echo.
    echo QUALIFI could not start. Check the message above.
    pause
)
exit /b %result%
