; Deck KNJ - instalador Windows (Inno Setup).
; PrivilegesRequired=lowest a proposito: la instalacion normal es por
; usuario, sin pedir administrador. El modo administrador es una
; tarea OPCIONAL (desmarcada por defecto, seccion [Tasks]): solo si el
; usuario la marca, la entrada de [Run] con Flags: runas pide UAC una
; vez para crear la tarea programada "DeckKNJ" (schtasks /create
; /sc onlogon /rl highest, via scripts\elevated-windows.ps1), que
; arranca la bandeja elevada al iniciar sesion sin pedir UAC cada vez.
; Si cancela el UAC, la instalacion sigue y Deck KNJ queda en modo
; normal, con su acceso directo de Inicio intacto (el script solo lo
; quita despues de crear la tarea, para no arrancar dos copias).
; Al desinstalar, [UninstallRun] borra la tarea con runas, pero solo
; si existe (Check en [Code]): quien nunca la activo no ve UAC.
; Solo ASCII a proposito, igual que los .ps1.
[Setup]
AppName=Deck KNJ
AppVersion=0.27.2
AppPublisher=KNJ
DefaultDirName={localappdata}\DeckKNJ
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\dist-exe
OutputBaseFilename=DeckKNJ-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
SetupIconFile=deck-knj.ico
[Tasks]
Name: elevated; Description: "Iniciar Deck KNJ como administrador al iniciar sesion (lee todo el equipo: archivos, servicios, logs y registro; Windows pedira confirmacion/UAC al instalar)"; GroupDescription: "Permisos amplios (opcional):"; Flags: unchecked
[Files]
Source: "..\src\*"; DestDir: "{app}\src"; Flags: recursesubdirs
Source: "..\public\*"; DestDir: "{app}\public"; Flags: recursesubdirs
Source: "..\package.json"; DestDir: "{app}"
Source: "..\start-deck.bat"; DestDir: "{app}"
Source: "node\node.exe"; DestDir: "{app}\node"
Source: "deck-knj.ico"; DestDir: "{app}"
Source: "..\scripts\tray-windows.ps1"; DestDir: "{app}\scripts"
Source: "..\scripts\audio-windows.ps1"; DestDir: "{app}\scripts"
Source: "..\scripts\elevated-windows.ps1"; DestDir: "{app}\scripts"
Source: "..\scripts\stop-deck.ps1"; DestDir: "{app}\scripts"
; Copia temporal para cerrar bandeja/agente viejos ANTES de copiar
; (v0.27.2): sirve aunque la version instalada todavia no lo traiga.
Source: "..\scripts\stop-deck.ps1"; Flags: dontcopy
[Icons]
Name: "{userdesktop}\Deck KNJ"; Filename: "powershell.exe"; Parameters: "-WindowStyle Hidden -ExecutionPolicy Bypass -File ""{app}\scripts\tray-windows.ps1"""; WorkingDir: "{app}"; IconFilename: "{app}\deck-knj.ico"
Name: "{userstartup}\Deck KNJ"; Filename: "powershell.exe"; Parameters: "-WindowStyle Hidden -ExecutionPolicy Bypass -File ""{app}\scripts\tray-windows.ps1"""; WorkingDir: "{app}"; IconFilename: "{app}\deck-knj.ico"
[Run]
; Solo si se marco la tarea opcional: runas = UAC solo para esto.
; El script crea la tarea programada con schtasks /create /tn "DeckKNJ"
; /tr "powershell.exe ... tray-windows.ps1 -Elevated" /sc onlogon
; /rl highest /f (idempotente) y recien ahi quita el acceso directo
; normal de Inicio. waituntilterminated para que el arranque de abajo
; no compita con la creacion de la tarea.
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\scripts\elevated-windows.ps1"" -Action Create -Root ""{app}"""; WorkingDir: "{app}"; StatusMsg: "Creando el inicio como administrador (Windows pedira confirmacion)..."; Verb: "runas"; Flags: shellexec waituntilterminated; Tasks: elevated
Filename: "powershell.exe"; Parameters: "-WindowStyle Hidden -ExecutionPolicy Bypass -File ""{app}\scripts\tray-windows.ps1"""; Description: "Arrancar Deck KNJ"; Flags: postinstall nowait
; Actualizacion silenciosa (auto-update): las entradas postinstall no
; corren en silencio, asi que sin esto nadie relanzaba la bandeja ni
; el agente nuevo. La bandeja es instancia unica via pidfile.
Filename: "powershell.exe"; Parameters: "-WindowStyle Hidden -ExecutionPolicy Bypass -File ""{app}\scripts\tray-windows.ps1"""; Flags: nowait; Check: WizardSilent
[UninstallRun]
; Borrar la tarea elevada solo si existe: runas pide UAC, y quien
; nunca activo el modo administrador no tiene que verlo al desinstalar.
Filename: "{sys}\schtasks.exe"; Parameters: "/delete /tn ""DeckKNJ"" /f"; Verb: "runas"; Flags: shellexec waituntilterminated; Check: DeckKnjElevatedTaskExists
[Code]
function DeckKnjElevatedTaskExists(): Boolean;
var
  ResultCode: Integer;
begin
  Result := Exec(ExpandConstant('{sys}\schtasks.exe'), '/query /tn "DeckKNJ"', '',
    SW_HIDE, ewWaitUntilTerminated, ResultCode) and (ResultCode = 0);
end;

{ v0.27.2: cerrar bandeja/agente de la version anterior ANTES de
  copiar archivos. Sin esto el proceso viejo quedaba en memoria
  sirviendo el editor nuevo con la API vieja ("Nivel invalido:
  control"). Restart Manager no cierra procesos ocultos sin ventana.
  Si el proceso viejo corre como administrador y el instalador no,
  stop-deck.ps1 sale con 3: se avisa (en silencio, /SUPPRESSMSGBOXES
  lo suprime y queda en el log) y la instalacion sigue igual. }
procedure CurStepChanged(CurStep: TSetupStep);
var
  ResultCode: Integer;
  Script: String;
begin
  if CurStep = ssInstall then
  begin
    ExtractTemporaryFile('stop-deck.ps1');
    Script := ExpandConstant('{tmp}\stop-deck.ps1');
    if Exec('powershell.exe',
        '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + Script +
        '" -Root "' + ExpandConstant('{app}') + '"',
        '', SW_HIDE, ewWaitUntilTerminated, ResultCode) then
    begin
      if ResultCode <> 0 then
        MsgBox('Deck KNJ: quedo un proceso anterior en marcha ' +
          '(probablemente como administrador). Si el editor te pide ' +
          'actualizar el agente, cerra Deck KNJ desde la bandeja ' +
          '(Salir) y volve a abrirlo.', mbInformation, MB_OK);
    end;
  end;
end;
