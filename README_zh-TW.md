<div align="center">

# Claude Code Telegram Bridge

**透過手機 Telegram 操控 Claude Code CLI**
**支援 Claude 訂閱方案或 API Key**

[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=nodedotjs&logoColor=white)](#前置需求)
[![Telegram Bot](https://img.shields.io/badge/Telegram-Bot-26A5E4?logo=telegram&logoColor=white)](#架構總覽)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](#)
[![Claude Code](https://img.shields.io/badge/Claude%20Code-CLI-blueviolet)](#)

多層權限分級，逐工具 Allow/Deny 確認機制
CLAUDE.md 自動安裝器，附中英文完整教學

</div>

---

### 核心功能

- **互動式目錄瀏覽器** — InlineKeyboard 一鍵導航
- **三種執行模式** — Edit Safe（逐工具確認）、Edit Auto、Plan（唯讀）
- **智慧權限系統** — 單次允許、完全匹配、工具類型批量允許
- **Shell 模式** — `!` 前綴直接執行命令，不經 AI
- **檔案支援** — 上傳文件、圖片、壓縮檔讓 Claude 分析
- **對話管理** — 歷史預覽、桌面端 Session 匯入
- **版本控制** — 自動 Git Commit，`/rewind` 和 `/redo` 一鍵回退重做
- **安全防護** — 密碼鎖定路徑、刪除操作強制密碼
- **介面體驗** — Reply Keyboard 快捷按鈕、Thinking 動畫
- **部署方式** — systemd 24/7 服務，自動重啟
- **安裝方式** — CLAUDE.md 一鍵自動配置

---

## 目錄

1. [功能總覽](#1-功能總覽)
2. [架構總覽](#2-架構總覽)
3. [前置需求](#3-前置需求)
4. [快速開始](#4-快速開始)
5. [完整安裝步驟](#5-完整安裝步驟)
6. [設定參考](#6-設定參考)
7. [日常使用指南](#7-日常使用指南)
8. [操作模式](#8-操作模式)
9. [斜線指令](#9-斜線指令)
10. [命令行模式](#10-命令行模式)
11. [權限系統](#11-權限系統)
12. [刪除保護](#12-刪除保護)
13. [檔案上傳](#13-檔案上傳)
14. [Thinking 動畫](#14-thinking-動畫)
15. [Auto Git Commit 與 Rewind/Redo](#15-auto-git-commit-與-rewindredo)
16. [Session 管理](#16-session-管理)
17. [手機與電腦切換](#17-手機與電腦切換)
18. [iOS 捷徑（Siri 語音觸發）](#18-ios-捷徑siri-語音觸發)
19. [安全性](#19-安全性)
20. [常見錯誤排除](#20-常見錯誤排除)
21. [檔案結構](#21-檔案結構)
22. [FAQ](#22-faq)

---

## 1. 功能總覽

### 核心功能

- **互動式目錄導航** — InlineKeyboard 按鈕瀏覽專案目錄，點選導航、上一層，不需要打字輸入路徑
- **隱藏檔案切換** — 一鍵顯示/隱藏 dotfiles（以 `.` 開頭的檔案和目錄）
- **檔案列表含大小** — 瀏覽目錄時同時顯示非目錄檔案及其大小
- **對話歷史預覽** — 恢復先前的對話前，先預覽摘要、最後的問答內容，確認後再恢復
- **電腦端 Session 匯入** — 讀取 `~/.claude/projects/` 下的 JSONL 檔案，與 Bot 自身的 session 混合後按時間排序顯示

### 操作模式

- **Edit Safe Mode**（預設）— Claude 每次使用工具前會發送 `[TOOL_REQUEST]`，顯示 Allow / Deny 按鈕讓你確認
- **Edit Auto Mode** — 工具自動執行，不需確認
- **Plan Mode** — Claude 只能使用唯讀工具（Read / Glob / Grep），無法寫入或執行任何命令
- `/edit` 指令顯示模式選擇按鈕
- `/plan` 指令直接切換到規劃模式

### 命令行模式

- `!` 進入 Shell 模式，`!命令` 單次執行
- 常用命令自動轉小寫（手機鍵盤友好，首字母自動大寫不影響）
- `/lock` `/unlock` `/exit` 控制命令行
- 選單動態切換 — Claude 模式 14 項指令 <-> Shell 模式 3 項指令

### 權限系統

- 全局 lock / unlock 狀態，跨 Claude 模式和 Shell 模式統一管理
- 密碼解鎖（scrypt hash 加密儲存）
- `/perm` 查看目前權限狀態 + 操作按鈕
- 30 分鐘閒置自動鎖定
- 切換目錄、重啟、退出命令行時自動鎖定
- System prompt 中不提及 unlock 機制（防止提示詞弱化攻擊）

### 刪除保護

- **硬刪除**（`rm`、`rmdir`、`unlink`、`shred`）— 每次都要求密碼，無法自動允許
- **軟刪除**（`mv`）— 首次需要密碼，之後精確匹配自動允許有效

### 回覆鍵盤（底部快捷按鈕）

- 螢幕底部顯示常駐快捷鍵盤，Claude 模式 6 顆按鈕（🔐 Perm / 📦 Compact / 📝 Edit / 🧠 Memory / 🗑 Clear / 📋 Plan），Shell 模式 3 顆按鈕（🔒 Lock / 🔓 Unlock / 👋 Exit）
- 點擊鍵盤圖示可顯示/隱藏
- 根據目前模式自動切換佈局

### 其他功能

- **檔案上傳** — 直接在 Telegram 傳送文件、圖片、壓縮檔，Bot 下載後讓 Claude 分析
- **Thinking 動畫** — Claude 思考時顯示動態載入動畫，思考結束後自動消除
- **Auto Git Commit** — Claude 完成修改後自動提交 Git commit
- **Rewind / Redo** — 一鍵回退到上一個 commit 或重做
- **Session 管理** — Bot session 與桌面端 session 合併顯示，按時間排序
- **持久記憶** — `/memory` 讓 Claude 讀寫記憶檔，跨對話保留重要資訊
- **24/7 在線** — systemd user service 保證服務永遠在線，crash 後 10 秒自動重啟
- **不需開 Port** — Bot 透過 outbound long-polling 連接 Telegram API，防火牆後也能用
- **存取控制** — Telegram 用戶 ID allowlist 機制，未授權訊息靜默丟棄

---

## 2. 架構總覽

```
手機 Telegram App
   |
   |  Telegram Bot API (outbound long-polling, 不需開任何 inbound port)
   |
Linux 主機
   +-- Node.js Bot (grammy 框架)
   |       |
   |       +-- spawn: claude -p --output-format stream-json --input-format stream-json
   |       |     (每個活躍對話一個進程)
   |       |
   |       +-- .dev-helper/sessions/*.json   (Bot 管理的對話歷史)
   |       +-- ~/.claude/projects/**/*.jsonl  (桌面端 session，匯入顯示)
   |
   +-- systemd user service (自動重啟，登出後存活)
   +-- 工作目錄：你的專案資料夾
```

重點：

- Bot 主動向外連接 Telegram API（long-polling），不需要開任何 inbound port
- 即使在 NAT、跳板機、企業防火牆後面也能用
- systemd 保證服務永遠在線，crash 後 10 秒自動重啟
- 每個 `claude -p` 進程在你選擇的專案目錄中執行，擁有完整的 CLI 工具存取

---

## 3. 前置需求

| 項目 | 驗證方式 |
|------|---------|
| Linux 主機（有 systemd） | `systemctl --version` |
| Node.js v18+（建議 v22） | `node --version` |
| Claude Code CLI 已安裝並登入 | `claude --version` 和 `claude auth status` |
| Telegram 帳號 | 用來操控 Bot 的手機帳號 |
| systemd linger 已啟用 | `loginctl show-user $(whoami) \| grep Linger` |

如果 linger 未啟用（登出後 user service 會停止）：

```bash
sudo loginctl enable-linger $(whoami)
```

---

## 4. 快速開始

給有經驗的人。詳細步驟見 [完整安裝步驟](#5-完整安裝步驟)。

```bash
# 1. 安裝 Bun（部分 Claude Code 插件需要）
BUN_INSTALL="$HOME/.bun" bash -c 'curl -fsSL https://bun.sh/install | bash'

# 2. 建立目錄結構
mkdir -p /你的專案路徑/.dev-helper/{bot,sessions,uploads,memory}

# 3. 複製設定檔（從 templates/ 目錄）
cp templates/.env       /你的專案路徑/.dev-helper/.env       # 編輯：填入 Bot Token
cp templates/access.json /你的專案路徑/.dev-helper/access.json # 編輯：填入 Telegram ID
cp templates/system-prompt.txt /你的專案路徑/.dev-helper/system-prompt.txt

# 4. 部署 Bot 程式碼
cp templates/index.js /你的專案路徑/.dev-helper/bot/index.js
cp templates/package.json /你的專案路徑/.dev-helper/bot/package.json
# 編輯 index.js：更新頂部的 CLAUDE_BIN 等路徑常數
cd /你的專案路徑/.dev-helper/bot && npm install

# 5. 建立啟動腳本 + systemd 服務
cp templates/start.sh /你的專案路徑/.dev-helper/start.sh
chmod +x /你的專案路徑/.dev-helper/start.sh
# 編輯 start.sh：更新 HOME、PATH、工作目錄
cp templates/dev-helper.service ~/.config/systemd/user/dev-helper.service
# 編輯 service 檔案：更新路徑
systemctl --user daemon-reload
systemctl --user enable --now dev-helper.service

# 6. 打開 Telegram，對 Bot 發送 /start，看到目錄選單就成功了
```

---

## 5. 完整安裝步驟

### Step 1：安裝 Bun Runtime

Bun 是部分 Claude Code 插件（MCP servers）的執行環境。即使 Bot 啟動時會停用 MCP 載入，互動式使用 Claude Code 時可能仍需要它。

```bash
# 安裝到專案目錄下（避免污染系統路徑）
BUN_INSTALL=/你的專案路徑/.bun bash -c 'curl -fsSL https://bun.sh/install | bash'
```

驗證：

```bash
/你的專案路徑/.bun/bin/bun --version
```

> **注意**：Bun 安裝器會自動在 `~/.bashrc` 末尾加入 PATH 設定。如果你在共用主機上不希望影響其他人，可以手動移除那幾行。Bot 的 `start.sh` 會自己設定 PATH，不依賴 shell profile。

### Step 2：建立目錄結構

```bash
mkdir -p /你的專案路徑/.dev-helper/bot
mkdir -p /你的專案路徑/.dev-helper/sessions
mkdir -p /你的專案路徑/.dev-helper/uploads
mkdir -p /你的專案路徑/.dev-helper/memory
```

最終目錄結構：

```
你的專案路徑/
+-- .dev-helper/                 <-- 隱藏的 Bot 設定目錄
|   +-- .env                     <-- Bot Token（Step 3）
|   +-- access.json              <-- 存取控制（Step 4）
|   +-- system-prompt.txt        <-- Claude 行為指令（Step 6）
|   +-- start.sh                 <-- 啟動腳本（Step 7）
|   +-- sessions/                <-- Bot 管理的對話歷史
|   +-- uploads/                 <-- 使用者上傳的檔案
|   +-- memory/                  <-- 持久記憶檔案
|   +-- bot/
|       +-- package.json         <-- Node.js 依賴
|       +-- index.js             <-- Bot 主程式
|       +-- node_modules/        <-- 安裝的套件
+-- 你的專案 A/
+-- 你的專案 B/
```

### Step 3：建立 Telegram Bot

1. 打開 Telegram，搜尋 `@BotFather`
2. 發送 `/newbot`
3. 輸入顯示名稱（例如 `Build Status`）
4. 輸入 username（必須以 `bot` 結尾，例如 `my_build_stat_bot`）

BotFather 會回覆 Token：

```
123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

> **安全建議**：Bot 名稱和 username 不要包含 `claude`、`ai`、`assistant`、`telegram` 等字眼。Telegram Bot 可被全域搜尋，通用名稱能降低被發現的機率。

建立 `.env`：

```bash
cat > /你的專案路徑/.dev-helper/.env << 'EOF'
TELEGRAM_BOT_TOKEN=你的Token貼在這裡
TELEGRAM_ACCESS_MODE=static
EOF

chmod 600 /你的專案路徑/.dev-helper/.env
```

`TELEGRAM_ACCESS_MODE=static` 表示啟動後 allowlist 鎖定，運行中無法修改。

### Step 4：設定存取控制

取得你的 Telegram 數字 ID：

1. 在 Telegram 搜尋 `@userinfobot`
2. 發送任何訊息，它會回覆你的數字 ID（例如 `1234567890`）

建立 `access.json`：

```bash
cat > /你的專案路徑/.dev-helper/access.json << 'EOF'
{
  "dmPolicy": "allowlist",
  "allowFrom": ["1234567890"],
  "groups": {},
  "pending": {}
}
EOF
```

將 `1234567890` 替換為你的實際 Telegram ID（注意是字串格式，要引號）。未列入的用戶發訊息會被靜默丟棄，不會收到任何回應。

### Step 5：部署 Bot 程式碼

```bash
cp templates/package.json /你的專案路徑/.dev-helper/bot/package.json
cp templates/index.js /你的專案路徑/.dev-helper/bot/index.js
```

安裝依賴：

```bash
cd /你的專案路徑/.dev-helper/bot
npm install
```

編輯 `index.js` 頂部的路徑常數：

```javascript
const DEV_ROOT = resolve(import.meta.dirname, "..", "..");   // 目錄瀏覽的根目錄
const CLAUDE_BIN = "/home/你的用戶名/.local/bin/claude";      // Claude CLI 路徑
const SESSIONS_DIR = "/home/你的用戶名/.claude/sessions";      // Claude 原生 session 目錄
const BUN_BIN_DIR = "/你的專案路徑/.bun/bin";                   // Bun 路徑
```

查詢 Claude CLI 路徑：

```bash
which claude
```

如果 `.dev-helper/bot/index.js` 在專案根目錄下兩層，`DEV_ROOT` 不需要修改。

### Step 6：設定 System Prompt

```bash
cp templates/system-prompt.txt /你的專案路徑/.dev-helper/system-prompt.txt
```

預設繁體中文模板：

```
你是一個透過 Telegram 操控的 Claude Code 助手。

## 重要規則
- 你的所有操作必須嚴格限制在指定的工作目錄以下
- 絕對禁止存取、讀取、修改工作目錄以外的任何檔案或目錄
- 每次操作前確認目標路徑在允許範圍內

## 回覆風格
- 使用繁體中文回覆
- 簡潔明瞭，手機閱讀友好
- 程式碼用 code block 包裹
- 避免過長的回覆，手機螢幕空間有限
- 盡量不要 markdown，手機端無法渲染
```

### Step 7：建立啟動腳本

```bash
cat > /你的專案路徑/.dev-helper/start.sh << 'SCRIPT'
#!/bin/bash
export HOME=/home/你的用戶名
export PATH="/home/你的用戶名/.local/bin:/你的專案路徑/.bun/bin:/usr/local/bin:/usr/bin:/bin"
cd /你的專案路徑/.dev-helper/bot
exec node index.js
SCRIPT

chmod +x /你的專案路徑/.dev-helper/start.sh
```

關鍵說明：

- `HOME` — 必須設定，否則 Claude CLI 找不到認證資訊
- `PATH` — 必須包含 Claude CLI 和 Bun 的路徑
- `exec` — 用 exec 替換 shell 進程，讓 systemd 能正確追蹤 PID

手動測試：

```bash
/你的專案路徑/.dev-helper/start.sh
```

看到 `Bot running as @你的bot_username` 就表示成功。按 `Ctrl+C` 停止。

### Step 8：設定 systemd 服務

```bash
mkdir -p ~/.config/systemd/user
```

建立 `~/.config/systemd/user/dev-helper.service`：

```ini
[Unit]
Description=Development Helper Daemon
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=/你的專案路徑
ExecStart=/你的專案路徑/.dev-helper/start.sh
Environment=HOME=/home/你的用戶名
Environment=PATH=/home/你的用戶名/.local/bin:/你的專案路徑/.bun/bin:/usr/local/bin:/usr/bin:/bin
Restart=on-failure
RestartSec=10

[Install]
WantedBy=default.target
```

啟用並啟動：

```bash
systemctl --user daemon-reload
systemctl --user enable dev-helper.service
systemctl --user start dev-helper.service
systemctl --user status dev-helper.service
```

應看到 `Active: active (running)` 和日誌中的 `Bot running as @...`。

### Step 9：驗證

在 Telegram 對 Bot 發送 `/start`，按順序測試：

| # | 測試項目 | 操作 | 預期結果 |
|---|---------|------|---------|
| 1 | Bot 在線 | 發送 `/start` | 顯示目錄選單（按鈕列表） |
| 2 | 目錄導航 | 點擊資料夾按鈕 | 進入子目錄 |
| 3 | 上一層 | 點擊上一層按鈕 | 回到上層目錄 |
| 4 | 檔案列表 | 點擊檔案按鈕 | 列出檔案及大小 |
| 5 | 隱藏檔案 | 點擊 dotfiles 切換 | 顯示/隱藏以 `.` 開頭的檔案 |
| 6 | 新對話 | 點擊新對話 | 「正在啟動...」然後「已啟動」 |
| 7 | 互動 | 發送訊息 | Claude 回覆 |
| 8 | 切換目錄 | 發送 `menu` | 重新顯示目錄選單 |
| 9 | 恢復對話 | 點擊恢復按鈕 | 列出歷史 session（含桌面端） |
| 10 | 持久化 | 登出 SSH 再登入 | service 仍在運行 |
| 11 | Crash 恢復 | `kill $(pgrep -f "node index.js")` | 10 秒後自動重啟 |

---

## 6. 設定參考

### .env

| 變數 | 必填 | 說明 |
|------|------|------|
| `TELEGRAM_BOT_TOKEN` | 是 | BotFather 給的 Token |
| `TELEGRAM_ACCESS_MODE` | 否 | 設為 `static` 鎖定啟動時的 allowlist。預設為動態模式 |

### access.json

```json
{
  "dmPolicy": "allowlist",
  "allowFrom": ["1234567890", "9876543210"],
  "groups": {},
  "pending": {}
}
```

| 欄位 | 說明 |
|------|------|
| `dmPolicy` | `"allowlist"` — 只有列入的 ID 可用。`"pairing"` — 新用戶收到配對碼（用於初次取得 ID） |
| `allowFrom` | Telegram 用戶 ID 陣列（字串格式） |
| `groups` | 群組聊天規則（單人設定不使用） |
| `pending` | pairing 模式下的待驗證請求 |

### system-prompt.txt

自由文字，注入為 Claude 的 system prompt。Bot 會自動附加目前工作目錄路徑。恢復對話時，會自動附加最後 20 條訊息作為上下文。

### index.js 頂部設定區

```javascript
const DEV_ROOT = resolve(import.meta.dirname, "..", "..");   // 可瀏覽的根目錄
const CLAUDE_BIN = "/home/youruser/.local/bin/claude";        // Claude CLI 路徑
const SYSTEM_PROMPT_PATH = join(import.meta.dirname, "..", "system-prompt.txt");
const BOT_SESSIONS_DIR = join(import.meta.dirname, "..", "sessions");
```

Bot spawn Claude 時使用的參數：

```
claude -p \
  --output-format stream-json \
  --input-format stream-json \
  --verbose \
  --mcp-config '{"mcpServers":{}}' \
  --strict-mcp-config \
  --allowedTools Bash,Read,Write,Edit,Glob,Grep \
  --system-prompt <動態生成的 prompt>
```

---

## 7. 日常使用指南

### 基本流程

1. 打開 Telegram，對 Bot 發送 `/start`（或 `menu`）
2. 用 InlineKeyboard 按鈕瀏覽目錄
3. 點擊新對話開始，或恢復按鈕繼續先前的對話
4. 直接打字輸入，訊息會被轉發給 Claude Code
5. 隨時發送 `menu` 回到目錄導航

### 觸發詞

在對話中發送以下任一詞彙，會中斷當前工作階段並顯示目錄選單：

- `選單`
- `menu`
- `切換目錄`
- `換目錄`

### 服務管理（在 SSH 終端機執行）

```bash
# 查看狀態
systemctl --user status dev-helper.service

# 即時日誌
journalctl --user -u dev-helper.service -f

# 今天的日誌
journalctl --user -u dev-helper.service --since today

# 重啟
systemctl --user restart dev-helper.service

# 停止
systemctl --user stop dev-helper.service
```

---

## 8. 操作模式

Bot 提供三種操作模式，控制 Claude 的工具使用權限和確認流程。

### Edit Safe Mode（預設）

Claude 可以使用所有工具，但**每次使用工具前**都會發送 `[TOOL_REQUEST]` 訊息，顯示智慧權限按鈕（4 顆）：

```
🔐 Bash:ls /home/.../E3:list files

┌─────────────────────────┬──────────┐
│ ✅ Allow                 │ ❌ Deny  │  ← 單次
├─────────────────────────┼──────────┤
│ ✅ Bash:ls /home/c...   │ ✅ Bash *│  ← 整個 Session
└─────────────────────────┴──────────┘
```

- **Allow**（左上）— 僅允許這一次請求
- **Deny**（右上）— 拒絕這一次請求
- **精確匹配**（左下）— 這個完全相同的請求，本 session 內自動允許
- **工具類型**（右下）— 本 session 內自動允許此工具的所有操作（例如所有 Bash、所有 Read）

Session 自動允許在以下情況重置：切換目錄、`/clear`、`/compact`、Bot 重啟。

適合在手機上隨時監控 Claude 的操作，確保不會執行不預期的命令。

### Edit Auto Mode

Claude 可以使用所有工具，工具呼叫**自動執行**，不需要確認。適合信任 Claude 的操作、需要快速完成大量工作的場景。

### Plan Mode

Claude 只能使用**唯讀工具**：

- `Read` — 讀取檔案
- `Glob` — 搜尋檔案名稱
- `Grep` — 搜尋檔案內容

**不能**使用 `Bash`、`Write`、`Edit` 等寫入或執行工具。適合讓 Claude 先分析程式碼、制定計畫，確認後再切換回 Edit 模式執行。

### 切換模式

```
/edit          顯示 Safe / Auto 選擇按鈕
/plan          直接切換到 Plan Mode
```

切換模式會重啟 Claude 進程，當前對話上下文會被保留。

---

## 9. 斜線指令

以下是完整的斜線指令列表，按選單顯示順序排列：

| 指令 | 說明 |
|------|------|
| `/start` | 顯示目錄導航選單 |
| `/pwd` | 顯示目前工作目錄 |
| `/perm` | 查看權限狀態，顯示 Lock / Unlock 按鈕 |
| `/model` | 切換 Claude 模型（sonnet / opus / haiku），重啟生效 |
| `/edit` | 顯示 Edit 模式選擇按鈕（Safe / Auto） |
| `/plan` | 切換到 Plan Mode（唯讀） |
| `/compact` | 壓縮對話歷史為摘要，減少上下文佔用 |
| `/clear` | 清除對話歷史，在同一目錄重新啟動 Claude |
| `/memory` | 存取持久記憶：儲存筆記、跨對話回憶資訊 |
| `/status` | 顯示目前目錄、訊息數、成本、模型、運行時間 |
| `/cost` | 顯示當前 session 的累計 API 費用 |
| `/rewind` | 回退到上一個 Git commit |
| `/redo` | 重做（取消上一次 rewind） |
| `/help` | 列出所有可用指令 |

選單會根據目前模式動態切換：

- **Claude 模式**：顯示上述 14 項指令
- **Shell 模式**：顯示 3 項指令（`/lock` `/unlock` `/exit`）

---

## 10. 命令行模式

命令行模式讓你直接在 Telegram 中執行 Shell 命令，不經過 Claude。

### 進入方式

```
!              進入 Shell 模式（之後每條訊息都當作 shell 命令執行）
!ls -la        單次執行命令（不進入 Shell 模式）
!git status    單次執行 git 命令
```

### Shell 模式內

進入 Shell 模式後：

- 每條訊息直接作為 shell 命令執行
- 選單自動切換為 Shell 模式的 3 項指令
- 命令輸出會即時回傳到 Telegram

### 手機鍵盤友好

手機鍵盤常常會把首字母自動大寫。Bot 會自動將常用命令轉為小寫，不需要手動修正：

```
Ls -la    ->    ls -la
Git log   ->    git log
Cat file  ->    cat file
```

### Shell 模式指令

| 指令 | 說明 |
|------|------|
| `/lock` | 鎖定權限（需要密碼才能解鎖） |
| `/unlock` | 解鎖權限 |
| `/exit` | 退出 Shell 模式，回到 Claude 模式 |

### 自動鎖定

退出 Shell 模式時，權限會**自動鎖定**，確保安全。

---

## 11. 權限系統

權限系統提供跨模式的統一存取控制，防止未授權操作。

### 運作方式

Bot 維護一個全局的 **lock / unlock** 狀態：

- **Locked**（預設）— 需要輸入密碼才能執行敏感操作
- **Unlocked** — 可以自由執行操作

### 密碼管理

密碼使用 **scrypt hash** 加密儲存，Bot 不會以明文保存密碼。

### `/perm` 指令

執行 `/perm` 會顯示：

- 目前的鎖定 / 解鎖狀態
- Lock / Unlock 操作按鈕

### 自動鎖定時機

以下情況會自動將狀態切回 Locked：

| 觸發 | 說明 |
|------|------|
| **30 分鐘閒置** | 超過 30 分鐘沒有操作，自動鎖定 |
| **切換目錄** | 透過目錄選單切換到不同目錄時 |
| **重啟 Bot** | Bot 進程重啟後，所有 session 都會回到 Locked |
| **退出命令行** | 從 Shell 模式退回 Claude 模式時 |

### 安全設計

System prompt 中**不提及 unlock 機制**，這是刻意設計：

- 防止使用者透過提示詞注入讓 Claude 自行解鎖
- Claude 不知道 unlock 功能的存在，無法被誘導繞過權限

---

## 12. 刪除保護

刪除操作分為兩個保護層級：

### 硬刪除

`rm`、`rmdir`、`unlink`、`shred` — **每次都要求密碼**，即使目前狀態是 Unlocked，也無法透過自動允許繞過。這些操作會永久刪除資料，不可逆。

### 軟刪除

`mv`（移動/重新命名）— 首次使用時需要密碼確認，但之後**精確匹配自動允許**有效（即完全相同的 mv 指令可以自動通過）。

這層保護確保即使在 Unlocked 狀態下，也不會因為手滑或 Claude 的錯誤判斷而誤刪重要資料。

---

## 13. 檔案上傳

在 Telegram 中直接傳送檔案給 Bot，Bot 會下載後讓 Claude 分析。

### 支援的檔案類型

| 類型 | 範例 | 處理方式 |
|------|------|---------|
| **文件** | PDF、程式碼、文字檔 | 下載後 Claude 讀取分析 |
| **圖片** | 截圖、照片 | Claude 進行視覺分析 |
| **壓縮檔** | ZIP、tar.gz 等 | Claude 解壓縮後分析內容 |

### 使用方式

1. 在 Telegram 對話中直接傳送檔案
2. 可選：附加說明文字（caption）提供額外上下文
3. Bot 自動下載到 `.dev-helper/uploads/`（每個檔案有獨立子目錄，避免衝突）
4. Claude 接收檔案並進行分析

---

## 14. Thinking 動畫

當 Claude 正在思考時，Bot 會顯示動態載入動畫：

- 動畫在 Claude 開始處理請求時出現
- Claude 回覆後，動畫自動消除
- 提供視覺回饋，讓你知道 Bot 正在運作中，不是卡住了

這在手機端特別有用 — 你不需要盯著螢幕猜測 Claude 是否還在處理。

---

## 15. Auto Git Commit 與 Rewind/Redo

### Auto Git Commit

Claude 完成檔案修改後，Bot 可以自動提交 Git commit：

- 自動偵測檔案變更
- 生成有意義的 commit message
- 自動執行 `git add` + `git commit`

### Rewind

使用 `/rewind` 回退到上一個 commit：

- 撤銷 Claude 最近一次的修改
- 等同於 `git reset` 到前一個 commit
- 適合 Claude 的修改不符合預期時快速回退

### Redo

使用 `/redo` 重做上一次被 rewind 的操作：

- 取消 rewind，恢復到 rewind 之前的狀態
- 只有在剛執行過 `/rewind` 後才有效

### 工作流程

```
你：「幫我重構這個函式」
Claude：（修改檔案 + auto commit）
你：（看了結果不滿意）
你：/rewind
Bot：已回退到上一個 commit
你：「用另一個方式重構」
Claude：（重新修改 + auto commit）
```

---

## 16. Session 管理

### Bot Session

Bot 在 `.dev-helper/sessions/` 目錄下管理自己的對話歷史：

- 每個 session 儲存為 JSON 檔案
- 包含對話建立時間、訊息數量、主題摘要
- Claude `-p` 模式結束時會清除原生 session，但 Bot 的 session 不受影響

### 桌面端 Session 匯入

Bot 可以讀取 `~/.claude/projects/` 下的 JSONL 檔案（桌面端互動式 Claude Code 產生的 session）：

- 自動掃描桌面端的 session 檔案
- 與 Bot 自身的 session 混合
- 按時間排序顯示
- 在 Telegram 中預覽桌面端的對話歷史

### 恢復對話

點擊「恢復對話」按鈕時：

1. 列出該目錄下的所有 session（Bot + 桌面端合併，按時間排序）
2. 選擇一個 session
3. 預覽內容：主題摘要、最後的問題、最後的回答
4. 確認後恢復 — Bot 將歷史紀錄注入 Claude 的 system prompt 作為上下文

---

## 17. 手機與電腦切換

Bot 和終端機直接跑的 Claude 是獨立的。可以輪流使用，但不建議同時操作同一目錄。

### 從手機切到電腦

```bash
# 停止 Bot（避免衝突）
systemctl --user stop dev-helper.service

# 在終端機直接使用 Claude Code
claude
```

### 從電腦切回手機

```bash
# 退出終端機的 Claude Code（Ctrl+C 或 /exit）

# 重啟 Bot
systemctl --user start dev-helper.service

# 在 Telegram 發 /start 繼續
```

### 提示

- 不需要每次都停止/啟動服務。只要不操作同一個目錄，通常不會衝突
- Bot 的對話歷史獨立儲存，不影響終端機的 Claude sessions
- 桌面端的 session 會自動出現在 Bot 的「恢復對話」列表中

---

## 18. iOS 捷徑（Siri 語音觸發）

### 一鍵打開 Bot 對話

建立 iOS 捷徑，動作只有一個：

```
打開 URL: tg://resolve?domain=你的bot_username
```

加入主畫面，點一下直接開啟 Bot 對話。

### Siri 語音發送訊息

建立捷徑「問 Claude」：

```
1. 聽寫文字 -> 存入變數 msg
2. 取得 URL 內容（POST）
   URL: https://api.telegram.org/bot<你的TOKEN>/sendMessage
   Headers: Content-Type: application/json
   Body: {"chat_id": "<你的TelegramID>", "text": "[msg]"}
3. 朗讀：「已送出，請查看 Telegram」
```

說「嘿 Siri，問 Claude」就能語音輸入。Claude 的回覆會透過 Telegram 推播通知送達。

> **注意**：使用前需要先在 Telegram 對 Bot 發送 `/start` 並選好工作目錄，否則 Bot 收到訊息後會回覆目錄選單。

> **提示**：同樣的 `sendMessage` API 方式也適用於 Android 的 Tasker 或其他自動化 App。

---

## 19. 安全性

### 存取控制

- **Allowlist 模式** — 只有 `access.json` 中列出的 Telegram ID 可以互動
- **Static 模式** — `.env` 中設定 `TELEGRAM_ACCESS_MODE=static`，啟動後名單鎖定
- 未授權訊息靜默丟棄，不回應、不報錯、不暴露 Bot 存在

### 權限鎖定

- scrypt hash 密碼保護
- 30 分鐘閒置自動鎖定
- 硬刪除操作永遠需要密碼，軟刪除首次需要密碼後可精確匹配自動允許
- 詳見 [權限系統](#11-權限系統) 和 [刪除保護](#12-刪除保護)

### Token 安全

- Bot Token 存在 `.env` 中，設定 `chmod 600`
- **絕對不要**把 `.env` 提交到 git。在 `.gitignore` 中加入：

```
.dev-helper/.env
.dev-helper/sessions/
```

- Token 洩漏時，立即透過 @BotFather `/revoke` 撤銷並重新產生

### Bot 命名

- Telegram Bot 可被全域搜尋，使用通用名稱
- 避免包含 `claude`、`ai`、`assistant`、`gpt`、`llm`
- 好的範例：`build_stat_bot`、`my_devtools_bot`

### 檔案系統隔離

- Bot spawn Claude 時使用 `--allowedTools Bash,Read,Write,Edit,Glob,Grep`，可進一步限縮
- `system-prompt.txt` 指示 Claude 只在特定目錄內操作
- `index.js` 中的 `safePath()` 函式防止目錄選單逃逸到 `DEV_ROOT` 以外
- 注意：Claude CLI 本身不強制目錄沙箱，system prompt 的限制是建議性的。Telegram allowlist 才是真正的安全邊界

### 共用主機注意

如果多人共用同一個 Linux 帳號：

- `ps aux` 可以看到 bot 和 claude 進程
- `systemctl --user list-units` 可以看到服務名稱
- 建議使用通用服務名稱（如 `dev-helper`）和隱藏目錄（`.dev-helper`）
- **真正的安全防線是 Telegram allowlist** — 沒有你的 Telegram 帳號就無法操作 Bot

### 關閉遠端存取

```bash
# 停止服務
systemctl --user stop dev-helper.service

# 也取消開機自動啟動
systemctl --user disable dev-helper.service

# 服務卡住時強制殺掉
pkill -f "node index.js"

# 恢復
systemctl --user enable --now dev-helper.service
```

---

## 20. 常見錯誤排除

### 409 Conflict

```
GrammyError: Call to 'getUpdates' failed! (409: Conflict: terminated by other getUpdates request)
```

**原因**：有另一個進程在用同一個 Bot Token 做 polling。最常見的情況是 Claude Code 安裝了 Telegram 插件，spawn 出的 claude 子進程會自動載入該插件。

**排除**：

```bash
# 1. 停止服務
systemctl --user stop dev-helper.service

# 2. 殺掉所有可能在 polling 的進程
pkill -f "bun server.ts"
pkill -f "node index.js"

# 3. 等待 Telegram API 釋放連線
sleep 10

# 4. 重新啟動
systemctl --user start dev-helper.service
```

**根本解決**：確保 spawn claude 時帶有 `--mcp-config '{"mcpServers":{}}' --strict-mcp-config` 阻止插件載入。

### Not Logged In

```
[claude stderr] Not logged in - Please run /login
```

**原因**：spawn claude 時用了 `--bare` flag，跳過認證載入。

**解決**：不要用 `--bare`。改用 `--mcp-config '{"mcpServers":{}}' --strict-mcp-config`。

### Invalid MCP Configuration

```
Error: Invalid MCP configuration: mcpServers: Does not adhere to MCP server configuration schema
```

**原因**：`--mcp-config` 的 JSON 格式不正確。

**解決**：

```
正確：--mcp-config '{"mcpServers":{}}'
錯誤：--mcp-config '{}'
```

### Session 消失

**現象**：使用 `--resume` 恢復對話時，session 不存在。

**原因**：`claude -p`（print mode）結束時自動清除 session 資料。

**解決**：Bot 自行管理對話歷史在 `.dev-helper/sessions/`，不依賴 Claude 原生 session。恢復對話時將歷史注入 system prompt 作為上下文。

### Callback Data 超過 64 Bytes

**現象**：Telegram 按鈕點擊無反應或報錯。

**原因**：Telegram InlineKeyboard 的 callback data 有 64 bytes 上限。

**解決**：使用短前綴 + 相對路徑：

| 前綴 | 用途 | 範例 |
|------|------|------|
| `n:` | 導航到目錄 | `n:subdir/nested` |
| `s:` | 在目錄開始新 session | `s:subdir` |
| `r:` | 顯示目錄的恢復列表 | `r:subdir` |
| `f:` | 顯示目錄檔案 | `f:subdir` |
| `i:` | 預覽 session（8 字元 UUID 前綴） | `i:a1b2c3d4` |
| `y:` | 確認恢復 session | `y:a1b2c3d4` |

### Bot Crash 後 Session 消失

**現象**：Claude 啟動後 Bot crash、重啟後顯示「尚未選擇工作目錄」。

**原因**：活躍的 Claude 子進程引用在記憶體中，crash 後全部丟失。

**解決**：

1. `bot.catch()` 全域錯誤處理防止 crash
2. `startBot()` 的 409 重試邏輯
3. `--strict-mcp-config` 阻止 Telegram 插件（最常見的 crash 根因）
4. 對話歷史在 `.dev-helper/sessions/` 中持久化，可透過「恢復對話」找回

### 訊息靜默丟棄

**現象**：Bot 完全不回應。

**原因**：Telegram ID 不在 `access.json` 的 `allowFrom` 中。

**排除**：

1. 用 `@userinfobot` 確認你的 Telegram 數字 ID
2. 確認 `access.json` 中 ID 是字串格式（`["1234567890"]` 不是 `[1234567890]`）
3. 重啟服務：`systemctl --user restart dev-helper.service`

### Input Must Be Provided Through Stdin

```
Error: Input must be provided either through stdin or as a prompt argument when using --print
```

**原因**：headless 環境下使用 Claude `--channels` 模式時遇到。

**解決**：本手冊的方案（spawn `claude -p` + stream-json）不會遇到此問題。

---

## 21. 檔案結構

| 檔案 | 用途 | 建立者 |
|------|------|--------|
| `.dev-helper/.env` | Bot Token 和存取模式 | 你（Step 3） |
| `.dev-helper/access.json` | 存取控制名單 | 你（Step 4） |
| `.dev-helper/system-prompt.txt` | Claude 行為指令 | 你（Step 6） |
| `.dev-helper/start.sh` | 啟動腳本 | 你（Step 7） |
| `.dev-helper/bot/index.js` | Bot 主程式（grammy + claude spawn） | 你（Step 5） |
| `.dev-helper/bot/package.json` | Node.js 依賴宣告 | 你（Step 5） |
| `.dev-helper/bot/node_modules/` | 安裝的 npm 套件 | `npm install` |
| `.dev-helper/sessions/*.json` | Bot 管理的對話歷史 | Bot 自動建立 |
| `.dev-helper/uploads/` | 使用者上傳的檔案 | Bot 自動建立 |
| `.dev-helper/memory/` | 持久記憶檔案 | `/memory` 指令 |
| `~/.config/systemd/user/dev-helper.service` | systemd user service | 你（Step 8） |
| `~/.claude/projects/**/*.jsonl` | 桌面端 session 資料（唯讀匯入） | Claude Code 互動模式 |
| `templates/` | 模板原始檔案（供參考） | 本專案 |

---

## 22. FAQ

### 為什麼不用 Claude 內建的 --channels？

Claude Code CLI 有內建的 `--channels` 機制，但對於 Telegram Bot 場景有根本限制：

| 問題 | 說明 |
|------|------|
| **需要 TTY** | `--channels` 在 systemd 環境下沒有 TTY，需要 `script` 指令模擬 |
| **Session 自動清除** | `claude -p` 結束時清除 session 資料 |
| **插件衝突** | 安裝 Telegram 插件的話會和 Bot 的 polling 衝突（409） |
| **缺乏 UI** | 沒有 InlineKeyboard、目錄選單等互動元素 |
| **沒有存取控制** | 需要自行實作 |

自建 Bot 方案避免了以上所有問題，同時提供完整的 UI、權限管理、session 管理。

### 可以多人共用一個 Bot 嗎？

可以。在 `allowFrom` 加入多個 Telegram ID。每個用戶有獨立的 session（以 Telegram chat ID 區分）。但所有用戶共用同一個 Linux 帳號和檔案權限。本手冊以單人設定為主。

### 可以在共用主機上使用嗎？

可以，但要注意同帳號的其他用戶可以透過 `ps`、`systemctl`、檔案系統看到 Bot。真正的安全防線是 Telegram allowlist — 沒有你的 Telegram 帳號就無法操作 Bot。

---

## License

MIT
