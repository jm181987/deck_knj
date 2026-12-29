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
AppVersion=0.27.1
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
