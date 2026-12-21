@echo off
rem Double-click: brings back the edits made on the site and publishes the vault.
cd /d "%~dp0"
call npm run pubblica
echo.
pause
