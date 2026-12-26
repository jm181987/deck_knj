@echo off
rem Deck KNJ - instalador local para Windows (un clic).
setlocal
set "DEST=%LOCALAPPDATA%\DeckKNJ"
set "LOG=%DEST%\install.log"
if not exist "%DEST%" mkdir "%DEST%"
echo Instalando Deck KNJ en %DEST% ...
echo %date% %time% instalando desde %~dp0 > "%LOG%"
if not exist "%~dp0src\agent.js" (
  echo ERROR: no encuentro src\agent.js junto a este instalador.
  echo Descomprimi primero el zip de Windows y ejecuta install-windows.bat desde esa carpeta.
  echo ERROR falta src\agent.js >> "%LOG%"
  pause
  exit /b 1
)
xcopy /e /i /y "%~dp0src" "%DEST%\src" >> "%LOG%" 2>&1
xcopy /e /i /y "%~dp0public" "%DEST%\public" >> "%LOG%" 2>&1
copy /y "%~dp0package.json" "%DEST%\" >> "%LOG%" 2>&1
copy /y "%~dp0start-deck.bat" "%DEST%\" >> "%LOG%" 2>&1
if exist "%~dp0scripts" xcopy /e /i /y "%~dp0scripts" "%DEST%\scripts" >> "%LOG%" 2>&1
set "NODE=node"
where node >nul 2>nul
if errorlevel 1 goto :portable
for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node"') do set NODE_MAJOR=%%v
if %NODE_MAJOR% GEQ 18 goto :shortcut
:portable
if exist "%DEST%\node\node.exe" goto :usenode
echo Descargando Node.js portable (una sola vez)...
powershell -NoProfile -Command "Invoke-WebRequest https://nodejs.org/dist/v22.14.0/node-v22.14.0-win-x64.zip -OutFile '%TEMP%\deck-node.zip'; Expand-Archive -Force '%TEMP%\deck-node.zip' '%DEST%\node-tmp'; Move-Item '%DEST%\node-tmp\node-v22.14.0-win-x64' '%DEST%\node'; Remove-Item -Recurse -Force '%DEST%\node-tmp'" >> "%LOG%" 2>&1
:usenode
set "NODE=%DEST%\node\node.exe"
:shortcut
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\Deck KNJ.lnk'); $s.TargetPath='%DEST%\start-deck.bat'; $s.WorkingDirectory='%DEST%'; $s.Save(); $a=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Startup')+'\Deck KNJ.lnk'); $a.TargetPath='%DEST%\start-deck.bat'; $a.WorkingDirectory='%DEST%'; $a.Save()" >> "%LOG%" 2>&1
echo Arrancando Deck KNJ...
cd /d "%DEST%"
start "Deck KNJ" cmd /k "%NODE% src\agent.js"
rem Esperar a que responda antes de abrir el editor (hasta 15 s)
powershell -NoProfile -Command "for($i=0;$i -lt 30;$i++){ try { $r=Invoke-WebRequest -UseBasicParsing http://localhost:8766/api/health -TimeoutSec 1; if($r.StatusCode -eq 200){ exit 0 } } catch {}; Start-Sleep -Milliseconds 500 }; exit 1"
if errorlevel 1 (
  echo ERROR: el agente no arranco. Revisa el log: %LOG%
  echo y la ventana "Deck KNJ" que se abrio: ahi dice el error exacto.
  pause
  exit /b 1
)
echo Listo: Deck KNJ corriendo en esta PC.
start http://localhost:8766/editor
pause
