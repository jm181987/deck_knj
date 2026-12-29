# Deck KNJ - bandeja del sistema en Windows: arranca el agente oculto
# y deja un icono con menu (editor, panel, salir). Sin dependencias.
#
# Modo normal (default): corre con los permisos del usuario.
# Modo administrador (opcional): con -Elevated y token elevado (menu
# "Reiniciar como administrador" o tarea programada "DeckKNJ", ver
# elevated-windows.ps1) el agente puede leer todo el equipo. El
# tooltip y el menu indican si corre como administrador.
#
# Solo ASCII a proposito: Windows PowerShell 5.1 lee los .ps1 sin BOM
# como ANSI y los acentos se verian mal.
param([switch]$Elevated)
$ErrorActionPreference = 'SilentlyContinue'
$root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path "$root\src\agent.js")) { $root = $PSScriptRoot }
$node = if (Test-Path "$root\node\node.exe") { "$root\node\node.exe" } else { 'node' }
$trayScript = $PSCommandPath
if (-not $trayScript) { $trayScript = Join-Path $root 'scripts\tray-windows.ps1' }

# Funciones de modo administrador (detectar elevado, tarea programada).
$elevatedScript = Join-Path $root 'scripts\elevated-windows.ps1'
if (Test-Path $elevatedScript) { . $elevatedScript }
if (-not (Get-Command Test-DeckKnjElevated -ErrorAction SilentlyContinue)) {
  # Respaldo minimo si el paquete no trae elevated-windows.ps1: el
  # menu de administrador igual funciona via schtasks elevado.
  function Test-DeckKnjElevated {
    try {
      $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
      $principal = New-Object Security.Principal.WindowsPrincipal($identity)
      return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    } catch { return $false }
  }
  function Test-DeckKnjElevatedTaskExists {
    & (Join-Path $env:SystemRoot 'System32\schtasks.exe') /query /tn 'DeckKNJ' 2>$null | Out-Null
    return ($LASTEXITCODE -eq 0)
  }
  function New-DeckKnjElevatedTask {
    param([string]$Root = '')
    $tray = Join-Path $Root 'scripts\tray-windows.ps1'
    $command = 'powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File \"' + $tray + '\" -Elevated'
    $arguments = "/create /tn `"DeckKNJ`" /tr `"$command`" /sc onlogon /rl highest /f"
    Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\schtasks.exe') `
      -Verb RunAs -Wait -ArgumentList $arguments -ErrorAction Stop | Out-Null
    if (-not (Test-DeckKnjElevatedTaskExists)) { throw 'schtasks no pudo crear la tarea "DeckKNJ".' }
    $shortcut = Join-Path ([Environment]::GetFolderPath('Startup')) 'Deck KNJ.lnk'
    if (Test-Path $shortcut) { Remove-Item $shortcut -Force -ErrorAction SilentlyContinue }
  }
  function Remove-DeckKnjElevatedTask {
    param([string]$Root = '')
    if (-not (Test-DeckKnjElevatedTaskExists)) { return }
    Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\schtasks.exe') `
      -Verb RunAs -Wait -ArgumentList '/delete /tn "DeckKNJ" /f' -ErrorAction Stop | Out-Null
    if (Test-DeckKnjElevatedTaskExists) { throw 'schtasks no pudo borrar la tarea "DeckKNJ".' }
    $shortcut = Join-Path ([Environment]::GetFolderPath('Startup')) 'Deck KNJ.lnk'
    if (-not (Test-Path $shortcut)) {
      $tray = Join-Path $Root 'scripts\tray-windows.ps1'
      $shell = New-Object -ComObject WScript.Shell
      $link = $shell.CreateShortcut($shortcut)
      $link.TargetPath = 'powershell.exe'
      $link.Arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$tray`""
      $link.WorkingDirectory = $Root
      $link.Save()
    }
  }
}
$isElevated = Test-DeckKnjElevated

# Una sola bandeja: si hay otra (ej. tras actualizar en silencio, o al
# reiniciar como administrador con -Elevated), se cierra la vieja y su
# agente verificando que sean este mismo script / agent.js. Si la
# vieja corre como administrador y esta no, no se la puede cerrar:
# esta copia sale sin tocar el pidfile ni arrancar un segundo agente.
$pidFile = "$root\data\tray.pid"
$agentPidFile = "$root\data\agent.pid"
try {
  if (Test-Path $pidFile) {
    $oldPid = [int](Get-Content $pidFile -ErrorAction Stop | Select-Object -First 1)
    if ($oldPid -ne $PID) {
      $old = Get-CimInstance Win32_Process -Filter "ProcessId=$oldPid" -ErrorAction SilentlyContinue
      if ($old -and $old.CommandLine -like '*tray-windows.ps1*') {
        Stop-Process -Id $oldPid -Force -ErrorAction SilentlyContinue
        $gone = $false
        for ($i = 0; $i -lt 10; $i++) {
          if (-not (Get-Process -Id $oldPid -ErrorAction SilentlyContinue)) { $gone = $true; break }
          Start-Sleep -Milliseconds 200
        }
        if (-not $gone) {
          # v0.27.2: antes salia en silencio y el agente viejo seguia
          # atendiendo con la API anterior. Avisar como salir de ahi.
          try {
            Add-Type -AssemblyName System.Windows.Forms
            [void][System.Windows.Forms.MessageBox]::Show(
              "Ya hay un Deck KNJ en marcha que no se pudo cerrar (probablemente como administrador).`nCerra el Deck KNJ anterior desde su icono de bandeja (Salir) y volve a abrir Deck KNJ para usar la version nueva.",
              'Deck KNJ', [System.Windows.Forms.MessageBoxButtons]::OK,
              [System.Windows.Forms.MessageBoxIcon]::Warning)
          } catch {}
          exit 0
        }
        if (Test-Path $agentPidFile) {
          $oldAgentPid = [int](Get-Content $agentPidFile -ErrorAction Stop | Select-Object -First 1)
          $oldAgent = Get-CimInstance Win32_Process -Filter "ProcessId=$oldAgentPid" -ErrorAction SilentlyContinue
          if ($oldAgent -and $oldAgent.CommandLine -like '*agent.js*') {
            Stop-Process -Id $oldAgentPid -Force -ErrorAction SilentlyContinue
          }
        }
      }
    }
  }
} catch {}
try {
  New-Item -ItemType Directory -Force "$root\data" | Out-Null
  Set-Content -Path $pidFile -Value $PID
} catch {}
function Start-DeckKnjAgent {
  $script:proc = Start-Process -FilePath $node -ArgumentList 'src\agent.js' -WorkingDirectory $root -WindowStyle Hidden -PassThru
  try { Set-Content -Path $agentPidFile -Value $script:proc.Id } catch {}
}
function Stop-DeckKnjAgent {
  # El agente puede haberse reiniciado solo (v0.27.2, archivos mas
  # nuevos que el proceso): cerrar tambien el del pidfile, no solo
  # el que arranco esta bandeja, o quedan dos agentes.
  if ($proc -and -not $proc.HasExited) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue }
  try {
    if (Test-Path $agentPidFile) {
      $pidFromFile = [int](Get-Content $agentPidFile -ErrorAction Stop | Select-Object -First 1)
      $agentProc = Get-CimInstance Win32_Process -Filter "ProcessId=$pidFromFile" -ErrorAction SilentlyContinue
      if ($agentProc -and $agentProc.CommandLine -like '*agent.js*') {
        Stop-Process -Id $pidFromFile -Force -ErrorAction SilentlyContinue
      }
    }
  } catch {}
}
Start-DeckKnjAgent
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$tray = New-Object System.Windows.Forms.NotifyIcon
if (Test-Path "$root\deck-knj.ico") { $tray.Icon = New-Object System.Drawing.Icon("$root\deck-knj.ico") }
else { $tray.Icon = [System.Drawing.SystemIcons]::Application }
$version = ''
try { $version = (Get-Content "$root\package.json" -Raw | ConvertFrom-Json).version } catch {}
$tray.Text = if ($version) { "Deck KNJ v$version" } else { 'Deck KNJ' }
if ($isElevated) { $tray.Text = "$($tray.Text) (administrador)" }
$tray.Visible = $true
if ($Elevated -and -not $isElevated) {
  $tray.ShowBalloonTip(5000, 'Deck KNJ', 'Se pidio modo administrador pero Windows no lo concedio: corre en modo normal.', [System.Windows.Forms.ToolTipIcon]::Warning)
}
$menu = New-Object System.Windows.Forms.ContextMenuStrip
if ($version) { $verItem = $menu.Items.Add("Deck KNJ v$version"); $verItem.Enabled = $false; [void]$menu.Items.Add('-') }
$openEditor = $menu.Items.Add('Abrir editor')
$openEditor.Add_Click({ Start-Process 'http://localhost:8766/editor' })
$openPanel = $menu.Items.Add('Abrir panel')
$openPanel.Add_Click({ Start-Process 'http://localhost:8766/' })
$restart = $menu.Items.Add('Reiniciar agente')
$restart.Add_Click({
  Stop-DeckKnjAgent
  Start-DeckKnjAgent
})
[void]$menu.Items.Add('-')
$elevatedState = $menu.Items.Add('Corriendo como administrador')
$elevatedState.Enabled = $false
$elevatedState.Visible = $isElevated
$restartAdmin = $menu.Items.Add('Reiniciar como administrador')
$restartAdmin.Visible = -not $isElevated
$restartAdmin.Add_Click({
  try {
    # La bandeja nueva (elevada) cierra esta y su agente via pidfile;
    # aca no se mata nada, asi el reemplazo es limpio. Si el usuario
    # cancela el UAC, Start-Process tira error y seguimos normal.
    Start-Process -FilePath 'powershell.exe' -Verb RunAs -WorkingDirectory $root `
      -ArgumentList "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$trayScript`" -Elevated" `
      -ErrorAction Stop | Out-Null
    $tray.ShowBalloonTip(3000, 'Deck KNJ', 'Reiniciando como administrador...', [System.Windows.Forms.ToolTipIcon]::Info)
  } catch {
    [void][System.Windows.Forms.MessageBox]::Show(
      "No se reinicio como administrador (permiso cancelado o error): $($_.Exception.Message)`nDeck KNJ sigue en modo normal.",
      'Deck KNJ', [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Warning)
  }
})
$createElevated = $menu.Items.Add('Iniciar como administrador al iniciar sesion')
$createElevated.Add_Click({
  $answer = [System.Windows.Forms.MessageBox]::Show(
    "Deck KNJ arrancara como administrador cada vez que inicies sesion, para poder leer todo el equipo (archivos, servicios, logs y registro).`n`nWindows va a pedir confirmacion (UAC) ahora, una sola vez. Esta sesion sigue como esta; para elevarla ya, usa 'Reiniciar como administrador'.",
    'Deck KNJ', [System.Windows.Forms.MessageBoxButtons]::YesNo, [System.Windows.Forms.MessageBoxIcon]::Question)
  if ($answer -ne [System.Windows.Forms.DialogResult]::Yes) { return }
  try {
    New-DeckKnjElevatedTask -Root $root
    [void][System.Windows.Forms.MessageBox]::Show(
      'Listo: Deck KNJ arrancara como administrador al iniciar sesion. Para quitarlo, este mismo menu.',
      'Deck KNJ', [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Information)
  } catch {
    [void][System.Windows.Forms.MessageBox]::Show(
      "No se activo el inicio como administrador: $($_.Exception.Message)`nDeck KNJ sigue en modo normal.",
      'Deck KNJ', [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Warning)
  }
})
$removeElevated = $menu.Items.Add('Quitar inicio como administrador')
$removeElevated.Add_Click({
  $answer = [System.Windows.Forms.MessageBox]::Show(
    "Deck KNJ dejara de arrancar como administrador al iniciar sesion y vuelve al arranque normal.`n`nWindows puede pedir confirmacion (UAC). Esta sesion sigue como esta hasta reiniciar.",
    'Deck KNJ', [System.Windows.Forms.MessageBoxButtons]::YesNo, [System.Windows.Forms.MessageBoxIcon]::Question)
  if ($answer -ne [System.Windows.Forms.DialogResult]::Yes) { return }
  try {
    Remove-DeckKnjElevatedTask -Root $root
    [void][System.Windows.Forms.MessageBox]::Show(
      'Listo: inicio como administrador desactivado. Al iniciar sesion Deck KNJ arrancara en modo normal.',
      'Deck KNJ', [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Information)
  } catch {
    [void][System.Windows.Forms.MessageBox]::Show(
      "No se pudo quitar el inicio como administrador: $($_.Exception.Message)",
      'Deck KNJ', [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Warning)
  }
})
# La tarea puede crearse/borrarse fuera de la bandeja (instalador):
# refrescar que items se ven cada vez que se abre el menu.
$menu.Add_Opening({
  $taskExists = Test-DeckKnjElevatedTaskExists
  $createElevated.Visible = -not $taskExists
  $removeElevated.Visible = $taskExists
})
[void]$menu.Items.Add('-')
$exit = $menu.Items.Add('Salir')
$exit.Add_Click({
  Stop-DeckKnjAgent
  try {
    if ((Get-Content $pidFile -ErrorAction Stop | Select-Object -First 1) -eq "$PID") {
      Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
    }
    Remove-Item $agentPidFile -Force -ErrorAction SilentlyContinue
  } catch {}
  $tray.Visible = $false
  [System.Windows.Forms.Application]::Exit()
})
$tray.ContextMenuStrip = $menu
$tray.Add_DoubleClick({ Start-Process 'http://localhost:8766/editor' })
[System.Windows.Forms.Application]::Run()
