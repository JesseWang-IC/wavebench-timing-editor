@echo off
setlocal
chcp 65001 >nul
"%~dp0runtime\node.exe" "%~dp0app\launcher.mjs" start %*
set "wbexit=%errorlevel%"
if not "%wbexit%"=="0" pause
exit /b %wbexit%
