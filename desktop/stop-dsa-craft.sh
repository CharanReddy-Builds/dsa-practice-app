#!/usr/bin/env bash
set -euo pipefail

STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/dsa-craft-engine"
PID_FILE="$STATE_DIR/server.pid"

stopped=0
if [[ -f "$PID_FILE" ]]; then
  PID="$(tr -d '[:space:]' <"$PID_FILE" || true)"
  if [[ "$PID" =~ ^[0-9]+$ ]] && kill -0 "$PID" 2>/dev/null; then
    CMDLINE="$(ps -p "$PID" -o args= 2>/dev/null || true)"
    if [[ "$CMDLINE" == *"server/index.js"* ]]; then
      kill "$PID" 2>/dev/null || true
      for _ in $(seq 1 15); do
        if ! kill -0 "$PID" 2>/dev/null; then
          break
        fi
        sleep 0.2
      done
      stopped=1
    fi
  fi
  rm -f "$PID_FILE"
fi

if command -v notify-send >/dev/null 2>&1 && [[ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]]; then
  if [[ "$stopped" -eq 1 ]]; then
    notify-send "DSA Craft Engine" "Background server stopped cleanly." || true
  else
    notify-send "DSA Craft Engine" "No managed background server was running." || true
  fi
fi

echo "Stopped=$stopped"
