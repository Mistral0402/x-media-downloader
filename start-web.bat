@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
    echo [Error] Node.js not found. Please install Node.js 18+ from https://nodejs.org/
    pause
    exit /b 1
)

echo Starting X Media Downloader Web UI at http://127.0.0.1:8765 ...
start "" "http://127.0.0.1:8765"
node "%~dp0web\server.js"
pause
