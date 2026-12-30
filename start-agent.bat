@echo off
cd /d "%~dp0"
echo Starting DataPilot with local models. The first run requires internet for downloads.
docker compose -f compose.yaml -f compose.agent.yaml up --build -d
if errorlevel 1 (
  echo Check that Docker Desktop is running and review the messages above.
  pause
  exit /b 1
)
echo Open http://127.0.0.1:3000
start "" "http://127.0.0.1:3000"
pause
