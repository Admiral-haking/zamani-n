@echo off
chcp 65001 >nul
cd /d "%~dp0front"
python -m http.server 5501 --bind 127.0.0.1
pause
