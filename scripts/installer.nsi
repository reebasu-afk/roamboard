; Per-user installer. No administrator rights needed. Boards live in
; %APPDATA%\Roamboard and are never touched by installing or uninstalling.
Unicode true
!ifdef QUICK ; for trying the installer out
SetCompressor /SOLID zlib
!else
SetCompressor /SOLID lzma
!endif
SetCompressorDictSize 16
!include MUI2.nsh
Name "Roamboard"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Roamboard"
!define UN "Software\Microsoft\Windows\CurrentVersion\Uninstall\Roamboard"
InstallDirRegKey HKCU "${UN}" "InstallLocation"
RequestExecutionLevel user
ManifestDPIAware true
BrandingText " "
VIProductVersion "${VER}.0"
VIAddVersionKey ProductName "Roamboard"
VIAddVersionKey FileDescription "Roamboard Setup"
VIAddVersionKey FileVersion "${VER}"
VIAddVersionKey LegalCopyright "Roamboard"
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_WELCOMEPAGE_TITLE "Install Roamboard ${VER}"
!define MUI_WELCOMEPAGE_TEXT "Roamboard is an endless whiteboard for notes, drawings, pictures, files and diagrams.$\r$\n$\r$\nIt installs for your Windows account only."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Roamboard.exe"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

!include FileFunc.nsh
!include LogicLib.nsh
AllowSkipFiles off ; a file that cannot be written stops the install instead of leaving half an app
Var Was ; the folder of the copy that is already installed, if there is one
Var Link ; whether to put a shortcut on the desktop
Var Go ; 1: an update started by the app itself (/RUN). Start the app when done
Var Wait ; how many more times to wait for the app to close by itself

!macro CloseFirst DIR
  !define L ${__LINE__}
  again${L}:
  IfFileExists "${DIR}\Roamboard.exe" 0 free${L}
  ClearErrors
  FileOpen $0 "${DIR}\Roamboard.exe" a
  IfErrors 0 closeit${L}
  ${If} $Wait > 0
    IntOp $Wait $Wait - 1
    Sleep 250
    Goto again${L}
  ${EndIf}
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Roamboard is open. Close it, then choose Retry." /SD IDCANCEL IDRETRY again${L}
  Abort
  closeit${L}:
  FileClose $0
  free${L}:
  !undef L
!macroend

; Remove the app from a folder: its own files by name and its own two folders. Anything else in there stays, and so does
; the folder itself if it is not empty then.
!macro RemoveApp DIR
  !define HERE "${DIR}"
  !include "${LIST}"
  !undef HERE
  Delete "${DIR}\icon-*.ico"
  Delete "${DIR}\Uninstall Roamboard.exe"
  RMDir "${DIR}"
!macroend

Function .onInit
  StrCpy $Was ""
  ReadRegStr $0 HKCU "${UN}" "UninstallString"
  ${If} $0 != ""
    ReadRegStr $Was HKCU "${UN}" "InstallLocation"
    ${If} $Was == ""
      StrCpy $Was "$LOCALAPPDATA\Programs\Roamboard" ; versions up to 0.8.3 were always there
    ${EndIf}
  ${EndIf}
  ; A shortcut on the desktop for a new install. An update leaves the desktop as it is, unless told otherwise.
  StrCpy $Link 1
  ${If} $Was != ""
  ${AndIfNot} ${FileExists} "$DESKTOP\Roamboard.lnk"
    StrCpy $Link 0
  ${EndIf}
  ${GetParameters} $1
  ClearErrors
  ${GetOptions} $1 "/DESK" $2
  ${IfNot} ${Errors}
    StrCpy $Link 1
  ${EndIf}
  ClearErrors
  ${GetOptions} $1 "/NODESK" $2
  ${IfNot} ${Errors}
    StrCpy $Link -1
  ${EndIf}
  ClearErrors
  ${GetOptions} $1 "/RUN" $2
  ${IfNot} ${Errors}
    StrCpy $Go 1
    StrCpy $Wait 120
  ${EndIf}
  IfSilent quiet
  ; The setup window. It runs this same file again with /S and the chosen folder. If it cannot be shown, the plain pages follow.
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File "${WINDOW}/*"
  StrCpy $0 3
  ClearErrors
  ExecWait '"$PLUGINSDIR\Roamboard Setup.exe" "$EXEPATH" ${VER} ${WRITES} ${NEED}' $0
  SetOutPath "$TEMP"
  ${If} $0 = 0
    Quit
  ${EndIf}
  ClearErrors
  quiet:
