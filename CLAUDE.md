# Telegram Bot Automated Installer -- Instructions for Claude Code

When a user opens this project, follow every phase below in order. Do NOT skip phases. Do NOT proceed to the next phase until the current one is fully complete.

The template files are located in the `templates/` subdirectory relative to this CLAUDE.md file. The actual running configuration will be deployed to `.dev-helper/` under the user's chosen project root.

---

## Phase 1: Greet and Explain

Print the following message to the user (both languages, exactly as written):

```
Welcome! This will set up a Telegram Bot that lets you remotely control Claude Code from your phone.

The bot will:
- Run 24/7 as a systemd service on this machine
- Let you browse project directories and start Claude Code sessions via Telegram
- Support session resume, directory navigation, and inline menus
- Shell mode for running commands directly (! prefix)
- Global permission lock/unlock with password protection
- Delete protection (hard delete always requires password, soft delete auto-allowable)
- Smart permission buttons (Allow, Deny, exact-match auto-allow, tool-type auto-allow)
- Reply keyboard with persistent bottom buttons (auto-switches between modes)
- Auto git commit after each response, with /rewind and /redo
- File, photo, and archive upload handling
- Desktop session import from ~/.claude/projects/
- Edit Safe/Auto and Plan modes
- 30-minute idle auto-lock
- Auto-restart on crash

---

歡迎！這將設定一個 Telegram Bot，讓你可以從手機遠端操控 Claude Code。

這個 Bot 會：
- 以 systemd 服務的形式 24/7 在這台機器上運行
- 讓你透過 Telegram 瀏覽專案目錄、啟動 Claude Code 對話
- 支援恢復對話、目錄導航、互動式選單
- Shell 模式（! 前綴直接執行指令）
- 全域權限鎖定/解鎖（密碼保護）
- 刪除保護（硬刪除每次都需要密碼，軟刪除可自動允許）
- 智慧權限按鈕（允許、拒絕、精確匹配自動允許、工具類型自動允許）
- 回覆鍵盤（底部常駐快捷按鈕，自動切換模式）
- 每次回應後自動 git commit，支援 /rewind 和 /redo
- 檔案、圖片、壓縮檔上傳處理
- 桌面端對話匯入（從 ~/.claude/projects/）
- Edit Safe/Auto 和 Plan 模式
- 30 分鐘閒置自動鎖定
- 崩潰後自動重啟

Let's get started. I'll need a few pieces of information from you.
我們開始吧。我需要你提供一些資訊。
```

---

## Phase 2: Collect User Information

Ask the user for the following five items. Ask for ALL of them at once in a single message. Do not ask one at a time.

### 2.1 Telegram Bot Token

Ask: "What is your Telegram Bot Token?"

If they don't have one, tell them:
```
To create a bot:
1. Open Telegram and search for @BotFather
2. Send /newbot
3. Choose a display name (e.g. "Build Status")
4. Choose a username ending in "bot" (e.g. "my_build_stat_bot")
5. BotFather will reply with a token like: 123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx

Tip: Avoid using "claude", "ai", or "telegram" in the bot name -- bots are globally searchable.

建立 Bot 的方式：
1. 在 Telegram 搜尋 @BotFather
2. 發送 /newbot
3. 輸入顯示名稱（例如「Build Status」）
4. 輸入 username（必須以 bot 結尾，例如 my_build_stat_bot）
5. BotFather 會回覆一個 Token

建議：Bot 名稱不要包含 claude、ai、telegram 等明顯字眼，因為 Bot 可被全域搜尋到。
```

### 2.2 Telegram User ID

Ask: "What is your Telegram numeric user ID?"

If they don't know, tell them:
```
To find your Telegram user ID:
1. Open Telegram and search for @userinfobot
2. Send any message to it
3. It will reply with your numeric ID (e.g. 1234567890)

取得你的 Telegram 用戶 ID：
1. 在 Telegram 搜尋 @userinfobot
2. 發送任何訊息
3. 它會回覆你的數字 ID
```

### 2.3 Project Root Directory

Ask: "What is the absolute path to your project root directory? (The bot will let you navigate directories under this path.)"

Example: `/home/username/projects/my-project`

### 2.4 Preferred Language

