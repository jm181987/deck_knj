[Setup]
AppName=Deck KNJ
AppVersion=0.18.0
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
[Files]
Source: "..\src\*"; DestDir: "{app}\src"; Flags: recursesubdirs
Source: "..\public\*"; DestDir: "{app}\public"; Flags: recursesubdirs
Source: "..\package.json"; DestDir: "{app}"
Source: "..\start-deck.bat"; DestDir: "{app}"
Source: "node\node.exe"; DestDir: "{app}\node"
Source: "deck-knj.ico"; DestDir: "{app}"
Source: "..\scripts\tray-windows.ps1"; DestDir: "{app}\scripts"
Source: "..\scripts\audio-windows.ps1"; DestDir: "{app}\scripts"
[Icons]
Name: "{userdesktop}\Deck KNJ"; Filename: "powershell.exe"; Parameters: "-WindowStyle Hidden -ExecutionPolicy Bypass -File ""{app}\scripts\tray-windows.ps1"""; WorkingDir: "{app}"; IconFilename: "{app}\deck-knj.ico"
Name: "{userstartup}\Deck KNJ"; Filename: "powershell.exe"; Parameters: "-WindowStyle Hidden -ExecutionPolicy Bypass -File ""{app}\scripts\tray-windows.ps1"""; WorkingDir: "{app}"; IconFilename: "{app}\deck-knj.ico"
[Run]
Filename: "powershell.exe"; Parameters: "-WindowStyle Hidden -ExecutionPolicy Bypass -File ""{app}\scripts\tray-windows.ps1"""; Description: "Arrancar Deck KNJ"; Flags: postinstall nowait