FunctionEnd

Function .onInstSuccess
  ${If} $Go = 1
    Exec '"$INSTDIR\Roamboard.exe"'
  ${EndIf}
FunctionEnd

; Stopped before anything was changed: open the app again, which then says that the update did not go through.
Function .onInstFailed
  ${If} $Go = 1
    ${If} ${FileExists} "$INSTDIR\resources\app.asar"
      Exec '"$INSTDIR\Roamboard.exe"'
    ${Else}
      MessageBox MB_OK|MB_ICONEXCLAMATION "The update could not be finished. Your boards are safe. Please download Roamboard again and install it."
    ${EndIf}
  ${EndIf}
FunctionEnd

Section "Roamboard" Main
  SectionIn RO
  !insertmacro CloseFirst "$INSTDIR"
  ${If} $Was != ""
    !insertmacro CloseFirst "$Was"
  ${EndIf}
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  SetOutPath "$INSTDIR"
  File /r "${APP}/*"
  ; Windows caches icons by file name, so an update kept showing the first icon on the taskbar.
  ; The icon's own file name changes whenever the picture does.
  Delete "$INSTDIR\icon-*.ico"
  File "/oname=${ICONFILE}" "${ICON}"
  CreateShortcut "$SMPROGRAMS\Roamboard.lnk" "$INSTDIR\Roamboard.exe" "" "$INSTDIR\${ICONFILE}" 0
  ; A pinned taskbar button is a shortcut of its own. Refresh it only if the user pinned the app.
  !define PIN "$APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\Roamboard.lnk"
  IfFileExists "${PIN}" 0 +2
  CreateShortcut "${PIN}" "$INSTDIR\Roamboard.exe" "" "$INSTDIR\${ICONFILE}" 0
  WriteRegStr HKCU "Software\Classes\.roamboard" "" "Roamboard.Board"
  WriteRegStr HKCU "Software\Classes\Roamboard.Board" "" "Roamboard board"
  WriteRegStr HKCU "Software\Classes\Roamboard.Board\DefaultIcon" "" "$INSTDIR\${ICONFILE}"
  WriteRegStr HKCU "Software\Classes\Roamboard.Board\shell\open\command" "" '"$INSTDIR\Roamboard.exe" "%1"'
  WriteUninstaller "$INSTDIR\Uninstall Roamboard.exe"
  WriteRegStr HKCU "${UN}" "DisplayName" "Roamboard"
  WriteRegStr HKCU "${UN}" "DisplayVersion" "${VER}"
  WriteRegStr HKCU "${UN}" "Publisher" "Roamboard"
  WriteRegStr HKCU "${UN}" "DisplayIcon" "$INSTDIR\${ICONFILE}"
  WriteRegStr HKCU "${UN}" "UninstallString" '"$INSTDIR\Uninstall Roamboard.exe"'
  WriteRegStr HKCU "${UN}" "InstallLocation" "$INSTDIR"
  WriteRegDWORD HKCU "${UN}" "EstimatedSize" ${KB}
  WriteRegDWORD HKCU "${UN}" "NoModify" 1
  WriteRegDWORD HKCU "${UN}" "NoRepair" 1
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  nsExec::Exec '"$SYSDIR\ie4uinit.exe" -show' ; Windows' own icon refresh
  Pop $0
  ${If} $Link = 1
    CreateShortcut "$DESKTOP\Roamboard.lnk" "$INSTDIR\Roamboard.exe" "" "$INSTDIR\${ICONFILE}" 0
  ${ElseIf} $Link = -1
    Delete "$DESKTOP\Roamboard.lnk"
  ${EndIf}
  ; Moved to another folder: take the old copy away, now that the new one is complete.
  ${If} $Was != ""
  ${AndIf} $Was != $INSTDIR
    !insertmacro RemoveApp "$Was"
  ${EndIf}
SectionEnd

Section "Uninstall"
  !insertmacro CloseFirst "$INSTDIR"
  Delete "$SMPROGRAMS\Roamboard.lnk"
  Delete "$DESKTOP\Roamboard.lnk"
  DeleteRegKey HKCU "${UN}"
  DeleteRegKey HKCU "Software\Classes\Roamboard.Board"
  DeleteRegKey HKCU "Software\Classes\.roamboard"
  !insertmacro RemoveApp "$INSTDIR"
SectionEnd
