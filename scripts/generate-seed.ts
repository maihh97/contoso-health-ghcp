// Creates the made-up demo data: database/seed/seed-data.json for the app and database/03-seed.sql for SQL Server.
// The same seed number always gives the same data. Run it with: npm run seed:generate
import { writeFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { claimDays, seedFilePath } from "../src/data/seed.ts";
import type { SeedClaim, SeedEvent, SeedFile } from "../src/data/seed.ts";
import type { ClaimStatus, Member, Plan, PlanCode, Provider, TreatmentType } from "../src/domain/types.ts";
import { isMain } from "./lib/is-main.ts";

export const seedSqlPath = resolve(import.meta.dirname, "..", "database", "03-seed.sql");

export const defaultSeedNumber = 20261130;

/** The member the app shows first. */
export const defaultMemberRef = "CH-100004";

type Random = () => number;

const plans: Plan[] = [
  { code: "ESSENTIAL", name: "Essential", perClaimLimitPence: 50000, excludedTreatments: ["Talking therapy"] },
  { code: "PLUS", name: "Plus", perClaimLimitPence: 150000, excludedTreatments: [] },
  { code: "PREMIER", name: "Premier", perClaimLimitPence: 300000, excludedTreatments: [] },
];

const providers: Provider[] = [
  { id: 1, name: "Woodgrove Physiotherapy", city: "Leeds", treatmentType: "Physiotherapy" },
  { id: 2, name: "Fabrikam Diagnostics", city: "Bristol", treatmentType: "Diagnostic scan" },
  { id: 3, name: "Northwind Dental Care", city: "Manchester", treatmentType: "Dental check-up" },
  { id: 4, name: "Tailspin Eye Care", city: "Glasgow", treatmentType: "Eye test" },
  { id: 5, name: "Litware Talking Therapies", city: "Cardiff", treatmentType: "Talking therapy" },
  { id: 6, name: "Proseware Health Clinic", city: "London", treatmentType: "Consultation" },
];

const firstNames = [
  "Alex", "Sam", "Jordan", "Taylor", "Morgan", "Riley", "Casey", "Jamie",
  "Avery", "Quinn", "Rowan", "Harper", "Robin", "Charlie", "Drew", "Emerson",
  "Finley", "Hayden", "Kai", "Logan", "Parker", "Reese", "Skyler", "Toby",
];

const surnames = ["Morgan", "Wilson", "Bennett", "Turner", "Hughes", "Clarke", "Patel", "Reed"];

/** Typical prices in pence. Only prices within the member's plan limit are used. */
const typicalAmounts: Record<TreatmentType, number[]> = {
  "Consultation": [15000, 17500, 19500, 22000, 25000, 27500],
  "Physiotherapy": [4500, 5500, 6000, 6500, 7500, 13000, 19500],
  "Diagnostic scan": [24500, 32000, 39500, 45000, 62500, 85000, 120000, 185000, 240000],
  "Dental check-up": [3800, 4550, 5500, 6500, 8900, 12000],
  "Talking therapy": [6500, 8000, 9500, 26000, 38000, 48000],
  "Eye test": [2500, 3500, 4550, 6000, 8500],
};

const memberNotes = [
  "Paid at the clinic on the day.",
  "Follow-up appointment.",
  "Second session in a course of treatment.",
  "Booked after a referral from my GP.",
];

const informationRequests = [
  "Please send the invoice from the clinic.",
  "Please send a receipt that shows the date of your treatment.",
  "Please tell us the date of your appointment.",
  "Please send the referral letter from your GP.",
];

const rejectionReasons = [
  "We could not match this invoice to an appointment at the clinic.",
  "This claim was sent twice. We have kept the other one.",
  "We have already paid for this treatment in another claim.",
];

const informationReceived = "Thank you. We have the information we asked for.";
const approvedNote = "We will pay this claim into your bank account within 5 working days.";
const paidNote = "Paid into your bank account.";

/** A small, fast random number generator (mulberry32). The same seed always gives the same numbers. */
export function createRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomInt(random: Random, min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}

function pick<T>(random: Random, items: readonly T[]): T {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) {
    throw new Error("Cannot pick from an empty list.");
  }
  return item;
}

function shuffle<T>(random: Random, items: readonly T[]): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = randomInt(random, 0, index);
    [result[index], result[other]] = [result[other] as T, result[index] as T];
  }
  return result;
}

