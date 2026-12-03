#!/bin/sh
set -eu
cd -- "$(dirname -- "$0")"
if ! command -v node >/dev/null 2>&1; then
  printf '%s\n' 'Install Node.js 22.13 or newer, then run this file again.'
  exit 1
fi
if [ ! -f dist/server/index.js ]; then
  npm ci
  npm run build
fi
exec node --env-file-if-exists=.env scripts/start.mjs
