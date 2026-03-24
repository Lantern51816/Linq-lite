@echo off
setlocal

cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed or not available in PATH.
  echo Install Node.js, then run this launcher again.
  pause
  exit /b 1
)

start "" http://127.0.0.1:3000
node server.js