function pickWeighted<T>(random: Random, choices: readonly (readonly [T, number])[]): T {
  const total = choices.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = random() * total;
  for (const [choice, weight] of choices) {
    roll -= weight;
    if (roll < 0) {
      return choice;
    }
  }
  return pick(random, choices)[0];
}

function isoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function planFor(member: Member): Plan {
  const plan = plans.find((candidate) => candidate.code === member.planCode);
  if (!plan) {
    throw new Error(`Unknown plan ${member.planCode}.`);
  }
  return plan;
}

function providerFor(treatmentType: TreatmentType): Provider {
  const provider = providers.find((candidate) => candidate.treatmentType === treatmentType);
  if (!provider) {
    throw new Error(`No clinic offers ${treatmentType}.`);
  }
  return provider;
}

function createMembers(random: Random): Member[] {
  const otherSurnames = surnames.flatMap((surname) => [surname, surname, surname]);
  otherSurnames.splice(otherSurnames.indexOf("Morgan"), 1);
  const shuffledSurnames = shuffle(random, otherSurnames);
  const planCodes: PlanCode[] = [
    ...Array<PlanCode>(8).fill("ESSENTIAL"),
    ...Array<PlanCode>(8).fill("PLUS"),
    ...Array<PlanCode>(7).fill("PREMIER"),
  ];
  const shuffledPlans = shuffle(random, planCodes);

  return firstNames.map((firstName, index) => {
    const memberRef = `CH-${100001 + index}`;
    const isDefaultMember = memberRef === defaultMemberRef;
    const surname = isDefaultMember ? "Morgan" : shuffledSurnames.pop();
    const planCode = isDefaultMember ? "PLUS" : shuffledPlans.pop();
    if (surname === undefined || planCode === undefined) {
      throw new Error("Ran out of surnames or plans.");
    }
    const birthYear = randomInt(random, 1950, 2004);
    const joinedYear = randomInt(random, Math.max(2016, birthYear + 19), 2024);
    return {
      memberRef,
      fullName: `${firstName} ${surname}`,
      email: `${firstName}.${surname}@example.com`.toLowerCase(),
      dateOfBirth: isoDate(birthYear, randomInt(random, 1, 12), randomInt(random, 1, 28)),
      planCode,
      joinedOn: isoDate(joinedYear, randomInt(random, 1, 12), randomInt(random, 1, 28)),
    };
  });
}

/** How many days usually pass between two statuses. */
function gapRange(from: ClaimStatus, to: ClaimStatus): [number, number] {
  if (from === "Submitted") return [1, 3];
  if (from === "InReview" && to === "InformationRequested") return [1, 4];
  if (from === "InformationRequested") return [2, 9];
  if (from === "Approved") return [2, 5];
  return [1, 5];
}

function eventNote(random: Random, status: ClaimStatus, previous: ClaimStatus | undefined): string | null {
  switch (status) {
    case "InReview":
      return previous === "InformationRequested" ? informationReceived : null;
    case "InformationRequested":
      return pick(random, informationRequests);
    case "Approved":
      return approvedNote;
    case "Rejected":
      return pick(random, rejectionReasons);
    case "Paid":
      return paidNote;
    default:
      return null;
  }
}

function planGaps(random: Random, statuses: readonly ClaimStatus[]): number[] {
  return statuses.slice(1).map((status, index) => {
    const [min, max] = gapRange(statuses[index] as ClaimStatus, status);
    return randomInt(random, min, max);
  });
}

function layOutEvents(
  random: Random,
  statuses: readonly ClaimStatus[],
  gaps: readonly number[],
  submittedDaysAgo: number,
): SeedEvent[] {
  let daysAgo = submittedDaysAgo;
  return statuses.map((status, index) => {
    if (index > 0) {
      daysAgo -= gaps[index - 1] ?? 0;
    }
    return { status, daysAgo, note: eventNote(random, status, statuses[index - 1]) };
  });
}

function total(numbers: readonly number[]): number {
  return numbers.reduce((sum, value) => sum + value, 0);
}

function pathTo(random: Random, status: ClaimStatus): ClaimStatus[] {
  switch (status) {
    case "Submitted":
      return ["Submitted"];
    case "InReview":
      return ["Submitted", "InReview"];
    case "InformationRequested":
      return ["Submitted", "InReview", "InformationRequested"];
    case "Approved":
      return random() < 0.25
        ? ["Submitted", "InReview", "InformationRequested", "InReview", "Approved"]
        : ["Submitted", "InReview", "Approved"];
    case "Rejected":
      return random() < 0.3 ? ["Submitted", "Rejected"] : ["Submitted", "InReview", "Rejected"];
    case "Paid":
      return random() < 0.2
        ? ["Submitted", "InReview", "InformationRequested", "InReview", "Approved", "Paid"]
        : ["Submitted", "InReview", "Approved", "Paid"];
  }
}

