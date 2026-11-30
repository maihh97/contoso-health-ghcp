#!/usr/bin/env node
// Quick accessibility check of the HTML pages in public/.
// Usage, from the repository root: node .github/skills/accessibility-check/check-pages.mjs [folder]
// It only reads the HTML, so also test with a keyboard and a screen reader. Exit code 1 means it found something.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

function listHtml(folder) {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return listHtml(path);
    return entry.name.endsWith(".html") ? [path] : [];
  });
}

const attr = (tag, name) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(tag)?.[1];
const problems = [];

for (const file of listHtml(process.argv[2] ?? "public")) {
  const html = readFileSync(file, "utf8");
  const where = (index) => `${relative(process.cwd(), file)}:${html.slice(0, index).split("\n").length}`;
  const labelled = new Set([...html.matchAll(/<label\b[^>]*>/gi)].map((m) => attr(m[0], "for")).filter(Boolean));

  const htmlTag = /<html\b[^>]*>/i.exec(html);
  if (htmlTag && !attr(htmlTag[0], "lang")) problems.push(`${where(htmlTag.index)}  The page has no lang attribute.`);

  for (const m of html.matchAll(/<(input|select|textarea)\b[^>]*>/gi)) {
    const tag = m[0];
    const type = (attr(tag, "type") ?? "text").toLowerCase();
    if (["hidden", "submit", "button", "reset", "image"].includes(type)) continue;
    const id = attr(tag, "id");
    const before = html.slice(0, m.index);
    const insideLabel = before.lastIndexOf("<label") > before.lastIndexOf("</label>");
    if (!insideLabel && !(id && labelled.has(id)) && !attr(tag, "aria-label") && !attr(tag, "aria-labelledby")) {
      problems.push(`${where(m.index)}  A <${m[1].toLowerCase()}>${id ? ` with id "${id}"` : ""} has no label. Placeholder text is not a label.`);
    }
  }

  for (const m of html.matchAll(/<([a-z][a-z0-9]*)\b[^>]*>/gi)) {
    const tag = m[0];
    if (["input", "select", "textarea", "label"].includes(m[1].toLowerCase())) continue;
    const id = attr(tag, "id");
    const named = `${id ?? ""} ${attr(tag, "class") ?? ""}`;
    const announced = attr(tag, "aria-live") !== undefined || /^(?:alert|status)$/i.test(attr(tag, "role") ?? "");
    if (/error/i.test(named) && !announced) {
      problems.push(`${where(m.index)}  An error area${id ? ` with id "${id}"` : ""} is not announced. Add role="alert" or aria-live.`);
    }
  }

  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    if (attr(m[0], "alt") === undefined) problems.push(`${where(m.index)}  An image has no alt text.`);
  }
}

if (problems.length === 0) {
  console.log("No problems found in the HTML. Also test with a keyboard and a screen reader.");
} else {
  console.log(`Found ${problems.length} possible problem(s):`);
  for (const problem of problems) console.log(`- ${problem}`);
  process.exitCode = 1;
}
