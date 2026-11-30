import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type {
  Claim,
  ClaimEvent,
  ClaimStatus,
  Member,
  Plan,
  Provider,
  TreatmentType,
} from "../domain/types.ts";

/** The format of database/seed/seed-data.json. Dates are stored as days before today. */
export interface SeedFile {
  description: string;
  plans: Plan[];
  providers: Provider[];
  members: Member[];
  claims: SeedClaim[];
}

export interface SeedClaim {
  claimRef: string;
  memberRef: string;
  providerId: number;
  treatmentType: TreatmentType;
  amountPence: number;
  status: ClaimStatus;
  notes: string | null;
  /** Oldest first. The first event is always Submitted and the last one matches the status. */
  events: SeedEvent[];
}

export interface SeedEvent {
  status: ClaimStatus;
  daysAgo: number;
  note: string | null;
}

export interface SeedData {
  plans: Plan[];
  providers: Provider[];
  members: Member[];
  claims: Claim[];
  events: ClaimEvent[];
}

export interface ClaimDays {
  submittedDaysAgo: number;
  lastUpdatedDaysAgo: number;
  decisionDaysAgo: number | null;
}

export const seedFilePath = resolve(import.meta.dirname, "..", "..", "database", "seed", "seed-data.json");

const millisecondsPerDay = 24 * 60 * 60 * 1000;

export async function readSeedFile(path: string = seedFilePath): Promise<SeedFile> {
  return JSON.parse(await readFile(path, "utf8")) as SeedFile;
}

/** Loads the demo data, with dates worked out from today so the data always looks recent. */
export async function loadSeedData(now: Date = new Date()): Promise<SeedData> {
  return buildSeedData(await readSeedFile(), now);
}

export function buildSeedData(file: SeedFile, now: Date = new Date()): SeedData {
  const providerNames = new Map(file.providers.map((provider) => [provider.id, provider.name]));
  const claims: Claim[] = [];
  const events: ClaimEvent[] = [];

  for (const seedClaim of file.claims) {
    const days = claimDays(seedClaim);
    claims.push({
      claimRef: seedClaim.claimRef,
      memberRef: seedClaim.memberRef,
      providerId: seedClaim.providerId,
      providerName: providerNames.get(seedClaim.providerId) ?? "Unknown clinic",
      treatmentType: seedClaim.treatmentType,
      amountPence: seedClaim.amountPence,
      status: seedClaim.status,
      submittedOn: daysAgoToIso(days.submittedDaysAgo, now),
      lastUpdatedOn: daysAgoToIso(days.lastUpdatedDaysAgo, now),
      decisionOn: days.decisionDaysAgo === null ? null : daysAgoToIso(days.decisionDaysAgo, now),
      notes: seedClaim.notes,
    });
    for (const event of seedClaim.events) {
      events.push({
        claimRef: seedClaim.claimRef,
        status: event.status,
        occurredOn: daysAgoToIso(event.daysAgo, now),
        note: event.note,
      });
    }
  }

  return {
    plans: file.plans,
    providers: file.providers,
    members: file.members,
    claims,
    events,
  };
}

/** When a seeded claim was submitted, last updated and decided, in days before today. */
export function claimDays(claim: SeedClaim): ClaimDays {
  const first = claim.events[0];
  const last = claim.events.at(-1);
  if (first === undefined || last === undefined) {
    throw new Error(`Claim ${claim.claimRef} has no events.`);
  }
  const decision = claim.events.findLast((event) => event.status === "Approved" || event.status === "Rejected");
  return {
    submittedDaysAgo: first.daysAgo,
    lastUpdatedDaysAgo: last.daysAgo,
    decisionDaysAgo: decision === undefined ? null : decision.daysAgo,
  };
}

/** The date and time a number of whole days before now, as an ISO string in UTC. */
export function daysAgoToIso(daysAgo: number, now: Date): string {
  const wholeSeconds = Math.floor(now.getTime() / 1000) * 1000;
  return new Date(wholeSeconds - daysAgo * millisecondsPerDay).toISOString();
}
