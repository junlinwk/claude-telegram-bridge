import { Bot, InlineKeyboard } from "grammy";
import { readFileSync, readdirSync, statSync, existsSync, writeFileSync, mkdirSync, createWriteStream } from "fs";
import { join, resolve, basename, extname } from "path";
import { spawn } from "child_process";
import { randomUUID } from "crypto";
import { pipeline } from "stream/promises";

// --- Config ---
const ENV_PATH = join(import.meta.dirname, "..", ".env");
const envContent = readFileSync(ENV_PATH, "utf-8");
const BOT_TOKEN = envContent.match(/TELEGRAM_BOT_TOKEN=(.+)/)?.[1]?.trim();
if (!BOT_TOKEN) throw new Error("Missing TELEGRAM_BOT_TOKEN in .env");

const ACCESS_PATH = join(import.meta.dirname, "..", "access.json");
const access = JSON.parse(readFileSync(ACCESS_PATH, "utf-8"));
const ALLOWED_IDS = new Set(access.allowFrom.map(Number));

const PROJECT_ROOT = process.env.PROJECT_ROOT || resolve(import.meta.dirname, "..", "..");
const PROJECT_DISPLAY_NAME = process.env.PROJECT_DISPLAY_NAME || basename(PROJECT_ROOT);
const CLAUDE_BIN = process.env.CLAUDE_BIN || `${process.env.HOME}/.local/bin/claude`;
const BUN_BIN_DIR = process.env.BUN_BIN_DIR || `${PROJECT_ROOT}/.bun/bin`;
const DEV_ROOT = PROJECT_ROOT;
const SYSTEM_PROMPT_PATH = join(import.meta.dirname, "..", "system-prompt.txt");
const BOT_SESSIONS_DIR = join(import.meta.dirname, "..", "sessions");
const UPLOADS_DIR = join(import.meta.dirname, "..", "uploads");
const MEMORY_DIR = join(import.meta.dirname, "..", "memory");

mkdirSync(BOT_SESSIONS_DIR, { recursive: true });
mkdirSync(UPLOADS_DIR, { recursive: true });
mkdirSync(MEMORY_DIR, { recursive: true });

// --- Reply Keyboards ---
import { Keyboard } from "grammy";

const CLAUDE_REPLY_KB = new Keyboard()
  .text("🔐 Perm").text("📦 Compact").text("📝 Edit")
  .row()
  .text("🧠 Memory").text("🗑 Clear").text("📋 Plan")
  .resized().oneTime(true).persistent();

const SHELL_REPLY_KB = new Keyboard()
  .text("🔒 Lock").text("🔓 Unlock").text("👋 Exit")
  .resized().oneTime(true).persistent();

// Map reply keyboard text to commands
const REPLY_KB_MAP = {
  "🔐 Perm": "/perm", "📦 Compact": "/compact", "📝 Edit": "/edit",
  "🧠 Memory": "/memory", "🗑 Clear": "/clear", "📋 Plan": "/plan",
  "🔒 Lock": "/lock", "🔓 Unlock": "/unlock", "👋 Exit": "/exit",
};

// --- State ---
const userSessions = new Map();
// session: { proc, cwd, ready, botSession, costUsd, model, startedAt, mode, allowedPatterns }
// mode: "edit-safe" (default) | "edit-auto" | "plan"
// allowedPatterns: Set of patterns auto-allowed this session (e.g. "Read:*", "Bash:ls*", "Bash:cat*")

// Shell mode state per chat
const shellStates = new Map();
// shellState: { active: bool, cwd: string, _awaitingPassword: bool }

// Global permission state per chat (shared across Claude & shell modes)
const permStates = new Map();
// permState: { unlocked: bool, lastActivity: number }

const JAIL_ROOT = resolve(DEV_ROOT, ".."); // Prjs107/
const LOCK_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes

function getPermState(chatId) {
  let p = permStates.get(chatId);
  if (!p) { p = { unlocked: false, lastActivity: Date.now() }; permStates.set(chatId, p); }
  // Auto-lock after 30 min idle
  if (p.unlocked && Date.now() - p.lastActivity > LOCK_TIMEOUT_MS) {
    p.unlocked = false;
    console.log(`[perm:${chatId}] auto-locked (30min idle)`);
  }
  return p;
}

function touchActivity(chatId) {
  const p = getPermState(chatId);
  if (p.unlocked) p.lastActivity = Date.now();
}

function lockPerm(chatId) {
  const p = getPermState(chatId);
  p.unlocked = false;
}

function isUnlocked(chatId) {
  return getPermState(chatId).unlocked;
}

// --- Thinking animation ---
const thinkingStates = new Map(); // chatId -> { msgId, interval, dots }

async function startThinking(api, chatId) {
  stopThinking(chatId);
  try {
    const msg = await api.sendMessage(chatId, "🤔 Thinking.");
    let dots = 1;
    const interval = setInterval(async () => {
      dots = (dots % 3) + 1;
      try { await api.editMessageText(chatId, msg.message_id, `🤔 Thinking${".".repeat(dots)}`); } catch { }
    }, 1000);
    thinkingStates.set(chatId, { msgId: msg.message_id, interval });
  } catch { }
}

function stopThinking(chatId, api) {
  const t = thinkingStates.get(chatId);
  if (t) {
    clearInterval(t.interval);
    if (api) { api.deleteMessage(chatId, t.msgId).catch(() => { }); }
    thinkingStates.delete(chatId);
  }
}

// --- Auto git commit + rewind ---
function autoGitCommit(cwd, description) {
  return new Promise((res) => {
    const script = `cd "${cwd}" && git rev-parse --git-dir >/dev/null 2>&1 || git init -q && git add -A && git diff --cached --quiet && echo "NO_CHANGES" || git commit -q -m "auto: ${description.replace(/"/g, '\\"').slice(0, 100)}" --no-gpg-sign && git rev-parse HEAD`;
    const proc = spawn("bash", ["-c", script], { cwd, timeout: 10000, env: { ...process.env, GIT_AUTHOR_NAME: "tg-bot", GIT_AUTHOR_EMAIL: "bot@local", GIT_COMMITTER_NAME: "tg-bot", GIT_COMMITTER_EMAIL: "bot@local" } });
    let out = "";
    proc.stdout.on("data", d => out += d);
    proc.on("close", () => {
      const hash = out.trim().split("\n").pop();
      res(hash === "NO_CHANGES" ? null : hash);
    });
    proc.on("error", () => res(null));
  });
}

// rewindStack: chatId -> [hash, hash, ...] (for redo)
const rewindStack = new Map();

// Session ID lookup (short code -> full session ID) for callback data
const sessionLookup = new Map(); // shortCode -> fullSessionId

function gitRewind(cwd) {
  return new Promise((res) => {
    const script = `cd "${cwd}" && git rev-parse --git-dir >/dev/null 2>&1 && git rev-parse HEAD && git log --oneline -1 --format="%s" HEAD && git reset --hard HEAD~1 --quiet && git log --oneline -1 --format="%s" HEAD`;
    const proc = spawn("bash", ["-c", script], { cwd, timeout: 10000 });
    let out = "";
    proc.stdout.on("data", d => out += d);
    proc.on("close", (code) => {
      const lines = out.trim().split("\n");
      if (code === 0 && lines.length >= 3) {
        res({ ok: true, undoneHash: lines[0], undoneMsg: lines[1], currentMsg: lines[2] });
      } else {
        res({ ok: false });
      }
    });
    proc.on("error", () => res({ ok: false }));
  });
}

function gitRedo(cwd, hash) {
  return new Promise((res) => {
    const script = `cd "${cwd}" && git reset --hard ${hash} --quiet && git log --oneline -1 --format="%s" HEAD`;
    const proc = spawn("bash", ["-c", script], { cwd, timeout: 10000 });
    let out = "";
    proc.stdout.on("data", d => out += d);
    proc.on("close", (code) => res({ ok: code === 0, msg: out.trim() }));
    proc.on("error", () => res({ ok: false }));
  });
}

// --- Delete protection ---
const HARD_DELETE_CMDS = /\b(rm|rmdir|unlink|shred)\b/;  // Always require password, no exceptions
const SOFT_DELETE_CMDS = /\b(mv)\b/;                     // Require password, but exact-match auto-allow works

// Common commands that should be auto-lowercased (phone auto-capitalizes first letter)
const SHELL_MENU = [
  { command: "lock", description: "🔒 鎖定 / Lock" },
  { command: "unlock", description: "🔓 解鎖 / Unlock" },
  { command: "exit", description: "👋 退出命令行 / Exit shell" },
];

