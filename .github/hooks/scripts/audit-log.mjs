#!/usr/bin/env node
// Hook script for GitHub Copilot: adds one line per event to .copilot-logs/activity.jsonl.
// It records the time, the event and the tool name. It never records prompts, file contents
// or command text, in line with house rule 2. Usage: node audit-log.mjs <eventName>
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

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

try {
  const raw = await readStdin();
  let input = {};
  try {
    input = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    input = {};
  }
  const entry = { time: new Date().toISOString(), event: process.argv[2] ?? "unknown" };
  if (typeof input.toolName === "string") entry.tool = input.toolName;
  if (typeof input.toolResult?.resultType === "string") entry.result = input.toolResult.resultType;
  if (typeof input.prompt === "string") entry.promptLength = input.prompt.length;
  if (typeof input.source === "string") entry.source = input.source;
  if (typeof input.reason === "string") entry.reason = input.reason;
  const folder = join(process.cwd(), ".copilot-logs");
  mkdirSync(folder, { recursive: true });
  appendFileSync(join(folder, "activity.jsonl"), `${JSON.stringify(entry)}\n`);
} catch {
  // Never stop Copilot because the audit log could not be written.
}
process.exit(0);
