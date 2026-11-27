#!/usr/bin/env bash
set -euo pipefail

# Resolve project root cleanly even when invoked via symlink or GUI launcher
SOURCE_PATH="$(readlink -f "${BASH_SOURCE[0]}")"
DESKTOP_DIR="$(cd "$(dirname "$SOURCE_PATH")" && pwd)"
PROJECT_ROOT="$(cd "$DESKTOP_DIR/.." && pwd)"
SERVER_DIR="$PROJECT_ROOT/server"
CLIENT_DIR="$PROJECT_ROOT/client"

STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/dsa-craft-engine"
mkdir -p "$STATE_DIR"
LOG_FILE="$STATE_DIR/server.log"
PID_FILE="$STATE_DIR/server.pid"

notify_error() {
  local msg="$1"
  if command -v zenity >/dev/null 2>&1 && [[ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]]; then
    zenity --error --title="DSA Craft Engine" --text="$msg" --width=420 >/dev/null 2>&1 || true
  elif command -v notify-send >/dev/null 2>&1 && [[ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]]; then
    notify-send -u critical "DSA Craft Engine" "$msg" || true
  fi
  echo "ERROR: $msg" >&2
}

resolve_node() {
  local candidates=()
  local nvm_bin
  while IFS= read -r nvm_bin; do
    [[ -x "$nvm_bin" ]] && candidates+=("$nvm_bin")
  done < <(ls -1d "$HOME"/.nvm/versions/node/*/bin/node 2>/dev/null | sort -Vr || true)

  if command -v node >/dev/null 2>&1; then
    candidates+=("$(command -v node)")
  fi
  candidates+=(/usr/local/bin/node /usr/bin/node)

  local bin major
  for bin in "${candidates[@]}"; do
    if [[ -x "$bin" ]]; then
      major="$("$bin" -p 'parseInt(process.versions.node, 10)' 2>/dev/null || echo 0)"
      if [[ "$major" =~ ^[0-9]+$ ]] && [[ "$major" -ge 18 ]]; then
        echo "$bin"
        return 0
      fi
    fi
  done

  return 1
}

NODE_BIN="$(resolve_node || true)"
if [[ -z "$NODE_BIN" ]]; then
  notify_error "Node.js v18+ could not be found in ~/.nvm or PATH. Install Node.js 18+ and try again."
  exit 1
fi
export PATH="$(dirname "$NODE_BIN"):$PATH"

# Read configured PORT from server/.env cleanly (default 5000)
PORT="5000"
if [[ -f "$SERVER_DIR/.env" ]]; then
  ENV_PORT="$(grep -E '^PORT=' "$SERVER_DIR/.env" | tail -n 1 | cut -d '=' -f 2- | tr -d '[:space:]"' || true)"
  if [[ "$ENV_PORT" =~ ^[0-9]+$ ]]; then
    PORT="$ENV_PORT"
  fi
fi

APP_URL="http://127.0.0.1:${PORT}"
HEALTH_URL="${APP_URL}/api/health"

# 1. Ensure MongoDB is running cleanly on 127.0.0.1:27017
mongo_ready() {
  nc -z 127.0.0.1 27017 >/dev/null 2>&1
}

if ! mongo_ready; then
  systemctl start mongod >/dev/null 2>&1 || pkexec systemctl start mongod >/dev/null 2>&1 || true
  for _ in $(seq 1 25); do
    if mongo_ready; then
      break
    fi
    sleep 0.2
  done
fi

if ! mongo_ready; then
  notify_error "MongoDB is not reachable on 127.0.0.1:27017. Run: systemctl start mongod"
  exit 1
fi

# 2. Ensure production frontend bundle exists
if [[ ! -f "$CLIENT_DIR/dist/index.html" ]]; then
  if ! npm --prefix "$CLIENT_DIR" run build >>"$LOG_FILE" 2>&1; then
    notify_error "Failed to build frontend bundle. See $LOG_FILE"
    exit 1
  fi
fi

# 3. Start Express server cleanly if not already healthy
server_healthy() {
  curl -sf --max-time 2 "$HEALTH_URL" >/dev/null 2>&1
}

if ! server_healthy; then
  (
    cd "$SERVER_DIR"
    nohup "$NODE_BIN" "$SERVER_DIR/index.js" >>"$LOG_FILE" 2>&1 </dev/null &
    echo $! >"$PID_FILE"
  )

  for _ in $(seq 1 50); do
    if server_healthy; then
      break
    fi
    sleep 0.2
  done
fi

if ! server_healthy; then
  LAST_LOG="$(tail -n 10 "$LOG_FILE" 2>/dev/null || true)"
  notify_error "DSA Craft Engine server failed to start on ${APP_URL}.\n\n${LAST_LOG}"
  exit 1
fi

# 4. Launch zero-terminal standalone Chromium-family --app window (or xdg-open fallback)
launch_app_window() {
  if [[ "${1:-}" == "--no-browser" ]]; then
    return 0
  fi

  for browser in google-chrome-stable google-chrome chromium chromium-browser brave-browser microsoft-edge; do
    if command -v "$browser" >/dev/null 2>&1; then
      nohup "$browser" --app="$APP_URL" >/dev/null 2>&1 </dev/null &
      return 0
    fi
  done

  nohup xdg-open "$APP_URL" >/dev/null 2>&1 </dev/null &
}

launch_app_window "${1:-}"
