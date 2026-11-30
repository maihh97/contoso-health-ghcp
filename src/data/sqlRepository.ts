import { canTransition, formatClaimRef, isDecision } from "../domain/claimRules.ts";
import type {
  Claim,
  ClaimEvent,
  ClaimStatus,
  Member,
  MemberSummary,
  Plan,
  PlanCode,
  Provider,
  TreatmentType,
} from "../domain/types.ts";
import type { ClaimFilter, ClaimRepository, NewClaim, StatusChangeResult } from "./repository.ts";
import type { SqlClient, SqlParam } from "./sqlClient.ts";

export interface SqlRepositoryOptions {
  /** The clock to use for new claims and status changes. */
  now?: () => Date;
}

interface PlanRow {
  PlanCode: PlanCode;
  PlanName: string;
  PerClaimLimitPence: number;
}

interface PlanExclusionRow {
  PlanCode: PlanCode;
  TreatmentType: TreatmentType;
}

interface ProviderRow {
  ProviderId: number;
  ProviderName: string;
  City: string;
  TreatmentType: TreatmentType;
}

interface MemberSummaryRow {
  MemberRef: string;
  FullName: string;
  PlanCode: PlanCode;
}

interface MemberRow extends MemberSummaryRow {
  Email: string;
  DateOfBirth: Date;
  JoinedOn: Date;
}

interface ClaimRow {
  ClaimRef: string;
  MemberRef: string;
  ProviderId: number;
  ProviderName: string;
  TreatmentType: TreatmentType;
  AmountPence: number;
  Status: ClaimStatus;
  SubmittedOn: Date;
  LastUpdatedOn: Date;
  DecisionOn: Date | null;
  Notes: string | null;
}

interface ClaimEventRow {
  ClaimRef: string;
  Status: ClaimStatus;
  OccurredOn: Date;
  Note: string | null;
}

interface OperationsReportRow {
  ClaimRef: string;
  MemberRef: string;
  TreatmentType: TreatmentType;
  ProviderName: string;
  AmountPounds: number;
  DaysWaiting: number;
}

const planColumns = "p.PlanCode, p.PlanName, p.PerClaimLimitPence";

const providerColumns = "p.ProviderId, p.ProviderName, p.City, p.TreatmentType";

const selectClaims = `
SELECT c.ClaimRef, m.MemberRef, c.ProviderId, p.ProviderName, c.TreatmentType, c.AmountPence,
       c.Status, c.SubmittedOn, c.LastUpdatedOn, c.DecisionOn, c.Notes
FROM dbo.Claims AS c
JOIN dbo.Members AS m ON m.MemberId = c.MemberId
JOIN dbo.Providers AS p ON p.ProviderId = c.ProviderId`;

const listClaimsSql = `${selectClaims}
WHERE (@MemberRef IS NULL OR m.MemberRef = @MemberRef)
  AND (@Status IS NULL OR c.Status = @Status)
ORDER BY c.SubmittedOn DESC, c.ClaimRef DESC
OPTION (RECOMPILE);`;

const getClaimSql = `${selectClaims}
WHERE c.ClaimRef = @ClaimRef;`;

const listClaimEventsSql = `
SELECT c.ClaimRef, e.Status, e.OccurredOn, e.Note
FROM dbo.ClaimEvents AS e
JOIN dbo.Claims AS c ON c.ClaimId = e.ClaimId
WHERE c.ClaimRef = @ClaimRef
ORDER BY e.OccurredOn, e.ClaimEventId;`;

const listOperationsReportSql = "EXEC dbo.usp_ClaimsAwaitingDecision;";

const nextClaimNumberSql = "SELECT NEXT VALUE FOR dbo.ClaimNumbers AS ClaimNumber;";

const insertClaimSql = `
INSERT INTO dbo.Claims (ClaimRef, MemberId, ProviderId, TreatmentType, AmountPence, Status, SubmittedOn, LastUpdatedOn, DecisionOn, Notes)
OUTPUT inserted.ClaimId
SELECT @ClaimRef, m.MemberId, @ProviderId, @TreatmentType, @AmountPence, @Status, @Now, @Now, NULL, @Notes
FROM dbo.Members AS m
WHERE m.MemberRef = @MemberRef;`;

const insertEventSql = `
INSERT INTO dbo.ClaimEvents (ClaimId, Status, OccurredOn, Note)
VALUES (@ClaimId, @Status, @Now, @Note);`;

const lockClaimSql = `
SELECT c.ClaimId, c.Status
FROM dbo.Claims AS c WITH (UPDLOCK, HOLDLOCK)
WHERE c.ClaimRef = @ClaimRef;`;