/** How recently the last thing happened to a claim with this status, in days. */
function lastEventWindow(status: ClaimStatus): [number, number] {
  switch (status) {
    case "Submitted":
    case "InReview":
      return [0, 13];
    case "InformationRequested":
      return [1, 25];
    case "Approved":
      return [0, 6];
    case "Rejected":
      return [2, 300];
    case "Paid":
      return [1, 330];
  }
}

interface DraftClaim {
  memberRef: string;
  treatmentType: TreatmentType;
  amountPence: number;
  notes: string | null;
  events: SeedEvent[];
}

function randomTreatment(random: Random, member: Member): { treatmentType: TreatmentType; amountPence: number } {
  const plan = planFor(member);
  const treatments = providers
    .map((provider) => provider.treatmentType)
    .filter((treatmentType) => !plan.excludedTreatments.includes(treatmentType));
  const treatmentType = pick(random, treatments);
  const amounts = typicalAmounts[treatmentType].filter((amount) => amount <= plan.perClaimLimitPence);
  return { treatmentType, amountPence: pick(random, amounts) };
}

function randomMemberNote(random: Random): string | null {
  return random() < 0.25 ? pick(random, memberNotes) : null;
}

/** A claim with any status. Claims still waiting for a decision are never more than 13 days old. */
function randomClaim(random: Random, member: Member): DraftClaim {
  const status = pickWeighted<ClaimStatus>(random, [
    ["Paid", 45],
    ["Rejected", 10],
    ["Approved", 8],
    ["InformationRequested", 9],
    ["InReview", 12],
    ["Submitted", 16],
  ]);
  const statuses = pathTo(random, status);
  const gaps = planGaps(random, statuses);
  const [earliest, latest] = lastEventWindow(status);
  const waiting = status === "Submitted" || status === "InReview";
  const lastDaysAgo = randomInt(random, earliest, waiting ? latest - total(gaps) : latest);
  return {
    memberRef: member.memberRef,
    ...randomTreatment(random, member),
    notes: randomMemberNote(random),
    events: layOutEvents(random, statuses, gaps, lastDaysAgo + total(gaps)),
  };
}

/** A claim that is still waiting for a decision after more than two weeks. */
function slowClaim(random: Random, member: Member, status: "Submitted" | "InReview", submittedDaysAgo: number): DraftClaim {
  const statuses: ClaimStatus[] =
    status === "Submitted"
      ? ["Submitted"]
      : random() < 0.4
        ? ["Submitted", "InReview", "InformationRequested", "InReview"]
        : ["Submitted", "InReview"];
  return {
    memberRef: member.memberRef,
    ...randomTreatment(random, member),
    notes: randomMemberNote(random),
    events: layOutEvents(random, statuses, planGaps(random, statuses), submittedDaysAgo),
  };
}

/** The member the app shows first has claims in every status. */
function defaultMemberClaims(): DraftClaim[] {
  const event = (status: ClaimStatus, daysAgo: number, note: string | null = null): SeedEvent => ({
    status,
    daysAgo,
    note,
  });
  const claim = (
    treatmentType: TreatmentType,
    amountPence: number,
    notes: string | null,
    events: SeedEvent[],
  ): DraftClaim => ({ memberRef: defaultMemberRef, treatmentType, amountPence, notes, events });

  return [
    claim("Physiotherapy", 6500, "Paid at the clinic on the day.", [
      event("Submitted", 212),
      event("InReview", 210),
      event("Approved", 206, approvedNote),
      event("Paid", 202, paidNote),
    ]),
    claim("Physiotherapy", 6500, "Second session in a course of treatment.", [
      event("Submitted", 128),
      event("InReview", 127),
      event("Approved", 123, approvedNote),
      event("Paid", 120, paidNote),
    ]),
    claim("Dental check-up", 5500, null, [
      event("Submitted", 74),
      event("InReview", 72),
      event("Approved", 69, approvedNote),
      event("Paid", 66, paidNote),
    ]),
    claim("Consultation", 19500, null, [
      event("Submitted", 58),
      event("InReview", 57),
      event("Rejected", 53, "We have already paid for this treatment in another claim."),
    ]),
    claim("Diagnostic scan", 45000, "Booked after a referral from my GP.", [
      event("Submitted", 23),
      event("InReview", 21),
      event("InformationRequested", 19, "Please send the invoice from the clinic."),
    ]),
    claim("Talking therapy", 9500, null, [
      event("Submitted", 16),
      event("InReview", 15),
      event("InformationRequested", 13, "Please send a receipt that shows the date of your treatment."),
    ]),
    claim("Eye test", 3500, null, [
      event("Submitted", 12),
      event("InReview", 11),
      event("Approved", 6, approvedNote),
    ]),
    claim("Consultation", 22000, "Follow-up appointment.", [event("Submitted", 9), event("InReview", 7)]),
    claim("Physiotherapy", 4550, null, [event("Submitted", 2)]),
  ];
}