const CLAUDE_MENU = [
  { command: "start", description: "目錄選單 / Directory menu" },
  { command: "pwd", description: "當前目錄 / Current directory" },
  { command: "perm", description: "權限管理 / Lock/Unlock" },
  { command: "model", description: "切換模型 / Switch model" },
  { command: "edit", description: "編輯模式 / Edit mode (Safe/Auto)" },
  { command: "plan", description: "規劃模式 / Plan mode" },
  { command: "compact", description: "壓縮對話 / Compact history" },
  { command: "clear", description: "清除對話 / Clear history" },
  { command: "memory", description: "記憶管理 / Memory" },
  { command: "status", description: "當前狀態 / Status" },
  { command: "cost", description: "本次花費 / Cost" },
  { command: "rewind", description: "回退 / Undo last change" },
  { command: "redo", description: "重做 / Redo" },
  { command: "help", description: "指令列表 / Help" },
];

async function setMenuForUser(api, chatId, isShellMode) {
  const cmds = isShellMode ? SHELL_MENU : CLAUDE_MENU;
  await api.setMyCommands(cmds, { scope: { type: "chat", chat_id: chatId } }).catch(() => { });
}

const AUTO_LOWERCASE_CMDS = new Set(["ls", "cd", "pwd", "cat", "head", "tail", "grep", "find", "wc", "cp", "mv", "rm", "mkdir", "rmdir", "touch", "echo", "which", "whoami", "df", "du", "ps", "top", "kill", "chmod", "chown", "tar", "zip", "unzip", "git", "npm", "node", "python", "python3", "pip", "curl", "wget", "ssh", "scp", "man", "less", "more", "sort", "uniq", "diff", "file", "stat", "tree", "clear", "history", "env", "export", "source", "bash", "sh"]);
const SHELL_AUTH_PATH = join(import.meta.dirname, "..", ".shell-auth");

// --- Shell helpers ---
import { scrypt } from "crypto";

function verifyPassword(input) {
  if (!existsSync(SHELL_AUTH_PATH)) return false;
  const stored = readFileSync(SHELL_AUTH_PATH, "utf-8").trim();
  const [salt, hash] = stored.split(":");
  return new Promise((resolve) => {
    scrypt(input, salt, 32, (err, key) => {
      if (err) return resolve(false);
      resolve(key.toString("hex") === hash);
    });
  });
}

function isPathInJail(targetPath, jailRoot) {
  const resolved = resolve(targetPath);
  return resolved.startsWith(jailRoot);
}

