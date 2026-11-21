; Judy's Windows installer. Build the app first, then run:
;   ISCC.exe /DDist="<folder holding Judy.exe>" /O"<output folder>" installer\judy.iss
#define AppVersion "1.0.0"
#ifndef Dist
  #error Pass the built app folder with /DDist="..."
#endif

[Setup]
AppId={{7E1C6F4A-3B52-4D0E-9A63-5C2F8D1B7A40}
AppName=Judy
AppVersion={#AppVersion}
AppVerName=Judy {#AppVersion}
VersionInfoVersion={#AppVersion}
DefaultDirName={autopf}\Judy
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputBaseFilename=Judy-Setup-{#AppVersion}
SetupIconFile=..\ui\icon.ico
UninstallDisplayIcon={app}\Judy.exe
UninstallDisplayName=Judy
WizardStyle=modern
Compression=lzma2/fast
SolidCompression=no
LZMAUseSeparateProcess=yes
; The app is larger than one setup file can hold, so setup comes with companion .bin files.
DiskSpanning=yes
DiskSliceSize=2100000000
CloseApplications=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Messages]
UninstalledAll=Judy was removed from your computer. Your files, results and AI models were kept.

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Shortcuts:"

[Files]
Source: "{#Dist}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\LICENSE"; DestDir: "{app}"; DestName: "LICENSE.txt"; Flags: ignoreversion
Source: "..\THIRD-PARTY-NOTICES.md"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\Judy"; Filename: "{app}\Judy.exe"
Name: "{autodesktop}\Judy"; Filename: "{app}\Judy.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Judy.exe"; Description: "Open Judy"; Flags: nowait postinstall skipifsilent

[Code]
var
  DataPage: TInputDirWizardPage;
  Suggested: String;
  GivenOnCommandLine: Boolean;

function PointerFile: String;
begin
  Result := ExpandConstant('{localappdata}\Judy\location.json');
end;

function DefaultData: String;
begin
  Result := ExpandConstant('{localappdata}\Judy\data');
end;

function Inside(Path, Folder: String): Boolean;
begin
  Folder := AddBackslash(Folder);
  Result := (Folder <> '\') and (CompareText(Copy(AddBackslash(Path), 1, Length(Folder)), Folder) = 0);
end;

{ Where the data goes unless the person says otherwise: inside the install folder, so a Judy installed to its own
  folder keeps everything there. Program Files can't be written to, so installs there use the person's app folder. }
function SuggestedData: String;
var
  App: String;
begin
  App := RemoveBackslashUnlessRoot(WizardDirValue);
  { The default per-person install sits in the hidden app folder, so its data stays in Judy's usual place there too. }
  if Inside(App, ExpandConstant('{commonpf64}')) or Inside(App, ExpandConstant('{commonpf32}')) or Inside(App, ExpandConstant('{win}'))
     or Inside(App, ExpandConstant('{localappdata}')) then
    Result := DefaultData
  else
    Result := AddBackslash(App) + 'data';
end;

procedure InitializeWizard;
begin
  DataPage := CreateInputDirPage(wpSelectDir, 'Where should Judy keep your data?',
    'Your files, results, exports and AI models are stored in this folder.',
    'AI models can use up to 18 GB, so choose a drive with enough free space. Uninstalling Judy keeps this folder.',
    False, '');
  DataPage.Add('');
  DataPage.Values[0] := ExpandConstant('{param:DATADIR|}');
  GivenOnCommandLine := DataPage.Values[0] <> '';
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  { Follow the install folder until the person picks a data folder of their own. }
  if (CurPageID = DataPage.ID) and not GivenOnCommandLine and
     ((DataPage.Values[0] = '') or (CompareText(DataPage.Values[0], Suggested) = 0)) then
  begin
    Suggested := SuggestedData;
    DataPage.Values[0] := Suggested;
  end;
end;

function ShouldSkipPage(PageID: Integer): Boolean;
begin
  { Updating Judy never changes where existing data lives. }
  Result := (PageID = DataPage.ID) and (FileExists(PointerFile) or DirExists(DefaultData + '\runs'));
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  Chosen: String;
  Lines: TArrayOfString;
begin
  if CurStep <> ssPostInstall then
    Exit;
  Chosen := DataPage.Values[0];
  if Chosen = '' then
    Chosen := SuggestedData;     { a silent install never shows the page }
  Chosen := RemoveBackslashUnlessRoot(Chosen);
  if FileExists(PointerFile) or (CompareText(Chosen, DefaultData) = 0) or DirExists(DefaultData + '\runs') then
    Exit;
  StringChangeEx(Chosen, '\', '\\', True);
  ForceDirectories(ExtractFileDir(PointerFile));
  SetArrayLength(Lines, 1);
  Lines[0] := '{"data": "' + Chosen + '"}';
  SaveStringsToUTF8File(PointerFile, Lines, False);
end;
