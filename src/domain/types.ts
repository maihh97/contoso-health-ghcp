export type ClaimStatus =
  | "Submitted"
  | "InReview"
  | "InformationRequested"
  | "Approved"
  | "Rejected"
  | "Paid";

export type TreatmentType =
  | "Consultation"
  | "Physiotherapy"
  | "Diagnostic scan"
  | "Dental check-up"
  | "Talking therapy"
  | "Eye test";

export type PlanCode = "ESSENTIAL" | "PLUS" | "PREMIER";

export interface Plan {
  code: PlanCode;
  name: string;
  perClaimLimitPence: number;
  excludedTreatments: TreatmentType[];
}

export interface Provider {
  id: number;
  name: string;
  city: string;
  treatmentType: TreatmentType;
}

export interface Member {
  memberRef: string;
  fullName: string;
  email: string;
  /** ISO date, for example 1987-03-14. */
  dateOfBirth: string;
  planCode: PlanCode;
  /** ISO date, for example 2019-06-01. */
  joinedOn: string;
}

export interface MemberSummary {
  memberRef: string;
  fullName: string;
  planCode: PlanCode;
}

export interface Claim {
  claimRef: string;
  memberRef: string;
  providerId: number;
  providerName: string;
  treatmentType: TreatmentType;
  amountPence: number;
  status: ClaimStatus;
  /** ISO date and time in UTC. */
  submittedOn: string;
  /** ISO date and time in UTC. */
  lastUpdatedOn: string;
  /** ISO date and time in UTC, or null if there is no decision yet. */
  decisionOn: string | null;
  notes: string | null;
}

export interface ClaimEvent {
  claimRef: string;
  status: ClaimStatus;
  /** ISO date and time in UTC. */
  occurredOn: string;
  note: string | null;
}

export interface OperationsReportItem {
  claimRef: string;
  memberRef: string;
  treatmentType: TreatmentType;
  clinicName: string;
  amountPounds: number;
  daysWaiting: number;
}
