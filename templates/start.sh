#!/bin/bash
# Telegram Bot Startup Script
export HOME="${HOME:-/home/$(whoami)}"
export PATH="$HOME/.local/bin:$HOME/.bun/bin:/usr/local/bin:/usr/bin:/bin"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR/bot"
exec node index.js
