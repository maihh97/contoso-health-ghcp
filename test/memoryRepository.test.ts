import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createMemoryRepository } from "../src/data/memoryRepository.ts";
import { fixedNow, loadTestSeed } from "./helpers.ts";

const later = new Date("2026-11-13T10:00:00.000Z");

function createRepository() {
  return createMemoryRepository(loadTestSeed(), { now: () => later });
}

describe("memory repository", () => {
  test("lists plans, clinics and members", async () => {
    const repository = createRepository();
    assert.equal((await repository.listPlans()).length, 3);
    assert.equal((await repository.listProviders()).length, 6);

    const members = await repository.listMembers();
    assert.equal(members.length, 24);
    assert.deepEqual(Object.keys(members[0] ?? {}).sort(), ["fullName", "memberRef", "planCode"]);
  });

  test("lists one member's claims, newest first", async () => {
    const repository = createRepository();
    const claims = await repository.listClaims({ memberRef: "CH-100004" });

    assert.ok(claims.length >= 8);
    assert.ok(claims.every((claim) => claim.memberRef === "CH-100004"));
    const submittedDates = claims.map((claim) => claim.submittedOn);
    assert.deepEqual(submittedDates, [...submittedDates].sort().reverse());
  });

  test("filters claims by status", async () => {
    const repository = createRepository();
    const claims = await repository.listClaims({ status: "InformationRequested" });

    assert.ok(claims.length > 0);
    assert.ok(claims.every((claim) => claim.status === "InformationRequested"));
  });

  test("returns null for a claim that does not exist", async () => {
    const repository = createRepository();
    assert.equal(await repository.getClaim("CLM-999999"), null);
  });

  test("creates a claim with the next reference and a Submitted event", async () => {
    const repository = createRepository();
    const claim = await repository.createClaim({
      memberRef: "CH-100004",
      providerId: 1,
      treatmentType: "Physiotherapy",
      amountPence: 4550,
      notes: null,
    });

    assert.equal(claim.claimRef, "CLM-005001");
    assert.equal(claim.status, "Submitted");
    assert.equal(claim.providerName, "Woodgrove Physiotherapy");
    assert.equal(claim.submittedOn, later.toISOString());

    const events = await repository.listClaimEvents("CLM-005001");
    assert.deepEqual(events, [
      { claimRef: "CLM-005001", status: "Submitted", occurredOn: later.toISOString(), note: null },
    ]);

    const next = await repository.createClaim({
      memberRef: "CH-100004",
      providerId: 4,
      treatmentType: "Eye test",
      amountPence: 2500,
      notes: "Follow-up appointment.",
    });
    assert.equal(next.claimRef, "CLM-005002");
  });

  test("changes a status when the rules allow it and records the change", async () => {
    const repository = createRepository();
    const [submitted] = await repository.listClaims({ memberRef: "CH-100004", status: "Submitted" });
    assert.ok(submitted);

    const result = await repository.updateStatus(submitted.claimRef, "InReview", null);
    assert.equal(result.ok, true);
    assert.ok(result.ok);
    assert.equal(result.from, "Submitted");
    assert.equal(result.claim.status, "InReview");
    assert.equal(result.claim.lastUpdatedOn, later.toISOString());

    const events = await repository.listClaimEvents(submitted.claimRef);
    assert.equal(events.at(-1)?.status, "InReview");
  });

  test("records the decision date when a claim is approved", async () => {
    const repository = createRepository();
    const [inReview] = await repository.listClaims({ memberRef: "CH-100004", status: "InReview" });
    assert.ok(inReview);

    const result = await repository.updateStatus(inReview.claimRef, "Approved", "We will pay this claim.");
    assert.ok(result.ok);
    assert.equal(result.claim.decisionOn, later.toISOString());
  });

  test("refuses a change the rules do not allow", async () => {
    const repository = createRepository();
    const [paid] = await repository.listClaims({ status: "Paid" });
    assert.ok(paid);

    const result = await repository.updateStatus(paid.claimRef, "InReview", null);
    assert.deepEqual(result, { ok: false, reason: "not-allowed", from: "Paid" });
    assert.equal((await repository.getClaim(paid.claimRef))?.status, "Paid");
  });

  test("reports a missing claim when changing a status", async () => {
    const repository = createRepository();
    assert.deepEqual(await repository.updateStatus("CLM-999999", "InReview", null), {
      ok: false,
      reason: "not-found",
    });
  });

  test("returns copies, so callers cannot change stored claims by accident", async () => {
    const repository = createRepository();
    const [claim] = await repository.listClaims({ memberRef: "CH-100004" });
    assert.ok(claim);
    claim.status = "Paid";

    assert.notEqual((await repository.getClaim(claim.claimRef))?.status, "Paid");
  });

  test("works out seeded dates from today", async () => {
    const repository = createMemoryRepository(loadTestSeed(fixedNow));
    const claims = await repository.listClaims({});
    assert.ok(claims.every((claim) => claim.submittedOn <= fixedNow.toISOString()));
  });
});
