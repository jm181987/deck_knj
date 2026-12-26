# Deck KNJ — arranque automático al iniciar sesión en Windows.
# Crea un acceso directo a start-deck.bat en la carpeta Inicio del usuario.
# Uso: powershell -ExecutionPolicy Bypass -File scripts\autostart-windows.ps1
# Para quitarlo: borrá "Deck KNJ.lnk" de shell:startup.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$bat = Join-Path $root 'start-deck.bat'
if (-not (Test-Path $bat)) { throw "No se encontró $bat" }
$startup = [Environment]::GetFolderPath('Startup')
$shortcutPath = Join-Path $startup 'Deck KNJ.lnk'
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $bat
$shortcut.WorkingDirectory = $root
$shortcut.WindowStyle = 7  # minimizado
$shortcut.Description = 'Deck KNJ — agente local'
$shortcut.Save()
Write-Host "Listo: Deck KNJ arranca al iniciar sesión ($shortcutPath)."
Write-Host "Para quitarlo, borrá ese acceso directo (Win+R -> shell:startup)."
