#!/usr/bin/env bash
set -euo pipefail

SOURCE_PATH="$(readlink -f "${BASH_SOURCE[0]}")"
DESKTOP_DIR="$(cd "$(dirname "$SOURCE_PATH")" && pwd)"
PROJECT_ROOT="$(cd "$DESKTOP_DIR/.." && pwd)"
SERVER_ENTRY="$PROJECT_ROOT/server/index.js"

STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/dsa-craft-engine"
PID_FILE="$STATE_DIR/server.pid"

stop_pid() {
  local target_pid="$1"
  if [[ "$target_pid" =~ ^[0-9]+$ ]] && kill -0 "$target_pid" 2>/dev/null; then
    local cmdline
    cmdline="$(ps -p "$target_pid" -o args= 2>/dev/null || true)"
    if [[ "$cmdline" == *"server/index.js"* ]]; then
      kill "$target_pid" 2>/dev/null || true
      for _ in $(seq 1 15); do
        if ! kill -0 "$target_pid" 2>/dev/null; then
          return 0
        fi
        sleep 0.2
      done
    fi
  fi
  return 1
}

stopped=0
if [[ -f "$PID_FILE" ]]; then
  PID="$(tr -d '[:space:]' <"$PID_FILE" || true)"
  if stop_pid "$PID"; then
    stopped=1
  fi
  rm -f "$PID_FILE"
fi

# Fallback: stop any matching project server process started directly
if [[ "$stopped" -eq 0 ]] && command -v pgrep >/dev/null 2>&1; then
  while IFS= read -r orphan_pid; do
    if stop_pid "$orphan_pid"; then
      stopped=1
    fi
  done < <(pgrep -f "$SERVER_ENTRY" || true)
fi

if command -v notify-send >/dev/null 2>&1 && [[ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]]; then
  if [[ "$stopped" -eq 1 ]]; then
    notify-send "DSA Craft Engine" "Background server stopped cleanly." || true
  else
    notify-send "DSA Craft Engine" "No managed background server was running." || true
  fi
fi

echo "Stopped=$stopped"
