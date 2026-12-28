# Deck KNJ - modo administrador en Windows (opcional).
#
# Por defecto Deck KNJ corre con los permisos normales del usuario.
# Este script permite, solo si el usuario lo pide, que al iniciar sesion
# arranque como administrador (tarea programada "DeckKNJ" con
# /sc onlogon /rl highest): asi el agente puede leer todo el equipo
# (archivos de otros usuarios, servicios, logs y registro protegidos).
# Windows pide confirmacion (UAC) al crear o quitar la tarea, nunca en
# cada arranque: la tarea ya queda autorizada.
#
# Uso directo:
#   powershell -ExecutionPolicy Bypass -File scripts\elevated-windows.ps1 -Action Create
#   powershell -ExecutionPolicy Bypass -File scripts\elevated-windows.ps1 -Action Remove
#   powershell -ExecutionPolicy Bypass -File scripts\elevated-windows.ps1 -Action Status
# Tambien se puede cargar con dot-source desde tray-windows.ps1 para
# reusar las funciones (con -Action None, el default, no ejecuta nada).
#
# Nota: pensado para cuando el usuario de la PC es administrador de su
# equipo (lo habitual en una PC personal). Si el UAC pide las
# credenciales de OTRA cuenta administradora, la tarea queda creada
# para esa otra cuenta y no arrancara al iniciar sesion el usuario
# actual.
#
# Solo ASCII a proposito: Windows PowerShell 5.1 lee los .ps1 sin BOM
# como ANSI y los acentos se verian mal.
param(
  # Alias para que el dot-source desde la bandeja no pise variables
  # del script que lo carga ($root, $action, etc.).
  [Parameter()][Alias('Action')]
  [ValidateSet('Create', 'Remove', 'Status', 'None')]
  [string]$DeckKnjAction = 'None',
  [Parameter()][Alias('Root')]
  [string]$DeckKnjRoot = ''
)

function Test-DeckKnjElevated {
  # True si este proceso corre con token de administrador.
  try {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  } catch {
    return $false
  }
}

function Get-DeckKnjRoot {
  param([string]$Root = '')
  if ($Root) {
    if (Test-Path (Join-Path $Root 'src\agent.js')) { return $Root }
    throw "No encontre Deck KNJ en '$Root' (falta src\agent.js)."
  }
  $candidate = Split-Path -Parent $PSScriptRoot
  if (Test-Path (Join-Path $candidate 'src\agent.js')) { return $candidate }
  return $PSScriptRoot
}

function Invoke-DeckKnjSchtasks {
  # Corre schtasks.exe con la linea de argumentos tal cual (las comillas
  # internas ya vienen escapadas como \" donde hace falta) y devuelve
  # codigo de salida + salida, para que ningun error quede silencioso.
  param([Parameter(Mandatory = $true)][string]$Arguments)
  $schtasks = Join-Path $env:SystemRoot 'System32\schtasks.exe'
  $outFile = Join-Path ([IO.Path]::GetTempPath()) "deckknj-schtasks-$PID.out"
  $errFile = Join-Path ([IO.Path]::GetTempPath()) "deckknj-schtasks-$PID.err"
  try {
    $process = Start-Process -FilePath $schtasks -ArgumentList $Arguments `
      -PassThru -NoNewWindow -ErrorAction Stop `
      -RedirectStandardOutput $outFile -RedirectStandardError $errFile
    # Sin tocar Handle, ExitCode puede venir nulo en PowerShell 5.1.
    $null = $process.Handle
    $process.WaitForExit()
    $output = ''
    if (Test-Path $outFile) { $output += (Get-Content $outFile -Raw -ErrorAction SilentlyContinue) }
    if (Test-Path $errFile) { $output += (Get-Content $errFile -Raw -ErrorAction SilentlyContinue) }
    return [pscustomobject]@{ ExitCode = $process.ExitCode; Output = "$output".Trim() }
  } finally {
    Remove-Item $outFile, $errFile -Force -ErrorAction SilentlyContinue
  }
}

function Test-DeckKnjElevatedTaskExists {
  $result = Invoke-DeckKnjSchtasks '/query /tn "DeckKNJ"'
  return ($result.ExitCode -eq 0)
}

function Get-DeckKnjStartupShortcutPath {
  $startup = [Environment]::GetFolderPath('Startup')
  return (Join-Path $startup 'Deck KNJ.lnk')
}

