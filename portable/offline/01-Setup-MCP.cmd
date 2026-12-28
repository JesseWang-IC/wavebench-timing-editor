@echo off
setlocal
chcp 65001 >nul
"%~dp0runtime\node.exe" "%~dp0app\setup.mjs" %*
set "wbexit=%errorlevel%"
if /i not "%~1"=="--no-pause" pause
exit /b %wbexit%
