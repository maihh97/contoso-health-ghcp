import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createContext, runInContext } from "node:vm";
import { readRepoFile } from "./helpers.ts";

const html = readRepoFile("public", "index.html");
const css = readRepoFile("public", "styles.css");

function summaryPage(getSummary: () => Promise<Response>) {
  const elements = new Map<string, {
    disabled: boolean;
    hidden: boolean;
    textContent: string;
    listeners: Map<string, () => Promise<void>>;
    addEventListener: (event: string, handler: () => Promise<void>) => void;
  }>();
  const requests: string[] = [];
  const downloads: { href?: string; download?: string; removed: boolean; clicked: boolean }[] = [];
  const files: Blob[] = [];
  const revokedUrls: string[] = [];
  const context = createContext({
    Intl,
    URL: {
      createObjectURL(file: Blob) {
        files.push(file);
        return "blob:test-summary";
      },
      revokeObjectURL(url: string) {
        revokedUrls.push(url);
      },
    },
    document: {
      querySelector(selector: string) {
        const listeners = new Map<string, () => Promise<void>>();
        const element = {
          disabled: false, hidden: true, textContent: "", listeners,
          addEventListener: (event: string, handler: () => Promise<void>) => listeners.set(event, handler),
        };
        elements.set(selector, element);
        return element;
      },
      createElement(tag: string) {
        assert.equal(tag, "a");
        const download = { removed: false, clicked: false };
        return {
          setAttribute(name: string, value: string) {
            Object.assign(download, { [name]: value });
          },
          append() {},
          click() { download.clicked = true; },
          remove() { download.removed = true; },
          download,
        };
      },
      body: {
        append(link: { download: typeof downloads[number] }) {
          downloads.push(link.download);
        },
      },
    },
    fetch(url: string) {
      if (url.endsWith("/summary")) {
        requests.push(url);
        return getSummary();
      }
      // Leave page initialisation pending; these tests exercise the registered download action.
      return new Promise<Response>(() => {});
    },
  });
  runInContext(readRepoFile("public", "app.js"), context);
  runInContext('state.openClaimRef = "CLM-900001"', context);
  return {
    elements, requests, downloads, files, revokedUrls, context,
    click: () => elements.get("#download-summary")!.listeners.get("click")!(),
  };
}

describe("claims page", () => {
  test("downloads the selected claim as a text file when the summary button is clicked", async () => {
    assert.match(html, /<button\b[^>]*type="button"[^>]*id="download-summary"[^>]*>Download summary<\/button>/);
    const page = summaryPage(async () => new Response("Claim reference: CLM-900001\nAmount: £45.50\n"));
    const pending = page.click();
    assert.equal(page.elements.get("#download-summary")?.disabled, true);
    await pending;
    assert.deepEqual(page.requests, ["/api/claims/CLM-900001/summary"]);
    assert.deepEqual(page.downloads, [{
      href: "blob:test-summary", download: "CLM-900001-summary.txt", clicked: true, removed: true,
    }]);
    assert.equal(await page.files[0]?.text(), "Claim reference: CLM-900001\nAmount: £45.50\n");
    assert.deepEqual(page.revokedUrls, ["blob:test-summary"]);
    assert.equal(page.elements.get("#download-summary")?.disabled, false);
    assert.equal(page.elements.get("#download-error")?.hidden, true);
  });

  test("announces failed downloads, saves no error file and lets the member try again", async () => {
    assert.match(html, /<p\b[^>]*id="download-error"[^>]*role="alert"/);
    for (const getSummary of [
      async () => new Response('{"error":"We could not find that claim."}', { status: 404 }),
      async () => new Response("Sorry, something went wrong.", { status: 500 }),
      async (): Promise<Response> => { throw new Error("Connection failed"); },
    ]) {
      const page = summaryPage(getSummary);
      await page.click();
      assert.equal(page.elements.get("#download-error")?.hidden, false);
      assert.equal(page.elements.get("#download-error")?.textContent,
        "Sorry, we could not download your summary. Please try again.");
      assert.equal(page.elements.get("#download-summary")?.disabled, false);
      assert.equal(page.downloads.length, 0);
    }
  });

  test("does not start a download without an open claim", async () => {
    const page = summaryPage(async () => new Response("summary"));
    runInContext("state.openClaimRef = null", page.context);
    await page.click();
    assert.equal(page.requests.length, 0);
    assert.equal(page.downloads.length, 0);
  });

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
