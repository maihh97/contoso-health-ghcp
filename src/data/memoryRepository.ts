import { canTransition, firstNewClaimNumber, formatClaimRef, isDecision } from "../domain/claimRules.ts";
import type { Claim, ClaimEvent, ClaimStatus, Member, OperationsReportItem, Plan, Provider } from "../domain/types.ts";
import type { ClaimFilter, ClaimRepository, NewClaim, StatusChangeResult } from "./repository.ts";
import type { SeedData } from "./seed.ts";

export interface MemoryRepositoryOptions {
  /** The clock to use for new claims and status changes. */
  now?: () => Date;
}

/** Keeps everything in memory. Changes are lost when the app stops. */
export function createMemoryRepository(seed: SeedData, options: MemoryRepositoryOptions = {}): ClaimRepository {
  const now = options.now ?? (() => new Date());
  const plans: Plan[] = structuredClone(seed.plans);
  const providers: Provider[] = structuredClone(seed.providers);
  const members: Member[] = structuredClone(seed.members);
  const claims = new Map<string, Claim>(seed.claims.map((claim) => [claim.claimRef, structuredClone(claim)]));
  const events: ClaimEvent[] = structuredClone(seed.events);
  let nextClaimNumber = firstNewClaimNumber;

  function findProvider(id: number): Provider | undefined {
    return providers.find((provider) => provider.id === id);
  }

  function eventsFor(claimRef: string): ClaimEvent[] {
    return events
      .filter((event) => event.claimRef === claimRef)
      .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn));
  }

  function newestFirst(a: Claim, b: Claim): number {
    return b.submittedOn.localeCompare(a.submittedOn) || b.claimRef.localeCompare(a.claimRef);
  }

  return {
    async listPlans() {
      return structuredClone(plans);
    },

    async getPlan(code) {
      const plan = plans.find((candidate) => candidate.code === code);
      return plan ? structuredClone(plan) : null;
    },

    async listProviders() {
      return structuredClone(providers).sort((a, b) => a.name.localeCompare(b.name));
    },

    async getProvider(id) {
      const provider = findProvider(id);
      return provider ? structuredClone(provider) : null;
    },

    async listMembers() {
      return members
        .map(({ memberRef, fullName, planCode }) => ({ memberRef, fullName, planCode }))
        .sort((a, b) => a.memberRef.localeCompare(b.memberRef));
    },

    async getMember(memberRef) {
      const member = members.find((candidate) => candidate.memberRef === memberRef);
      return member ? structuredClone(member) : null;
    },

    async listClaims(filter: ClaimFilter) {
      return [...claims.values()]
        .filter((claim) => filter.memberRef === undefined || claim.memberRef === filter.memberRef)
        .filter((claim) => filter.status === undefined || claim.status === filter.status)
        .sort(newestFirst)
        .map((claim) => structuredClone(claim));
    },

    async getClaim(claimRef) {
      const claim = claims.get(claimRef);
      return claim ? structuredClone(claim) : null;
    },

    async listClaimEvents(claimRef) {
      return structuredClone(eventsFor(claimRef));
    },

    async createClaim(newClaim: NewClaim) {
      const provider = findProvider(newClaim.providerId);
      if (!provider) {
        throw new Error(`There is no clinic with id ${newClaim.providerId}.`);
      }
      if (!members.some((member) => member.memberRef === newClaim.memberRef)) {
        throw new Error(`There is no member ${newClaim.memberRef}.`);
      }

      const timestamp = now().toISOString();
      const claim: Claim = {
        claimRef: formatClaimRef(nextClaimNumber),
        memberRef: newClaim.memberRef,
        providerId: provider.id,
        providerName: provider.name,
        treatmentType: newClaim.treatmentType,
        amountPence: newClaim.amountPence,
        status: "Submitted",
        submittedOn: timestamp,
        lastUpdatedOn: timestamp,
        decisionOn: null,
        notes: newClaim.notes,
      };
      nextClaimNumber += 1;
      claims.set(claim.claimRef, claim);
      events.push({ claimRef: claim.claimRef, status: "Submitted", occurredOn: timestamp, note: null });
      return structuredClone(claim);
    },

    async updateStatus(claimRef: string, to: ClaimStatus, note: string | null): Promise<StatusChangeResult> {
      const claim = claims.get(claimRef);
      if (!claim) {
        return { ok: false, reason: "not-found" };
      }
      const from = claim.status;
      if (!canTransition(from, to)) {
        return { ok: false, reason: "not-allowed", from };
      }

      const timestamp = now().toISOString();
      claim.status = to;
      claim.lastUpdatedOn = timestamp;
      if (isDecision(to)) {
        claim.decisionOn = timestamp;
      }
      events.push({ claimRef, status: to, occurredOn: timestamp, note });
      return { ok: true, claim: structuredClone(claim), from };
    },

    async listOperationsReport(): Promise<OperationsReportItem[]> {
      const fourteenDaysInMs = 14 * 24 * 60 * 60 * 1000;
      const now_ms = now().getTime();
      return [...claims.values()]
        .filter((claim) => (claim.status === "Submitted" || claim.status === "InReview"))
        .filter((claim) => now_ms - new Date(claim.submittedOn).getTime() > fourteenDaysInMs)
        .sort((a, b) => a.submittedOn.localeCompare(b.submittedOn))
        .map((claim) => {
          const provider = findProvider(claim.providerId);
          const daysWaiting = Math.floor(
            (now_ms - new Date(claim.submittedOn).getTime()) / (24 * 60 * 60 * 1000)
          );
          return {
            claimRef: claim.claimRef,
            memberRef: claim.memberRef,
            treatmentType: claim.treatmentType,
            clinicName: provider?.name ?? "Unknown",
            amountPounds: claim.amountPence / 100,
            daysWaiting,
          };
        });
    },

    async close() {},
  };
}
