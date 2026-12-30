@echo off
cd /d "%~dp0"
docker compose -f compose.yaml -f compose.agent.yaml down
pause
