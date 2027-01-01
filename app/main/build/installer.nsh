; Other programs can leave app package entries on a folder. Electron's sandboxed processes then cannot read the install
; folder, and the app exits at the start without a message: https://github.com/electron/electron/issues/51761
; A failure must not stop the install. Remove this file once electron-builder gives this permission itself.
!macro customInstall
  nsExec::Exec '"$SYSDIR\icacls.exe" "$INSTDIR" /grant *S-1-15-2-1:(OI)(CI)(RX)'
  Pop $0
!macroend
