import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { SqlClient, SqlParam } from "../src/data/sqlClient.ts";
import { createSqlRepository } from "../src/data/sqlRepository.ts";

interface RecordedQuery {
  text: string;
  params: SqlParam[];
  inTransaction: boolean;
}

type CannedRows = (text: string, params: SqlParam[]) => unknown[];

/** A pretend SQL client that records every query and returns canned rows. */
function createFakeClient(cannedRows: CannedRows = () => []) {
  const queries: RecordedQuery[] = [];
  let transactions = 0;

  function clientFor(inTransaction: boolean): SqlClient {
    const client: SqlClient = {
      async query<T>(text: string, params: SqlParam[] = []): Promise<T[]> {
        queries.push({ text, params, inTransaction });
        return cannedRows(text, params) as T[];
      },
      async transaction<R>(work: (tx: SqlClient) => Promise<R>): Promise<R> {
        if (inTransaction) {
          return work(client);
        }
        transactions += 1;
        return work(clientFor(true));
      },
      async close() {},
    };
    return client;
  }

  return { client: clientFor(false), queries, transactionCount: () => transactions };
}

const now = new Date("2026-11-12T09:30:00.000Z");

const claimRow = {
  ClaimRef: "CLM-001234",
  MemberRef: "CH-900001",
  ProviderId: 1,
  ProviderName: "Woodgrove Physiotherapy",
  TreatmentType: "Physiotherapy",
  AmountPence: 4550,
  Status: "Submitted",
  SubmittedOn: new Date("2026-11-10T08:00:00.000Z"),
  LastUpdatedOn: new Date("2026-11-11T08:00:00.000Z"),
  DecisionOn: null,
  Notes: null,
};

function paramValue(query: RecordedQuery | undefined, name: string): unknown {
  return query?.params.find((param) => param.name === name)?.value;
}

