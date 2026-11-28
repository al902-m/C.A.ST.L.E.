; C.A.S.T.L.E. NSIS include — existing-install choices.
; Wired via electron-builder nsis.include (buildResources = assets/).
;
; When Setup detects a prior install (and is not silent / --updated):
;   Yes    = Update            → continue; userData kept
;   No     = Remove            → uninstall + delete AppData; quit
;   Cancel = Remove+Reinstall  → continue; userData kept (program files replaced)
;
; Standalone uninstall (Add/Remove Programs): offer to delete AppData (default No).
; Auto-updater / silent installs never show these prompts; userData stays.

; LogicLib / FileFunc already pulled in by electron-builder NSIS templates.

Var castleHadExisting
Var castleUninstExe
Var castleUninstDir
Var castleUninstScope
Var castleDeleteAppData

!macro castleWipeUserData
  ; Electron userData is always per-user under %APPDATA%
  SetShellVarContext current
  RMDir /r "$APPDATA\${PRODUCT_NAME}"
  RMDir /r "$APPDATA\${APP_FILENAME}"
  !ifdef APP_PRODUCT_FILENAME
    RMDir /r "$APPDATA\${APP_PRODUCT_FILENAME}"
  !endif
!macroend

!macro castleDetectExisting
  StrCpy $castleHadExisting "0"
  StrCpy $castleUninstExe ""
  StrCpy $castleUninstDir ""
  StrCpy $castleUninstScope "/currentuser"

  ReadRegStr $R0 HKCU "${UNINSTALL_REGISTRY_KEY}" UninstallString
  ReadRegStr $R1 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${If} $R0 != ""
    StrCpy $castleHadExisting "1"
    StrCpy $castleUninstExe "$R0"
    StrCpy $castleUninstDir "$R1"
    StrCpy $castleUninstScope "/currentuser"
  ${Else}
    ReadRegStr $R0 HKLM "${UNINSTALL_REGISTRY_KEY}" UninstallString
    ReadRegStr $R1 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${If} $R0 != ""
      StrCpy $castleHadExisting "1"
      StrCpy $castleUninstExe "$R0"
      StrCpy $castleUninstDir "$R1"
      StrCpy $castleUninstScope "/allusers"
    ${EndIf}
  ${EndIf}

  ; UninstallString is typically: "C:\...\Uninstall C.A.S.T.L.E..exe" /currentuser
  ; Extract the quoted executable path when present (no LogicLib loops — safer in macros).
  ${If} $castleUninstExe != ""
    StrCpy $R2 $castleUninstExe 1
    ${If} $R2 == '"'
      StrCpy $R3 $castleUninstExe "" 1
      ; Truncate at first closing quote by scanning with StrCpy length
      StrCpy $R4 0
      castle_quote_scan:
        StrCpy $R5 $R3 1 $R4
        StrCmp $R5 "" castle_quote_done
        StrCmp $R5 '"' castle_quote_done
        IntOp $R4 $R4 + 1
        Goto castle_quote_scan
      castle_quote_done:
      StrCpy $castleUninstExe $R3 $R4
    ${EndIf}
  ${EndIf}

  ; Drop stray quotes from InstallLocation
  ${If} $castleUninstDir != ""
    StrCpy $R2 $castleUninstDir 1
    ${If} $R2 == '"'
      StrCpy $castleUninstDir $castleUninstDir "" 1
    ${EndIf}
    StrCpy $R2 $castleUninstDir "" -1
    ${If} $R2 == '"'
      StrCpy $castleUninstDir $castleUninstDir -1
    ${EndIf}
  ${EndIf}

  ; InstallLocation empty is OK — ExecWait still runs Uninstall.exe; _?= omitted.
!macroend

!macro castleRunExistingUninstaller DELETE_FLAG
  ${If} $castleUninstExe != ""
  ${AndIf} ${FileExists} "$castleUninstExe"
    ${If} "${DELETE_FLAG}" == "1"
      StrCpy $R9 "$castleUninstScope --delete-app-data"
    ${Else}
      StrCpy $R9 "$castleUninstScope --updated"
    ${EndIf}
    ${If} $castleUninstDir != ""
      ExecWait '"$castleUninstExe" /S /KEEP_APP_DATA $R9 _?=$castleUninstDir' $R8
    ${Else}
      ExecWait '"$castleUninstExe" /S /KEEP_APP_DATA $R9' $R8
    ${EndIf}
  ${EndIf}
!macroend

!macro customInit
  StrCpy $castleHadExisting "0"
  StrCpy $castleDeleteAppData "0"

  ; Silent / electron-updater: never prompt — preserve userData
  ${If} ${Silent}
    Goto castle_custom_init_done
  ${EndIf}
  ${If} ${isUpdated}
    Goto castle_custom_init_done
  ${EndIf}

  !insertmacro castleDetectExisting
  ${If} $castleHadExisting != "1"
    Goto castle_custom_init_done
  ${EndIf}

  ; NSIS MessageBox allows at most two return/label pairs — Cancel falls through.
  MessageBox MB_YESNOCANCEL|MB_ICONQUESTION "C.A.S.T.L.E. is already installed.$\r$\n$\r$\nYes = Update (keep API keys and prefs in AppData)$\r$\nNo = Remove / uninstall (delete AppData)$\r$\nCancel = Remove + Reinstall (replace files; keep AppData)" /SD IDYES IDYES castle_choice_update IDNO castle_choice_remove
  ; Cancel = Remove + Reinstall (keep userData; program files replaced below)
  Goto castle_custom_init_done

  castle_choice_update:
    ; Default upgrade path — uninstallOldVersion later passes --updated (keeps userData)
    Goto castle_custom_init_done

  castle_choice_remove:
    !insertmacro castleRunExistingUninstaller "1"
    !insertmacro castleWipeUserData
    !insertmacro quitSuccess

  castle_custom_init_done:
!macroend

!macro customUnInit
  StrCpy $castleDeleteAppData "0"
  ${If} ${Silent}
  ${OrIf} ${isUpdated}
    Goto castle_un_init_done
  ${EndIf}

  MessageBox MB_YESNO|MB_ICONQUESTION "Also delete C.A.S.T.L.E. AppData (API keys, disclaimer, prefs)?$\r$\n$\r$\nYes = delete %APPDATA%\\C.A.S.T.L.E.$\r$\nNo = keep AppData for a later reinstall." /SD IDNO IDYES castle_un_wipe IDNO castle_un_keep

  castle_un_wipe:
    StrCpy $castleDeleteAppData "1"
    Goto castle_un_init_done
  castle_un_keep:
    StrCpy $castleDeleteAppData "0"
  castle_un_init_done:
!macroend

!macro customUnInstall
  ; Never wipe on update / reinstall-over-existing (--updated)
  ${If} ${isUpdated}
    Goto castle_un_install_done
  ${EndIf}

  ${If} $castleDeleteAppData == "1"
    !insertmacro castleWipeUserData
  ${Else}
    ; Honor --delete-app-data from a newer Setup "Remove" path
    ClearErrors
    ${GetParameters} $R0
    ${GetOptions} $R0 "--delete-app-data" $R1
    ${IfNot} ${Errors}
      !insertmacro castleWipeUserData
    ${EndIf}
  ${EndIf}
  castle_un_install_done:
!macroend
