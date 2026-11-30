import type {
  Claim,
  ClaimEvent,
  ClaimStatus,
  Member,
  MemberSummary,
  OperationsReportItem,
  Plan,
  PlanCode,
  Provider,
  TreatmentType,
} from "../domain/types.ts";

export interface ClaimFilter {
  memberRef?: string;
  status?: ClaimStatus;
}

export interface NewClaim {
  memberRef: string;
  providerId: number;
  treatmentType: TreatmentType;
  amountPence: number;
  notes: string | null;
}

export type StatusChangeResult =
  | { ok: true; claim: Claim; from: ClaimStatus }
  | { ok: false; reason: "not-found" }
  | { ok: false; reason: "not-allowed"; from: ClaimStatus };

/** Where Contoso Health keeps its data. There is one version in memory and one for SQL Server. */
export interface ClaimRepository {
  listPlans(): Promise<Plan[]>;
  getPlan(code: PlanCode): Promise<Plan | null>;
  listProviders(): Promise<Provider[]>;
  getProvider(id: number): Promise<Provider | null>;
  listMembers(): Promise<MemberSummary[]>;
  getMember(memberRef: string): Promise<Member | null>;
  /** Newest first. */
  listClaims(filter: ClaimFilter): Promise<Claim[]>;
  getClaim(claimRef: string): Promise<Claim | null>;
  /** Oldest first. */
  listClaimEvents(claimRef: string): Promise<ClaimEvent[]>;
  /** Oldest first. Claims waiting more than 14 days for a decision. */
  listOperationsReport(): Promise<OperationsReportItem[]>;
  /** Saves a new claim with the status Submitted and gives it the next claim reference. */
  createClaim(newClaim: NewClaim): Promise<Claim>;
  /** Moves a claim to a new status if the claim rules allow it, and records the change. */
  updateStatus(claimRef: string, to: ClaimStatus, note: string | null): Promise<StatusChangeResult>;
  close(): Promise<void>;
}
