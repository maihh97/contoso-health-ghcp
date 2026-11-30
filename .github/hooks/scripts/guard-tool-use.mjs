#!/usr/bin/env node
// preToolUse hook for GitHub Copilot: stops a few risky actions before they run.
// Copilot sends the tool call as JSON on stdin, with toolName and toolArgs.
// To block, this prints {"permissionDecision":"deny","permissionDecisionReason":"..."}. It prints nothing to allow.
// If this script fails, it allows the action, so a broken hook never stops Copilot.
import { appendFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

const rules = [
  {
    id: "env-file",
    reason: "Copilot may not read or change .env files because they hold local passwords. .env.example shows the setting names.",
    blocks: ({ command, paths }) => paths.some(isEnvFile) || words(command).some(isEnvFile),
  },
  {
    id: "force-push",
    reason: "Force-pushing can overwrite other people's work. Push normally instead.",
    blocks: ({ command }) => /\bgit\s+push\b[^\n;&|]*\s(?:--force(?!-with-lease)|-f)(?=\s|$)/.test(command),
  },
  {
    id: "push-to-main",
    reason: "Changes reach main through a pull request. Push to a branch instead.",
    blocks: ({ command }) => /\bgit\s+push\b[^\n;&|]*[\s:](?:main|master)(?=\s|$)/.test(command),
  },
  {
    id: "delete-outside-project",
    reason: "Copilot may not delete the whole project or anything outside it.",
    blocks: ({ command, cwd }) => deletesTooMuch(command, cwd),
  },
  {
    id: "destructive-sql",
    reason: "Dropping or emptying databases and tables needs a person. Put the change in a migration script for review instead.",
    blocks: ({ command }) => /\b(?:DROP\s+(?:DATABASE|TABLE)|TRUNCATE\s+TABLE)\b/i.test(command),
  },
  {
    id: "npm-publish",
    reason: "This project is never published to npm.",
    blocks: ({ command }) => /\bnpm\s+publish\b/.test(command),
  },
];

function isEnvFile(path) {
  const name = String(path).split(/[\\/]/).pop() ?? "";
  return /^\.env(?:\..+)?$/.test(name) && name !== ".env.example";
}

function words(text) {
  return text.split(/[\s"'`=<>|;&()]+/).filter(Boolean);
}

function deletesTooMuch(command, cwd) {
  const root = resolve(cwd).toLowerCase();
  return command.split(/&&|\|\||[;|\n]/).some((part) => {
    const recursive =
      /\brm\s+(?:-\S+\s+)*-[A-Za-z]*[rR]/.test(part) ||
      (/\b(?:Remove-Item|rmdir|rd)\b/i.test(part) && /\s(?:-Recurse|\/s)\b/i.test(part));
    if (!recursive) return false;
    return words(part).some((word) => {
      if (word.startsWith("-") || /^\/[A-Za-z]$/.test(word)) return false;
      if ([".", "./", "*", "./*", "/", "/*"].includes(word)) return true;
      if (/^(?:~|\$HOME|\$env:USERPROFILE)/i.test(word) || word.startsWith("..")) return true;
      if (/^(?:\/|[A-Za-z]:[\\/])/.test(word) && !word.startsWith("/tmp/")) {
        const target = resolve(word).toLowerCase();
        return target === root || !(target.startsWith(`${root}/`) || target.startsWith(`${root}\\`));
      }
      return false;
    });
  });
}

function parseArgs(toolArgs) {
  if (typeof toolArgs === "string") {
    try {
      const parsed = JSON.parse(toolArgs);
      return parsed && typeof parsed === "object" ? parsed : { command: toolArgs };
    } catch {
      return { command: toolArgs };
    }
  }
  return toolArgs && typeof toolArgs === "object" ? toolArgs : {};
}

// Collects string values whose key passes the test, at any depth.
function collect(value, keyTest, found = []) {
  if (Array.isArray(value)) value.forEach((item) => collect(item, keyTest, found));
  else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (keyTest(key) && typeof item === "string") found.push(item);
      else if (keyTest(key) && Array.isArray(item)) found.push(...item.filter((x) => typeof x === "string"));
      else collect(item, keyTest, found);
    }
  }
  return found;
}

function readStdin(waitMs = 3000) {
  return new Promise((done) => {
    let data = "";
    const timer = setTimeout(() => done(data), waitMs);
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => (data += chunk));
    process.stdin.on("end", () => (clearTimeout(timer), done(data)));
    process.stdin.on("error", () => (clearTimeout(timer), done(data)));
  });
}

function record(rule, tool) {
  try {
    const folder = join(process.cwd(), ".copilot-logs");
    mkdirSync(folder, { recursive: true });
    appendFileSync(join(folder, "guard.jsonl"), `${JSON.stringify({ time: new Date().toISOString(), rule, tool })}\n`);
  } catch {
    // Logging is a nice extra. Never fail because of it.
  }
}

try {
  const raw = await readStdin();
  const input = raw.trim() ? JSON.parse(raw) : {};
  const args = parseArgs(input.toolArgs);
  const command = collect(args, (key) => /^(?:command|cmd|script)$/i.test(key)).join("\n");
  const paths = collect(args, (key) => /path|file/i.test(key));
  const cwd = typeof input.cwd === "string" ? input.cwd : process.cwd();
  const rule = rules.find((candidate) => candidate.blocks({ command, paths, cwd }));
  if (rule) {
    record(rule.id, typeof input.toolName === "string" ? input.toolName : "unknown");
    process.stdout.write(`${JSON.stringify({ permissionDecision: "deny", permissionDecisionReason: rule.reason })}\n`);
  }
} catch (error) {
  process.stderr.write(`guard-tool-use: ${error instanceof Error ? error.message : String(error)}\n`);
}
process.exit(0);