describe("SQL repository", () => {
  test("filters claims with parameters, not by joining values into the SQL", async () => {
    const fake = createFakeClient(() => [claimRow]);
    const repository = createSqlRepository(fake.client);

    await repository.listClaims({ memberRef: "CH-900001", status: "Submitted" });

    const [query] = fake.queries;
    assert.ok(query);
    assert.match(query.text, /m\.MemberRef = @MemberRef/);
    assert.match(query.text, /c\.Status = @Status/);
    assert.doesNotMatch(query.text, /CH-900001|'Submitted'/);
    assert.equal(paramValue(query, "MemberRef"), "CH-900001");
    assert.equal(paramValue(query, "Status"), "Submitted");
  });

  test("sends NULL parameters when there is no filter", async () => {
    const fake = createFakeClient(() => []);
    await createSqlRepository(fake.client).listClaims({});

    assert.equal(paramValue(fake.queries[0], "MemberRef"), null);
    assert.equal(paramValue(fake.queries[0], "Status"), null);
  });

  test("turns rows into claims with ISO dates", async () => {
    const fake = createFakeClient(() => [claimRow]);
    const claim = await createSqlRepository(fake.client).getClaim("CLM-001234");

    assert.deepEqual(claim, {
      claimRef: "CLM-001234",
      memberRef: "CH-900001",
      providerId: 1,
      providerName: "Woodgrove Physiotherapy",
      treatmentType: "Physiotherapy",
      amountPence: 4550,
      status: "Submitted",
      submittedOn: "2026-11-10T08:00:00.000Z",
      lastUpdatedOn: "2026-11-11T08:00:00.000Z",
      decisionOn: null,
      notes: null,
    });
  });

  test("returns null when a claim is not found", async () => {
    const fake = createFakeClient(() => []);
    assert.equal(await createSqlRepository(fake.client).getClaim("CLM-999999"), null);
  });

  test("reads members, including dates of birth as ISO dates", async () => {
    const fake = createFakeClient(() => [
      {
        MemberRef: "CH-900001",
        FullName: "Test Example",
        Email: "test.example@example.com",
        DateOfBirth: new Date("1980-01-01T00:00:00.000Z"),
        PlanCode: "PLUS",
        JoinedOn: new Date("2020-01-01T00:00:00.000Z"),
      },
    ]);
    const member = await createSqlRepository(fake.client).getMember("CH-900001");

    assert.deepEqual(member, {
      memberRef: "CH-900001",
      fullName: "Test Example",
      email: "test.example@example.com",
      dateOfBirth: "1980-01-01",
      planCode: "PLUS",
      joinedOn: "2020-01-01",
    });
    assert.equal(paramValue(fake.queries[0], "MemberRef"), "CH-900001");
  });

  test("reads plans with the treatments they do not cover", async () => {
    const fake = createFakeClient((text) =>
      text.includes("dbo.PlanExclusions")
        ? [{ PlanCode: "ESSENTIAL", TreatmentType: "Talking therapy" }]
        : [
            { PlanCode: "ESSENTIAL", PlanName: "Essential", PerClaimLimitPence: 50000 },
            { PlanCode: "PLUS", PlanName: "Plus", PerClaimLimitPence: 150000 },
          ],
    );
    const plans = await createSqlRepository(fake.client).listPlans();

    assert.deepEqual(plans, [
      { code: "ESSENTIAL", name: "Essential", perClaimLimitPence: 50000, excludedTreatments: ["Talking therapy"] },
      { code: "PLUS", name: "Plus", perClaimLimitPence: 150000, excludedTreatments: [] },
    ]);
  });

  test("creates a claim with the next sequence number and a Submitted event in one transaction", async () => {
    const fake = createFakeClient((text) => {
      if (text.includes("NEXT VALUE FOR dbo.ClaimNumbers")) return [{ ClaimNumber: 5001 }];
      if (text.includes("INSERT INTO dbo.Claims")) return [{ ClaimId: 42 }];
      if (text.includes("WHERE c.ClaimRef = @ClaimRef")) return [{ ...claimRow, ClaimRef: "CLM-005001" }];
      return [];
    });
    const repository = createSqlRepository(fake.client, { now: () => now });

    const claim = await repository.createClaim({
      memberRef: "CH-900001",
      providerId: 1,
      treatmentType: "Physiotherapy",
      amountPence: 4550,
      notes: "Paid at the clinic on the day.",
    });

    assert.equal(claim.claimRef, "CLM-005001");
    assert.equal(fake.transactionCount(), 1);
    assert.ok(fake.queries.every((query) => query.inTransaction));

    const [sequence, insertClaim, insertEvent] = fake.queries;
    assert.match(sequence?.text ?? "", /NEXT VALUE FOR dbo\.ClaimNumbers/);
    assert.match(insertClaim?.text ?? "", /INSERT INTO dbo\.Claims/);
    assert.equal(paramValue(insertClaim, "ClaimRef"), "CLM-005001");
    assert.equal(paramValue(insertClaim, "AmountPence"), 4550);
    assert.equal(paramValue(insertClaim, "Status"), "Submitted");
    assert.equal(paramValue(insertClaim, "Notes"), "Paid at the clinic on the day.");
    assert.equal(paramValue(insertClaim, "Now"), now);

    assert.match(insertEvent?.text ?? "", /INSERT INTO dbo\.ClaimEvents/);
    assert.equal(paramValue(insertEvent, "ClaimId"), 42);
    assert.equal(paramValue(insertEvent, "Status"), "Submitted");
  });

  test("refuses a status change the claim rules do not allow, without updating anything", async () => {
    const fake = createFakeClient((text) => (text.includes("UPDLOCK") ? [{ ClaimId: 7, Status: "Paid" }] : []));
    const result = await createSqlRepository(fake.client).updateStatus("CLM-001234", "InReview", null);

    assert.deepEqual(result, { ok: false, reason: "not-allowed", from: "Paid" });
    assert.ok(fake.queries.every((query) => !/UPDATE dbo\.Claims|INSERT INTO/.test(query.text)));
  });

  test("updates the status and records an event in one transaction", async () => {
    const fake = createFakeClient((text) => {
      if (text.includes("UPDLOCK")) return [{ ClaimId: 7, Status: "InReview" }];
      if (text.includes("WHERE c.ClaimRef = @ClaimRef")) return [{ ...claimRow, Status: "Approved" }];
      return [];
    });
    const result = await createSqlRepository(fake.client, { now: () => now }).updateStatus(
      "CLM-001234",
      "Approved",
      "We will pay this claim.",
    );

    assert.ok(result.ok);
    assert.equal(result.from, "InReview");
    assert.equal(fake.transactionCount(), 1);
    const update = fake.queries.find((query) => query.text.includes("UPDATE dbo.Claims"));
    assert.equal(paramValue(update, "Status"), "Approved");
    assert.equal(paramValue(update, "IsDecision"), true);
    const insertEvent = fake.queries.find((query) => query.text.includes("INSERT INTO dbo.ClaimEvents"));
    assert.equal(paramValue(insertEvent, "Note"), "We will pay this claim.");
  });

  test("reports a missing claim when changing a status", async () => {
    const fake = createFakeClient(() => []);
    assert.deepEqual(await createSqlRepository(fake.client).updateStatus("CLM-999999", "InReview", null), {
      ok: false,
      reason: "not-found",
    });
  });

  test("lists columns explicitly and passes every value as a parameter", async () => {
    const fake = createFakeClient((text) => {
      if (text.includes("NEXT VALUE FOR")) return [{ ClaimNumber: 5001 }];
      if (text.includes("INSERT INTO dbo.Claims")) return [{ ClaimId: 1 }];
      if (text.includes("UPDLOCK")) return [{ ClaimId: 1, Status: "Submitted" }];
      return [];
    });
    const repository = createSqlRepository(fake.client, { now: () => now });

    await repository.listPlans();
    await repository.getPlan("PLUS");
    await repository.listProviders();
    await repository.getProvider(3);
    await repository.listMembers();
    await repository.getMember("CH-900001");
    await repository.listClaims({ memberRef: "CH-900001" });
    await repository.getClaim("CLM-001234");
    await repository.listClaimEvents("CLM-001234");
    await repository.createClaim({
      memberRef: "CH-900001",
      providerId: 1,
      treatmentType: "Physiotherapy",
      amountPence: 4550,
      notes: "Booked after a referral from my GP.",
    }).catch(() => undefined);
    await repository.updateStatus("CLM-001234", "InReview", "Checking the invoice.").catch(() => undefined);

    assert.ok(fake.queries.length >= 12);
    for (const query of fake.queries) {
      assert.doesNotMatch(query.text, /SELECT\s+\*/i, query.text);
      assert.doesNotMatch(query.text, /'/, `no values are written into the SQL: ${query.text}`);
      for (const param of query.params) {
        assert.match(query.text, new RegExp(`@${param.name}\\b`), `@${param.name} is used in the SQL`);
      }
    }
  });
});
