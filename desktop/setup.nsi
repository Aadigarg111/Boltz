Unicode true
Name "Boltz"
!ifndef VERSION
 !error "VERSION is required"
!endif
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Boltz"
VIAddVersionKey "FileDescription" "Boltz Voice Windows Preview Installer"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Boltz contributors"
OutFile "${OUTPUT}"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\BoltzVoice"
SetCompressor zlib
Page directory
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles
Section
 SetOutPath "$INSTDIR"
 File /r "${SOURCE}\*.*"
 WriteUninstaller "$INSTDIR\Uninstall.exe"
 CreateShortCut "$SMPROGRAMS\Boltz.lnk" "$INSTDIR\Boltz.exe"
 CreateShortCut "$DESKTOP\Boltz.lnk" "$INSTDIR\Boltz.exe"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\BoltzVoice" "DisplayName" "Boltz Voice"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\BoltzVoice" "DisplayVersion" "${VERSION}"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\BoltzVoice" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
 Delete "$SMPROGRAMS\Boltz.lnk"
 Delete "$DESKTOP\Boltz.lnk"
 DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\BoltzVoice"
 !include "${CLEANUP}"
 Delete "$INSTDIR\Uninstall.exe"
 RMDir "$INSTDIR"
SectionEnd
