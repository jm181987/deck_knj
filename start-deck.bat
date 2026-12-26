@echo off
rem Deck KNJ - arranque del agente en Windows. Doble clic y listo.
setlocal
cd /d "%~dp0"
set "NODE=node"
if exist "%~dp0node\node.exe" set "NODE=%~dp0node\node.exe"
if "%NODE%"=="node" where node >nul 2>nul
if errorlevel 1 (
  echo No se encontro Node.js. Instalalo desde https://nodejs.org ^(LTS, 18 o mas nuevo^) y volve a abrir este archivo.
  pause
  exit /b 1
)
for /f "tokens=1 delims=." %%v in ('%NODE% -p "process.versions.node"') do set NODE_MAJOR=%%v
if %NODE_MAJOR% LSS 18 (
  echo Tu Node.js es viejo. Deck KNJ necesita Node 18 o mas nuevo: https://nodejs.org
  pause
  exit /b 1
)
echo Deck KNJ: arrancando el agente...
echo La primera vez Windows puede pedir permiso de firewall: permiti redes privadas.
"%NODE%" src\agent.js
pause