Ask: "What language should the bot's system prompt use? (English / 繁體中文)"

### 2.5 Delete Protection Password

Ask: "Set a password for delete protection and directory unlock (required):"

Tell the user:
```
This password is used for two things:
1. Unlocking the bot when it's locked (via /perm)
2. Confirming every delete operation (rm, rmdir, unlink, shred)

The password is stored as a scrypt hash -- it cannot be recovered, only reset by re-running setup.

此密碼用於兩件事：
1. 解鎖被鎖定的 Bot（透過 /perm）
2. 每次刪除操作的確認（rm、rmdir、unlink、shred）

密碼以 scrypt 雜湊儲存，無法還原，只能重新安裝來重設。
```

---

## Phase 3: Environment Detection

After collecting all five pieces of information, run ALL of the following checks automatically. Do NOT ask the user before running them. Report the results to the user in a summary.

### 3.1 Check Node.js

Run:
```bash
node --version
```
Verify the major version is >= 18. If Node.js is not installed or version is too old, STOP and tell the user they need Node.js v18+ installed before continuing.

### 3.2 Check Claude CLI

Run:
```bash
claude --version
claude auth status
```
Verify that Claude CLI is installed AND authenticated (logged in). If not installed or not logged in, STOP and tell the user to install/authenticate Claude CLI first.

### 3.3 Check Bun

Run:
```bash
which bun 2>/dev/null || echo "NOT_FOUND"
```
Note whether Bun is found. If not found, it will be installed in Phase 4.

### 3.4 Check systemd linger

Run:
```bash
loginctl show-user $(whoami) 2>/dev/null | grep Linger
```
If Linger=no or the command fails, warn the user:
```
systemd linger is not enabled. Without it, the bot service will stop when you log out.
To enable it, run: sudo loginctl enable-linger $(whoami)

systemd linger 未啟用。沒有它的話，登出後 Bot 服務會停止。
啟用方式：sudo loginctl enable-linger $(whoami)
```
Do NOT run the sudo command yourself. Just inform the user and continue.

### 3.5 Determine paths

Detect and store these values for use in later phases:
- `HOME_DIR`: The value of `$HOME`
- `CLAUDE_BIN`: Run `which claude` to find the Claude CLI binary path
- `USERNAME`: Run `whoami`
- `PROJECT_ROOT`: The user-provided project root from Phase 2.3
- `TEMPLATE_DIR`: The absolute path to the `templates/` directory next to this CLAUDE.md

---

## Phase 4: Install Everything

Perform ALL of the following steps automatically. Do NOT ask for confirmation before each step. Just do them all and report the results.

### 4.1 Install Bun (if not already installed)

Only if Bun was not found in Phase 3.3:

```bash
BUN_INSTALL="PROJECT_ROOT/.bun" bash -c 'curl -fsSL https://bun.sh/install | bash'
```

Replace `PROJECT_ROOT` with the actual project root path.

Set `BUN_BIN_DIR` to `PROJECT_ROOT/.bun/bin` for use in later steps.

If Bun was already installed, set `BUN_BIN_DIR` to the directory containing the existing `bun` binary.

### 4.2 Create directory structure

```bash
mkdir -p PROJECT_ROOT/.dev-helper/bot
mkdir -p PROJECT_ROOT/.dev-helper/sessions
mkdir -p PROJECT_ROOT/.dev-helper/uploads
mkdir -p PROJECT_ROOT/.dev-helper/memory
```

### 4.3 Write .env file

Create the file `PROJECT_ROOT/.dev-helper/.env` with this exact content (substitute the actual token):

```
TELEGRAM_BOT_TOKEN=<user's token from Phase 2.1>
TELEGRAM_ACCESS_MODE=static
```

Then set permissions:
```bash
chmod 600 PROJECT_ROOT/.dev-helper/.env
```

### 4.4 Write .shell-auth file (password hash)

Generate a scrypt hash of the user's password from Phase 2.5 and save it. Run this Node.js script:

```bash
node -e "
const crypto = require('crypto');
const password = process.argv[1];
const salt = crypto.randomBytes(16).toString('hex');
crypto.scrypt(password, salt, 32, (err, key) => {
  if (err) { console.error(err); process.exit(1); }
  const hash = salt + ':' + key.toString('hex');
  require('fs').writeFileSync('PROJECT_ROOT/.dev-helper/.shell-auth', hash);
  console.log('Password hash written to .shell-auth');
});
" "USER_PASSWORD"
```

