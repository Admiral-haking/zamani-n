@echo off
chcp 65001 >nul
cd /d "%~dp0"
set DB_ENGINE=sqlite
set DJANGO_SETTINGS_MODULE=config.settings

echo ====================================================
echo        Zamani - پنل منشی (SQLite + بکاند 8001 + فرانت 5501)
echo ====================================================

echo [1/3] بروزرسانی دیتابیس SQLite و ایجاد حساب منشی...
".\backend\.venv_new\Scripts\python.exe" ".\backend\manage.py" migrate --run-syncdb
".\backend\.venv_new\Scripts\python.exe" ".\setup_monshi.py"

echo [2/3] راهاندازی بکاند جنگو روی 127.0.0.1:8001...
netstat -ano | findstr ":8001 " >nul
if errorlevel 1 (
    start "Zamani Backend (Django:8001)" cmd /k "%~dp0start_backend.bat"
) else (
    echo بکاند از قبل در حال اجرا است.
)

echo [3/3] راهاندازی فرانتاند روی 127.0.0.1:5501...
netstat -ano | findstr ":5501 " >nul
if errorlevel 1 (
    start "Zamani Frontend (5501)" cmd /k "%~dp0start_frontend.bat"
) else (
    echo فرانتاند از قبل در حال اجرا است.
)

timeout /t 3 /nobreak >nul
start http://127.0.0.1:5501/log.html

echo ====================================================
echo فرانتاند: http://127.0.0.1:5501/
echo بکاند / مستندات: http://127.0.0.1:8001/api/docs/
echo منشی: monshi / Monshi@1405
echo ====================================================
pause
