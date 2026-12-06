#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORTABLE_NODE="$SCRIPT_DIR/../.tools/node-v22.14.0-darwin-arm64/bin"

if ! command -v npm >/dev/null 2>&1 && [ -d "$PORTABLE_NODE" ]; then
  export PATH="$PORTABLE_NODE:$PATH"
fi

cd "$SCRIPT_DIR"
if [ ! -d "node_modules" ]; then
  echo ">>> Đang cài đặt thư viện (npm install)..."
  npm install
fi

echo ">>> Khởi chạy Minh Quang DA Agent tại http://localhost:3000 ..."
npm run dev
