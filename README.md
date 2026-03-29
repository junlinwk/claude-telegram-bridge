<div align="center">

# Claude Code Telegram Bridge

**Control Claude Code CLI from your phone via Telegram.**
**Works with Claude subscription or API key.**

[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=nodedotjs&logoColor=white)](#prerequisites)
[![Telegram Bot](https://img.shields.io/badge/Telegram-Bot-26A5E4?logo=telegram&logoColor=white)](#overview)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](#)
[![Claude Code](https://img.shields.io/badge/Claude%20Code-CLI-blueviolet)](#)

Multi-tier permission control with per-tool Allow/Deny confirmation.
Auto-setup via CLAUDE.md installer with step-by-step guides in English and Traditional Chinese.

</div>

---

### Core Features

- **Interactive directory browser** with InlineKeyboard
- **Three execution modes:** Edit Safe (Allow/Deny per tool), Edit Auto, and Plan (read-only)
- **Smart permission system:** support for single allow, exact-match, or tool-wide auto-allow
- **Shell mode:** execute commands directly without AI using the `!` prefix
- **File support:** upload documents, photos, and archives for Claude to analyze
- **Session management:** history preview and desktop session import capabilities
- **Version control:** automatic Git commits with `/rewind` and `/redo` commands
- **Security:** password-protected path locking and mandatory delete protection
- **UI/UX:** reply keyboard shortcuts and thinking state animations
- **Deployment:** 24/7 systemd service with auto-restart functionality
- **Installation:** simplified one-command setup via CLAUDE.md auto-installer

---

## Table of Contents

1. [Overview](#1-overview)
2. [Features](#2-features)
3. [Prerequisites](#3-prerequisites)
4. [Quick Start](#4-quick-start)
5. [Step-by-Step Setup](#5-step-by-step-setup)
6. [Configuration Reference](#6-configuration-reference)
7. [Daily Usage](#7-daily-usage)
8. [Command Reference](#8-command-reference)
9. [Shell Mode](#9-shell-mode)
10. [Permission System](#10-permission-system)
11. [Edit and Plan Modes](#11-edit-and-plan-modes)
12. [File Upload](#12-file-upload)
13. [Session Management](#13-session-management)
14. [Auto Git Commit, Rewind, and Redo](#14-auto-git-commit-rewind-and-redo)
15. [Phone and Desktop Switching](#15-phone-and-desktop-switching)
16. [iOS Shortcuts](#16-ios-shortcuts)
17. [Troubleshooting](#17-troubleshooting)
18. [FAQ](#18-faq)
19. [Security](#19-security)
20. [Architecture](#20-architecture)
21. [File Reference](#21-file-reference)

---

## 1. Overview

This project runs a Node.js Telegram bot on your Linux machine that spawns `claude -p` (print mode) processes on demand. You interact with Claude Code through Telegram messages, and the bot relays input/output via Claude's streaming JSON protocol. A built-in shell mode lets you run commands directly without Claude. A unified permission system protects both modes.

### Key Design Points

- The bot initiates outbound connections to the Telegram API via long-polling. No inbound ports, firewall rules, or public IP required.
- Works behind NAT, jump hosts, and corporate firewalls.
- systemd ensures the bot stays online 24/7 and auto-restarts on crash.
- Each `claude -p` process runs in the project directory you select, with configurable tool access.
- Shell mode provides direct command execution when you need it.
- Password-protected unlock, auto-lock on idle, and mandatory password for all delete operations.

---

## 2. Features

### Interactive Directory Navigation

Browse your project tree using InlineKeyboard buttons directly in Telegram. Navigate into subdirectories, go back up, toggle hidden files (dotfiles), and view file listings with sizes -- all without typing paths.

### Session Management

The bot maintains its own session history in `.dev-helper/sessions/`. It also reads desktop Claude Code sessions from `~/.claude/projects/` (JSONL format), merges all sessions, and sorts them by time. Preview before resuming: see the topic summary, last question, last answer, and message count. Session lookup uses numeric short codes to stay within Telegram's 64-byte callback data limit.

### Edit and Plan Modes

- **Edit Mode Safe (default)** -- Claude asks permission before every tool use via `[TOOL_REQUEST]`, shown as Allow/Deny buttons in Telegram.
- **Edit Mode Auto** -- Tools execute automatically without confirmation.
- **Plan Mode** -- Claude can only read (`Read`, `Glob`, `Grep`). No write or execute tools.

### Shell Mode

Press `!` to enter shell mode, or `!command` to run a single command. Auto-corrects common phone keyboard capitalization (e.g., `Ls` becomes `ls`, `Git` becomes `git`). The Telegram command menu dynamically switches between the Claude menu (14 items) and the Shell menu (3 items: `/lock`, `/unlock`, `/exit`).

### Permission System

A unified lock/unlock system shared between Claude mode and shell mode. Password-protected unlock with scrypt hash. 30-minute idle auto-lock. Auto-lock on directory switch, Claude restart, and `/exit` from shell. When locked, the bot blocks paths outside the project root (absolute paths, `../` traversal, dangerous commands).

### Delete Protection

ALL delete operations (`rm`, `rmdir`, `unlink`, `shred`) require the password EVERY TIME, regardless of lock status. This applies in both shell mode and Claude safe mode. When Claude's `[TOOL_REQUEST]` contains a detected delete operation, the bot shows a password prompt instead of the usual Allow/Deny buttons.

### File Upload

Send documents (PDF, code, text), photos/screenshots, or archives (ZIP, tar.gz) directly in Telegram. The bot downloads them and passes them to Claude for analysis. Attach a caption for additional context. Files are saved to `.dev-helper/uploads/<uuid>/`.

### Auto Git Commit with Rewind/Redo

After each Claude response, the bot silently runs `git add -A && git commit`. Use `/rewind` to undo the last change (`git reset HEAD~1`) with a diff of what was undone. Use `/redo` to restore a previously rewound commit. A redo stack is maintained per chat.

### Thinking Animation

While Claude processes, the bot displays a "Thinking." message that animates through "Thinking..", "Thinking..." and auto-deletes when the response arrives.

### Persistent Memory

Use `/memory` to access persistent memory files stored in `.dev-helper/memory/`. Notes saved here survive across sessions and restarts.

### Reply Keyboard (Bottom Persistent Buttons)

The bot shows a persistent reply keyboard at the bottom of the screen that switches dynamically based on the current mode.

**Claude mode** (6 buttons, 2 rows):

```
🔐 Perm  | 📦 Compact | 📝 Edit
🧠 Memory | 🗑 Clear   | 📋 Plan
```

**Shell mode** (3 buttons, 1 row):

```
🔒 Lock | 🔓 Unlock | 👋 Exit
```

- Shown automatically when Claude starts or when entering shell mode.
- Tap the keyboard icon to show/hide.
- Switches dynamically between Claude and Shell layouts.
- Tapping a button sends the corresponding command.

---

## 3. Prerequisites

| Requirement | How to verify |
|---|---|
| Linux machine with systemd | `systemctl --version` |
| Node.js v18+ (v22 recommended) | `node --version` |
| Claude Code CLI installed and logged in | `claude --version` and `claude auth status` |
| Telegram account | The phone account you will use to control the bot |
| systemd linger enabled | `loginctl show-user $(whoami) \| grep Linger` |

If linger is not enabled (required for user services to survive logout):

```bash
sudo loginctl enable-linger $(whoami)
```

---

## 4. Quick Start

For experienced users. See [Step-by-Step Setup](#5-step-by-step-setup) for detailed instructions.

```bash
# 1. Install Bun (needed by some Claude Code plugins at runtime)
BUN_INSTALL="$HOME/.bun" bash -c 'curl -fsSL https://bun.sh/install | bash'

# 2. Create directory structure
mkdir -p <your-project-root>/.dev-helper/{bot,sessions,uploads,memory}

# 3. Create .env, access.json, system-prompt.txt (see templates/)
cp templates/.env            <your-project-root>/.dev-helper/.env        # edit: add bot token
cp templates/access.json     <your-project-root>/.dev-helper/access.json # edit: add your Telegram ID
cp templates/system-prompt.txt <your-project-root>/.dev-helper/system-prompt.txt
chmod 600 <your-project-root>/.dev-helper/.env

# 4. Deploy bot code
cp templates/index.js      <your-project-root>/.dev-helper/bot/index.js
cp templates/package.json  <your-project-root>/.dev-helper/bot/package.json
# Edit index.js: update CLAUDE_BIN, SESSIONS_DIR, BUN_BIN_DIR paths at the top
cd <your-project-root>/.dev-helper/bot && npm install

# 5. Create start.sh + systemd service, enable, start
cp templates/start.sh <your-project-root>/.dev-helper/start.sh
chmod +x <your-project-root>/.dev-helper/start.sh
# Edit start.sh: update HOME, PATH, working directory
cp templates/dev-helper.service ~/.config/systemd/user/dev-helper.service
# Edit service file: update paths
systemctl --user daemon-reload
systemctl --user enable --now dev-helper.service
```

Open Telegram, message your bot with `/start`, and you should see the directory menu.

---

## 5. Step-by-Step Setup

### Step 1: Install Bun Runtime

Bun is required because some Claude Code plugins (MCP servers) are implemented in TypeScript and executed via `bun`. Even though this bot disables MCP loading at spawn time, Bun should be available on your PATH in case you also use Claude Code interactively.

```bash
BUN_INSTALL="<your-project-root>/.bun" bash -c 'curl -fsSL https://bun.sh/install | bash'
```

Verify:

```bash
<your-project-root>/.bun/bin/bun --version
```

### Step 2: Create Directory Structure

```bash
mkdir -p <your-project-root>/.dev-helper/bot
mkdir -p <your-project-root>/.dev-helper/sessions
mkdir -p <your-project-root>/.dev-helper/uploads
mkdir -p <your-project-root>/.dev-helper/memory
```

The resulting layout:

```
<your-project-root>/
├── .dev-helper/
│   ├── .env                  — Bot token (Step 3)
│   ├── .shell-auth           — Password hash (created on first /unlock)
│   ├── access.json           — Access control (Step 4)
│   ├── system-prompt.txt     — Claude behavior config (Step 6)
│   ├── start.sh              — Launch script (Step 7)
│   ├── bot/
│   │   ├── package.json      — Node.js dependencies
│   │   ├── index.js          — Bot source code
│   │   └── node_modules/     — Installed packages
│   ├── sessions/             — Bot-managed session history
│   ├── uploads/              — Downloaded files from Telegram
│   └── memory/               — Persistent memory files
├── your-project-a/
└── your-project-b/
```

### Step 3: Create a Telegram Bot

1. Open Telegram and search for `@BotFather`.
2. Send `/newbot`.
3. Enter a display name (e.g., `Build Status`).
4. Enter a username (must end in `bot`, e.g., `my_build_stat_bot`).

BotFather replies with a token:

```
123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

> **Security tip:** Choose a generic bot name and username. Avoid words like `claude`, `ai`, `assistant`, or `telegram`. Telegram bots are globally searchable -- an obvious name invites unwanted attention.

Create the `.env` file:

```bash
cat > <your-project-root>/.dev-helper/.env << 'EOF'
TELEGRAM_BOT_TOKEN=123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TELEGRAM_ACCESS_MODE=static
EOF

chmod 600 <your-project-root>/.dev-helper/.env
```

### Step 4: Get Your Telegram User ID and Configure Access

**Get your numeric Telegram ID:**

1. Open Telegram and search for `@userinfobot`.
2. Send any message. It replies with your numeric user ID (e.g., `1234567890`).

**Create `access.json`:**

```bash
cat > <your-project-root>/.dev-helper/access.json << 'EOF'
{
  "dmPolicy": "allowlist",
  "allowFrom": ["1234567890"],
  "groups": {},
  "pending": {}
}
EOF
```

Replace `1234567890` with your actual Telegram user ID. The ID must be a string (quoted).

### Step 5: Deploy Bot Code

Copy the template files:

```bash
cp templates/package.json <your-project-root>/.dev-helper/bot/package.json
cp templates/index.js     <your-project-root>/.dev-helper/bot/index.js
```

Install dependencies:

```bash
cd <your-project-root>/.dev-helper/bot
npm install
```

This installs [grammY](https://grammy.dev/) (Telegram Bot framework).

**Edit `index.js`** -- update the path constants at the top of the file:

```javascript
const DEV_ROOT = resolve(import.meta.dirname, "..", "..");   // root directory for project browsing
const CLAUDE_BIN = "/home/youruser/.local/bin/claude";        // path to claude CLI binary
const SESSIONS_DIR = "/home/youruser/.claude/sessions";       // desktop Claude sessions
const BUN_BIN_DIR = "<your-project-root>/.bun/bin";           // Bun binary directory
```

Do NOT modify the `DEV_ROOT` line -- it uses `import.meta.dirname` relative resolution and is correct when `index.js` lives at `.dev-helper/bot/index.js`.

Find the Claude binary path:

```bash
which claude
```

### Step 6: Configure System Prompt

The system prompt controls Claude's behavior in Telegram conversations.

```bash
cp templates/system-prompt.txt <your-project-root>/.dev-helper/system-prompt.txt
```

Edit the file to customize:

- Available directories and their descriptions
- Response language and style (keep it concise for mobile reading)
- Operation restrictions (which directories Claude may access)

Example:

```
You are a Claude Code assistant controlled via Telegram.

## Rules
- All operations must stay within the current working directory.
- Never access files outside the working directory.
- Keep responses concise -- the user is reading on a phone screen.
- Use code blocks for code. Avoid heavy Markdown formatting (Telegram renders it poorly).
```

> **Note:** The system prompt does NOT mention the unlock mechanism. This is intentional -- including it would weaken security by giving Claude knowledge of how to bypass restrictions.

### Step 7: Create the Launch Script

```bash
cat > <your-project-root>/.dev-helper/start.sh << 'SCRIPT'
#!/bin/bash
export HOME=/home/youruser
export PATH="/home/youruser/.local/bin:<your-project-root>/.bun/bin:/usr/local/bin:/usr/bin:/bin"
cd <your-project-root>/.dev-helper/bot
exec node index.js
SCRIPT

chmod +x <your-project-root>/.dev-helper/start.sh
```

Test it manually:

```bash
<your-project-root>/.dev-helper/start.sh
```

You should see `Bot running as @your_bot_username`. Press `Ctrl+C` to stop.

### Step 8: Create systemd User Service

```bash
mkdir -p ~/.config/systemd/user
```

Create `~/.config/systemd/user/dev-helper.service`:

```ini
[Unit]
Description=Development Helper Daemon
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=<your-project-root>
ExecStart=<your-project-root>/.dev-helper/start.sh
Environment=HOME=/home/youruser
Environment=PATH=/home/youruser/.local/bin:<your-project-root>/.bun/bin:/usr/local/bin:/usr/bin:/bin
Restart=on-failure
RestartSec=10

[Install]
WantedBy=default.target
```

Enable and start:

```bash
systemctl --user daemon-reload
systemctl --user enable dev-helper.service
systemctl --user start dev-helper.service
systemctl --user status dev-helper.service
```

### Step 9: Test

Open Telegram and send `/start` to your bot. Run through these checks:

| # | Test | Expected Result |
|---|------|-----------------|
| 1 | Send `/start` | Directory menu appears with folder buttons |
| 2 | Tap a folder | Shows subdirectory contents |
| 3 | Tap up-arrow button | Returns to parent directory |
| 4 | Tap files button | Lists files with sizes |
| 5 | Tap checkmark button | "Starting..." then "Claude Code ready" |
| 6 | Send a message | Claude responds |
| 7 | Send `/status` | Shows directory, model, mode, cost, uptime |
| 8 | Send `!ls` | Enters shell mode, shows file listing |
| 9 | Send `/exit` | Exits shell mode, auto-locks |
| 10 | Kill bot process | Service auto-restarts within 10 seconds |

---

## 6. Configuration Reference

### .env

| Variable | Required | Description |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | Yes | Token from @BotFather |
| `TELEGRAM_ACCESS_MODE` | No | Set to `static` to lock the allowlist at startup. Default: dynamic |

### access.json

```json
{
  "dmPolicy": "allowlist",
  "allowFrom": ["1234567890"],
  "groups": {},
  "pending": {}
}
```

| Field | Description |
|---|---|
| `dmPolicy` | `"allowlist"` -- only listed IDs may use the bot |
| `allowFrom` | Array of Telegram user ID strings |
| `groups` | Reserved for group chat policies |
| `pending` | Stores pending pairing requests when `dmPolicy` is `"pairing"` |

### system-prompt.txt

Free-form text injected as Claude's system prompt. The bot automatically appends the current working directory path. When resuming a session, it also appends conversation history as context. The system prompt intentionally omits any mention of the unlock mechanism for security.

### index.js -- Config Section

At the top of `index.js`, adjust these constants:

```javascript
const DEV_ROOT = resolve(import.meta.dirname, "..", "..");
const CLAUDE_BIN = "/home/youruser/.local/bin/claude";
const SESSIONS_DIR = "/home/youruser/.claude/sessions";
const BUN_BIN_DIR = "<your-project-root>/.bun/bin";
```

---

## 7. Daily Usage

### Basic Workflow

1. Open Telegram, message your bot with `/start`.
2. Browse directories using the inline buttons. Toggle hidden files if needed.
3. Tap the checkmark to start a new conversation, or the resume button to continue a previous one.
4. Type messages normally -- they are forwarded to Claude Code.
5. Use `/start` at any time to return to the directory navigator.

### Service Management (from SSH terminal)

```bash
# Check status
systemctl --user status dev-helper.service

# View live logs
journalctl --user -u dev-helper.service -f

# View today's logs
journalctl --user -u dev-helper.service --since today

# Restart
systemctl --user restart dev-helper.service

# Stop
systemctl --user stop dev-helper.service
```

---

## 8. Command Reference

### Claude Mode Commands

These commands are available when interacting with Claude (the default mode). They appear in the Telegram command menu (14 items).

| Command | Description |
|---|---|
| `/start` | Open the directory navigation menu |
| `/pwd` | Show current working directory and lock status |
| `/perm` | Show permission status with lock/unlock inline buttons |
| `/model <name>` | Switch Claude model (`sonnet`, `opus`, `haiku`) and restart |
| `/edit` | Show InlineKeyboard to pick Edit Mode: Safe or Auto |
| `/plan` | Switch to Plan Mode (read-only: Read, Glob, Grep only) |
| `/compact` | Compress conversation history to a summary, restart Claude |
| `/clear` | Clear conversation history, fresh start in same directory |
| `/memory` | Access persistent memory files in `.dev-helper/memory/` |
| `/status` | Show current directory, message count, cost, model, mode, uptime |
| `/cost` | Show cumulative API cost (from `stream-json` `total_cost_usd`) |
| `/rewind` | Git undo -- revert the last auto-committed change |
| `/redo` | Git redo -- restore a previously rewound commit |
| `/help` | Show command list |

### Shell Mode Commands

These commands appear in the Telegram command menu when shell mode is active (3 items).

| Command | Description |
|---|---|
| `/lock` | Lock the bot (block dangerous operations) |
| `/unlock` | Unlock the bot (requires password) |
| `/exit` | Exit shell mode and auto-lock |

---

## 9. Shell Mode

Shell mode provides direct command execution on your machine without going through Claude.

### Entering Shell Mode

- Send `!` to enter shell mode (subsequent messages are executed as shell commands).
- Send `!command` to run a single command without entering persistent shell mode.

### Auto-Lowercase

The bot automatically lowercases common commands that phone keyboards tend to capitalize:

- `Ls` becomes `ls`
- `Git status` becomes `git status`
- `Cd ..` becomes `cd ..`

This eliminates friction when typing on a phone keyboard with auto-capitalization.

### Dynamic Menu Switching

When you enter shell mode, the Telegram command menu automatically switches from the Claude menu (14 items) to the Shell menu (3 items: `/lock`, `/unlock`, `/exit`). When you exit shell mode, the menu switches back.

### Exiting Shell Mode

- Send `/exit` to leave shell mode. This also auto-locks the bot.

### Permission Enforcement

Shell mode shares the same lock/unlock state as Claude mode. When locked, the bot blocks:

- Absolute paths outside the project root
- `../` traversal attempts
- Dangerous commands

When unlocked, the bot does not block commands, but the system prompt still instructs Claude to stay within bounds (the user can override this by telling Claude directly).

---

## 10. Permission System

The bot implements a unified permission system that applies to both Claude mode and shell mode.

### Lock/Unlock State

- **Locked (default at startup):** The bot blocks paths outside the project root, `../` traversal, and dangerous commands. Claude's `[TOOL_REQUEST]` items are filtered.
- **Unlocked:** The bot does not block operations. Claude's system prompt still says restricted, but the user can override by instructing Claude directly.

### Password Protection

- Use `/perm` to view permission status and get inline Lock/Unlock buttons.
- Unlocking requires a password. The password hash (scrypt) is stored in `.dev-helper/.shell-auth`.
- The first time you unlock, you set the password.

### Auto-Lock Triggers

The bot automatically locks in these situations:

| Trigger | Reason |
|---|---|
| 30-minute idle timeout | Prevents unattended unlocked sessions |
| Directory switch | New directory = new security context |
| Claude restart | Fresh process should start locked |
| `/exit` from shell mode | Leaving shell mode = lock down |
| Bot startup | Always starts locked |

### Smart Permission Buttons (Allow Options)

When Claude requests tool permission in Edit Safe mode, the bot shows 4 inline buttons:

```
🔐 Bash:ls /home/.../E3:list files

┌─────────────────────────┬──────────┐
│ ✅ Allow                 │ ❌ Deny  │  ← single use
├─────────────────────────┼──────────┤
│ ✅ Bash:ls /home/c...   │ ✅ Bash *│  ← session-wide
└─────────────────────────┴──────────┘
```

- **Allow** (top left) -- approve this single request only.
- **Deny** (top right) -- refuse this request.
- **Exact match** (bottom left) -- auto-allow this exact same request for the rest of the session.
- **Tool type** (bottom right) -- auto-allow ALL operations of this tool type for the session (e.g., all Bash, all Read).

Session-wide auto-allows reset on: directory switch, `/clear`, `/compact`, or bot restart.

### Delete Protection

Delete operations have two protection tiers:

**Hard delete** (`rm`, `rmdir`, `unlink`, `shred`) -- ALWAYS require the password, regardless of lock/unlock status. Auto-allow is not possible for these commands.

**Soft delete** (`mv`) -- requires the password on first use, but exact-match auto-allow works for subsequent identical operations.

This applies in:
- **Shell mode:** Delete commands prompt for password before execution.
- **Claude Safe mode:** When Claude's `[TOOL_REQUEST]` contains a detected delete operation, the bot shows a password prompt instead of the usual Allow/Deny buttons.

### System Prompt Isolation

The system prompt does NOT mention the unlock mechanism. This prevents prompt injection attacks from weakening security -- even if Claude's context is compromised, it cannot learn how to unlock.

---

## 11. Edit and Plan Modes

### Edit Mode Safe (Default)

Claude asks permission before every tool use. The bot intercepts `[TOOL_REQUEST]` messages and presents 4 inline buttons: Allow (single use), Deny, exact-match auto-allow (session-wide), and tool-type auto-allow (session-wide). See [Smart Permission Buttons](#smart-permission-buttons-allow-options) for details.

### Edit Mode Auto

Tools execute automatically without confirmation. Use this when you trust the current task and want faster iteration.

### Plan Mode

Claude is restricted to read-only tools: `Read`, `Glob`, and `Grep`. No write or execute tools are available. Use this for code review, exploration, or when you want Claude to analyze without making changes.

### Switching Modes

```
/edit          — Shows InlineKeyboard: pick Safe or Auto
/plan          — Switches directly to Plan Mode
```

---

## 12. File Upload

Send files directly in Telegram and Claude will analyze them.

| File Type | Handling |
|---|---|
| Documents (PDF, code, text) | Downloaded, Claude analyzes the content |
| Photos / Screenshots | Downloaded as JPG, Claude performs visual analysis |
| Archives (ZIP, tar.gz, etc.) | Claude extracts and analyzes the contents |

### Details

- Attach a caption to any file for additional context (e.g., "Review this code for bugs").
- Files are saved to `.dev-helper/uploads/<uuid>/` with unique subdirectories to avoid collisions.
- The bot automatically detects the file type and instructs Claude accordingly.

---

## 13. Session Management

### Bot-Managed Sessions

Claude's `-p` (print mode) deletes session files on exit. The bot manages its own session history in `.dev-helper/sessions/` to preserve conversation context across restarts.

### Desktop Session Import

The bot also reads desktop Claude Code sessions from `~/.claude/projects/` (JSONL format). All sessions -- both bot-managed and desktop -- are merged and sorted by time. This means you can start a conversation on your desktop and see it in the bot's session list.

### Session Preview

Before resuming a session, the bot shows a preview:

- Topic summary
- Last question sent
- Last answer received
- Message count

### Short Code Lookup

Sessions are identified by numeric short codes in Telegram's inline buttons. This is necessary because Telegram's `callback_data` field has a strict 64-byte limit -- full session IDs or file paths would not fit.

---

## 14. Auto Git Commit, Rewind, and Redo

### Auto Commit

After each Claude response that modifies files, the bot silently runs:

```bash
git add -A && git commit -m "auto-commit"
```

This creates a version history of every change Claude makes. If the directory is not a git repository, the bot automatically runs `git init`.

### Rewind

```
/rewind
```

Equivalent to `git reset HEAD~1`. The bot shows a diff of what was undone compared to the current state, so you can see exactly what changed.

### Redo

```
/redo
```

Restores the most recently rewound commit. A redo stack is maintained per chat, so you can rewind multiple steps and redo them in order.

---

## 15. Phone and Desktop Switching

You cannot run the Telegram bot and an interactive `claude` terminal session simultaneously on the same machine if they share resources. The recommended workflow:

**Switch to desktop (interactive CLI):**

```bash
systemctl --user stop dev-helper.service
claude
```

**Switch back to phone (Telegram bot):**

```bash
# Exit interactive Claude (Ctrl+C or /exit)
systemctl --user start dev-helper.service
# On your phone: send /start to the bot
```

The bot maintains its own session history independently, so your Telegram conversation context is preserved across service restarts. Desktop sessions will also appear in the bot's session list thanks to desktop session import.

---

## 16. iOS Shortcuts

### One-Tap Open Bot

Create an iOS Shortcut with a single action:

```
Open URL: tg://resolve?domain=your_bot_username
```

Add it to your home screen for one-tap access.

### Siri Voice Trigger

Create a Shortcut named "Ask Claude" with these actions:

```
1. Dictate Text -> store in variable "msg"
2. Get Contents of URL (POST)
   URL: https://api.telegram.org/bot<YOUR_BOT_TOKEN>/sendMessage
   Headers: Content-Type: application/json
   Body: {"chat_id": "<YOUR_TELEGRAM_ID>", "text": "[msg]"}
3. Speak Text: "Sent. Check Telegram for the response."
```

Say "Hey Siri, Ask Claude" to dictate a message. Claude's response arrives as a Telegram push notification.

> **Note:** The same `sendMessage` API approach works on Android with Tasker or other automation apps.

---

## 17. Troubleshooting

This section documents every significant error encountered during development and deployment. Each entry includes the exact error message, root cause, and fix.

### Error: 409 Conflict

```
GrammyError: Call to 'getUpdates' failed! (409: Conflict: terminated by other getUpdates request)
```

**Root cause:** Two processes are polling the same Telegram bot token. Only one process can long-poll a given bot token at a time. The most common cause is Claude Code having a Telegram plugin installed that starts its own polling loop.

**Fix:**

1. The bot spawns Claude with `--mcp-config '{"mcpServers":{}}' --strict-mcp-config` to prevent plugin loading.
2. Kill lingering processes:

```bash
systemctl --user stop dev-helper.service
pkill -f "bun server.ts"
pkill -f "node index.js"
sleep 10
systemctl --user start dev-helper.service
```

3. The bot includes a startup retry loop that catches 409 errors and retries up to 5 times with backoff.

### Error: Not Logged In (--bare)

```
[claude stderr] Not logged in - Please run /login
```

**Root cause:** The `--bare` flag was used when spawning Claude, which skips credential loading.

**Fix:** Do not use `--bare`. Use `--mcp-config '{"mcpServers":{}}' --strict-mcp-config` instead.

### Error: Invalid MCP Configuration

```
Error: Invalid MCP configuration: mcpServers: Does not adhere to MCP server configuration schema
```

**Root cause:** Malformed JSON in `--mcp-config`. The most common mistake is passing `'{}'` instead of the required structure.

**Fix:**

```
Correct: --mcp-config '{"mcpServers":{}}'
Wrong:   --mcp-config '{}'
```

### Error: Session Files Disappear (-p Mode)

**Symptom:** Session files no longer exist after Claude exits.

**Root cause:** `claude -p` (print mode) deletes session files on exit by design.

**Fix:** The bot manages its own sessions in `.dev-helper/sessions/`. When resuming, the bot loads history from its own files and injects it into Claude's system prompt.

### Error: Callback Data Exceeds 64 Bytes

**Symptom:** Telegram API rejects inline keyboard buttons, or buttons stop working.

**Root cause:** Telegram's InlineKeyboard `callback_data` has a strict 64-byte limit.

**Fix:** The bot uses short relative path codes and numeric short codes:

| Prefix | Meaning | Example |
|---|---|---|
| `n:` | Navigate to directory | `n:subdir/nested` |
| `s:` | Start new session | `s:subdir` |
| `r:` | Show resume list | `r:subdir` |
| `f:` | Show files | `f:subdir` |
| `i:` | Preview session | `i:3` |
| `y:` | Confirm resume | `y:3` |

### Error: Bot Crashes, Loses Active Sessions

**Symptom:** After crash and restart, active Claude sessions are gone.

**Root cause:** Active sessions (`userSessions` Map) are in memory. Crash loses in-memory state.

**Fix (built into the bot):**

1. `bot.catch()` global error handler prevents most crashes.
2. `startBot()` retry loop for 409 errors with backoff.
3. `drop_pending_updates: true` on startup discards stale messages.
4. Session history persisted to `.dev-helper/sessions/` for conversation continuity.

### Error: Silent Message Drop

**Symptom:** Messages sent to the bot produce no response.

**Root cause:** Telegram user ID not in `allowFrom` array in `access.json`.

**Fix:**

1. Verify your Telegram ID via `@userinfobot`.
2. Ensure your ID is in `access.json` as a quoted string.
3. Restart: `systemctl --user restart dev-helper.service`.

### Error: Shell Mode Password Issues

**Symptom:** Cannot unlock, password not accepted, or `.shell-auth` corrupted.

**Fix:**

1. If you forgot the password, delete `.dev-helper/.shell-auth` and restart the bot. The next `/unlock` will prompt you to set a new password.
2. Ensure `.shell-auth` has not been manually edited -- it contains a scrypt hash that must be generated by the bot.
3. If the file has zero bytes, delete it and restart.

### Error: Git Rewind Fails

**Symptom:** `/rewind` produces an error about not being in a git repository.

**Root cause:** The project directory was never initialized as a git repository.

**Fix:** The bot automatically runs `git init` when it detects no git repository. If this fails, manually initialize:

```bash
cd <your-project-root>
git init
```

---

## 18. FAQ

### Why not use Claude's built-in `--channels` mode?

1. `-p` mode is required for `--input-format stream-json` and `--output-format stream-json`.
2. `-p` mode does not preserve sessions (deleted on exit).
3. `--channels` requires a TTY (fails in systemd).
4. Plugin conflicts cause 409 errors.

The approach in this guide -- spawning `claude -p` with stream-JSON I/O and managing sessions externally -- avoids all of these issues.

### Can multiple users share one bot?

Yes. Add multiple Telegram IDs to `allowFrom`. Each user gets independent sessions (keyed by chat ID). However, all users share the same Linux account and file permissions.

### Can I use this on a shared machine?

You can, but other users with the same Linux account can see the bot process and files. The Telegram allowlist is your primary security boundary. See [Security](#19-security).

### How does the permission system interact between Claude and shell mode?

The lock/unlock state is global. Locking in Claude mode also locks shell mode and vice versa. Hard delete protection (`rm`, `rmdir`, `unlink`, `shred`) is always active regardless of lock state or auto-allow settings. Soft delete (`mv`) can be auto-allowed after the first password confirmation. This means you have one consistent security posture across both modes.

---

## 19. Security

### Access Control

- **Allowlist mode:** Only Telegram user IDs listed in `access.json` can interact with the bot.
- **Static mode:** `TELEGRAM_ACCESS_MODE=static` locks the allowlist at startup.
- **Silent drop:** Unauthorized messages are silently ignored -- no response, no error, no indication the bot exists.
- **Generic naming:** The service name (`dev-helper`) and recommended bot names are intentionally generic.

### Permission System

- Password-protected unlock with scrypt hash stored in `.shell-auth`.
- 30-minute idle auto-lock.
- Auto-lock on directory switch, restart, and shell exit.
- Hard delete operations (`rm`, `rmdir`, `unlink`, `shred`) ALWAYS require password, even when unlocked. Soft delete (`mv`) requires password on first use but supports exact-match auto-allow.
- System prompt does not mention unlock mechanism (prevents prompt-based attacks).

### Token Security

- Store the bot token in `.env` with `chmod 600`.
- Never commit `.env` to version control.
- If compromised, revoke via @BotFather (`/revoke`) and generate a new one.

### Bot Naming

- Telegram bots are globally searchable by username.
- Use a generic name (e.g., `build_stat_bot`, `my_devtools_bot`).
- Avoid names containing `claude`, `ai`, `assistant`, `gpt`, or `llm`.

### File System Isolation

- The bot spawns Claude with `--allowedTools` to restrict available tools.
- Use `system-prompt.txt` to instruct Claude to stay within directories.
- `safePath()` in `index.js` prevents directory traversal via inline keyboard.
- When locked, the bot blocks absolute paths outside the project root and `../` traversal.
- Note: Claude CLI itself does not enforce directory sandboxing. The allowlist and password are your primary security controls.

### Disabling Remote Access

```bash
systemctl --user stop dev-helper.service
systemctl --user disable dev-helper.service

# If unresponsive
pkill -f "node index.js"

# Re-enable later
systemctl --user enable --now dev-helper.service
```

---

## 20. Architecture

```
Phone Telegram App
   │
   │ Telegram Bot API (outbound long-polling)
   │
Your Machine
   ├─ Node.js Bot (grammy) — menus, files, commands, permissions
   │    ├─ spawn claude -p — Claude Code CLI (stream-json)
   │    ├─ shell mode — direct bash execution
   │    └─ session management — .dev-helper/sessions/ + ~/.claude/projects/
   ├─ systemd user service — 24/7, auto-restart
   └─ git auto-commit — version control for rewind/redo
```

### Data Flow

1. You send a message in Telegram.
2. The bot receives it via long-polling (outbound connection, no inbound ports needed).
3. Based on the current mode:
   - **Claude mode:** Message is written to Claude's stdin via stream-json. Claude's stdout is parsed and sent back as Telegram messages. Tool requests are intercepted for permission checks.
   - **Shell mode:** Command is executed directly via bash. Output is sent back as a Telegram message.
4. After Claude responds, the bot auto-commits any file changes via git.
5. Session history is persisted to disk for future resume.

---

## 21. File Reference

```
.dev-helper/
├── .env                 — Bot token + access mode
├── .shell-auth          — Password hash (scrypt)
├── access.json          — Telegram allowlist
├── system-prompt.txt    — Claude behavior instructions
├── start.sh             — Launch script
├── test.sh              — Health check
├── bot/
│   ├── index.js         — Bot main program
│   ├── package.json     — Dependencies
│   └── node_modules/
├── sessions/            — Bot conversation history
├── uploads/             — Downloaded files from Telegram
└── memory/              — Persistent memory files
```

| File | Purpose |
|---|---|
| `.dev-helper/.env` | Bot token and access mode (`chmod 600`) |
| `.dev-helper/.shell-auth` | Password hash for unlock/delete (scrypt, auto-created) |
| `.dev-helper/access.json` | Telegram user ID allowlist |
| `.dev-helper/system-prompt.txt` | Claude behavior instructions |
| `.dev-helper/start.sh` | Shell script to launch the bot (must be `chmod +x`) |
| `.dev-helper/test.sh` | Health check script |
| `.dev-helper/bot/index.js` | Bot source code (grammy + claude spawn + shell mode) |
| `.dev-helper/bot/package.json` | Node.js dependency manifest |
| `.dev-helper/sessions/` | Bot-managed conversation history (JSON) |
| `.dev-helper/uploads/` | Files downloaded from Telegram (`<uuid>/` subdirectories) |
| `.dev-helper/memory/` | Persistent memory files across sessions |
| `~/.config/systemd/user/dev-helper.service` | systemd user service unit |
| `~/.claude/projects/` | Desktop Claude sessions (JSONL, read by bot for import) |
