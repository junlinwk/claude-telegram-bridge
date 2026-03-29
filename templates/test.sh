#!/bin/bash
# === Telegram Bot Health Check ===
# Usage: bash test.sh

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'
PASS=0; FAIL=0; WARN=0
pass() { echo -e "  ${GREEN}✓${NC} $1"; ((PASS++)); }
fail() { echo -e "  ${RED}✗${NC} $1"; ((FAIL++)); }
warn() { echo -e "  ${YELLOW}!${NC} $1"; ((WARN++)); }

# Auto-detect helper directory
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
if [ -f "$SCRIPT_DIR/bot/index.js" ]; then HELPER_DIR="$SCRIPT_DIR"
elif [ -f "$SCRIPT_DIR/.dev-helper/bot/index.js" ]; then HELPER_DIR="$SCRIPT_DIR/.dev-helper"
else HELPER_DIR="${HELPER_DIR:-.dev-helper}"; fi
BOT_DIR="$HELPER_DIR/bot"
SERVICE_NAME="dev-helper.service"

echo ""
echo "========================================="
echo "  Telegram Bot Health Check"
echo "  $(date '+%Y-%m-%d %H:%M:%S')"
echo "========================================="

# [1/8] Environment
echo ""; echo "[1/8] Environment"
if command -v node &>/dev/null; then
  VER=$(node --version); MAJOR=$(echo "$VER" | sed 's/v//' | cut -d. -f1)
  [ "$MAJOR" -ge 18 ] && pass "Node.js $VER" || fail "Node.js $VER (v18+ required)"
else fail "Node.js not installed"; fi
command -v claude &>/dev/null && pass "Claude CLI $(claude --version 2>/dev/null)" || fail "Claude CLI not installed"
if command -v bun &>/dev/null || [ -x "$HOME/.bun/bin/bun" ]; then
  pass "Bun $(bun --version 2>/dev/null || $HOME/.bun/bin/bun --version 2>/dev/null)"
else warn "Bun not installed (optional)"; fi

# [2/8] Auth
echo ""; echo "[2/8] Claude Authentication"
AUTH=$(claude auth status 2>&1)
echo "$AUTH" | grep -q '"loggedIn": true' && pass "Logged in" || fail "Not logged in — run: claude auth login"

# [3/8] Config
echo ""; echo "[3/8] Configuration"
if [ -f "$HELPER_DIR/.env" ]; then
  TOKEN=$(grep 'TELEGRAM_BOT_TOKEN=' "$HELPER_DIR/.env" | cut -d= -f2)
  [ -n "$TOKEN" ] && ! echo "$TOKEN" | grep -q "your\|YOUR" && pass ".env (token set)" || fail ".env (token missing)"
else fail ".env not found"; fi

if [ -f "$HELPER_DIR/access.json" ]; then
  COUNT=$(python3 -c "import json; print(len(json.load(open('$HELPER_DIR/access.json')).get('allowFrom',[])))" 2>/dev/null)
  [ "$COUNT" -gt 0 ] && pass "access.json ($COUNT user(s))" || fail "access.json (no users)"
else fail "access.json not found"; fi

[ -f "$HELPER_DIR/system-prompt.txt" ] && pass "system-prompt.txt" || warn "system-prompt.txt missing"
[ -x "$HELPER_DIR/start.sh" ] && pass "start.sh (executable)" || fail "start.sh missing or not executable"
[ -f "$HELPER_DIR/.shell-auth" ] && pass ".shell-auth (password set)" || warn ".shell-auth missing (no delete protection)"

# [4/8] Bot Code
echo ""; echo "[4/8] Bot Code"
[ -f "$BOT_DIR/index.js" ] && pass "index.js" || fail "index.js not found"
[ -f "$BOT_DIR/package.json" ] && pass "package.json" || fail "package.json not found"
[ -d "$BOT_DIR/node_modules/grammy" ] && pass "grammy installed" || fail "grammy not installed"

# [5/8] systemd
echo ""; echo "[5/8] systemd Service"
[ -f "$HOME/.config/systemd/user/$SERVICE_NAME" ] && pass "Service file" || fail "Service file missing"
systemctl --user is-enabled "$SERVICE_NAME" &>/dev/null && pass "Enabled (auto-start)" || warn "Not enabled"
systemctl --user is-active "$SERVICE_NAME" &>/dev/null && pass "Running" || fail "Not running"
LINGER=$(loginctl show-user "$(whoami)" 2>/dev/null | grep Linger | cut -d= -f2)
[ "$LINGER" = "yes" ] && pass "Linger enabled" || warn "Linger not enabled"

# [6/8] Processes
echo ""; echo "[6/8] Processes"
BOT_COUNT=$(pgrep -cf "node index.js" 2>/dev/null || echo 0)
[ "$BOT_COUNT" -eq 1 ] && pass "Bot process OK" || [ "$BOT_COUNT" -gt 1 ] && fail "$BOT_COUNT bot processes" || fail "No bot process"
TG=$(pgrep -cf "bun server.ts" 2>/dev/null || echo 0)
[ "$TG" -gt 0 ] && fail "$TG telegram plugin process(es) (409 risk)" || pass "No plugin conflicts"

# [7/8] Telegram API
echo ""; echo "[7/8] Telegram API"
if [ -n "$TOKEN" ] && ! echo "$TOKEN" | grep -q "your\|YOUR"; then
  RESP=$(curl -s --max-time 10 "https://api.telegram.org/bot${TOKEN}/getMe" 2>/dev/null)
  echo "$RESP" | grep -q '"ok":true' && pass "API OK" || fail "API error"
else warn "Skipped (no token)"; fi

# [8/8] Logs
echo ""; echo "[8/8] Recent Logs"
journalctl --user -u "$SERVICE_NAME" --no-pager -n 5 2>/dev/null | while IFS= read -r l; do
  echo "$l" | grep -qi "error\|fail" && echo -e "  ${RED}|${NC} $l" || echo "  | $l"
done

echo ""
echo "========================================="
echo -e "  ${GREEN}$PASS passed${NC}  ${RED}$FAIL failed${NC}  ${YELLOW}$WARN warnings${NC}"
[ "$FAIL" -eq 0 ] && echo -e "  ${GREEN}All checks passed!${NC}" || echo -e "  ${RED}$FAIL issue(s) need fixing${NC}"
echo "========================================="
