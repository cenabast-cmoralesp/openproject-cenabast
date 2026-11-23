@echo off
chcp 65001 >nul
title CENABAST - Deteniendo Plataforma OpenProject...
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0detener_plataforma.ps1"
echo.
pause
