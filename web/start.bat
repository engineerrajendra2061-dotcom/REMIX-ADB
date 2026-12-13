@echo off
setlocal
set PORT=4173
echo Starting StudyStage at http://localhost:%PORT% ...
start "" "http://localhost:%PORT%"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Port %PORT%
