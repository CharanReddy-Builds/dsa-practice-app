#!/usr/bin/env bash
set -euo pipefail

SOURCE_PATH="$(readlink -f "${BASH_SOURCE[0]}")"
DESKTOP_DIR="$(cd "$(dirname "$SOURCE_PATH")" && pwd)"
LAUNCHER="$DESKTOP_DIR/launch-dsa-craft.sh"
STOPPER="$DESKTOP_DIR/stop-dsa-craft.sh"
ICON_SRC="$DESKTOP_DIR/dsa-craft-engine.svg"

chmod +x "$LAUNCHER" "$STOPPER" "$SOURCE_PATH"

DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
APPS_DIR="$DATA_HOME/applications"
ICON_DIR="$DATA_HOME/icons/hicolor/scalable/apps"
DESKTOP_FILE="$APPS_DIR/dsa-craft-engine.desktop"

mkdir -p "$APPS_DIR" "$ICON_DIR"
cp "$ICON_SRC" "$ICON_DIR/dsa-craft-engine.svg"

cat >"$DESKTOP_FILE" <<EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=DSA Craft Engine
GenericName=Java DSA Spaced Repetition Workspace
Comment=Launch DSA Craft Engine standalone workspace (no terminal required)
Exec=$LAUNCHER
Icon=dsa-craft-engine
Terminal=false
StartupNotify=false
Categories=Development;
Keywords=DSA;Algorithms;Java;FSRS;Practice;
Actions=StopServer;

[Desktop Action StopServer]
Name=Stop Background Server
Exec=$STOPPER
EOF

chmod 644 "$DESKTOP_FILE"

if command -v desktop-file-validate >/dev/null 2>&1; then
  desktop-file-validate "$DESKTOP_FILE"
fi

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APPS_DIR" >/dev/null 2>&1 || true
fi

if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t "$DATA_HOME/icons/hicolor" >/dev/null 2>&1 || true
fi

if [[ "${1:-}" == "--desktop-shortcut" ]] && [[ -d "$HOME/Desktop" ]]; then
  cp "$DESKTOP_FILE" "$HOME/Desktop/dsa-craft-engine.desktop"
  chmod +x "$HOME/Desktop/dsa-craft-engine.desktop"
  if command -v gio >/dev/null 2>&1; then
    gio set "$HOME/Desktop/dsa-craft-engine.desktop" metadata::trusted true >/dev/null 2>&1 || true
  fi
fi

echo "✅ Installed desktop entry: $DESKTOP_FILE"
echo "✅ Installed icon:          $ICON_DIR/dsa-craft-engine.svg"
