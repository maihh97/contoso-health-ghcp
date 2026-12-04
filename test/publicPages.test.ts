import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { readRepoFile } from "./helpers.ts";

const html = readRepoFile("public", "index.html");
const css = readRepoFile("public", "styles.css");

describe("claims page", () => {
  test("works with the content security policy: no inline scripts, styles or event handlers", () => {
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i);
    assert.doesNotMatch(html, /<style/i);
    assert.doesNotMatch(html, /\sstyle=/i);
    assert.doesNotMatch(html, /\son[a-z]+=/i);
  });

  test("is in British English", () => {
    assert.match(html, /<html lang="en-GB">/);
  });

  test("shows the synthetic data disclaimer", () => {
    assert.match(html, /<p class="demo-banner">Demo with synthetic data<\/p>/);
  });

  test("every label points to a field that exists", () => {
    const targets = [...html.matchAll(/<label for="([^"]+)"/g)].map((match) => match[1]);
    assert.ok(targets.length > 0);
    for (const id of targets) {
      assert.match(html, new RegExp(`id="${id}"`), id);
    }
  });

  test("every form field has a visible label", () => {
    const fields = [...html.matchAll(/<(?:input|select|textarea)\b[^>]*\bid="([^"]+)"/g)];
    assert.ok(fields.length > 0);
    for (const field of fields) {
      assert.match(html, new RegExp(`<label for="${field[1]}">[^<]+<\\/label>`), field[1]);
    }
  });

  test("announces claim form errors", () => {
    assert.match(html, /<div\b[^>]*id="form-errors"[^>]*role="alert"/);
  });

  test("provides accessible treatment-cover controls, errors and results", () => {
    assert.match(html, /<form id="cover-form"/);
    for (const id of ["cover-treatment", "cover-amount"]) {
      assert.match(html, new RegExp(`<label for="${id}">[^<]+<\\/label>`));
      assert.match(html, new RegExp(`id="${id}"[^>]*aria-describedby="cover-errors"`));
    }
    assert.match(html, /id="cover-errors"[^>]*role="alert"/);
    assert.match(html, /id="cover-result"[^>]*role="status"[^>]*aria-live="polite"/);
    assert.match(html, /This check is not a claim decision/);
  });

  test("has a caption on the claims table", () => {
    assert.match(html, /<caption[^>]*>Your claims<\/caption>/);
  });

  test("keeps the claims grid within its column", () => {
    assert.match(css, /\.layout__main\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    assert.match(css, /\.layout__main,\s*\.layout__side\s*\{[^}]*min-width:\s*0/);
  });

  test("gives the claims table stable columns and stacks the form on smaller screens", () => {
    assert.equal([...html.matchAll(/<col class="claims-table__/g)].length, 6);
    assert.match(css, /\.claims-table\s*\{[^}]*table-layout:\s*fixed/);
    assert.match(css, /@media\s*\(max-width:\s*1200px\)\s*\{\s*\.layout\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    assert.match(css, /\.status\s*\{[^}]*white-space:\s*normal/);
  });
});
