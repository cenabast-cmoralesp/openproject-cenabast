@echo off
chcp 65001 >nul
title CENABAST - Instalacion Limpia y Apertura Automatica
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\reset_limpio.ps1"
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [ERROR] Ocurrio un inconveniente durante la instalacion limpia.
    pause
) else (
    timeout /t 4 >nul
)
