[Setup]
AppName=Deck KNJ
AppVersion=0.11.0
AppPublisher=KNJ
DefaultDirName={localappdata}\DeckKNJ
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\dist-exe
OutputBaseFilename=DeckKNJ-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
SetupIconFile=deck-knj.ico
[Files]
Source: "..\src\*"; DestDir: "{app}\src"; Flags: recursesubdirs
Source: "..\public\*"; DestDir: "{app}\public"; Flags: recursesubdirs
Source: "..\package.json"; DestDir: "{app}"
Source: "..\start-deck.bat"; DestDir: "{app}"
Source: "node\node.exe"; DestDir: "{app}\node"
Source: "deck-knj.ico"; DestDir: "{app}"
[Icons]
Name: "{userdesktop}\Deck KNJ"; Filename: "{app}\start-deck.bat"; WorkingDir: "{app}"; IconFilename: "{app}\deck-knj.ico"
Name: "{userstartup}\Deck KNJ"; Filename: "{app}\start-deck.bat"; WorkingDir: "{app}"; IconFilename: "{app}\deck-knj.ico"
[Run]
Filename: "{app}\start-deck.bat"; Description: "Arrancar Deck KNJ"; Flags: postinstall nowait skipifsilent
