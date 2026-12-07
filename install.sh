#!/usr/bin/env bash

set -u

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
SRC_BINARY="$SCRIPT_DIR/dist/sonic.js"
TARGET_DIR="${HOME:?HOME must be set}/.local/bin"
TARGET_BINARY="$TARGET_DIR/sonic"

if ! command -v node >/dev/null 2>&1 || ! command -v pnpm >/dev/null 2>&1; then
  printf "Error: Node.js 24+ and pnpm are required to build SONIC.\n" >&2
  exit 1
fi
NODE_MAJOR="$(node -p 'Number(process.versions.node.split(".")[0])')"
if ((NODE_MAJOR < 24)); then
  printf "Error: Node.js 24 or newer is required; found %s.\n" "$(node --version)" >&2
  exit 1
fi

printf "Installing build dependencies...\n"
if ! (cd "$SCRIPT_DIR" && pnpm install --frozen-lockfile); then
  printf "Error: could not install build dependencies.\n" >&2
  exit 1
fi

printf "Building SONIC...\n"
if ! (cd "$SCRIPT_DIR" && pnpm build); then
  printf "Error: SONIC build failed.\n" >&2
  exit 1
fi
if [[ ! -f "$SRC_BINARY" || ! -x "$SRC_BINARY" ]]; then
  printf "Error: build completed without producing executable '%s'.\n" "$SRC_BINARY" >&2
  exit 1
fi

printf "Checking for FFmpeg tools...\n"
missing_deps=()
for dependency in ffplay ffprobe; do
  if ! command -v "$dependency" >/dev/null 2>&1; then
    missing_deps+=("$dependency")
  fi
done

if ((${#missing_deps[@]})); then
  for dependency in "${missing_deps[@]}"; do
    printf "Warning: dependency '%s' was not found in PATH.\n" "$dependency" >&2
  done
  printf "Install FFmpeg (which provides ffplay and ffprobe) before playing music.\n" >&2
fi

printf "Installing freshly built SONIC to '%s'...\n" "$TARGET_BINARY"
if ! mkdir -p "$TARGET_DIR"; then
  printf "Error: could not create install directory '%s'.\n" "$TARGET_DIR" >&2
  exit 1
fi

if ! cp -- "$SRC_BINARY" "$TARGET_BINARY" || ! chmod 755 "$TARGET_BINARY"; then
  printf "Error: could not install SONIC to '%s'.\n" "$TARGET_BINARY" >&2
  exit 1
fi

printf "Installed SONIC to '%s'.\n" "$TARGET_BINARY"

case ":${PATH:-}:" in
  *":$TARGET_DIR:"*) ;;
  *)
    printf "Add this directory to your PATH to run 'sonic' from anywhere:\n"
    printf '  export PATH="$HOME/.local/bin:$PATH"\n'
    ;;
esac