function Remove-DeckKnjNormalStartupShortcut {
  # Con la tarea elevada activa, el acceso directo normal de Inicio
  # arrancaria una segunda copia sin permisos: se quita. Si falla, se
  # avisa pero no se cancela todo (la bandeja igual evita duplicados).
  $shortcut = Get-DeckKnjStartupShortcutPath
  if (Test-Path $shortcut) {
    try {
      Remove-Item $shortcut -Force -ErrorAction Stop
      Write-Host 'Acceso directo normal de Inicio quitado (ahora arranca la tarea como administrador).'
    } catch {
      Write-Host "AVISO: no pude quitar el acceso directo de Inicio ($shortcut): $($_.Exception.Message)"
      Write-Host 'Puede arrancar una copia normal ademas de la de administrador; la bandeja cierra la duplicada.'
    }
  }
}

function Restore-DeckKnjNormalStartupShortcut {
  # Al quitar la tarea elevada se restaura el arranque normal, si no
  # hay ya un acceso directo en Inicio.
  param([Parameter(Mandatory = $true)][string]$Root)
  $shortcut = Get-DeckKnjStartupShortcutPath
  if (Test-Path $shortcut) { return }
  try {
    $tray = Join-Path $Root 'scripts\tray-windows.ps1'
    $shell = New-Object -ComObject WScript.Shell
    $link = $shell.CreateShortcut($shortcut)
    $link.TargetPath = 'powershell.exe'
    $link.Arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$tray`""
    $link.WorkingDirectory = $Root
    $icon = Join-Path $Root 'deck-knj.ico'
    if (Test-Path $icon) { $link.IconLocation = $icon }
    $link.Description = 'Deck KNJ - agente local'
    $link.Save()
    Write-Host 'Arranque normal restaurado: Deck KNJ vuelve a arrancar sin permisos de administrador al iniciar sesion.'
  } catch {
    Write-Host "AVISO: no pude restaurar el acceso directo de Inicio: $($_.Exception.Message)"
    Write-Host 'Deck KNJ no arrancara solo al iniciar sesion hasta reinstalar o crear el acceso directo.'
  }
}

function Invoke-DeckKnjElevatedSelf {
  # Relanza este mismo script como administrador (UAC) y espera.
  # La ventana elevada queda visible: si algo falla ahi, el error se
  # lee y el script espera Enter antes de cerrar.
  param(
    [Parameter(Mandatory = $true)][ValidateSet('Create', 'Remove')][string]$Action,
    [Parameter(Mandatory = $true)][string]$Root
  )
  $scriptPath = Join-Path $PSScriptRoot 'elevated-windows.ps1'
  if (-not (Test-Path $scriptPath)) {
    throw "No encontre $scriptPath para pedir permisos de administrador."
  }
  Write-Host 'Windows va a pedir confirmacion de administrador (UAC)...'
  $arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$scriptPath`" -Action $Action -Root `"$Root`""
  try {
    $process = Start-Process -FilePath 'powershell.exe' -Verb RunAs -Wait -PassThru `
      -ArgumentList $arguments -ErrorAction Stop
  } catch {
    throw "No se concedio el permiso de administrador (UAC cancelado o error): $($_.Exception.Message)"
  }
  # ExitCode puede venir nulo al elevar; quien llama verifica el
  # resultado real consultando si la tarea existe o dejo de existir.
  if ($null -ne $process.ExitCode -and $process.ExitCode -ne 0) {
    throw "La ventana de administrador termino con error (codigo $($process.ExitCode)). Revisa el mensaje que mostro."
  }
}

