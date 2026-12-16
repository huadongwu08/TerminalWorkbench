!include LogicLib.nsh
!include FileFunc.nsh

!ifndef BUILD_UNINSTALLER
Var wbOldDir
Var wbBackupDir
!endif

!macro customPageAfterChangeDir
  Page custom terminalWorkbenchEnsureRootPage
!macroend

!macro customInit
  ${If} ${Silent}
    Call terminalWorkbenchEnsureRoot
  ${EndIf}
  Call terminalWorkbenchBackupOldData
!macroend

!ifndef BUILD_UNINSTALLER
Function terminalWorkbenchEnsureRootPage
  Call terminalWorkbenchEnsureRoot
  Abort
FunctionEnd

Function terminalWorkbenchEnsureRoot
  StrCpy $R8 $INSTDIR 1 -1
  ${If} $R8 == "\"
    StrCpy $INSTDIR $INSTDIR -1
  ${EndIf}
  ${GetFileName} "$INSTDIR" $R8
  ${If} $R8 != "${APP_FILENAME}"
    StrCpy $INSTDIR "$INSTDIR\${APP_FILENAME}"
  ${EndIf}
FunctionEnd

Function terminalWorkbenchBackupOldData
  StrCpy $wbBackupDir ""
  ReadRegStr $wbOldDir SHELL_CONTEXT "Software\${APP_GUID}" InstallLocation
  ${If} $wbOldDir == ""
    Return
  ${EndIf}
  IfFileExists "$wbOldDir\config\*.*" wbNeedBackup 0
  IfFileExists "$wbOldDir\log\*.*" wbNeedBackup wbBackupDone
  wbNeedBackup:
    CreateDirectory "$wbOldDir-backups"
    ClearErrors
    GetTempFileName $wbBackupDir "$wbOldDir-backups"
    IfErrors wbBackupFailed
    Delete "$wbBackupDir"
    CreateDirectory "$wbBackupDir"
    IfErrors wbBackupFailed
    IfFileExists "$wbOldDir\config\*.*" 0 wbCopyLogs
      ClearErrors
      CopyFiles /SILENT "$wbOldDir\config" "$wbBackupDir"
      IfErrors wbBackupFailed
    wbCopyLogs:
    IfFileExists "$wbOldDir\log\*.*" 0 wbBackupDone
      ClearErrors
      CopyFiles /SILENT "$wbOldDir\log" "$wbBackupDir"
      IfErrors wbBackupFailed
    Goto wbBackupDone
  wbBackupFailed:
    MessageBox MB_ICONSTOP "无法备份旧版本的配置或日志，安装已停止，原数据未删除。"
    Abort
  wbBackupDone:
FunctionEnd

!endif

!macro customInstall
  ${If} $wbBackupDir != ""
    IfFileExists "$wbBackupDir\config\*.*" 0 wbRestoreLogs
    IfFileExists "$INSTDIR\config\*.*" wbRestoreMissingConfig 0
      ClearErrors
      CopyFiles /SILENT "$wbBackupDir\config" "$INSTDIR"
      IfErrors wbRestoreFailed
      Goto wbRestoreLogs
    wbRestoreMissingConfig:
      ClearErrors
      IfFileExists "$INSTDIR\config\service-state.json" +3 0
      IfFileExists "$wbBackupDir\config\service-state.json" 0 +2
      CopyFiles /SILENT "$wbBackupDir\config\service-state.json" "$INSTDIR\config"
      IfFileExists "$INSTDIR\config\tftp-server.json" +3 0
      IfFileExists "$wbBackupDir\config\tftp-server.json" 0 +2
      CopyFiles /SILENT "$wbBackupDir\config\tftp-server.json" "$INSTDIR\config"
      IfFileExists "$INSTDIR\config\reverse-tunnel.json" +3 0
      IfFileExists "$wbBackupDir\config\reverse-tunnel.json" 0 +2
      CopyFiles /SILENT "$wbBackupDir\config\reverse-tunnel.json" "$INSTDIR\config"
      IfFileExists "$INSTDIR\config\tftp-transfer-config.json" +3 0
      IfFileExists "$wbBackupDir\config\tftp-transfer-config.json" 0 +2
      CopyFiles /SILENT "$wbBackupDir\config\tftp-transfer-config.json" "$INSTDIR\config"
      IfErrors wbRestoreFailed
    wbRestoreLogs:
    IfFileExists "$wbBackupDir\log\*.*" 0 wbRestoreDone
    IfFileExists "$INSTDIR\log\*.*" wbRestoreDone 0
      ClearErrors
      CopyFiles /SILENT "$wbBackupDir\log" "$INSTDIR"
      IfErrors wbRestoreFailed
    Goto wbRestoreDone
    wbRestoreFailed:
      MessageBox MB_ICONEXCLAMATION "旧配置或日志未能自动恢复。备份位于：$wbBackupDir"
    wbRestoreDone:
  ${EndIf}
!macroend

!macro customRemoveFiles
  SetOutPath $TEMP
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  RMDir /r "$INSTDIR\swiftshader"
  Delete "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  Delete "$INSTDIR\${UNINSTALL_FILENAME}"
  Delete "$INSTDIR\uninstallerIcon.ico"
  Delete "$INSTDIR\chrome_100_percent.pak"
  Delete "$INSTDIR\chrome_200_percent.pak"
  Delete "$INSTDIR\d3dcompiler_47.dll"
  Delete "$INSTDIR\ffmpeg.dll"
  Delete "$INSTDIR\icudtl.dat"
  Delete "$INSTDIR\libEGL.dll"
  Delete "$INSTDIR\libGLESv2.dll"
  Delete "$INSTDIR\LICENSE.electron.txt"
  Delete "$INSTDIR\LICENSES.chromium.html"
  Delete "$INSTDIR\resources.pak"
  Delete "$INSTDIR\snapshot_blob.bin"
  Delete "$INSTDIR\v8_context_snapshot.bin"
  Delete "$INSTDIR\version"
  Delete "$INSTDIR\vk_swiftshader.dll"
  Delete "$INSTDIR\vk_swiftshader_icd.json"
  Delete "$INSTDIR\vulkan-1.dll"
  RMDir "$INSTDIR"
!macroend
