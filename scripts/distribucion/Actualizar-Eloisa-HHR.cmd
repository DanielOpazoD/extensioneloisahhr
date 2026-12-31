@echo off
setlocal
set "SCRIPT_DIR=%~dp0"
set "PS1=%SCRIPT_DIR%actualizar-eloisa-hhr.ps1"
if not exist "%PS1%" (
  set "APP_DIR=%LOCALAPPDATA%\EloisaHHR"
  if not exist "%APP_DIR%" mkdir "%APP_DIR%"
  set "PS1=%APP_DIR%\actualizar-eloisa-hhr.ps1"
  powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -UseBasicParsing 'https://github.com/DanielOpazoD/extensioneloisahhr/releases/latest/download/actualizar-eloisa-hhr.ps1' -OutFile '%PS1%'"
  if errorlevel 1 (
    echo No se pudo descargar el actualizador desde GitHub. Revisa tu conexion.
    pause
    exit /b 1
  )
)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%PS1%" %*
set "CODE=%ERRORLEVEL%"
echo.
if "%CODE%"=="0" (
  echo Listo. Puedes cerrar esta ventana.
) else (
  echo La actualizacion termino con codigo %CODE%.
)
pause
exit /b %CODE%
