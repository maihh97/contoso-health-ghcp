import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { buildSeedData, claimDays, daysAgoToIso } from "../src/data/seed.ts";
import { canTransition, isClaimStatus, isTreatmentType, validateNewClaim } from "../src/domain/claimRules.ts";
import { buildSeedSql, generateSeedFile } from "../scripts/generate-seed.ts";
import { fixedNow, readRepoFile, readSeedFileSync } from "./helpers.ts";

const seed = readSeedFileSync();

function claimsFor(memberRef: string) {
  return seed.claims.filter((claim) => claim.memberRef === memberRef);
}

describe("seed data", () => {
  test("has the three plans with their limits and exclusions", () => {
    assert.deepEqual(
      seed.plans.map((plan) => [plan.code, plan.name, plan.perClaimLimitPence, plan.excludedTreatments]),
      [
        ["ESSENTIAL", "Essential", 50000, ["Talking therapy"]],
        ["PLUS", "Plus", 150000, []],
        ["PREMIER", "Premier", 300000, []],
      ],
    );
  });

  test("has six fictional clinics, one for each treatment", () => {
    assert.deepEqual(
      seed.providers.map((provider) => [provider.id, provider.name, provider.city, provider.treatmentType]),
      [
        [1, "Woodgrove Physiotherapy", "Leeds", "Physiotherapy"],
        [2, "Fabrikam Diagnostics", "Bristol", "Diagnostic scan"],
        [3, "Northwind Dental Care", "Manchester", "Dental check-up"],
        [4, "Tailspin Eye Care", "Glasgow", "Eye test"],
        [5, "Litware Talking Therapies", "Cardiff", "Talking therapy"],
        [6, "Proseware Health Clinic", "London", "Consultation"],
      ],
    );
  });

  test("has 24 fictional members with natural names and example email addresses", () => {
    const placeholderSurnames = ["Example", "Sample", "Placeholder", "Specimen", "Testwood", "Mockley", "Demoson", "Fictional"];
    assert.equal(seed.members.length, 24);
    assert.match(seed.description, /All people, clinics and claims are fictional/);
    seed.members.forEach((member, index) => {
      assert.equal(member.memberRef, `CH-${100001 + index}`);
      const [firstName, surname] = member.fullName.split(" ");
      assert.match(member.fullName, /^[A-Z][a-z]+ [A-Z][a-z]+$/, member.memberRef);
      assert.ok(!placeholderSurnames.includes(surname ?? ""), member.memberRef);
      assert.equal(member.email, `${firstName}.${surname}@example.com`.toLowerCase());
      const birthYear = Number(member.dateOfBirth.slice(0, 4));
      assert.ok(birthYear >= 1950 && birthYear <= 2004, member.dateOfBirth);
      assert.ok(seed.plans.some((plan) => plan.code === member.planCode));
    });
    assert.equal(new Set(seed.members.map((member) => member.planCode)).size, 3);
    assert.equal(seed.members.find((member) => member.memberRef === "CH-100004")?.fullName, "Taylor Morgan");
  });

  test("has about 120 claims with unique references in date order", () => {
    assert.ok(seed.claims.length >= 100 && seed.claims.length <= 140, String(seed.claims.length));
    seed.claims.forEach((claim, index) => {
      assert.equal(claim.claimRef, `CLM-${String(1001 + index).padStart(6, "0")}`);
    });
    const submitted = seed.claims.map((claim) => claimDays(claim).submittedDaysAgo);
    assert.deepEqual(submitted, [...submitted].sort((a, b) => b - a));
  });

  test("every claim is valid under its member's plan", () => {
    for (const claim of seed.claims) {
      const member = seed.members.find((candidate) => candidate.memberRef === claim.memberRef);
      assert.ok(member, claim.claimRef);
      const plan = seed.plans.find((candidate) => candidate.code === member.planCode);
      assert.ok(plan, claim.claimRef);
      const provider = seed.providers.find((candidate) => candidate.id === claim.providerId);
      assert.equal(provider?.treatmentType, claim.treatmentType, claim.claimRef);
      assert.ok(isTreatmentType(claim.treatmentType));

      const pounds = `${Math.floor(claim.amountPence / 100)}.${String(claim.amountPence % 100).padStart(2, "0")}`;
      const result = validateNewClaim(
        { treatmentType: claim.treatmentType, providerId: claim.providerId, amount: pounds, notes: claim.notes ?? "" },
        member,
        plan,
      );
      assert.deepEqual(result, { ok: true, amountPence: claim.amountPence }, claim.claimRef);
    }
  });

  test("every claim's events follow the claim rules and are in date order", () => {
    for (const claim of seed.claims) {
      const [first, ...rest] = claim.events;
      assert.equal(first?.status, "Submitted", claim.claimRef);
      let previous = first;
      for (const event of rest) {
        assert.ok(isClaimStatus(event.status), claim.claimRef);
        assert.ok(previous && canTransition(previous.status, event.status), `${claim.claimRef}: ${previous?.status} to ${event.status}`);
        assert.ok(previous && event.daysAgo < previous.daysAgo, `${claim.claimRef} events are in date order`);
        previous = event;
      }
      assert.equal(claim.events.at(-1)?.status, claim.status, claim.claimRef);
      assert.ok((claim.events.at(-1)?.daysAgo ?? -1) >= 0, claim.claimRef);
    }
  });

  test("asks for more information with a plain note", () => {
    const requests = seed.claims.flatMap((claim) => claim.events).filter((event) => event.status === "InformationRequested");
    assert.ok(requests.length > 0);
    for (const event of requests) {
      assert.match(event.note ?? "", /^Please .+\.$/);
    }
    assert.ok(requests.some((event) => event.note === "Please send the invoice from the clinic."));
  });

  test("gives the first member shown in the app a claim in every status", () => {
    const claims = claimsFor("CH-100004");
    const count = (status: string) => claims.filter((claim) => claim.status === status).length;
    assert.ok(claims.length >= 8);
    assert.ok(count("InformationRequested") >= 2);
    assert.ok(count("Submitted") >= 1);
    assert.ok(count("InReview") >= 1);
    assert.ok(count("Approved") >= 1);
    assert.ok(count("Rejected") >= 1);
    assert.ok(count("Paid") >= 1);
  });

  test("includes at least ten claims still waiting for a decision after more than 14 days", () => {
    const slow = seed.claims.filter(
      (claim) => (claim.status === "Submitted" || claim.status === "InReview") && claimDays(claim).submittedDaysAgo > 14,
    );
    assert.ok(slow.length >= 10, String(slow.length));
    assert.ok(new Set(slow.map((claim) => claim.memberRef)).size > 1);
  });

  test("is exactly what scripts/generate-seed.ts creates", () => {
    assert.deepEqual(generateSeedFile(), seed);
  });

  test("database/03-seed.sql matches the seed data", () => {
    assert.equal(readRepoFile("database", "03-seed.sql"), buildSeedSql(seed));
  });

  test("03-seed.sql works dates out from the time it runs", () => {
    const sql = readRepoFile("database", "03-seed.sql");
    assert.match(sql, /DATEADD\(day, -\d+, SYSUTCDATETIME\(\)\)/);
    assert.doesNotMatch(sql, /'20\d\d-\d\d-\d\dT/);
  });
});

describe("loading the seed data", () => {
  test("turns days ago into dates before now", () => {
    assert.equal(daysAgoToIso(0, fixedNow), "2026-11-12T09:30:00.000Z");
    assert.equal(daysAgoToIso(2, fixedNow), "2026-11-10T09:30:00.000Z");
  });

  test("works out when each claim was submitted, last updated and decided", () => {
    const data = buildSeedData(seed, fixedNow);
    const paid = seed.claims.find((claim) => claim.status === "Paid");
    assert.ok(paid);
    const claim = data.claims.find((candidate) => candidate.claimRef === paid.claimRef);
    const days = claimDays(paid);

    assert.equal(claim?.submittedOn, daysAgoToIso(days.submittedDaysAgo, fixedNow));
    assert.equal(claim?.lastUpdatedOn, daysAgoToIso(days.lastUpdatedDaysAgo, fixedNow));
    assert.equal(claim?.decisionOn, daysAgoToIso(days.decisionDaysAgo ?? 0, fixedNow));
    assert.equal(claim?.providerName, seed.providers.find((provider) => provider.id === paid.providerId)?.name);
    assert.equal(data.events.length, seed.claims.reduce((total, current) => total + current.events.length, 0));
  });
});
