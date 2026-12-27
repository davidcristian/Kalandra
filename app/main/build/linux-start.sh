#!/bin/sh
# Starts Kalandra as an X11 program: under Wayland, Electron can neither register hotkeys nor cover the game window.
# Chromium uses the last --ozone-platform, so one that the user adds replaces this one.
here="$(dirname "$(readlink -f "$0")")"
if [ -n "$DISPLAY" ]; then
  set -- --ozone-platform=x11 "$@"
fi
exec "$here/kalandra-bin" "$@"