const updateStatusSql = `
UPDATE dbo.Claims
SET Status = @Status,
    LastUpdatedOn = @Now,
    DecisionOn = CASE WHEN @IsDecision = 1 THEN @Now ELSE DecisionOn END
WHERE ClaimId = @ClaimId;`;

function claimRefParam(claimRef: string): SqlParam {
  return { name: "ClaimRef", type: "varchar", length: 12, value: claimRef };
}

function memberRefParam(memberRef: string | null): SqlParam {
  return { name: "MemberRef", type: "varchar", length: 12, value: memberRef };
}

function statusParam(status: ClaimStatus | null): SqlParam {
  return { name: "Status", type: "varchar", length: 20, value: status };
}

function toIsoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function toPlan(row: PlanRow, exclusions: PlanExclusionRow[]): Plan {
  return {
    code: row.PlanCode,
    name: row.PlanName,
    perClaimLimitPence: row.PerClaimLimitPence,
    excludedTreatments: exclusions
      .filter((exclusion) => exclusion.PlanCode === row.PlanCode)
      .map((exclusion) => exclusion.TreatmentType),
  };
}

function toProvider(row: ProviderRow): Provider {
  return { id: row.ProviderId, name: row.ProviderName, city: row.City, treatmentType: row.TreatmentType };
}

function toMemberSummary(row: MemberSummaryRow): MemberSummary {
  return { memberRef: row.MemberRef, fullName: row.FullName, planCode: row.PlanCode };
}

function toMember(row: MemberRow): Member {
  return {
    memberRef: row.MemberRef,
    fullName: row.FullName,
    email: row.Email,
    dateOfBirth: toIsoDate(row.DateOfBirth),
    planCode: row.PlanCode,
    joinedOn: toIsoDate(row.JoinedOn),
  };
}

function toClaim(row: ClaimRow): Claim {
  return {
    claimRef: row.ClaimRef,
    memberRef: row.MemberRef,
    providerId: row.ProviderId,
    providerName: row.ProviderName,
    treatmentType: row.TreatmentType,
    amountPence: row.AmountPence,
    status: row.Status,
    submittedOn: row.SubmittedOn.toISOString(),
    lastUpdatedOn: row.LastUpdatedOn.toISOString(),
    decisionOn: row.DecisionOn === null ? null : row.DecisionOn.toISOString(),
    notes: row.Notes,
  };
}

function toClaimEvent(row: ClaimEventRow): ClaimEvent {
  return { claimRef: row.ClaimRef, status: row.Status, occurredOn: row.OccurredOn.toISOString(), note: row.Note };
}

function toOperationsReportItem(row: OperationsReportRow): OperationsReportItem {
  return {
    claimRef: row.ClaimRef,
    memberRef: row.MemberRef,
    treatmentType: row.TreatmentType,
    clinicName: row.ProviderName,
    amountPounds: row.AmountPounds,
    daysWaiting: row.DaysWaiting,
  };
}

async function findClaim(client: SqlClient, claimRef: string): Promise<Claim | null> {
  const rows = await client.query<ClaimRow>(getClaimSql, [claimRefParam(claimRef)]);
  return rows[0] ? toClaim(rows[0]) : null;
}