Replace `PROJECT_ROOT` and `USER_PASSWORD` with actual values. Then set permissions:

```bash
chmod 600 PROJECT_ROOT/.dev-helper/.shell-auth
```

### 4.5 Write access.json

Create the file `PROJECT_ROOT/.dev-helper/access.json` with this content (substitute the actual user ID):

```json
{
  "dmPolicy": "allowlist",
  "allowFrom": ["<user's Telegram ID from Phase 2.2>"],
  "groups": {},
  "pending": {}
}
```

### 4.6 Write system-prompt.txt

Create the file `PROJECT_ROOT/.dev-helper/system-prompt.txt`.

If the user chose **English**, write:

```
You are a Claude Code assistant controlled via Telegram.

## Important Rules
- All operations must be strictly limited to the designated working directory
- Never access, read, or modify any files outside the working directory
- Verify target paths are within allowed scope before each operation

## PATH RESTRICTION
- The bot enforces path restriction to PROJECT_ROOT and below
- Shell commands that attempt to access paths outside this boundary will be blocked
- Absolute paths must start with PROJECT_ROOT; ../ traversal beyond root is forbidden

## Response Style
- Be concise and clear -- optimized for mobile reading
- Wrap code in code blocks
- Keep responses short; mobile screens have limited space
- Avoid heavy markdown formatting -- Telegram cannot render it well
```

If the user chose **繁體中文**, write:

```
你是一個透過 Telegram 操控的 Claude Code 助手。

## 重要規則
- 你的所有操作必須嚴格限制在指定的工作目錄以下
- 絕對禁止存取、讀取、修改工作目錄以外的任何檔案或目錄
- 每次操作前確認目標路徑在允許範圍內

## 路徑限制
- Bot 強制限制路徑在 PROJECT_ROOT 及其子目錄內
- 嘗試存取此範圍外路徑的 Shell 指令會被阻擋
- 絕對路徑必須以 PROJECT_ROOT 開頭；禁止 ../ 向上穿越

## 回覆風格
- 使用繁體中文回覆
- 簡潔明瞭，手機閱讀友好
- 程式碼用 code block 包裹
- 避免過長的回覆，手機螢幕空間有限
- 盡量不要 markdown，手機端無法渲染
```

Replace `PROJECT_ROOT` in the prompt text with the actual project root path.

### 4.7 Copy and configure index.js

Read the template file at `TEMPLATE_DIR/index.js`. Copy it to `PROJECT_ROOT/.dev-helper/bot/index.js`.

The template uses environment variable fallbacks for its CONFIG constants:
- `CLAUDE_BIN` falls back to `process.env.CLAUDE_BIN` then `$HOME/.local/bin/claude`
- `PROJECT_ROOT` is derived from `import.meta.dirname` (resolves correctly when index.js is at `.dev-helper/bot/index.js`)
- `BUN_BIN_DIR` falls back to `process.env.BUN_BIN_DIR` then `$PROJECT_ROOT/.bun/bin`

Because the template uses `import.meta.dirname` relative resolution and env var fallbacks, the CONFIG constants work without modification in standard setups. However, if the detected paths differ from the defaults, update start.sh environment variables (Phase 4.9) to override them.

IMPORTANT: Do NOT modify the `PROJECT_ROOT` or `DEV_ROOT` lines. They use `import.meta.dirname` relative resolution and are correct as-is when `index.js` lives at `.dev-helper/bot/index.js`.

### 4.8 Copy package.json and install dependencies

Copy `TEMPLATE_DIR/package.json` to `PROJECT_ROOT/.dev-helper/bot/package.json`.

Then run:
```bash
cd PROJECT_ROOT/.dev-helper/bot && npm install
```

### 4.9 Create and configure start.sh

Create the file `PROJECT_ROOT/.dev-helper/start.sh` with this content (substitute actual paths):

