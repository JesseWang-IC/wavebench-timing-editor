@echo off
"%~dp0runtime\node.exe" "%~dp0app\launcher.mjs" stop %*
if errorlevel 1 pause
