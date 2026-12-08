@echo off
chcp 65001 >nul
cd /d "%~dp0backend"
set DB_ENGINE=sqlite
set DJANGO_SETTINGS_MODULE=config.settings
"%~dp0backend\.venv_new\Scripts\python.exe" manage.py runserver 127.0.0.1:8001 --noreload
pause
