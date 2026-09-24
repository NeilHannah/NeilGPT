@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-neilgpt.ps1" %*
exit /b %errorlevel%
