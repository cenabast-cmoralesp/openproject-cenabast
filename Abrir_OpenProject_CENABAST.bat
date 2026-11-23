@echo off
chcp 65001 >nul
title CENABAST - Iniciando Plataforma OpenProject...
echo ======================================================================
echo   CENABAST - Iniciando Plataforma de Gestion de Proyectos
echo   Por favor espere unos segundos mientras se verifican los servicios...
echo ======================================================================
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0iniciar_plataforma.ps1" -AbrirNavegador
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [ERROR] Ocurrio un inconveniente al iniciar la plataforma.
    pause
) else (
    timeout /t 4 >nul
)