/** Builds the whole data set. The same seed number always gives the same result. */
export function generateSeedFile(seedNumber: number = defaultSeedNumber): SeedFile {
  const random = createRandom(seedNumber);
  const members = createMembers(random);
  const otherMembers = members.filter((member) => member.memberRef !== defaultMemberRef);

  const drafts: DraftClaim[] = [...defaultMemberClaims()];

  const slowClaimAges = [61, 52, 44, 38, 33, 29, 26, 23, 21, 19, 17, 16];
  slowClaimAges.forEach((age, index) => {
    drafts.push(slowClaim(random, pick(random, otherMembers), index % 2 === 0 ? "InReview" : "Submitted", age));
  });

  for (const member of otherMembers) {
    drafts.push(randomClaim(random, member), randomClaim(random, member));
  }
  while (drafts.length < 120) {
    drafts.push(randomClaim(random, pick(random, otherMembers)));
  }

  const ordered = drafts
    .map((draft, index) => ({ draft, index }))
    .sort((a, b) => (b.draft.events[0]?.daysAgo ?? 0) - (a.draft.events[0]?.daysAgo ?? 0) || a.index - b.index)
    .map(({ draft }) => draft);

  const claims: SeedClaim[] = ordered.map((draft, index) => {
    const lastEvent = draft.events.at(-1);
    if (!lastEvent) {
      throw new Error("A claim needs at least one event.");
    }
    return {
      claimRef: `CLM-${String(1001 + index).padStart(6, "0")}`,
      memberRef: draft.memberRef,
      providerId: providerFor(draft.treatmentType).id,
      treatmentType: draft.treatmentType,
      amountPence: draft.amountPence,
      status: lastEvent.status,
      notes: draft.notes,
      events: draft.events,
    };
  });

  return {
    description:
      "Made-up demo data for Contoso Health. All people, clinics and claims are fictional. " +
      "Dates are stored as days before today. Created by scripts/generate-seed.ts (npm run seed:generate).",
    plans,
    providers,
    members,
    claims,
  };
}

function sqlText(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function sqlUnicode(value: string | null): string {
  return value === null ? "NULL" : `N'${value.replaceAll("'", "''")}'`;
}

function sqlDaysAgo(daysAgo: number | null): string {
  if (daysAgo === null) return "NULL";
  if (daysAgo === 0) return "SYSUTCDATETIME()";
  return `DATEADD(day, -${daysAgo}, SYSUTCDATETIME())`;
}

function inChunks<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    chunks.push(items.slice(start, start + size));
  }
  return chunks;
}

/** One row per line, separated by commas. The last row ends with `end`. */
function valuesList(rows: readonly string[], end = ""): string {
  return rows.map((row, index) => `    (${row})${index === rows.length - 1 ? end : ","}`).join("\n");
}

