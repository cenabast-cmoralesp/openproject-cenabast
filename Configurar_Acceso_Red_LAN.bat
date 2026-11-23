@echo off
chcp 65001 >nul
title CENABAST - Configurar Acceso Multi-Usuario en Red Local
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\configurar_red_lan.ps1"
echo.
pause
