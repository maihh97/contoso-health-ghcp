import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { canTransition, validateNewClaim } from "../src/domain/claimRules.ts";
import { plusPlan, testMember } from "./helpers.ts";

describe("validateNewClaim", () => {
  test("accepts a valid claim and returns the amount in pence", () => {
    const result = validateNewClaim(
      { treatmentType: "Physiotherapy", providerId: 1, amount: "45.50", notes: "" },
      testMember,
      plusPlan,
    );
    assert.deepEqual(result, { ok: true, amountPence: 4550 });
  });

  test("rejects an amount above the plan's per-claim limit", () => {
    const result = validateNewClaim(
      { treatmentType: "Physiotherapy", providerId: 1, amount: "100000", notes: "" },
      testMember,
      plusPlan,
    );
    assert.deepEqual(result, {
      ok: false,
      errors: ["Your plan pays up to £1,500.00 per claim. Enter a smaller amount."],
    });
  });

  test("rejects a claim amount of £0", () => {
    const result = validateNewClaim(
      { treatmentType: "Physiotherapy", providerId: 1, amount: "0", notes: "" },
      testMember,
      plusPlan,
    );
    assert.deepEqual(result, {
      ok: false,
      errors: ["Enter an amount more than £0."],
    });
  });

  test("rejects a negative claim amount", () => {
    const result = validateNewClaim(
      { treatmentType: "Physiotherapy", providerId: 1, amount: "-10.50", notes: "" },
      testMember,
      plusPlan,
    );
    assert.deepEqual(result, {
      ok: false,
      errors: ["Enter an amount more than £0."],
    });
  });

  test("rejects a claim amount that is not a number", () => {
    const result = validateNewClaim(
      { treatmentType: "Physiotherapy", providerId: 1, amount: "not-a-number", notes: "" },
      testMember,
      plusPlan,
    );
    assert.deepEqual(result, {
      ok: false,
      errors: ["Enter an amount in pounds and pence, for example 45.50."],
    });
  });

  test("rejects a claim amount with more than two decimal places", () => {
    const result = validateNewClaim(
      { treatmentType: "Physiotherapy", providerId: 1, amount: "10.999", notes: "" },
      testMember,
      plusPlan,
    );
    assert.deepEqual(result, {
      ok: false,
      errors: ["Enter an amount in pounds and pence, for example 45.50."],
    });
  });

  test("accepts a claim exactly at the plan limit", () => {
    const result = validateNewClaim(
      { treatmentType: "Physiotherapy", providerId: 1, amount: "500.00", notes: "" },
      testMember,
      { code: "PLUS", name: "Plus", perClaimLimitPence: 50000, excludedTreatments: [] },
    );
    assert.deepEqual(result, { ok: true, amountPence: 50000 });
  });

  test("rejects a claim 1p above the plan limit", () => {
    const result = validateNewClaim(
      { treatmentType: "Physiotherapy", providerId: 1, amount: "500.01", notes: "" },
      testMember,
      { code: "PLUS", name: "Plus", perClaimLimitPence: 50000, excludedTreatments: [] },
    );
    assert.deepEqual(result, {
      ok: false,
      errors: ["Your plan pays up to £500.00 per claim. Enter a smaller amount."],
    });
  });

  test("rejects talking therapy on the Essential plan", () => {
    const essentialMember = { ...testMember, memberRef: "CH-900002", planCode: "ESSENTIAL" as const };
    const essentialPlan = {
      code: "ESSENTIAL" as const,
      name: "Essential",
      perClaimLimitPence: 50000,
      excludedTreatments: ["Talking therapy"] as const,
    };
    const result = validateNewClaim(
      { treatmentType: "Talking therapy", providerId: 5, amount: "45.50", notes: "" },
      essentialMember,
      essentialPlan,
    );
    assert.deepEqual(result, {
      ok: false,
      errors: ["Talking therapy is not covered by the Essential plan."],
    });
  });

  test("rejects notes over 400 characters", () => {
    const result = validateNewClaim(
      { treatmentType: "Physiotherapy", providerId: 1, amount: "45.50", notes: "a".repeat(401) },
      testMember,
      plusPlan,
    );
    assert.deepEqual(result, {
      ok: false,
      errors: ["Notes must be 400 characters or fewer."],
    });
  });
});

describe("canTransition", () => {
  test("lets a submitted claim move into review", () => {
    assert.equal(canTransition("Submitted", "InReview"), true);
  });

  test("lets an approved claim be paid", () => {
    assert.equal(canTransition("Approved", "Paid"), true);
  });

  test("does not let a paid claim change again", () => {
    assert.equal(canTransition("Paid", "InReview"), false);
  });
});
