@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if not errorlevel 1 (
    py -3 run.py
    goto :done
)
where python >nul 2>nul
if not errorlevel 1 (
    python run.py
    goto :done
)
echo Python 3.10 veya daha yenisini kurun.
pause
exit /b 1
:done
if errorlevel 1 pause
