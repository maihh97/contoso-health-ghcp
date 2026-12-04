import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { canTransition, checkTreatmentCover, validateNewClaim } from "../src/domain/claimRules.ts";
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

describe("checkTreatmentCover", () => {
  test("reports a treatment excluded by the member's plan", () => {
    const essentialPlan = {
      code: "ESSENTIAL" as const,
      name: "Essential",
      perClaimLimitPence: 50000,
      excludedTreatments: ["Talking therapy" as const],
    };
    const member = { ...testMember, planCode: "ESSENTIAL" as const };

    assert.deepEqual(
      checkTreatmentCover({ treatmentType: "Talking therapy", amount: "45.50" }, member, essentialPlan),
      { status: "not-covered" },
    );
  });

  test("uses each plan's own exclusions and limit", () => {
    const essentialPlan = {
      code: "ESSENTIAL" as const,
      name: "Essential",
      perClaimLimitPence: 50000,
      excludedTreatments: ["Talking therapy" as const],
    };
    const essentialMember = { ...testMember, planCode: "ESSENTIAL" as const };

    assert.deepEqual(
      checkTreatmentCover({ treatmentType: "Talking therapy", amount: "45.50" }, testMember, plusPlan),
      { status: "covered", amountPence: 4550 },
    );
    assert.deepEqual(
      checkTreatmentCover({ treatmentType: "Physiotherapy", amount: "500.01" }, essentialMember, essentialPlan),
      { status: "above-limit", limitPence: 50000 },
    );
  });

  test("accepts an amount exactly at the per-claim limit", () => {
    assert.deepEqual(
      checkTreatmentCover({ treatmentType: "Physiotherapy", amount: "1500" }, testMember, plusPlan),
      { status: "covered", amountPence: 150000 },
    );
  });

  test("reports an amount above the per-claim limit", () => {
    assert.deepEqual(
      checkTreatmentCover({ treatmentType: "Physiotherapy", amount: "1500.01" }, testMember, plusPlan),
      { status: "above-limit", limitPence: 150000 },
    );
  });

  test("reports invalid treatment and amount input", () => {
    assert.deepEqual(
      checkTreatmentCover({ treatmentType: "", amount: "not an amount" }, testMember, plusPlan),
      {
        status: "invalid",
        errors: ["Choose a treatment.", "Enter an amount in pounds and pence, for example 45.50."],
      },
    );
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
