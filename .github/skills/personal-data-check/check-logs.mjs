#!/usr/bin/env node
// Lists logger and console calls that mention personal data fields (house rule 2).
// Usage, from the repository root: node .github/skills/personal-data-check/check-logs.mjs [folder ...]
// With no folder it checks src/. Exit code 1 means it found something to look at.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const personalField = /\b(fullName|firstName|lastName|email|dateOfBirth|dob|address|postcode|phone|phoneNumber|notes?)\b/gi;
const logCall = /\b(?:logger|console)\.(?:debug|info|warn|error|log)\s*\(/g;

function listFiles(folder) {
  let entries;
  try {
    entries = readdirSync(folder, { withFileTypes: true });
  } catch {
    console.error(`Cannot read ${folder}. Run this from the repository root.`);
    process.exit(2);
  }
  return entries.flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : listFiles(path);
    return /\.(?:ts|mts|js|mjs)$/.test(entry.name) ? [path] : [];
  });
}

// The text of the call that starts at `start`, up to its closing bracket.
function callText(source, start) {
  let depth = 0;
  for (let i = start; i < source.length && i < start + 2000; i++) {
    if (source[i] === "(") depth++;
    if (source[i] === ")" && --depth === 0) return source.slice(start, i + 1);
  }
  return source.slice(start, start + 2000);
}

const folders = process.argv.slice(2);
const hits = [];
for (const file of (folders.length > 0 ? folders : ["src"]).flatMap(listFiles)) {
  const source = readFileSync(file, "utf8");
  for (const match of source.matchAll(logCall)) {
    const text = callText(source, match.index);
    const fields = [...new Set([...text.matchAll(personalField)].map((m) => m[1]))];
    if (fields.length > 0) {
      const line = source.slice(0, match.index).split("\n").length;
      hits.push({ where: `${relative(process.cwd(), file)}:${line}`, fields, text: text.split("\n")[0].trim().slice(0, 120) });
    }
  }
}

if (hits.length === 0) {
  console.log("No personal data fields found in log calls.");
} else {
  console.log(`Found ${hits.length} log call(s) that may contain personal data:`);
  for (const hit of hits) console.log(`- ${hit.where}  [${hit.fields.join(", ")}]  ${hit.text}`);
  console.log("Log claimRef and memberRef instead (house rule 2).");
  process.exitCode = 1;
}