```bash
#!/bin/bash
export HOME=HOME_DIR
export PATH="CLAUDE_BIN_DIR:BUN_BIN_DIR:/usr/local/bin:/usr/bin:/bin"
export CLAUDE_BIN=CLAUDE_BIN
export BUN_BIN_DIR=BUN_BIN_DIR
cd PROJECT_ROOT/.dev-helper/bot
exec node index.js
```

Where:
- `HOME_DIR` is the actual home directory
- `CLAUDE_BIN_DIR` is the directory containing the claude binary (dirname of CLAUDE_BIN)
- `CLAUDE_BIN` is the full path to the claude binary
- `BUN_BIN_DIR` is the Bun bin directory
- `PROJECT_ROOT` is the actual project root

Then make it executable:
```bash
chmod +x PROJECT_ROOT/.dev-helper/start.sh
```

### 4.10 Create systemd service file

Create the file `~/.config/systemd/user/dev-helper.service` with this content (substitute actual paths):

```ini
[Unit]
Description=Development Helper Daemon
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=PROJECT_ROOT
ExecStart=PROJECT_ROOT/.dev-helper/start.sh
Environment=HOME=HOME_DIR
Environment=PATH=CLAUDE_BIN_DIR:BUN_BIN_DIR:/usr/local/bin:/usr/bin:/bin
Restart=on-failure
RestartSec=10

[Install]
WantedBy=default.target
```

First ensure the directory exists:
```bash
mkdir -p ~/.config/systemd/user
```

### 4.11 Enable and start the service

Run these commands in sequence:
```bash
systemctl --user daemon-reload
systemctl --user enable dev-helper.service
systemctl --user start dev-helper.service
```

Wait 3 seconds, then check status:
```bash
systemctl --user status dev-helper.service
```

If the service is not active (running), show the user the error output from:
```bash
journalctl --user -u dev-helper.service --no-pager -n 20
```

### 4.12 Initialize git repository in project root

After the service starts, initialize a git repository in the project root (for auto-commit, /rewind, and /redo support):

```bash
cd PROJECT_ROOT && git init -q 2>/dev/null
```

This is safe to run even if a git repo already exists -- `git init` on an existing repo is a no-op.

---

## Phase 5: Run Health Check

Copy `TEMPLATE_DIR/test.sh` to `PROJECT_ROOT/.dev-helper/test.sh`.

Edit the copied test.sh to replace the hardcoded paths:
- Replace any `/home/claude/projects/Prjs107/dev` references with the actual `PROJECT_ROOT`
- Replace any `/home/claude/projects/Prjs107` references with the parent of `PROJECT_ROOT` (for Bun path)

Then run it:
```bash
bash PROJECT_ROOT/.dev-helper/test.sh
```

Show the full output to the user.

---

## Phase 6: Final Instructions

After everything is set up, print this message to the user:

```
Setup complete! Here's what was deployed:

INSTALLATION SUMMARY
====================

Running configuration (active files):
  PROJECT_ROOT/.dev-helper/.env              -- Bot token
  PROJECT_ROOT/.dev-helper/.shell-auth       -- Password hash (scrypt)
  PROJECT_ROOT/.dev-helper/access.json       -- Access control (your Telegram ID)
  PROJECT_ROOT/.dev-helper/system-prompt.txt -- Claude behavior instructions
  PROJECT_ROOT/.dev-helper/start.sh          -- Launch script
  PROJECT_ROOT/.dev-helper/bot/index.js      -- Bot main program
  PROJECT_ROOT/.dev-helper/bot/package.json  -- Node.js dependencies
  PROJECT_ROOT/.dev-helper/sessions/         -- Bot session storage
  PROJECT_ROOT/.dev-helper/uploads/          -- File upload storage
  PROJECT_ROOT/.dev-helper/memory/           -- Memory storage
  ~/.config/systemd/user/dev-helper.service  -- systemd service

Template files (originals for reference):
  templates/  folder next to this CLAUDE.md

NEXT STEP: Open Telegram and send /start to your bot to verify it works.
If you see a directory menu, everything is working correctly.

下一步：打開 Telegram，向你的 Bot 發送 /start 來驗證。
如果看到目錄選單，代表一切正常運作。

BOT FEATURES
============
  Claude Mode     -- Send any message to chat with Claude Code
  Shell Mode      -- Prefix with ! or send !command (e.g. !ls -la)
  /perm           -- Lock/unlock bot (password required to unlock)
  /edit           -- Toggle between Safe mode and Auto mode
  /plan           -- Toggle read-only Plan mode
  /rewind         -- Undo last Claude response (git reset HEAD~1)
  /redo            -- Redo after rewind
  File Upload     -- Send files, photos, or archives to the bot
  Delete Safety   -- Hard delete (rm/rmdir/unlink/shred) always require password;
                     Soft delete (mv) requires password on first use, then auto-allow works
  Auto-Lock       -- Bot locks after 30 minutes of inactivity
  Desktop Import  -- Resume sessions from ~/.claude/projects/
  Reply Keyboard  -- Persistent bottom buttons (6 in Claude mode, 3 in Shell mode)
                     Tap the keyboard icon to show/hide; switches layout automatically
  Smart Permission-- In Safe mode, 4 buttons: Allow (once), Deny, exact-match auto-allow,
                     tool-type auto-allow (session-wide). Resets on /clear, /compact, dir switch

USEFUL COMMANDS
===============
  systemctl --user status dev-helper.service   -- Check status
  systemctl --user restart dev-helper.service  -- Restart
  systemctl --user stop dev-helper.service     -- Stop
  journalctl --user -u dev-helper.service -f   -- Live logs
```