async function executeShellCommand(command, cwd, locked, skipDeleteCheck = false) {
  // Auto-lowercase common commands
  const firstWord = command.match(/^(\S+)/)?.[1] || "";
  if (AUTO_LOWERCASE_CMDS.has(firstWord.toLowerCase()) && firstWord !== firstWord.toLowerCase()) {
    command = firstWord.toLowerCase() + command.slice(firstWord.length);
  }

  // Block delete commands — require password (handled by caller)
  if (!skipDeleteCheck && (HARD_DELETE_CMDS.test(command) || SOFT_DELETE_CMDS.test(command))) {
    return { output: "__DELETE_NEEDS_PASSWORD__", newCwd: cwd };
  }

  // Parse cd commands
  const cdMatch = command.match(/^cd\s+(.+)$/);

  if (cdMatch) {
    const target = cdMatch[1].trim().replace(/^["']|["']$/g, "");
    const newCwd = resolve(cwd, target);
    if (locked && !isPathInJail(newCwd, JAIL_ROOT)) {
      return { output: `🔒 LOCKED: Cannot navigate outside ${basename(JAIL_ROOT)}/\nUse /unlock to access other directories.`, newCwd: cwd };
    }
    if (!existsSync(newCwd)) {
      return { output: `cd: no such directory: ${target}`, newCwd: cwd };
    }
    return { output: `📂 ${newCwd}`, newCwd };
  }

  // For locked mode, block access to anything outside jail
  if (locked) {
    const resolved = resolve(cwd);
    if (!isPathInJail(resolved, JAIL_ROOT)) {
      return { output: `🔒 LOCKED: Current directory is outside ${basename(JAIL_ROOT)}/. Use /lock to reset.`, newCwd: JAIL_ROOT };
    }

    // Block absolute paths outside jail
    const absPathMatch = command.match(/(?:^|\s|=|")(\/[^\s"'|;&]+)/g);
    if (absPathMatch) {
      for (const m of absPathMatch) {
        const p = m.trim().replace(/^["=]/, "");
        if (!isPathInJail(p, JAIL_ROOT) && p !== "/dev/null") {
          return { output: `🔒 BLOCKED: path "${p}" is outside ${basename(JAIL_ROOT)}/\nUse /unlock to access external paths.`, newCwd: cwd };
        }
      }
    }

    // Block ../ traversal that escapes jail
    const relPaths = command.match(/\.\.[\\/]/g);
    if (relPaths) {
      // Simulate: resolve the .. from cwd and check
      const testPath = resolve(cwd, command.match(/((?:\.\.[\\/])+[^\s]*)/)?.[1] || "..");
      if (!isPathInJail(testPath, JAIL_ROOT)) {
        return { output: `🔒 BLOCKED: "../" would escape ${basename(JAIL_ROOT)}/\nUse /unlock to access external paths.`, newCwd: cwd };
      }
    }

    // Block dangerous commands that could bypass path restrictions
    const dangerous = /\b(chroot|nsenter|unshare|docker|sudo|su\s|ssh\s|scp\s|rsync\s.*[^:]\/|mount|ln\s+-s.*\/(?!home\/claude\/projects\/Prjs107))\b/;
    if (dangerous.test(command)) {
      return { output: `🔒 BLOCKED: command not allowed in locked mode.\nUse /unlock for full access.`, newCwd: cwd };
    }
  }

  return new Promise((resolve) => {
    const proc = spawn("bash", ["-c", command], {
      cwd,
      timeout: 30000,
      env: {
        ...(locked ? {} : process.env),
        HOME: locked ? JAIL_ROOT : (process.env.HOME || "/home/claude"),
        PATH: "/usr/local/bin:/usr/bin:/bin",
        LANG: process.env.LANG || "en_US.UTF-8",
      },
    });

    let stdout = "", stderr = "";
    proc.stdout.on("data", (d) => { stdout += d.toString(); });
    proc.stderr.on("data", (d) => { stderr += d.toString(); });
    proc.on("close", (code) => {
      let output = "";
      if (stdout.trim()) output += stdout.trim();
      if (stderr.trim()) output += (output ? "\n" : "") + stderr.trim();
      if (!output) output = code === 0 ? "(no output)" : `Exit code: ${code}`;
      // Truncate long output
      if (output.length > 3500) output = output.slice(0, 3500) + "\n... (truncated)";
      resolve({ output, newCwd: cwd });
    });
    proc.on("error", (e) => {
      resolve({ output: `Error: ${e.message}`, newCwd: cwd });
    });
  });
}

const MODE_PROMPTS = {
  "edit-safe": `
## CRITICAL: Tool Permission Protocol (MUST FOLLOW)
You are in EDIT MODE (Safe). Before using ANY tool (Bash, Read, Write, Edit, Glob, Grep), you MUST:
1. First, output ONLY a single line in this EXACT format: [TOOL_REQUEST:<tool_name>:<full_absolute_path_or_command>:<brief_description>]
2. Then STOP. Do NOT use the tool. Do NOT output anything else after this line.
3. Wait for the user to reply with "proceed" or "cancel".
4. If user says "proceed", then execute the tool and continue normally.
5. If user says "cancel", acknowledge and ask what to do instead.

IMPORTANT: Always include the FULL ABSOLUTE PATH in the tool request so the user can verify it stays within the allowed directory.

Examples:
- User: "list files" → You: [TOOL_REQUEST:Bash:/home/claude/projects/Prjs107/dev/E3:ls - list files]
- User: "read main.py" → You: [TOOL_REQUEST:Read:/home/claude/projects/Prjs107/dev/E3/main.py:read file]
- User: "edit config" → You: [TOOL_REQUEST:Edit:/home/claude/projects/Prjs107/dev/E3/config.json:modify config]

NEVER skip this. NEVER use a tool without [TOOL_REQUEST:...] first. One tool at a time.

## PATH RESTRICTION
You MUST NEVER access, read, write, or execute anything outside of /home/claude/projects/Prjs107/.
If the user asks you to access something outside this path, REFUSE and explain why.
`,
  "edit-auto": "", // No restriction, tools auto-execute
  "plan": `
## CRITICAL: Plan Mode (MUST FOLLOW)
You are in PLAN MODE. You must NEVER use any tools (Bash, Read, Write, Edit, Glob, Grep).
Instead, analyze the user's request and provide a detailed plan of what you WOULD do:
- List the steps you would take
- Describe which tools you would use and why
- Identify potential risks or issues
- Ask clarifying questions if needed

When you output your plan, format it clearly with numbered steps.
Do NOT execute anything. Only plan and explain.
`,
};

const MODE_LABELS = {
  "edit-safe": "🔐 Edit (Safe)",
  "edit-auto": "🔓 Edit (Auto)",
  "plan": "📋 Plan",
};

// --- Helpers ---
function isAllowed(chatId) { return ALLOWED_IDS.has(chatId); }

function scanDir(dirPath, showHidden = false) {
  try {
    const entries = readdirSync(dirPath, { withFileTypes: true })
      .filter(e => showHidden || !e.name.startsWith("."))
      .sort((a, b) => {
        if (a.isDirectory() && !b.isDirectory()) return -1;
        if (!a.isDirectory() && b.isDirectory()) return 1;
        return a.name.localeCompare(b.name);
      });
    return { dirs: entries.filter(e => e.isDirectory()), files: entries.filter(e => !e.isDirectory()) };
  } catch { return { dirs: [], files: [] }; }
}

function relativePath(absPath) { return absPath.replace(DEV_ROOT, "dev"); }
function toRel(absPath) { return absPath.replace(DEV_ROOT + "/", "").replace(DEV_ROOT, ""); }
function safePath(p) {
  const resolved = resolve(DEV_ROOT, p);
  return resolved.startsWith(DEV_ROOT) ? resolved : null;
}

// --- Bot Session Management ---
const CLAUDE_PROJECTS_DIR = join(process.env.HOME || "/home/claude", ".claude", "projects");

// Encode a real path to Claude's project dir name: / → -, _ → -
function encodeCwdToProjectDir(cwd) {
  return cwd.replace(/\//g, "-").replace(/_/g, "-");
}

// Parse a JSONL file to extract session summary
function parseJsonlSession(filePath) {
  try {
    const content = readFileSync(filePath, "utf-8");
    const lines = content.trim().split("\n").filter(l => l.trim());
    const history = [];
    for (const line of lines) {
      try {
        const d = JSON.parse(line);
        if (d.type === "user" && d.message?.role === "user") {
          const c = d.message.content;
          const text = typeof c === "string" ? c : Array.isArray(c) ? c.filter(x => x.type === "text").map(x => x.text).join("") : "";
          if (text) history.push({ role: "user", content: text });
        } else if (d.type === "assistant" && d.message?.role === "assistant") {
          const c = d.message.content;
          const text = typeof c === "string" ? c : Array.isArray(c) ? c.filter(x => x.type === "text").map(x => x.text).join("") : "";
          if (text) history.push({ role: "assistant", content: text });
        }
      } catch {}
    }
    return history;
  } catch { return []; }
}

function getSessionsForDir(dirPath) {
  const results = [];

  // 1. Bot's own sessions (.dev-helper/sessions/)
  if (existsSync(BOT_SESSIONS_DIR)) {
    for (const f of readdirSync(BOT_SESSIONS_DIR).filter(f => f.endsWith(".json"))) {
      try {
        const data = JSON.parse(readFileSync(join(BOT_SESSIONS_DIR, f), "utf-8"));
        if (data.cwd === dirPath && data.history?.length > 0) {
          results.push({ sessionId: data.id, name: data.name || basename(dirPath), startedAt: data.startedAt, messageCount: data.history.length, source: "bot" });
        }
      } catch {}
    }
  }

  // 2. Claude desktop sessions (~/.claude/projects/<encoded-dir>/*.jsonl)
  const encodedDir = encodeCwdToProjectDir(dirPath);
  const claudeProjectPath = join(CLAUDE_PROJECTS_DIR, encodedDir);
  if (existsSync(claudeProjectPath)) {
    for (const f of readdirSync(claudeProjectPath).filter(f => f.endsWith(".jsonl"))) {
      try {
        const fp = join(claudeProjectPath, f);
        const stat = statSync(fp);
        const sessionId = f.replace(".jsonl", "");
        // Quick peek: count lines for message estimate
        const content = readFileSync(fp, "utf-8");
        const msgCount = content.split("\n").filter(l => {
          try { const d = JSON.parse(l); return d.type === "user" || d.type === "assistant"; } catch { return false; }
        }).length;
        if (msgCount > 0) {
          // Get first user message as summary
          const firstUser = content.split("\n").find(l => { try { return JSON.parse(l).type === "user"; } catch { return false; } });
          let summary = "";
          if (firstUser) {
            const d = JSON.parse(firstUser);
            const c = d.message?.content;
            summary = (typeof c === "string" ? c : Array.isArray(c) ? c.filter(x => x.type === "text").map(x => x.text).join("") : "").slice(0, 40);
          }
          results.push({
            sessionId: `jsonl:${encodedDir}:${sessionId}`,
            name: summary || basename(dirPath),
            startedAt: stat.mtimeMs,
            messageCount: msgCount,
            source: "desktop",
          });
        }
      } catch {}
    }
  }

  results.sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
  return results;
}

function loadBotSession(sessionId) {
  // Handle JSONL sessions (desktop)
  if (sessionId.startsWith("jsonl:")) {
    const parts = sessionId.split(":");
    const encodedDir = parts[1];
    const fileId = parts.slice(2).join(":");
    const fp = join(CLAUDE_PROJECTS_DIR, encodedDir, `${fileId}.jsonl`);
    const history = parseJsonlSession(fp);
    if (history.length === 0) return null;
    // Decode dir to get cwd
    const cwd = "/" + encodedDir.replace(/^-/, "").replace(/-/g, "/");
    // Try to find real path by checking if any variant exists
    const userMsgs = history.filter(m => m.role === "user");
    const summary = userMsgs.slice(0, 3).map(m => m.content.slice(0, 30)).join(" / ");
    return { id: sessionId, cwd, name: basename(cwd), startedAt: statSync(fp).mtimeMs, summary, history };
  }

  const fp = join(BOT_SESSIONS_DIR, `${sessionId}.json`);
  if (!existsSync(fp)) return null;
  try { return JSON.parse(readFileSync(fp, "utf-8")); } catch { return null; }
}

function saveBotSession(data) {
  writeFileSync(join(BOT_SESSIONS_DIR, `${data.id}.json`), JSON.stringify(data, null, 2));
}

function createBotSession(cwd) {
  const data = { id: randomUUID(), cwd, name: basename(cwd), startedAt: Date.now(), summary: "", history: [] };
  saveBotSession(data);
  return data;
}

function updateSummary(botSession) {
  const userMsgs = botSession.history.filter(m => m.role === "user").map(m => m.content);
  if (userMsgs.length === 0) return;
  botSession.summary = userMsgs.slice(0, 3).map(m => m.slice(0, 30).replace(/\n/g, " ")).join(" / ");
}

function formatSessionTime(ts) {
  if (!ts) return "?";
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

// --- Keyboard Builders ---
function buildDirKeyboard(dirPath, showHidden = false) {
  const { dirs, files } = scanDir(dirPath, showHidden);
  const hiddenCount = showHidden ? 0 : scanDir(dirPath, true).dirs.length + scanDir(dirPath, true).files.length - dirs.length - files.length;
  const rel = toRel(dirPath);
  const kb = new InlineKeyboard();
  for (const d of dirs) kb.text(`📁 ${d.name}`, `n:${rel ? rel + "/" + d.name : d.name}`).row();
  if (files.length > 0) kb.text(`📄 其他檔案 (${files.length})`, `f:${showHidden ? "1" : "0"}:${rel}`).row();
  if (dirPath !== DEV_ROOT) kb.text("⬆️ 上一層", `n:${toRel(resolve(dirPath, ".."))}`);
  if (!showHidden && hiddenCount > 0) kb.text(`隱藏檔 (${hiddenCount})`, `h:${rel}`);
  else if (showHidden) kb.text("隱藏", `nh:${rel}`);
  kb.row();
  kb.text("🔄 恢復對話", `r:${rel}`);
  kb.text("✅ 新對話", `s:${rel}`);
  return kb;
}

function buildFilesKeyboard(dirPath, showHidden = false) {
  const { files } = scanDir(dirPath, showHidden);
  const fileList = files.map(f => {
    try {
      const size = statSync(join(dirPath, f.name)).size;
      const sizeStr = size < 1024 ? `${size}B` : size < 1048576 ? `${(size / 1024).toFixed(1)}KB` : `${(size / 1048576).toFixed(1)}MB`;
      return `${f.name} (${sizeStr})`;
    } catch { return f.name; }
  });
  const kb = new InlineKeyboard();
  kb.text("⬅️ 返回", `n:${toRel(dirPath)}`);
  return { kb, fileList };
}

function buildResumeKeyboard(dirPath, sessionsList) {
  const rel = toRel(dirPath);
  const kb = new InlineKeyboard();
  const shown = sessionsList.slice(0, 5);
  for (let idx = 0; idx < shown.length; idx++) {
    const s = shown[idx];
    const msgs = s.messageCount || 0;
    const shortCode = String(idx);
    sessionLookup.set(shortCode, s.sessionId);
    kb.text(`💬 ${s.name} (${formatSessionTime(s.startedAt)}, ${msgs}則)`, `i:${shortCode}`).row();
  }
  kb.text("🆕 開新對話", `s:${rel}`).row();
  kb.text("⬅️ 返回", `n:${rel}`);
  return kb;
}

// --- Claude Process Management ---
function killSession(chatId) {
  const s = userSessions.get(chatId);
  if (s?.proc) {
    try { s.proc.kill("SIGINT"); } catch { }
    setTimeout(() => { try { s.proc.kill("SIGKILL"); } catch { } }, 3000);
    userSessions.delete(chatId);
  }
}

async function startClaudeAndNotify(chatId, cwd, api, { resumeBotSession, model, mode = "edit-safe" } = {}) {
  killSession(chatId);
  lockPerm(chatId); // Auto-lock on every new/restart/switch

  let systemPrompt;
  try { systemPrompt = readFileSync(SYSTEM_PROMPT_PATH, "utf-8"); }
  catch { systemPrompt = "你是 Claude Code 助手。使用繁體中文回覆。簡潔明瞭。"; }
  systemPrompt += `\n\n當前工作目錄：${cwd}\n你正在此目錄下工作，所有相對路徑都基於此目錄。`;
  systemPrompt += `\n\n記憶目錄：${MEMORY_DIR}\n你可以用 Read/Write 工具讀寫這個目錄下的檔案來存取記憶。`;

  if (MODE_PROMPTS[mode]) systemPrompt += MODE_PROMPTS[mode];

  const botSession = resumeBotSession || createBotSession(cwd);
  if (botSession.history.length > 0) {
    const recent = botSession.history.slice(-20);
    const historyText = recent.map(m => `${m.role === "user" ? "用戶" : "Claude"}: ${m.content.slice(0, 300)}`).join("\n");
    systemPrompt += `\n\n## 之前的對話紀錄（請參考上下文）\n${historyText}`;
  }

  const toolsByMode = {
    "edit-safe": "Bash,Read,Write,Edit,Glob,Grep",
    "edit-auto": "Bash,Read,Write,Edit,Glob,Grep",
    "plan": "Read,Glob,Grep",  // Plan mode: read-only, no execution
  };

  const args = [
    "-p",
    "--output-format", "stream-json",
    "--input-format", "stream-json",
    "--verbose",
    "--mcp-config", '{"mcpServers":{}}',
    "--strict-mcp-config",
    "--allowedTools", toolsByMode[mode] || "Read,Glob,Grep",
    "--system-prompt", systemPrompt,
  ];

  if (model) args.push("--model", model);

  const isResume = !!resumeBotSession;
  const useModel = model || "default";
  console.log(`[startClaude] cwd=${cwd} resume=${isResume} history=${botSession.history.length} model=${useModel}`);

  const proc = spawn(CLAUDE_BIN, args, {
    cwd,
    env: {
      ...process.env,
      HOME: process.env.HOME,
      PATH: `${resolve(CLAUDE_BIN, "..")}:${BUN_BIN_DIR}:/usr/local/bin:/usr/bin:/bin`,
    },
    stdio: ["pipe", "pipe", "pipe"],
  });

  const session = { proc, cwd, ready: false, botSession, costUsd: 0, model: useModel, startedAt: Date.now(), mode, allowedPatterns: new Set() };
  userSessions.set(chatId, session);

  let buffer = "";

  proc.stdout.on("data", (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.type === "result") {
          stopThinking(chatId, api);
          if (msg.total_cost_usd) session.costUsd = msg.total_cost_usd;
          const text = (msg.result || "").trim();
          if (text) {
            const toolMatch = text.match(/\[TOOL_REQUEST:([^\]]+)\]/);
            if (session.mode === "edit-safe" && toolMatch) {
              const toolDesc = toolMatch[1];
              const cleanText = text.replace(/\[TOOL_REQUEST:[^\]]+\]/, "").trim();
              if (cleanText) sendToTelegram(api, chatId, cleanText);

              // Hard delete (rm/rmdir/unlink/shred) — ALWAYS require password, no auto-allow
              if (HARD_DELETE_CMDS.test(toolDesc)) {
                api.sendMessage(chatId, `🗑️ DELETE: ${toolDesc}\n🔑 請輸入密碼：`).catch(() => {});
                const perm = getPermState(chatId);
                perm._awaitingDeleteConfirm = toolDesc;
                return;
              }
              // Soft delete (mv) — require password unless exact-match auto-allowed
              if (SOFT_DELETE_CMDS.test(toolDesc)) {
                if (matchesAllowedPattern(toolDesc, session.allowedPatterns)) {
                  sendToClaude(chatId, "proceed");
                  api.sendMessage(chatId, `✅ Auto: ${toolDesc.slice(0, 60)}`).catch(() => {});
                } else {
                  api.sendMessage(chatId, `📦 MV: ${toolDesc}\n🔑 請輸入密碼：`).catch(() => {});
                  const perm = getPermState(chatId);
                  perm._awaitingDeleteConfirm = toolDesc;
                }
                return;
              }

              // Auto-check: if locked and path is outside jail, auto-deny
              const pathInRequest = toolDesc.match(/\/(home|tmp|etc|usr|var|opt|root)\S*/)?.[0];
              if (!isUnlocked(chatId) && pathInRequest && !isPathInJail(pathInRequest, JAIL_ROOT)) {
                api.sendMessage(chatId, `🔒 DENIED: "${pathInRequest}" outside ${basename(JAIL_ROOT)}/`).catch(() => {});
                const denyMsg = JSON.stringify({ type: "user", message: { role: "user", content: "DENIED. Path outside allowed directory." } });
                try { session.proc.stdin.write(denyMsg + "\n"); } catch {}
              }
              // Auto-allow if matches a pre-approved pattern
              else if (matchesAllowedPattern(toolDesc, session.allowedPatterns)) {
                sendToClaude(chatId, "proceed");
                api.sendMessage(chatId, `✅ Auto: ${toolDesc.slice(0, 60)}`).catch(() => {});
              }
              // Show permission buttons with smart options
              else {
                const tool = toolDesc.split(":")[0]?.trim() || "?";
                // Shorten the full description for the "allow exact" button
                const shortDesc = toolDesc.length > 30 ? toolDesc.slice(0, 27) + "..." : toolDesc;

                const kb = new InlineKeyboard();
                kb.text("✅ Allow", "perm:y").text("❌ Deny", "perm:n").row();
                // Left: allow this exact request pattern (won't ask again for same)
                // Right: allow all operations of this tool type
                kb.text(`✅ ${shortDesc}`, `perm:e`).text(`✅ ${tool} *`, `perm:t:${tool}`);
                api.sendMessage(chatId, `🔐 ${toolDesc}`, { reply_markup: kb }).catch(() => {});
              }
            } else {
              botSession.history.push({ role: "assistant", content: text, ts: Date.now() });
              updateSummary(botSession);
              saveBotSession(botSession);
              sendToTelegram(api, chatId, text);
              // Auto git commit after Claude responds
              autoGitCommit(cwd, text.slice(0, 60)).then(hash => {
                if (hash) console.log(`[git:${chatId}] auto-commit ${hash.slice(0, 8)}`);
              });
            }
          }
        }
      } catch { }
    }
  });

  proc.stderr.on("data", (chunk) => {
    const text = chunk.toString().trim();
    if (text) console.error(`[claude:${chatId}] ${text.slice(0, 200)}`);
  });

  proc.on("exit", (code) => {
    console.log(`[claude:${chatId}] exited code=${code}`);
    if (userSessions.get(chatId)?.proc === proc) userSessions.delete(chatId);
  });

  await new Promise(r => setTimeout(r, 2000));

  if (proc.exitCode !== null) {
    userSessions.delete(chatId);
    console.error(`[claude:${chatId}] died immediately, exitCode=${proc.exitCode}`);
    return false;
  }

  session.ready = true;
  const resumeText = isResume ? `恢復對話（${botSession.history.length}則紀錄）` : "全新對話";
  const modelInfo = model ? ` | Model: ${model}` : "";
  const modeLabel = MODE_LABELS[mode] || mode;
  await api.sendMessage(chatId, `✅ Claude Code 已啟動（${resumeText}${modelInfo}）\n📂 ${relativePath(cwd)}/\n${modeLabel}\n\n輸入 /help 查看可用指令。`, { reply_markup: CLAUDE_REPLY_KB });

  const initMsg = JSON.stringify({ type: "user", message: { role: "user", content: "你好，我回來了。請簡短確認你已就緒，不需要重複之前的對話內容。" } });
  try { proc.stdin.write(initMsg + "\n"); } catch { }

  return true;
}

function sendToClaude(chatId, text, api) {
  const s = userSessions.get(chatId);
  if (!s?.proc || s.proc.exitCode !== null) return false;
  s.botSession.history.push({ role: "user", content: text, ts: Date.now() });
  saveBotSession(s.botSession);
  const msg = JSON.stringify({ type: "user", message: { role: "user", content: text } });
  try {
    s.proc.stdin.write(msg + "\n");
    if (api) startThinking(api, chatId);
    return true;
  } catch { return false; }
}

async function sendToTelegram(api, chatId, text) {
  for (const chunk of splitMessage(text, 4000)) {
    try { await api.sendMessage(chatId, chunk); }
    catch (e) { console.error(`[telegram send error] ${e.message}`); }
  }
}

function splitMessage(text, maxLen) {
  if (text.length <= maxLen) return [text];
  const chunks = []; let remaining = text;
  while (remaining.length > 0) {
    let cut = remaining.lastIndexOf("\n", maxLen);
    if (cut <= 0) cut = maxLen;
    chunks.push(remaining.slice(0, cut));
    remaining = remaining.slice(cut).replace(/^\n/, "");
  }
  return chunks;
}

// --- File Download ---
async function downloadTelegramFile(bot, fileId, filename) {
  const file = await bot.api.getFile(fileId);
  const url = `https://api.telegram.org/file/bot${BOT_TOKEN}/${file.file_path}`;
  const subdir = join(UPLOADS_DIR, randomUUID().slice(0, 8));
  mkdirSync(subdir, { recursive: true });
  const localPath = join(subdir, filename);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed: ${res.status}`);
  await pipeline(res.body, createWriteStream(localPath));
  return localPath;
}

// --- Smart Permission Matching ---
// Pattern format: "Tool:pattern" e.g. "Bash:ls*", "Read:*", "Bash:cat*", "Edit:/path/to/dir/*"
function matchesAllowedPattern(toolDesc, allowedPatterns) {
  if (!allowedPatterns || allowedPatterns.size === 0) return false;
  // toolDesc format: "Tool:/path:description" or "Tool:command - description"
  const parts = toolDesc.split(":");
  const tool = parts[0]?.trim();
  const rest = parts.slice(1).join(":").trim();

  for (const pattern of allowedPatterns) {
    const [pTool, ...pRest] = pattern.split(":");
    const pMatch = pRest.join(":").trim();

    if (pTool === "*" || pTool === tool) {
      if (pMatch === "*") return true; // Allow all for this tool
      // Simple glob: * at end means prefix match
      if (pMatch.endsWith("*")) {
        const prefix = pMatch.slice(0, -1);
        if (rest.startsWith(prefix)) return true;
      }
      if (rest.includes(pMatch)) return true;
    }
  }
  return false;
}

function getFileType(filename) {
  const ext = extname(filename).toLowerCase();
  if ([".jpg", ".jpeg", ".png", ".gif", ".bmp", ".webp", ".svg", ".tiff"].includes(ext)) return "image";
  if ([".zip", ".tar", ".gz", ".tgz", ".bz2", ".xz", ".7z", ".rar"].includes(ext)) return "archive";
  if ([".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".csv"].includes(ext)) return "document";
  return "file";
}

// --- Slash Commands ---
const AVAILABLE_MODELS = ["sonnet", "opus", "haiku"];

async function handleSlashCommand(ctx, command, args) {
  const chatId = ctx.chat.id;
  const session = userSessions.get(chatId);

  switch (command) {
    case "/help": {
      const shell = shellStates.get(chatId);
      if (shell?.active) {
        return ctx.reply([
          "🖥️ 命令行模式指令：",
          "",
          "/pwd — 顯示當前目錄",
          "/lock — 鎖定（禁止離開 Prjs107/）",
          "/unlock — 解鎖（需密碼）",
          "/exit — 退出命令行模式（自動鎖定）",
          "",
          "直接輸入命令即可執行，如 ls, cat, git status 等",
        ].join("\n"));
      }
      const helpText = [
        "可用指令：",
        "",
        "/start — 目錄選單",
        "/pwd — 當前目錄 + 權限狀態",
        "/perm — 權限管理（鎖定/解鎖）",
        "/model — 切換模型（sonnet/opus/haiku）",
        "/edit — 編輯模式（Safe/Auto）",
        "/plan — 規劃模式（只規劃不執行）",
        "/compact — 壓縮對話歷史",
        "/clear — 清除對話歷史",
        "/memory — 記憶管理",
        "/status — 當前狀態",
        "/cost — 本次花費",
        "/rewind — 回退上一步操作",
        "/redo — 重做已回退的操作",
        "",
        "! — 進入命令行模式",
        "!命令 — 直接執行一條命令",
        "選單 / menu — 返回目錄選單",
        "📎 傳送檔案/圖片/壓縮檔讓 Claude 分析",
      ].join("\n");
      return ctx.reply(helpText);
    }

    case "/pwd": {
      const shell = shellStates.get(chatId);
      const cwd = shell?.cwd || session?.cwd || DEV_ROOT;
      const locked = shell ? !shell.unlocked : true;
      return ctx.reply(`📂 ${cwd}\n${locked ? "🔒 Locked" : "🔓 Unlocked"}`);
    }

    case "/lock": {
      lockPerm(chatId);
      const shell = shellStates.get(chatId);
      if (shell) shell.cwd = JAIL_ROOT;
      return ctx.reply(`🔒 已鎖定。所有模式（Claude + 命令行）限制在 ${basename(JAIL_ROOT)}/ 內。`);
    }

    case "/unlock": {
      if (isUnlocked(chatId)) return ctx.reply("🔓 已經是解鎖狀態。");
      const perm = getPermState(chatId);
      perm._awaitingPassword = true;
      return ctx.reply("🔑 請輸入密碼：");
    }

    case "/exit": {
      const shell = shellStates.get(chatId);
      if (!shell?.active) return ctx.reply("❌ 不在命令行模式。");
      shell.active = false;
      lockPerm(chatId); // Auto-lock on exit!
      await setMenuForUser(ctx.api, chatId, false);
      return ctx.reply("👋 已退出命令行模式，自動鎖定。\n回到 Claude 對話模式。", { reply_markup: CLAUDE_REPLY_KB });
    }

    case "/rewind":
    case "/undo": {
      if (!session) return ctx.reply("❌ 目前沒有活躍的 Claude 對話。");
      const result = await gitRewind(session.cwd);
      if (result.ok) {
        // Push to redo stack
        if (!rewindStack.has(chatId)) rewindStack.set(chatId, []);
        rewindStack.get(chatId).push(result.undoneHash);
        return ctx.reply(`⏪ 已回退\n撤銷：${result.undoneMsg}\n目前：${result.currentMsg}`);
      } else {
        return ctx.reply("❌ 沒有可回退的操作。");
      }
    }

    case "/redo": {
      if (!session) return ctx.reply("❌ 目前沒有活躍的 Claude 對話。");
      const stack = rewindStack.get(chatId);
      if (!stack || stack.length === 0) return ctx.reply("❌ 沒有可重做的操作。");
      const hash = stack.pop();
      const result = await gitRedo(session.cwd, hash);
      if (result.ok) {
        return ctx.reply(`⏩ 已重做\n恢復：${result.msg}`);
      } else {
        return ctx.reply("❌ 重做失敗。");
      }
    }

    case "/perm": {
      const unlocked = isUnlocked(chatId);
      const perm = getPermState(chatId);
      let msg = unlocked
        ? `🔓 目前狀態：已解鎖\n⏱️ 距自動鎖定：${Math.max(0, Math.ceil((LOCK_TIMEOUT_MS - (Date.now() - perm.lastActivity)) / 60000))} 分鐘`
        : `🔒 目前狀態：已鎖定\n所有操作限制在 ${basename(JAIL_ROOT)}/ 內`;
      const kb = new InlineKeyboard();
      if (unlocked) {
        kb.text("🔒 上鎖", "gperm:lock");
      } else {
        kb.text("🔓 解鎖", "gperm:unlock");
      }
      return ctx.reply(msg, { reply_markup: kb });
    }

    case "/status": {
      if (!session) return ctx.reply("❌ 目前沒有活躍的 Claude 對話。");
      const uptime = Math.floor((Date.now() - session.startedAt) / 1000);
      const mins = Math.floor(uptime / 60);
      const secs = uptime % 60;
      const msgs = session.botSession.history.length;
      const cost = session.costUsd.toFixed(4);
      const statusText = [
        "📊 當前狀態",
        "",
        `📂 目錄：${relativePath(session.cwd)}/`,
        `💬 訊息數：${msgs}`,
        `💰 本次花費：$${cost} USD`,
        `🤖 模型：${session.model}`,
        `⏱️ 運行時間：${mins}m ${secs}s`,
        `📋 模式：${MODE_LABELS[session.mode] || session.mode}`,
        `🟢 Claude：${session.ready ? "就緒" : "啟動中"}`,
      ].join("\n");
      return ctx.reply(statusText);
    }

    case "/cost": {
      if (!session) return ctx.reply("❌ 目前沒有活躍的 Claude 對話。");
      return ctx.reply(`💰 本次對話累計花費：$${session.costUsd.toFixed(4)} USD`);
    }

    case "/clear": {
      if (!session) return ctx.reply("❌ 目前沒有活躍的 Claude 對話。");
      const cwd = session.cwd;
      const model = session.model !== "default" ? session.model : undefined;
      await ctx.reply("🗑️ 清除對話歷史，重新啟動...");
      const ok = await startClaudeAndNotify(chatId, cwd, ctx.api, { model });
      if (!ok) await ctx.reply("⚠️ Claude 重新啟動失敗。", { reply_markup: buildDirKeyboard(cwd) });
      return;
    }

    case "/compact": {
      if (!session) return ctx.reply("❌ 目前沒有活躍的 Claude 對話。");
      const cwd = session.cwd;
      const model = session.model !== "default" ? session.model : undefined;
      const oldSession = session.botSession;

      // Create a compacted session with summarized history
      const compactSession = createBotSession(cwd);
      if (oldSession.history.length > 0) {
        const userMsgs = oldSession.history.filter(m => m.role === "user").map(m => m.content.slice(0, 50));
        const summary = `Previous conversation (${oldSession.history.length} messages) topics: ${userMsgs.slice(-5).join("; ")}`;
        compactSession.history.push({ role: "assistant", content: summary, ts: Date.now() });
        compactSession.summary = oldSession.summary;
        saveBotSession(compactSession);
      }

      await ctx.reply(`📦 壓縮對話（${oldSession.history.length}則 → 摘要），重新啟動...`);
      const ok = await startClaudeAndNotify(chatId, cwd, ctx.api, { resumeBotSession: compactSession, model });
      if (!ok) await ctx.reply("⚠️ Claude 重新啟動失敗。", { reply_markup: buildDirKeyboard(cwd) });
      return;
    }

    case "/model": {
      if (!args) {
        const current = session?.model || "default";
        return ctx.reply(`🤖 當前模型：${current}\n\n可用模型：${AVAILABLE_MODELS.join(", ")}\n\n用法：/model sonnet`);
      }
      const newModel = args.trim().toLowerCase();
      if (!AVAILABLE_MODELS.includes(newModel)) {
        return ctx.reply(`❌ 未知模型：${newModel}\n可用：${AVAILABLE_MODELS.join(", ")}`);
      }
      if (!session) return ctx.reply("❌ 目前沒有活躍的 Claude 對話。請先選擇目錄。");
      const cwd = session.cwd;
      const botSession = session.botSession;
      await ctx.reply(`🔄 切換模型為 ${newModel}，重新啟動...`);
      const ok = await startClaudeAndNotify(chatId, cwd, ctx.api, { resumeBotSession: botSession, model: newModel });
      if (!ok) await ctx.reply("⚠️ Claude 重新啟動失敗。", { reply_markup: buildDirKeyboard(cwd) });
      return;
    }

    case "/plan": {
      if (!session) return ctx.reply("❌ 目前沒有活躍的 Claude 對話。");
      if (session.mode === "plan") return ctx.reply("📋 已經在規劃模式了。用 /edit 切換回編輯模式。");
      const cwd = session.cwd;
      const mdl = session.model !== "default" ? session.model : undefined;
      await ctx.reply("📋 切換到規劃模式，重新啟動...\nClaude 只會規劃步驟，不會執行任何工具。");
      const ok = await startClaudeAndNotify(chatId, cwd, ctx.api, { resumeBotSession: session.botSession, model: mdl, mode: "plan" });
      if (!ok) await ctx.reply("⚠️ Claude 重新啟動失敗。", { reply_markup: buildDirKeyboard(cwd) });
      return;
    }

    case "/edit": {
      if (!session) return ctx.reply("❌ 目前沒有活躍的 Claude 對話。");
      // Show mode selection buttons
      const kb = new InlineKeyboard();
      kb.text("🔐 Safe（逐次確認）", "mode:edit-safe").row();
      kb.text("🔓 Auto（自動執行）", "mode:edit-auto");
      const current = MODE_LABELS[session.mode] || session.mode;
      return ctx.reply(`📝 選擇編輯模式：\n\n目前：${current}\n\n🔐 Safe — 每次工具使用都會彈出 Allow/Deny\n🔓 Auto — 工具自動執行，不需確認`, { reply_markup: kb });
    }

    case "/memory": {
      if (!session) return ctx.reply("❌ 目前沒有活躍的 Claude 對話。");
      // List memory files
      const memFiles = existsSync(MEMORY_DIR) ? readdirSync(MEMORY_DIR).filter(f => !f.startsWith(".")) : [];
      if (memFiles.length === 0) {
        sendToClaude(chatId, `User wants to use memory. The memory directory is ${MEMORY_DIR}. There are no memory files yet. Ask the user what they want to remember, then save it as a file in the memory directory.`);
      } else {
        const list = memFiles.map(f => {
          try {
            const size = statSync(join(MEMORY_DIR, f)).size;
            return `• ${f} (${size < 1024 ? size + "B" : (size / 1024).toFixed(1) + "KB"})`;
          } catch { return `• ${f}`; }
        }).join("\n");
        await ctx.reply(`🧠 記憶檔案：\n\n${list}\n\n你可以：\n- 直接說「記住 xxx」讓 Claude 存入記憶\n- 說「回憶 xxx」讓 Claude 查看相關記憶`);
        sendToClaude(chatId, `User accessed memory. Memory directory: ${MEMORY_DIR}. Existing files:\n${memFiles.join("\n")}\nAsk the user what they want to do with their memory files.`);
      }
      return;
    }

    default:
      return false; // not a recognized command
  }
}

// --- Bot Setup ---
const bot = new Bot(BOT_TOKEN);
bot.catch((err) => console.error(`[bot error] ${err.message || err}`));

bot.use(async (ctx, next) => {
  const chatId = ctx.chat?.id;
  if (!chatId || !isAllowed(chatId)) return;
  await next();
});

bot.command("start", async (ctx) => {
  killSession(ctx.chat.id);
  await ctx.reply(`📂 *Prjs107/dev/*\n\n請選擇要進入的目錄：`,
    { parse_mode: "Markdown", reply_markup: buildDirKeyboard(DEV_ROOT) });
});

// Register slash commands as Telegram commands
for (const cmd of ["help", "status", "cost", "clear", "compact", "model", "memory", "plan", "edit", "pwd", "lock", "unlock", "exit", "perm", "rewind", "undo", "redo"]) {
  bot.command(cmd, async (ctx) => {
    const args = ctx.match || "";
    await handleSlashCommand(ctx, `/${cmd}`, args);
  });
}

bot.callbackQuery(/^n:(.*)$/, async (ctx) => {
  const dirPath = safePath(ctx.match[1]);
  if (!dirPath) return ctx.answerCallbackQuery("路徑不合法");
  try {
    await ctx.editMessageText(`📂 *${relativePath(dirPath)}/*`,
      { parse_mode: "Markdown", reply_markup: buildDirKeyboard(dirPath) });
  } catch { }
  await ctx.answerCallbackQuery();
});

// f:<hidden>:<rel> — show files (hidden=1 means show hidden)
bot.callbackQuery(/^f:([01]):(.*)$/, async (ctx) => {
  const showHidden = ctx.match[1] === "1";
  const dirPath = safePath(ctx.match[2]);
  if (!dirPath) return ctx.answerCallbackQuery("路徑不合法");
  const { kb, fileList } = buildFilesKeyboard(dirPath, showHidden);
  const text = fileList.length > 0
    ? `📄 ${relativePath(dirPath)}/ 的檔案：\n\n${fileList.map(f => "• " + f).join("\n")}` : "沒有檔案";
  try { await ctx.editMessageText(text, { reply_markup: kb }); } catch (e) { console.error(`[files error] ${e.message}`); }
  await ctx.answerCallbackQuery();
});

// h:<rel> — show hidden files/dirs
bot.callbackQuery(/^h:(.*)$/, async (ctx) => {
  const dirPath = safePath(ctx.match[1]);
  if (!dirPath) return ctx.answerCallbackQuery("路徑不合法");
  try {
    await ctx.editMessageText(`📂 ${relativePath(dirPath)}/ (含隱藏)`,
      { reply_markup: buildDirKeyboard(dirPath, true) });
  } catch { }
  await ctx.answerCallbackQuery();
});

// nh:<rel> — hide hidden files
bot.callbackQuery(/^nh:(.*)$/, async (ctx) => {
  const dirPath = safePath(ctx.match[1]);
  if (!dirPath) return ctx.answerCallbackQuery("路徑不合法");
  try {
    await ctx.editMessageText(`📂 ${relativePath(dirPath)}/`,
      { reply_markup: buildDirKeyboard(dirPath, false) });
  } catch { }
  await ctx.answerCallbackQuery();
});

bot.callbackQuery(/^r:(.*)$/, async (ctx) => {
  const dirPath = safePath(ctx.match[1]);
  if (!dirPath) return ctx.answerCallbackQuery("路徑不合法");
  const sessionsList = getSessionsForDir(dirPath);
  if (sessionsList.length === 0) return ctx.answerCallbackQuery("此目錄沒有歷史對話");
  try {
    await ctx.editMessageText(`🔄 *${relativePath(dirPath)}/* 的歷史對話：`,
      { parse_mode: "Markdown", reply_markup: buildResumeKeyboard(dirPath, sessionsList) });
  } catch { }
  await ctx.answerCallbackQuery();
});

bot.callbackQuery(/^i:(\d+)$/, async (ctx) => {
  const shortCode = ctx.match[1];
  const fullId = sessionLookup.get(shortCode);
  if (!fullId) return ctx.answerCallbackQuery("對話紀錄不存在");
  const botSession = loadBotSession(fullId);
  if (!botSession) return ctx.answerCallbackQuery("對話紀錄不存在");

  const summary = botSession.summary || "（無摘要）";
  const lastQ = ([...botSession.history].reverse().find(m => m.role === "user")?.content || "（無）").slice(0, 100);
  const lastA = ([...botSession.history].reverse().find(m => m.role === "assistant")?.content || "（無）").slice(0, 100);

  let preview = `對話預覽\n\n${botSession.name}\n${formatSessionTime(botSession.startedAt)}  (${botSession.history.length}則)\n\n主題：${summary}\n\n最後提問：\n${lastQ}\n\n最後回覆：\n${lastA}`;

  const kb = new InlineKeyboard();
  kb.text("確認恢復", `y:${shortCode}`).row();
  kb.text("返回列表", `r:${toRel(botSession.cwd)}`);
  try { await ctx.editMessageText(preview, { reply_markup: kb }); } catch {}
  await ctx.answerCallbackQuery();
});

bot.callbackQuery(/^y:(\d+)$/, async (ctx) => {
  const shortCode = ctx.match[1];
  const fullId = sessionLookup.get(shortCode);
  if (!fullId) return ctx.answerCallbackQuery("對話紀錄不存在");
  const botSession = loadBotSession(fullId);
  if (!botSession) return ctx.answerCallbackQuery("對話紀錄不存在");

  const chatId = ctx.chat.id;
  await ctx.answerCallbackQuery("啟動中...");
  await ctx.editMessageText(`正在恢復對話...\n${relativePath(botSession.cwd)}/`);
  const ok = await startClaudeAndNotify(chatId, botSession.cwd, ctx.api, { resumeBotSession: botSession });
  if (!ok) await ctx.api.sendMessage(chatId, "Claude 啟動失敗。", { reply_markup: buildDirKeyboard(botSession.cwd) });
});

bot.callbackQuery(/^s:(.*)$/, async (ctx) => {
  const dirPath = safePath(ctx.match[1]);
  if (!dirPath) return ctx.answerCallbackQuery("路徑不合法");
  const chatId = ctx.chat.id;
  await ctx.answerCallbackQuery("啟動中...");
  await ctx.editMessageText(`⏳ 正在啟動 Claude Code...\n📂 *${relativePath(dirPath)}/*`, { parse_mode: "Markdown" });
  const ok = await startClaudeAndNotify(chatId, dirPath, ctx.api);
  if (!ok) await ctx.api.sendMessage(chatId, "⚠️ Claude 啟動失敗。", { reply_markup: buildDirKeyboard(dirPath) });
});

// Global permission buttons
bot.callbackQuery(/^gperm:(lock|unlock)$/, async (ctx) => {
  const chatId = ctx.chat.id;
  if (ctx.match[1] === "lock") {
    lockPerm(chatId);
    await ctx.editMessageText("🔒 已鎖定。所有模式限制在 Prjs107/ 內。");
    await ctx.answerCallbackQuery();
  } else {
    if (isUnlocked(chatId)) return ctx.answerCallbackQuery("已經是解鎖狀態");
    const perm = getPermState(chatId);
    perm._awaitingPassword = true;
    await ctx.editMessageText("🔑 請輸入密碼：");
    await ctx.answerCallbackQuery();
  }
});

// Mode selection (edit-safe / edit-auto)
bot.callbackQuery(/^mode:(edit-safe|edit-auto)$/, async (ctx) => {
  const chatId = ctx.chat.id;
  const newMode = ctx.match[1];
  const session = userSessions.get(chatId);
  if (!session) return ctx.answerCallbackQuery("沒有活躍的對話");
  if (session.mode === newMode) return ctx.answerCallbackQuery("已經是此模式");

  const cwd = session.cwd;
  const mdl = session.model !== "default" ? session.model : undefined;
  await ctx.answerCallbackQuery("切換中...");
  await ctx.editMessageText(`🔄 切換到 ${MODE_LABELS[newMode]}，重新啟動...`);
  const ok = await startClaudeAndNotify(chatId, cwd, ctx.api, { resumeBotSession: session.botSession, model: mdl, mode: newMode });
  if (!ok) await ctx.api.sendMessage(chatId, "⚠️ Claude 重新啟動失敗。", { reply_markup: buildDirKeyboard(cwd) });
});

// Permission Allow/Deny buttons (safe mode)
// Permission: single allow/deny
bot.callbackQuery(/^perm:(y|n)$/, async (ctx) => {
  const chatId = ctx.chat.id;
  const allowed = ctx.match[1] === "y";
  const session = userSessions.get(chatId);
  if (!session?.proc || session.proc.exitCode !== null) return ctx.answerCallbackQuery("Claude 已斷開");

  const desc = (ctx.callbackQuery.message?.text || "").replace("🔐 ", "");
  if (allowed) {
    await ctx.editMessageText(`✅ ${desc}`);
    sendToClaude(chatId, "proceed");
  } else {
    await ctx.editMessageText(`❌ ${desc}`);
    sendToClaude(chatId, "cancel, do not execute this tool. Ask what I'd like to do instead.");
  }
  await ctx.answerCallbackQuery();
});

// Permission: allow all for this tool type (e.g., "Allow Read:*")
bot.callbackQuery(/^perm:t:(\w+)$/, async (ctx) => {
  const chatId = ctx.chat.id;
  const tool = ctx.match[1];
  const session = userSessions.get(chatId);
  if (!session?.proc || session.proc.exitCode !== null) return ctx.answerCallbackQuery("Claude 已斷開");

  session.allowedPatterns.add(`${tool}:*`);
  const desc = (ctx.callbackQuery.message?.text || "").replace("🔐 ", "");
  await ctx.editMessageText(`✅ ${desc}\n(${tool}:* auto-allowed this session)`);
  sendToClaude(chatId, "proceed");
  await ctx.answerCallbackQuery();
});

// Permission: allow exact — save this specific request as always-allowed
bot.callbackQuery(/^perm:e$/, async (ctx) => {
  const chatId = ctx.chat.id;
  const session = userSessions.get(chatId);
  if (!session?.proc || session.proc.exitCode !== null) return ctx.answerCallbackQuery("Claude 已斷開");

  const desc = (ctx.callbackQuery.message?.text || "").replace("🔐 ", "");
  session.allowedPatterns.add(desc);
  await ctx.editMessageText(`✅ ${desc}\n(exact match auto-allowed)`);
  sendToClaude(chatId, "proceed");
  await ctx.answerCallbackQuery();
});

// Text messages
bot.on("message:text", async (ctx) => {
  const chatId = ctx.chat.id;
  const text = ctx.message.text;

  // --- Shell mode handling ---
  let shell = shellStates.get(chatId);

  // Map reply keyboard buttons to commands
  if (REPLY_KB_MAP[text]) {
    const cmd = REPLY_KB_MAP[text];
    const result = await handleSlashCommand(ctx, cmd, "");
    if (result !== false) return;
  }

  // Touch activity for auto-lock timer
  touchActivity(chatId);
  const locked = !isUnlocked(chatId);

  // Enter shell mode with ! or ！
  if (/^[!！]$/.test(text.trim())) {
    if (!shell) shell = { active: true, cwd: userSessions.get(chatId)?.cwd || DEV_ROOT };
    else { shell.active = true; }
    shellStates.set(chatId, shell);
    await setMenuForUser(ctx.api, chatId, true);
    const lockIcon = locked ? "🔒 Locked" : "🔓 Unlocked";
    return ctx.reply(`🖥️ 命令行模式\n📂 ${shell.cwd}\n${lockIcon}\n\n直接輸入命令。/help 查看指令。/exit 退出。`, { reply_markup: SHELL_REPLY_KB });
  }

  // !command shorthand (without entering shell mode)
  if (/^[!！].+/.test(text)) {
    const cmd = text.slice(1).trim();
    if (!shell) shell = { active: false, cwd: userSessions.get(chatId)?.cwd || DEV_ROOT };
    shellStates.set(chatId, shell);
    const { output, newCwd } = await executeShellCommand(cmd, shell.cwd, locked);
    if (output === "__DELETE_NEEDS_PASSWORD__") {
      perm._awaitingShellDelete = { cmd, cwd: shell.cwd };
      return ctx.reply(`🗑️ 刪除操作需要密碼確認：\n$ ${cmd}\n\n🔑 請輸入密碼：`);
    }
    shell.cwd = newCwd;
    return ctx.reply(`$ ${cmd}\n\n${output}`);
  }

  // Handle delete confirmation (password required for any delete)
  const perm = getPermState(chatId);
  if (perm._awaitingDeleteConfirm) {
    const toolDesc = perm._awaitingDeleteConfirm;
    perm._awaitingDeleteConfirm = null;
    const ok = await verifyPassword(text.trim());
    if (ok) {
      const session = userSessions.get(chatId);
      if (session?.proc) sendToClaude(chatId, "proceed", ctx.api);
      return ctx.reply(`✅ 密碼正確，執行刪除：${toolDesc}`);
    } else {
      const session = userSessions.get(chatId);
      if (session?.proc) sendToClaude(chatId, "cancel, user denied the delete operation");
      return ctx.reply("❌ 密碼錯誤，刪除已取消。");
    }
  }

  // Handle shell delete confirmation
  if (perm._awaitingShellDelete) {
    const { cmd, cwd: shellCwd } = perm._awaitingShellDelete;
    perm._awaitingShellDelete = null;
    const ok = await verifyPassword(text.trim());
    if (ok) {
      const { output, newCwd } = await executeShellCommand(cmd, shellCwd, locked, true);
      const shell = shellStates.get(chatId);
      if (shell) shell.cwd = newCwd;
      return ctx.reply(`✅ 已執行\n$ ${cmd}\n\n${output}`);
    } else {
      return ctx.reply("❌ 密碼錯誤，刪除已取消。");
    }
  }

  // Handle password input for /unlock
  if (perm._awaitingPassword) {
    perm._awaitingPassword = false;
    const ok = await verifyPassword(text.trim());
    if (ok) {
      perm.unlocked = true;
      perm.lastActivity = Date.now();
      return ctx.reply("🔓 解鎖成功！可以存取任何目錄。\n⏱️ 30 分鐘無操作自動鎖定。\n切換目錄或重啟也會自動鎖定。");
    } else {
      return ctx.reply("❌ 密碼錯誤。");
    }
  }

  // In active shell mode: all text is shell commands
  if (shell?.active) {
    if (text.startsWith("/")) {
      const cmdMatch = text.match(/^(\/\w+)\s*(.*)?$/);
      if (cmdMatch) {
        const result = await handleSlashCommand(ctx, cmdMatch[1], cmdMatch[2] || "");
        if (result !== false) return;
      }
    }

    const { output, newCwd } = await executeShellCommand(text, shell.cwd, locked);
    if (output === "__DELETE_NEEDS_PASSWORD__") {
      perm._awaitingShellDelete = { cmd: text, cwd: shell.cwd };
      return ctx.reply(`🗑️ 刪除操作需要密碼確認：\n$ ${text}\n\n🔑 請輸入密碼：`);
    }
    shell.cwd = newCwd;
    return ctx.reply(`$ ${text}\n\n${output}`);
  }

  // --- Normal mode ---
  if (/^(選單|menu|切換目錄|換目錄)$/i.test(text.trim())) {
    killSession(chatId);
    return ctx.reply(`📂 *Prjs107/dev/*\n\n請選擇要進入的目錄：`,
      { parse_mode: "Markdown", reply_markup: buildDirKeyboard(DEV_ROOT) });
  }

  // Handle /command style messages not caught by bot.command
  const cmdMatch = text.match(/^(\/\w+)\s*(.*)?$/);
  if (cmdMatch) {
    const result = await handleSlashCommand(ctx, cmdMatch[1], cmdMatch[2] || "");
    if (result !== false) return;
  }

  const session = userSessions.get(chatId);
  if (!session || session.proc.exitCode !== null) {
    userSessions.delete(chatId);
    return ctx.reply(`📂 *Prjs107/dev/*\n\n尚未選擇工作目錄，請先選擇：`,
      { parse_mode: "Markdown", reply_markup: buildDirKeyboard(DEV_ROOT) });
  }
  if (!session.ready) return ctx.reply("⏳ Claude 正在啟動中，請稍候...");

  const sent = sendToClaude(chatId, text, ctx.api);
  if (!sent) {
    userSessions.delete(chatId);
    return ctx.reply("⚠️ Claude 連線已斷開。", { reply_markup: buildDirKeyboard(DEV_ROOT) });
  }
});

// File handlers
bot.on("message:document", async (ctx) => {
  const chatId = ctx.chat.id;
  const session = userSessions.get(chatId);
  if (!session || session.proc.exitCode !== null || !session.ready) {
    return ctx.reply("⚠️ 請先選擇工作目錄並啟動 Claude。", { reply_markup: buildDirKeyboard(DEV_ROOT) });
  }
  const doc = ctx.message.document;
  const filename = doc.file_name || "unnamed_file";
  const caption = ctx.message.caption || "";
  try {
    await ctx.reply(`📥 下載 ${filename}...`);
    const localPath = await downloadTelegramFile(bot, doc.file_id, filename);
    const fileType = getFileType(filename);
    let prompt = fileType === "archive"
      ? `User sent an archive: ${localPath} (${filename}). Extract and analyze contents.`
      : `User sent a file: ${localPath} (${filename}). Read and analyze this file.`;
    if (caption) prompt += `\nUser's message: ${caption}`;
    sendToClaude(chatId, prompt, ctx.api);
  } catch (e) { await ctx.reply(`⚠️ 下載失敗：${e.message}`); }
});

bot.on("message:photo", async (ctx) => {
  const chatId = ctx.chat.id;
  const session = userSessions.get(chatId);
  if (!session || session.proc.exitCode !== null || !session.ready) {
    return ctx.reply("⚠️ 請先選擇工作目錄並啟動 Claude。", { reply_markup: buildDirKeyboard(DEV_ROOT) });
  }
  const photos = ctx.message.photo;
  const photo = photos[photos.length - 1];
  const caption = ctx.message.caption || "";
  const filename = `photo_${Date.now()}.jpg`;
  try {
    await ctx.reply("📥 下載圖片...");
    const localPath = await downloadTelegramFile(bot, photo.file_id, filename);
    let prompt = `User sent an image: ${localPath}. Analyze this image.`;
    if (caption) prompt += `\nUser's message: ${caption}`;
    sendToClaude(chatId, prompt, ctx.api);
  } catch (e) { await ctx.reply(`⚠️ 下載失敗：${e.message}`); }
});

// --- Graceful Shutdown ---
for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, () => {
    console.log(`${sig} received, shutting down...`);
    for (const [chatId] of userSessions) killSession(chatId);
    bot.stop();
    process.exit(0);
  });
}

// --- Start ---
async function startBot() {
  // Register command menu (visible in Telegram's left-side menu)
  // Default menu (Claude mode)
  await bot.api.setMyCommands([
    { command: "start", description: "目錄選單 / Directory menu" },
    { command: "pwd", description: "當前目錄 / Current directory" },
    { command: "perm", description: "權限管理 / Lock/Unlock" },
    { command: "model", description: "切換模型 / Switch model" },
    { command: "edit", description: "編輯模式 / Edit mode (Safe/Auto)" },
    { command: "plan", description: "規劃模式 / Plan mode" },
    { command: "compact", description: "壓縮對話 / Compact history" },
    { command: "clear", description: "清除對話 / Clear history" },
    { command: "memory", description: "記憶管理 / Memory" },
    { command: "status", description: "當前狀態 / Status" },
    { command: "cost", description: "本次花費 / Cost" },
    { command: "rewind", description: "回退 / Undo last change" },
    { command: "redo", description: "重做 / Redo" },
    { command: "help", description: "指令列表 / Help" },
  ]).catch(e => console.error(`[setMyCommands error] ${e.message}`));

  for (let i = 0; i < 5; i++) {
    try {
      console.log(`Starting dev-helper bot (attempt ${i + 1})...`);
      await bot.start({ drop_pending_updates: true, onStart: (info) => console.log(`Bot running as @${info.username}`) });
      break;
    } catch (e) {
      if (e.error_code === 409 && i < 4) {
        console.log(`409 Conflict, retrying in ${(i + 1) * 3}s...`);
        await new Promise(r => setTimeout(r, (i + 1) * 3000));
      } else throw e;
    }
  }
}

startBot();
