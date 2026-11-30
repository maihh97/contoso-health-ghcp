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
