@echo off
cd /d "%~dp0"
where npm.cmd >nul 2>nul || (echo Installez Node.js 24 LTS depuis nodejs.org puis relancez. & pause & exit /b 1)
call npm.cmd start -- --navigateur
if errorlevel 1 pause
