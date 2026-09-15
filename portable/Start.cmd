@echo off
"%~dp0runtime\node.exe" "%~dp0app\launcher.mjs" start %*
if errorlevel 1 pause
