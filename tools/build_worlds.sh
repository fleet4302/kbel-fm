#!/usr/bin/env bash
# Bundle worlds_src/ (ES modules, Three.js r182) into one classic script the WebView can load from
# file:// without module access: app/src/main/assets/worlds.bundle.js (IIFE, minified).
# Usage: bash tools/build_worlds.sh [--dev]     (--dev: unminified with an inline source map)
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="$ROOT/worlds_src"
OUT="$ROOT/app/src/main/assets/worlds.bundle.js"
[ -x "$SRC/node_modules/.bin/esbuild" ] || (cd "$SRC" && npm install --no-audit --no-fund)
ARGS=(--bundle --format=iife --target=es2020,chrome90 --legal-comments=eof --log-level=warning)
if [ "${1:-}" = "--dev" ]; then ARGS+=(--sourcemap=inline); else ARGS+=(--minify); fi
(cd "$SRC" && ./node_modules/.bin/esbuild main.js "${ARGS[@]}" --outfile="$OUT")
BYTES=$(wc -c < "$OUT")
echo "worlds.bundle.js: $BYTES bytes ($(gzip -9 -c "$OUT" | wc -c) gzipped)"
