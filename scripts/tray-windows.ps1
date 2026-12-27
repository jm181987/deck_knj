# Deck KNJ - bandeja del sistema en Windows: arranca el agente oculto
# y deja un icono con menu (editor, panel, salir). Sin dependencias.
$ErrorActionPreference = 'SilentlyContinue'
$root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path "$root\src\agent.js")) { $root = $PSScriptRoot }
$node = if (Test-Path "$root\node\node.exe") { "$root\node\node.exe" } else { 'node' }
# Una sola bandeja: si hay otra (ej. tras actualizar en silencio), se
# cierra la vieja verificando que sea este mismo script.
$pidFile = "$root\data\tray.pid"
try {
  if (Test-Path $pidFile) {
    $oldPid = [int](Get-Content $pidFile -ErrorAction Stop)
    if ($oldPid -ne $PID) {
      $old = Get-CimInstance Win32_Process -Filter "ProcessId=$oldPid" -ErrorAction SilentlyContinue
      if ($old -and $old.CommandLine -like '*tray-windows.ps1*') {
        Stop-Process -Id $oldPid -Force -ErrorAction SilentlyContinue
      }
    }
  }
} catch {}
try {
  New-Item -ItemType Directory -Force "$root\data" | Out-Null
  Set-Content -Path $pidFile -Value $PID
} catch {}
$proc = Start-Process -FilePath $node -ArgumentList 'src\agent.js' -WorkingDirectory $root -WindowStyle Hidden -PassThru
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$tray = New-Object System.Windows.Forms.NotifyIcon
if (Test-Path "$root\deck-knj.ico") { $tray.Icon = New-Object System.Drawing.Icon("$root\deck-knj.ico") }
else { $tray.Icon = [System.Drawing.SystemIcons]::Application }
$version = ''
try { $version = (Get-Content "$root\package.json" -Raw | ConvertFrom-Json).version } catch {}
$tray.Text = if ($version) { "Deck KNJ v$version" } else { 'Deck KNJ' }
$tray.Visible = $true
$menu = New-Object System.Windows.Forms.ContextMenuStrip
if ($version) { $verItem = $menu.Items.Add("Deck KNJ v$version"); $verItem.Enabled = $false; [void]$menu.Items.Add('-') }
$openEditor = $menu.Items.Add('Abrir editor')
$openEditor.Add_Click({ Start-Process 'http://localhost:8766/editor' })
$openPanel = $menu.Items.Add('Abrir panel')
$openPanel.Add_Click({ Start-Process 'http://localhost:8766/' })
$restart = $menu.Items.Add('Reiniciar agente')
$restart.Add_Click({
  if ($proc -and -not $proc.HasExited) { Stop-Process -Id $proc.Id -Force }
  $script:proc = Start-Process -FilePath $node -ArgumentList 'src\agent.js' -WorkingDirectory $root -WindowStyle Hidden -PassThru
})
$exit = $menu.Items.Add('Salir')
$exit.Add_Click({
  if ($proc -and -not $proc.HasExited) { Stop-Process -Id $proc.Id -Force }
  $tray.Visible = $false
  [System.Windows.Forms.Application]::Exit()
})
$tray.ContextMenuStrip = $menu
$tray.Add_DoubleClick({ Start-Process 'http://localhost:8766/editor' })
[System.Windows.Forms.Application]::Run()
