!macro customInstall
  CreateShortCut "$SMSTARTUP\FiscalBridge.lnk" "$INSTDIR\FiscalBridge.exe"
!macroend

!macro customUnInstall
  Delete "$SMSTARTUP\FiscalBridge.lnk"
!macroend