/** Keeps the data in SQL Server. Every value goes in as a parameter. */
export function createSqlRepository(client: SqlClient, options: SqlRepositoryOptions = {}): ClaimRepository {
  const now = options.now ?? (() => new Date());

  return {
    async listPlans() {
      const plans = await client.query<PlanRow>(
        `SELECT ${planColumns} FROM dbo.Plans AS p ORDER BY p.PerClaimLimitPence;`,
      );
      const exclusions = await client.query<PlanExclusionRow>(
        "SELECT e.PlanCode, e.TreatmentType FROM dbo.PlanExclusions AS e ORDER BY e.PlanCode, e.TreatmentType;",
      );
      return plans.map((row) => toPlan(row, exclusions));
    },

    async getPlan(code) {
      const planCode: SqlParam = { name: "PlanCode", type: "varchar", length: 12, value: code };
      const plans = await client.query<PlanRow>(
        `SELECT ${planColumns} FROM dbo.Plans AS p WHERE p.PlanCode = @PlanCode;`,
        [planCode],
      );
      if (!plans[0]) {
        return null;
      }
      const exclusions = await client.query<PlanExclusionRow>(
        "SELECT e.PlanCode, e.TreatmentType FROM dbo.PlanExclusions AS e WHERE e.PlanCode = @PlanCode;",
        [planCode],
      );
      return toPlan(plans[0], exclusions);
    },

    async listProviders() {
      const rows = await client.query<ProviderRow>(
        `SELECT ${providerColumns} FROM dbo.Providers AS p ORDER BY p.ProviderName;`,
      );
      return rows.map(toProvider);
    },

    async getProvider(id) {
      const rows = await client.query<ProviderRow>(
        `SELECT ${providerColumns} FROM dbo.Providers AS p WHERE p.ProviderId = @ProviderId;`,
        [{ name: "ProviderId", type: "int", value: id }],
      );
      return rows[0] ? toProvider(rows[0]) : null;
    },

    async listMembers() {
      const rows = await client.query<MemberSummaryRow>(
        "SELECT m.MemberRef, m.FullName, m.PlanCode FROM dbo.Members AS m ORDER BY m.MemberRef;",
      );
      return rows.map(toMemberSummary);
    },

    async getMember(memberRef) {
      const rows = await client.query<MemberRow>(
        `SELECT m.MemberRef, m.FullName, m.Email, m.DateOfBirth, m.PlanCode, m.JoinedOn
FROM dbo.Members AS m
WHERE m.MemberRef = @MemberRef;`,
        [memberRefParam(memberRef)],
      );
      return rows[0] ? toMember(rows[0]) : null;
    },

    async listClaims(filter: ClaimFilter) {
      const rows = await client.query<ClaimRow>(listClaimsSql, [
        memberRefParam(filter.memberRef ?? null),
        statusParam(filter.status ?? null),
      ]);
      return rows.map(toClaim);
    },

    async getClaim(claimRef) {
      return findClaim(client, claimRef);
    },

    async listClaimEvents(claimRef) {
      const rows = await client.query<ClaimEventRow>(listClaimEventsSql, [claimRefParam(claimRef)]);
      return rows.map(toClaimEvent);
    },

    async listOperationsReport() {
      const rows = await client.query<OperationsReportRow>(listOperationsReportSql);
      return rows.map(toOperationsReportItem);
    },

    async createClaim(newClaim: NewClaim) {
      return client.transaction(async (tx) => {
        const [sequence] = await tx.query<{ ClaimNumber: number }>(nextClaimNumberSql);
        if (!sequence) {
          throw new Error("SQL Server did not return a new claim number.");
        }
        const claimRef = formatClaimRef(sequence.ClaimNumber);
        const timestamp = now();

        const [inserted] = await tx.query<{ ClaimId: number }>(insertClaimSql, [
          claimRefParam(claimRef),
          memberRefParam(newClaim.memberRef),
          { name: "ProviderId", type: "int", value: newClaim.providerId },
          { name: "TreatmentType", type: "nvarchar", length: 40, value: newClaim.treatmentType },
          { name: "AmountPence", type: "int", value: newClaim.amountPence },
          statusParam("Submitted"),
          { name: "Now", type: "datetime2", value: timestamp },
          { name: "Notes", type: "nvarchar", length: 400, value: newClaim.notes },
        ]);
        if (!inserted) {
          throw new Error(`There is no member ${newClaim.memberRef}.`);
        }

        await tx.query(insertEventSql, [
          { name: "ClaimId", type: "int", value: inserted.ClaimId },
          statusParam("Submitted"),
          { name: "Now", type: "datetime2", value: timestamp },
          { name: "Note", type: "nvarchar", length: 400, value: null },
        ]);

        const claim = await findClaim(tx, claimRef);
        if (!claim) {
          throw new Error(`Claim ${claimRef} was not saved.`);
        }
        return claim;
      });
    },

    async updateStatus(claimRef: string, to: ClaimStatus, note: string | null): Promise<StatusChangeResult> {
      return client.transaction(async (tx): Promise<StatusChangeResult> => {
        const [current] = await tx.query<{ ClaimId: number; Status: ClaimStatus }>(lockClaimSql, [
          claimRefParam(claimRef),
        ]);
        if (!current) {
          return { ok: false, reason: "not-found" };
        }
        const from = current.Status;
        if (!canTransition(from, to)) {
          return { ok: false, reason: "not-allowed", from };
        }

        const timestamp = now();
        await tx.query(updateStatusSql, [
          statusParam(to),
          { name: "Now", type: "datetime2", value: timestamp },
          { name: "IsDecision", type: "bit", value: isDecision(to) },
          { name: "ClaimId", type: "int", value: current.ClaimId },
        ]);
        await tx.query(insertEventSql, [
          { name: "ClaimId", type: "int", value: current.ClaimId },
          statusParam(to),
          { name: "Now", type: "datetime2", value: timestamp },
          { name: "Note", type: "nvarchar", length: 400, value: note },
        ]);

        const claim = await findClaim(tx, claimRef);
        if (!claim) {
          throw new Error(`Claim ${claimRef} disappeared while its status was changing.`);
        }
        return { ok: true, claim, from };
      });
    },

    async close() {
      await client.close();
    },
  };
}
