@echo off
rem Double-click: shows what "Pubblica" would do, without changing anything.
cd /d "%~dp0"
call npm run anteprima
echo.
pause
