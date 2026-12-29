# Deck KNJ - cerrar bandeja y agente en marcha antes de actualizar.
# v0.27.2: el instalador reemplazaba public/ y src/ en disco pero el
# proceso viejo seguia en memoria (editor nuevo, API vieja: "Nivel
# invalido: control"). CloseApplications/Restart Manager no cierra
# procesos ocultos sin ventana, asi que el instalador llama a este
# script (extraido a temporal, sirve aunque la version instalada sea
# vieja) en ssInstall, antes de copiar archivos.
# Solo cierra procesos cuyo CommandLine apunta a ESTA carpeta de
# instalacion (agent.js / tray-windows.ps1). Si alguno corre como
# administrador y este script no, no se puede cerrar: se avisa con
# exit 3 y el instalador muestra el aviso (en silencio queda en log).
# Solo ASCII a proposito, igual que los .ps1.
param([string]$Root = '')
$ErrorActionPreference = 'SilentlyContinue'
if (-not $Root) { $Root = Split-Path -Parent $PSScriptRoot }
$rootFull = [IO.Path]::GetFullPath($Root).TrimEnd('\')

function Get-DeckKnjProcesses {
  Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
    $_.ProcessId -ne $PID -and $_.CommandLine -and
    $_.CommandLine.IndexOf($rootFull, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and
    ($_.CommandLine -like '*agent.js*' -or $_.CommandLine -like '*tray-windows.ps1*')
  }
}

# Primero por pidfiles (bandeja y agente los escriben en data\).
foreach ($name in @('tray.pid', 'agent.pid')) {
  $pidFile = Join-Path $rootFull "data\$name"
  if (Test-Path $pidFile) {
    try {
      $oldPid = [int](Get-Content $pidFile -ErrorAction Stop | Select-Object -First 1)
      $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$oldPid" -ErrorAction SilentlyContinue
      if ($proc -and ($proc.CommandLine -like '*agent.js*' -or $proc.CommandLine -like '*tray-windows.ps1*')) {
        Stop-Process -Id $oldPid -Force -ErrorAction SilentlyContinue
      }
    } catch {}
  }
}

# Despues cualquier otro Deck KNJ de esta carpeta (arrancado a mano,
# sin bandeja, o bandeja de una version que no escribia pidfile).
foreach ($proc in @(Get-DeckKnjProcesses)) {
  Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
}

# Esperar a que mueran de verdad (max ~5 s) para poder reemplazar
# node.exe y que el puerto 8766 quede libre para el agente nuevo.
for ($i = 0; $i -lt 25; $i++) {
  if (-not @(Get-DeckKnjProcesses).Count) { exit 0 }
  Start-Sleep -Milliseconds 200
}
# Queda algo vivo: casi seguro corre como administrador y el
# instalador no. No es fatal para copiar .js, pero el proceso viejo
# seguiria atendiendo: el instalador avisa y el agente nuevo igual
# detecta archivos mas nuevos que el y se reinicia solo (v0.27.2+).
Write-Output 'Deck KNJ: queda un proceso anterior en marcha (probablemente como administrador).'
exit 3
