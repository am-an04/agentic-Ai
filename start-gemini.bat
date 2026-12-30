@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1 || goto missing
where npm >nul 2>&1 || goto missing
if not exist "ai-service\.venv\Scripts\python.exe" (
  py -3.12 -m venv ai-service\.venv || goto missing
)
if not exist "ai-service\.venv\.gemini-ready" (
  ai-service\.venv\Scripts\python.exe -m pip install --no-cache-dir -r ai-service\requirements.txt || goto failed
  type nul > ai-service\.venv\.gemini-ready
)
if not exist "backend\node_modules\.bin\tsc.cmd" call npm --prefix backend ci
if errorlevel 1 goto failed
if not exist "backend\node_modules\express-rate-limit\package.json" call npm --prefix backend ci
if errorlevel 1 goto failed
call npm --prefix backend run build || goto failed
if not exist "frontend\node_modules\vite\bin\vite.js" call npm --prefix frontend ci
if errorlevel 1 goto failed
ai-service\.venv\Scripts\python.exe scripts\gemini_start.py
if errorlevel 1 goto failed
exit /b 0
:missing
echo Install Python 3.12 with the py launcher and Node.js 22 or 24 with npm.
:failed
echo Check the first error above. Keep MongoDB running locally.
pause
exit /b 1
