@echo off
rem Deck KNJ - instalador local para Windows (un clic).
rem Instala el agente en %LOCALAPPDATA%\DeckKNJ, crea acceso directo y
rem arranque automatico, y lo deja corriendo. Los datos que muestra el
rem panel son de ESTA PC y del telefono, no de ningun servidor.
setlocal
set "DEST=%LOCALAPPDATA%\DeckKNJ"
echo Instalando Deck KNJ en %DEST% ...
if not exist "%DEST%" mkdir "%DEST%"
xcopy /e /i /y "%~dp0src" "%DEST%\src" >nul
xcopy /e /i /y "%~dp0public" "%DEST%\public" >nul
copy /y "%~dp0package.json" "%DEST%\" >nul
copy /y "%~dp0start-deck.bat" "%DEST%\" >nul
rem Node portable si no hay Node >= 18 en el sistema
set "NODE=node"
where node >nul 2>nul
if errorlevel 1 goto :portable
for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node"') do set NODE_MAJOR=%%v
if %NODE_MAJOR% GEQ 18 goto :shortcut
:portable
if exist "%DEST%\node\node.exe" goto :usenode
echo Descargando Node.js portable (una sola vez)...
powershell -NoProfile -Command "Invoke-WebRequest https://nodejs.org/dist/v22.14.0/node-v22.14.0-win-x64.zip -OutFile '%TEMP%\deck-node.zip'; Expand-Archive -Force '%TEMP%\deck-node.zip' '%DEST%\node-tmp'; Move-Item '%DEST%\node-tmp\node-v22.14.0-win-x64' '%DEST%\node'; Remove-Item -Recurse -Force '%DEST%\node-tmp'"
:usenode
set "NODE=%DEST%\node\node.exe"
:shortcut
rem Acceso directo en el Escritorio y arranque con Windows
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\Deck KNJ.lnk'); $s.TargetPath='%DEST%\start-deck.bat'; $s.WorkingDirectory='%DEST%'; $s.Save(); $a=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Startup')+'\Deck KNJ.lnk'); $a.TargetPath='%DEST%\start-deck.bat'; $a.WorkingDirectory='%DEST%'; $a.Save()"
echo Listo. Arrancando Deck KNJ: escanea el QR de la ventana con la app del telefono.
start "" /d "%DEST%" cmd /k ""%NODE%" src\agent.js"
timeout /t 2 >nul
start http://localhost:8766/editor
pause