function New-DeckKnjElevatedTask {
  # Crea (o reemplaza, /f: idempotente) la tarea "DeckKNJ" que arranca
  # la bandeja como administrador al iniciar sesion.
  param([string]$Root = '')
  $root = Get-DeckKnjRoot $Root
  $tray = Join-Path $root 'scripts\tray-windows.ps1'
  if (-not (Test-Path $tray)) { throw "No encontre la bandeja en $tray." }

  if (-not (Test-DeckKnjElevated)) {
    Invoke-DeckKnjElevatedSelf -Action Create -Root $root
    if (-not (Test-DeckKnjElevatedTaskExists)) {
      throw 'La tarea "DeckKNJ" no quedo creada. Deck KNJ sigue en modo normal.'
    }
    Write-Host 'Listo: Deck KNJ arrancara como administrador al iniciar sesion.'
    return
  }

  # Equivalente a:
  #   schtasks /create /tn "DeckKNJ" /tr "powershell.exe -NoProfile
  #     -WindowStyle Hidden -ExecutionPolicy Bypass
  #     -File \"<root>\scripts\tray-windows.ps1\" -Elevated"
  #     /sc onlogon /rl highest /f
  # Las comillas internas van escapadas como \" (formato de schtasks)
  # para que las rutas con espacios funcionen.
  $command = 'powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File \"' + $tray + '\" -Elevated'
  if ($command.Length -gt 261) {
    throw "La ruta de instalacion es demasiado larga para una tarea programada (limite de schtasks: 261 caracteres): $command"
  }
  $result = Invoke-DeckKnjSchtasks "/create /tn `"DeckKNJ`" /tr `"$command`" /sc onlogon /rl highest /f"
  if ($result.ExitCode -ne 0) {
    throw "schtasks no pudo crear la tarea (codigo $($result.ExitCode)): $($result.Output)"
  }
  if (-not (Test-DeckKnjElevatedTaskExists)) {
    throw 'schtasks no dio error pero la tarea "DeckKNJ" no aparece. Deck KNJ sigue en modo normal.'
  }
  Remove-DeckKnjNormalStartupShortcut
  Write-Host 'Listo: Deck KNJ arrancara como administrador al iniciar sesion (tarea "DeckKNJ").'
  Write-Host 'Para quitarlo: menu de la bandeja -> "Quitar inicio como administrador",'
  Write-Host 'o este script con -Action Remove.'
}

function Remove-DeckKnjElevatedTask {
  # Quita la tarea "DeckKNJ" y restaura el arranque normal.
  # Idempotente: si la tarea no existe, no toca nada.
  param([string]$Root = '')
  $root = Get-DeckKnjRoot $Root
  if (-not (Test-DeckKnjElevatedTaskExists)) {
    Write-Host 'La tarea "DeckKNJ" no existe: el inicio como administrador ya estaba desactivado.'
    return
  }
  if (-not (Test-DeckKnjElevated)) {
    Invoke-DeckKnjElevatedSelf -Action Remove -Root $root
    if (Test-DeckKnjElevatedTaskExists) {
      throw 'La tarea "DeckKNJ" sigue existiendo. El inicio como administrador sigue activo.'
    }
    Write-Host 'Listo: inicio como administrador desactivado.'
    return
  }
  $result = Invoke-DeckKnjSchtasks '/delete /tn "DeckKNJ" /f'
  if ($result.ExitCode -ne 0) {
    throw "schtasks no pudo borrar la tarea (codigo $($result.ExitCode)): $($result.Output)"
  }
  if (Test-DeckKnjElevatedTaskExists) {
    throw 'schtasks no dio error pero la tarea "DeckKNJ" sigue existiendo.'
  }
  Restore-DeckKnjNormalStartupShortcut -Root $root
  Write-Host 'Listo: inicio como administrador desactivado (tarea "DeckKNJ" borrada).'
}

# Ejecucion directa (-Action Create/Remove/Status). Con dot-source y
# -Action None (default) solo se definen las funciones de arriba.
if ($DeckKnjAction -ne 'None') {
  $ErrorActionPreference = 'Stop'
  try {
    switch ($DeckKnjAction) {
      'Create' { New-DeckKnjElevatedTask -Root $DeckKnjRoot }
      'Remove' { Remove-DeckKnjElevatedTask -Root $DeckKnjRoot }
      'Status' {
        $root = Get-DeckKnjRoot $DeckKnjRoot
        Write-Host "Deck KNJ en: $root"
        Write-Host "Este proceso corre como administrador: $(if (Test-DeckKnjElevated) { 'si' } else { 'no' })"
        Write-Host "Inicio como administrador (tarea DeckKNJ): $(if (Test-DeckKnjElevatedTaskExists) { 'activado' } else { 'desactivado' })"
      }
    }
    exit 0
  } catch {
    Write-Host ''
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host 'No se aplico el cambio pedido. Si era crear la tarea, Deck KNJ sigue en modo normal.'
    # Esperar Enter para que el error se pueda leer antes de que la
    # ventana (elevada o del instalador) se cierre.
    [void](Read-Host 'Presiona Enter para cerrar')
    exit 1
  }
}
