import assert from "node:assert/strict";
import { request as httpRequest } from "node:http";
import { createServer } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, test } from "node:test";
import { createApp } from "../src/app.ts";
import { createMemoryRepository } from "../src/data/memoryRepository.ts";
import type { ClaimRepository } from "../src/data/repository.ts";
import { createLogger } from "../src/logger.ts";
import { loadTestSeed, testMember } from "./helpers.ts";

interface TestServer {
  baseUrl: string;
  logLines: Record<string, unknown>[];
  close: () => Promise<void>;
}

async function startServer(repository: ClaimRepository = createMemoryRepository(loadTestSeed())): Promise<TestServer> {
  const logLines: Record<string, unknown>[] = [];
  const logger = createLogger((line) => logLines.push(JSON.parse(line) as Record<string, unknown>));
  const server: Server = createServer(createApp({ repository, logger, storage: "memory" }));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    logLines,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

/** Sends a request with the path exactly as written, without the clean-up that fetch does. */
function rawGet(baseUrl: string, path: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const request = httpRequest(`${baseUrl}/`, { path, method: "GET" }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk: string) => (body += chunk));
      response.on("end", () => resolve({ status: response.statusCode ?? 0, body }));
    });
    request.on("error", reject);
    request.end();
  });
}

function postJson(baseUrl: string, path: string, body: unknown, method = "POST"): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("Contoso Health API", () => {
  let app: TestServer;

  before(async () => {
    app = await startServer();
  });

  after(async () => {
    await app.close();
  });

  test("GET /api/health says the app is running and where data is stored", async () => {
    const response = await fetch(`${app.baseUrl}/api/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "ok", storage: "memory" });
  });

  test("sends the security headers on every response", async () => {
    for (const path of ["/api/health", "/", "/api/unknown"]) {
      const response = await fetch(`${app.baseUrl}${path}`);
      assert.equal(response.headers.get("content-security-policy"), "default-src 'self'", path);
      assert.equal(response.headers.get("x-content-type-options"), "nosniff", path);
      assert.equal(response.headers.get("referrer-policy"), "no-referrer", path);
    }
  });

  test("GET /api/plans, /api/providers and /api/members list the reference data", async () => {
    const plans = (await (await fetch(`${app.baseUrl}/api/plans`)).json()) as { plans: unknown[] };
    const providers = (await (await fetch(`${app.baseUrl}/api/providers`)).json()) as { providers: unknown[] };
    const members = (await (await fetch(`${app.baseUrl}/api/members`)).json()) as {
      members: Record<string, unknown>[];
    };

    assert.equal(plans.plans.length, 3);
    assert.equal(providers.providers.length, 6);
    assert.equal(members.members.length, 24);
    assert.deepEqual(Object.keys(members.members[0] ?? {}).sort(), ["fullName", "memberRef", "planCode"]);
  });

  test("GET /api/members/:memberRef returns the member, or 404", async () => {
    const found = await fetch(`${app.baseUrl}/api/members/CH-100004`);
    assert.equal(found.status, 200);
    const { member } = (await found.json()) as { member: Record<string, unknown> };
    assert.equal(member.memberRef, "CH-100004");
    assert.equal(member.planCode, "PLUS");

    const missing = await fetch(`${app.baseUrl}/api/members/CH-999999`);
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { error: "We could not find that member." });
  });

  test("GET /api/claims lists a member's claims newest first, with plain-English status labels", async () => {
    const response = await fetch(`${app.baseUrl}/api/claims?memberRef=CH-100004`);
    assert.equal(response.status, 200);
    const { claims } = (await response.json()) as { claims: Record<string, unknown>[] };

    assert.ok(claims.length >= 8);
    assert.deepEqual(Object.keys(claims[0] ?? {}).sort(), [
      "amountPence",
      "claimRef",
      "lastUpdatedOn",
      "memberRef",
      "providerName",
      "status",
      "statusLabel",
      "submittedOn",
      "treatmentType",
    ]);
    const dates = claims.map((claim) => String(claim.submittedOn));
    assert.deepEqual(dates, [...dates].sort().reverse());
    const moreInformation = claims.find((claim) => claim.status === "InformationRequested");
    assert.equal(moreInformation?.statusLabel, "We need more information");
  });

  test("GET /api/claims filters by status and rejects an unknown status", async () => {
    const response = await fetch(`${app.baseUrl}/api/claims?memberRef=CH-100004&status=Paid`);
    const { claims } = (await response.json()) as { claims: { status: string }[] };
    assert.ok(claims.length > 0);
    assert.ok(claims.every((claim) => claim.status === "Paid"));

    const unknown = await fetch(`${app.baseUrl}/api/claims?status=Lost`);
    assert.equal(unknown.status, 400);
  });

  test("GET /api/claims/:claimRef returns the claim and its events", async () => {
    const response = await fetch(`${app.baseUrl}/api/claims/CLM-001001`);
    assert.equal(response.status, 200);
    const body = (await response.json()) as {
      claim: { claimRef: string; statusLabel: string };
      events: { status: string; statusLabel: string; occurredOn: string }[];
    };

    assert.equal(body.claim.claimRef, "CLM-001001");
    assert.equal(body.events[0]?.status, "Submitted");
    const times = body.events.map((event) => event.occurredOn);
    assert.deepEqual(times, [...times].sort());
  });

  test("GET /api/claims/:claimRef returns 404 for a claim that does not exist", async () => {
    const response = await fetch(`${app.baseUrl}/api/claims/CLM-999999`);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: "We could not find that claim." });
  });

  test("downloads a plain-text summary with the claim details and timeline in plain English", async () => {
    const seed = loadTestSeed();
    seed.members.push(testMember);
    seed.claims = [{
      claimRef: "CLM-900001",
      memberRef: testMember.memberRef,
      providerId: 1,
      providerName: "Example Test Clinic",
      treatmentType: "Physiotherapy",
      amountPence: 4550,
      status: "InformationRequested",
      submittedOn: "2026-11-10T09:00:00.000Z",
      lastUpdatedOn: "2026-11-12T09:00:00.000Z",
      decisionOn: null,
      notes: `${testMember.fullName}, ${testMember.email}, ${testMember.dateOfBirth}`,
    }];
    seed.events = [
      { claimRef: "CLM-900001", status: "Submitted", occurredOn: "2026-11-10T09:00:00.000Z", note: testMember.fullName },
      { claimRef: "CLM-900001", status: "InReview", occurredOn: "2026-11-11T09:00:00.000Z", note: testMember.email },
      { claimRef: "CLM-900001", status: "InformationRequested", occurredOn: "2026-11-12T09:00:00.000Z", note: testMember.dateOfBirth },
    ];
    const summaryApp = await startServer(createMemoryRepository(seed));
    try {
      const response = await fetch(`${summaryApp.baseUrl}/api/claims/CLM-900001/summary`);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("content-type"), "text/plain; charset=utf-8");
      assert.equal(response.headers.get("content-disposition"), 'attachment; filename="CLM-900001-summary.txt"');
      assert.equal(response.headers.get("cache-control"), "no-store");
      const text = await response.text();
      assert.equal(text, [
        "Claim reference: CLM-900001",
        "Treatment: Physiotherapy",
        "Clinic: Example Test Clinic",
        "Amount: £45.50",
        "Status: We need more information",
        "Submitted: 10 Nov 2026",
        "",
        "What has happened",
        "10 Nov 2026: Submitted",
        "11 Nov 2026: In review",
        "12 Nov 2026: We need more information",
        "",
      ].join("\n"));
      assert.equal(Number(response.headers.get("content-length")), Buffer.byteLength(text));
      for (const personalDetail of [testMember.fullName, testMember.email, testMember.dateOfBirth, testMember.memberRef]) {
        assert.ok(!text.includes(personalDetail), personalDetail);
        assert.ok(!JSON.stringify(summaryApp.logLines).includes(personalDetail), personalDetail);
      }
    } finally {
      await summaryApp.close();
    }
  });

  test("summary downloads return 404 for missing or invalid references without attachment headers", async () => {
    for (const claimRef of ["CLM-999999", "not-a-claim", "CLM-001001%22", "%E0%A4%A"]) {
      const response = await fetch(`${app.baseUrl}/api/claims/${claimRef}/summary`);
      assert.equal(response.status, 404, claimRef);
      assert.deepEqual(await response.json(), { error: "We could not find that claim." });
      assert.equal(response.headers.get("content-disposition"), null);
    }
  });

  test("summary downloads only accept GET requests", async () => {
    const response = await fetch(`${app.baseUrl}/api/claims/CLM-001001/summary`, { method: "POST" });
    assert.equal(response.status, 405);
    assert.equal(response.headers.get("allow"), "GET");
    assert.equal(response.headers.get("content-disposition"), null);
  });

  test("unknown API routes return 404 as JSON", async () => {
    const response = await fetch(`${app.baseUrl}/api/nothing-here`);
    assert.equal(response.status, 404);
    assert.match(response.headers.get("content-type") ?? "", /application\/json/);
    assert.deepEqual(await response.json(), { error: "Not found." });
  });

  test("POST /api/claims saves a valid claim and returns 201", async () => {
    const response = await postJson(app.baseUrl, "/api/claims", {
      memberRef: "CH-100004",
      providerId: 1,
      treatmentType: "Physiotherapy",
      amount: "45.50",
      notes: "Paid at the clinic on the day.",
    });
    assert.equal(response.status, 201);
    const { claim } = (await response.json()) as { claim: Record<string, unknown> };

    assert.match(String(claim.claimRef), /^CLM-005\d{3}$/);
    assert.equal(claim.status, "Submitted");
    assert.equal(claim.statusLabel, "Submitted");
    assert.equal(claim.amountPence, 4550);
    assert.equal(claim.providerName, "Woodgrove Physiotherapy");

    const saved = await fetch(`${app.baseUrl}/api/claims/${String(claim.claimRef)}`);
    assert.equal(saved.status, 200);
  });

  test("POST /api/claims returns 400 with a message for each missing answer", async () => {
    const response = await postJson(app.baseUrl, "/api/claims", { memberRef: "CH-100004" });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      errors: [
        "Choose a treatment.",
        "Choose a clinic.",
        "Enter an amount in pounds and pence, for example 45.50.",
      ],
    });
  });

  test("POST /api/claims returns 400 when the amount is above the plan limit", async () => {
    const response = await postJson(app.baseUrl, "/api/claims", {
      memberRef: "CH-100004",
      providerId: 2,
      treatmentType: "Diagnostic scan",
      amount: "5000",
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      errors: ["Your plan pays up to £1,500.00 per claim. Enter a smaller amount."],
    });
  });

  test("POST /api/claims returns 400 when the clinic does not offer the treatment", async () => {
    const response = await postJson(app.baseUrl, "/api/claims", {
      memberRef: "CH-100004",
      providerId: 3,
      treatmentType: "Physiotherapy",
      amount: "45",
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      errors: ["That clinic does not offer this treatment. Choose another clinic."],
    });
  });

  test("POST /api/claims returns 404 for an unknown member", async () => {
    const response = await postJson(app.baseUrl, "/api/claims", {
      memberRef: "CH-999999",
      providerId: 1,
      treatmentType: "Physiotherapy",
      amount: "45",
    });
    assert.equal(response.status, 404);
  });

  test("POST /api/claims rejects bodies that are not JSON or are too large", async () => {
    const notJson = await fetch(`${app.baseUrl}/api/claims`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{ not json",
    });
    assert.equal(notJson.status, 400);

    const wrongType = await fetch(`${app.baseUrl}/api/claims`, { method: "POST", body: "memberRef=CH-100004" });
    assert.equal(wrongType.status, 415);

    const tooLarge = await postJson(app.baseUrl, "/api/claims", { memberRef: "CH-100004", notes: "x".repeat(11000) });
    assert.equal(tooLarge.status, 413);
  });

  test("PATCH /api/claims/:claimRef/status changes the status and logs only references", async () => {
    const created = await postJson(app.baseUrl, "/api/claims", {
      memberRef: "CH-100004",
      providerId: 4,
      treatmentType: "Eye test",
      amount: "25",
    });
    const { claim } = (await created.json()) as { claim: { claimRef: string } };

    const response = await postJson(
      app.baseUrl,
      `/api/claims/${claim.claimRef}/status`,
      { status: "InReview" },
      "PATCH",
    );
    assert.equal(response.status, 200);
    const body = (await response.json()) as { claim: { status: string; statusLabel: string } };
    assert.equal(body.claim.status, "InReview");
    assert.equal(body.claim.statusLabel, "In review");

    const logLine = app.logLines.find((line) => line.msg === "claim status changed" && line.claimRef === claim.claimRef);
    assert.ok(logLine);
    assert.deepEqual(Object.keys(logLine).sort(), ["claimRef", "from", "level", "msg", "time", "to"]);
    assert.equal(logLine.from, "Submitted");
    assert.equal(logLine.to, "InReview");
  });

  test("PATCH /api/claims/:claimRef/status returns 409 for a change the rules do not allow", async () => {
    const paidClaims = await fetch(`${app.baseUrl}/api/claims?memberRef=CH-100004&status=Paid`);
    const { claims } = (await paidClaims.json()) as { claims: { claimRef: string }[] };
    const paid = claims[0];
    assert.ok(paid);

    const response = await postJson(app.baseUrl, `/api/claims/${paid.claimRef}/status`, { status: "InReview" }, "PATCH");
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: 'A claim that is "Paid" cannot change to "In review".' });
  });

  test("PATCH /api/claims/:claimRef/status returns 400 for an unknown status and 404 for an unknown claim", async () => {
    const badStatus = await postJson(app.baseUrl, "/api/claims/CLM-001001/status", { status: "Lost" }, "PATCH");
    assert.equal(badStatus.status, 400);

    const missing = await postJson(app.baseUrl, "/api/claims/CLM-999999/status", { status: "InReview" }, "PATCH");
    assert.equal(missing.status, 404);
  });

  test("serves the claims page", async () => {
    const response = await fetch(`${app.baseUrl}/`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") ?? "", /^text\/html/);
    assert.match(await response.text(), /<title>Your claims - Contoso Health<\/title>/);
  });

  test("serves scripts and styles with the right content types", async () => {
    const script = await fetch(`${app.baseUrl}/app.js`);
    assert.match(script.headers.get("content-type") ?? "", /^text\/javascript/);
    const styles = await fetch(`${app.baseUrl}/styles.css`);
    assert.match(styles.headers.get("content-type") ?? "", /^text\/css/);
  });

  test("does not serve files from outside the public folder", async () => {
    for (const path of ["/../package.json", "/..%2fpackage.json", "/%2e%2e%2fsrc%2fapp.ts", "/..%5cpackage.json"]) {
      const response = await rawGet(app.baseUrl, path);
      assert.equal(response.status, 404, path);
      assert.doesNotMatch(response.body, /"name": "contoso-health"|createApp/, path);
    }
  });

  test("returns 404 for a page that does not exist", async () => {
    const response = await fetch(`${app.baseUrl}/no-such-page.html`);
    assert.equal(response.status, 404);
  });
});

describe("Contoso Health API errors", () => {
  test("returns 500 with a general message and logs only the request id, path and error message", async () => {
    const failing = createMemoryRepository(loadTestSeed());
    failing.listClaims = async () => {
      throw new Error("Database is not available");
    };
    const app = await startServer(failing);
    try {
      const response = await fetch(`${app.baseUrl}/api/claims?memberRef=CH-100004`);
      assert.equal(response.status, 500);
      const body = (await response.json()) as { error: string; requestId: string };
      assert.equal(body.error, "Sorry, something went wrong on our side. Please try again later.");
      assert.doesNotMatch(body.error, /Database/);

      const logLine = app.logLines.find((line) => line.level === "error");
      assert.ok(logLine);
      assert.deepEqual(Object.keys(logLine).sort(), ["error", "level", "msg", "path", "requestId", "time"]);
      assert.equal(logLine.path, "/api/claims");
      assert.equal(logLine.requestId, body.requestId);
      assert.equal(logLine.error, "Database is not available");
    } finally {
      await app.close();
    }
  });
});
