@echo off
chcp 65001 >nul
title CENABAST - Crear Acceso Directo en el Escritorio
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ^
  "$Root = '%~dp0'.TrimEnd('\'); " ^
  "$Desktop = [Environment]::GetFolderPath('Desktop'); " ^
  "$ShortcutPath = Join-Path $Desktop 'OpenProject CENABAST.lnk'; " ^
  "$WshShell = New-Object -ComObject WScript.Shell; " ^
  "$Shortcut = $WshShell.CreateShortcut($ShortcutPath); " ^
  "$Shortcut.TargetPath = Join-Path $Root 'Abrir_OpenProject_CENABAST.bat'; " ^
  "$Shortcut.WorkingDirectory = $Root; " ^
  "$Shortcut.IconLocation = (Join-Path $Root 'branding\assets\favicon.ico') + ',0'; " ^
  "$Shortcut.Description = 'Iniciar y abrir Plataforma Institucional OpenProject CENABAST'; " ^
  "$Shortcut.Save(); " ^
  "Write-Host '[OK] Acceso directo creado en el Escritorio:' $ShortcutPath -ForegroundColor Green"
echo.
pause
