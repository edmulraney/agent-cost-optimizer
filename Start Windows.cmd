@echo off
cd /d "%~dp0"
where node >nul 2>&1 || (echo Install Node.js 20+ and reopen this file. & pause & exit /b 1)
if not exist node_modules\typescript\lib\typescript.js call npm ci --ignore-scripts --no-fund --no-audit
if errorlevel 1 (pause & exit /b 1)
node server.mjs
pause
