@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22.12 or newer from https://nodejs.org/ and then reopen this file.
  pause
  exit /b 1
)
node scripts/start.mjs --open
if errorlevel 1 pause