Replace `PROJECT_ROOT` with the actual path in the output.

---

## Critical Technical Notes

Follow these rules strictly during installation. Violating any of them will cause the bot to malfunction.

1. **MCP config flag**: The `index.js` spawns Claude with `--mcp-config '{"mcpServers":{}}' --strict-mcp-config`. This is MANDATORY to prevent Telegram plugin conflicts (409 errors). Never remove these flags.

2. **Never use --bare**: The `--bare` flag breaks Claude CLI authentication. The `index.js` template correctly avoids it. Do not add it.

3. **Session management**: The bot manages its own sessions in memory. The `.dev-helper/sessions/` directory stores session data. Claude's `-p` flag does not preserve sessions the same way interactive mode does.

4. **Telegram callback data limit**: Telegram inline keyboard callback data must be under 64 bytes. The `index.js` template uses short prefixes like `nav:`, `select:`, `resume:`, `sid:`, `files:`. Session lookup uses numeric short codes due to this 64-byte limit. Do not make callback data longer.

5. **Error handling**: The `index.js` template includes `bot.catch()` for global error handling. This prevents the bot from crashing on unhandled errors. Do not remove it.

6. **Drop pending updates**: The bot starts with `drop_pending_updates: true`. This prevents old messages from flooding the bot on restart.

7. **start.sh must be executable**: Always `chmod +x` the start.sh file.

8. **Service name**: Use `dev-helper.service` as the service name. It is intentionally generic for security on shared machines.

9. **File permissions**: The `.env` and `.shell-auth` files should be `chmod 600` since they contain sensitive data.

10. **Shell mode path restriction**: Shell mode uses `executeShellCommand` with path checking. Absolute paths must be within PROJECT_ROOT, `../` traversal beyond the root is blocked, and dangerous commands are blocked when the bot is locked.

11. **Delete protection**: Hard delete commands (`rm`, `rmdir`, `unlink`, `shred`) ALWAYS require the password, even when the bot is unlocked -- auto-allow is not possible. Soft delete (`mv`) requires password on first use but supports exact-match auto-allow for subsequent identical operations.

12. **Auto git commit**: A git commit is automatically created after each Claude response. `/rewind` performs `git reset HEAD~1` and `/redo` reverses the rewind. This requires a git repository in the project root (initialized in Phase 4.12).

13. **Desktop session import**: Sessions from `~/.claude/projects/` are read-only and never modified by the bot. They are available for context import only.

14. **Dynamic menu switching**: The bot uses `setMyCommands` with chat-specific scope to switch the Telegram command menu between Claude mode and Shell mode dynamically.

15. **Thinking animation**: While Claude is processing, the bot shows a thinking animation using `editMessageText` on an interval. This provides visual feedback that processing is ongoing.

16. **Password hash storage**: The `.shell-auth` file stores passwords as `salt:hash` using Node.js `crypto.scrypt` with a 16-byte random salt and 32-byte key length. The password cannot be recovered from the hash.