/** Builds database/03-seed.sql from the seed data. */
export function buildSeedSql(file: SeedFile): string {
  const out: string[] = [];
  const add = (...lines: string[]) => out.push(...lines);

  add(
    "-- Run in: ContosoHealth",
    "-- Made-up demo data for Contoso Health. All people, clinics and claims are fictional.",
    "-- Created by scripts/generate-seed.ts from database/seed/seed-data.json. Do not edit this file by hand:",
    "-- change the generator and run npm run seed:generate instead.",
    "-- Dates are worked out from the time you run the script, so the data always looks recent.",
    "-- Running the script again deletes the existing data and loads it again.",
    "",
    "SET NOCOUNT ON;",
    "",
    "DELETE FROM dbo.ClaimEvents;",
    "DELETE FROM dbo.Claims;",
    "DELETE FROM dbo.Members;",
    "DELETE FROM dbo.Providers;",
    "DELETE FROM dbo.PlanExclusions;",
    "DELETE FROM dbo.Plans;",
    "ALTER SEQUENCE dbo.ClaimNumbers RESTART WITH 5001;",
    "GO",
    "",
    "INSERT INTO dbo.Plans (PlanCode, PlanName, PerClaimLimitPence)",
    "VALUES",
    valuesList(
      file.plans.map((plan) => `${sqlText(plan.code)}, ${sqlUnicode(plan.name)}, ${plan.perClaimLimitPence}`),
      ";",
    ),
    "",
  );

  const exclusions = file.plans.flatMap((plan) =>
    plan.excludedTreatments.map((treatmentType) => `${sqlText(plan.code)}, ${sqlUnicode(treatmentType)}`),
  );
  if (exclusions.length > 0) {
    add("INSERT INTO dbo.PlanExclusions (PlanCode, TreatmentType)", "VALUES", valuesList(exclusions, ";"), "");
  }

  add(
    "INSERT INTO dbo.Providers (ProviderId, ProviderName, City, TreatmentType)",
    "VALUES",
    valuesList(
      file.providers.map(
        (provider) =>
          `${provider.id}, ${sqlUnicode(provider.name)}, ${sqlUnicode(provider.city)}, ${sqlUnicode(provider.treatmentType)}`,
      ),
      ";",
    ),
    "GO",
    "",
    "INSERT INTO dbo.Members (MemberRef, FullName, Email, DateOfBirth, PlanCode, JoinedOn)",
    "VALUES",
    valuesList(
      file.members.map(
        (member) =>
          `${sqlText(member.memberRef)}, ${sqlUnicode(member.fullName)}, ${sqlUnicode(member.email)}, ` +
          `${sqlText(member.dateOfBirth)}, ${sqlText(member.planCode)}, ${sqlText(member.joinedOn)}`,
      ),
      ";",
    ),
    "GO",
    "",
  );

  for (const chunk of inChunks(file.claims, 200)) {
    add(
      "INSERT INTO dbo.Claims (ClaimRef, MemberId, ProviderId, TreatmentType, AmountPence, Status, SubmittedOn, LastUpdatedOn, DecisionOn, Notes)",
      "SELECT v.ClaimRef, m.MemberId, v.ProviderId, v.TreatmentType, v.AmountPence, v.Status, v.SubmittedOn, v.LastUpdatedOn, v.DecisionOn, v.Notes",
      "FROM (VALUES",
      valuesList(
        chunk.map((claim) => {
          const days = claimDays(claim);
          return [
            sqlText(claim.claimRef),
            sqlText(claim.memberRef),
            String(claim.providerId),
            sqlUnicode(claim.treatmentType),
            String(claim.amountPence),
            sqlText(claim.status),
            sqlDaysAgo(days.submittedDaysAgo),
            sqlDaysAgo(days.lastUpdatedDaysAgo),
            sqlDaysAgo(days.decisionDaysAgo),
            sqlUnicode(claim.notes),
          ].join(", ");
        }),
      ),
      ") AS v (ClaimRef, MemberRef, ProviderId, TreatmentType, AmountPence, Status, SubmittedOn, LastUpdatedOn, DecisionOn, Notes)",
      "JOIN dbo.Members AS m ON m.MemberRef = v.MemberRef;",
      "GO",
      "",
    );
  }

  const events = file.claims.flatMap((claim) =>
    claim.events.map(
      (event) =>
        `${sqlText(claim.claimRef)}, ${sqlText(event.status)}, ${sqlDaysAgo(event.daysAgo)}, ${sqlUnicode(event.note)}`,
    ),
  );
  for (const chunk of inChunks(events, 200)) {
    add(
      "INSERT INTO dbo.ClaimEvents (ClaimId, Status, OccurredOn, Note)",
      "SELECT c.ClaimId, v.Status, v.OccurredOn, v.Note",
      "FROM (VALUES",
      valuesList(chunk),
      ") AS v (ClaimRef, Status, OccurredOn, Note)",
      "JOIN dbo.Claims AS c ON c.ClaimRef = v.ClaimRef;",
      "GO",
      "",
    );
  }

  return `${out.join("\n").trimEnd()}\n`;
}

function main(): void {
  const file = generateSeedFile();
  writeFileSync(seedFilePath, `${JSON.stringify(file, null, 2)}\n`);
  writeFileSync(seedSqlPath, buildSeedSql(file));
  const root = resolve(import.meta.dirname, "..");
  console.log(`Wrote ${relative(root, seedFilePath)} and ${relative(root, seedSqlPath)}.`);
  console.log(`${file.members.length} members, ${file.claims.length} claims.`);
}

if (isMain(import.meta.filename)) {
  main();
}
