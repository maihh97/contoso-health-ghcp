import { formatPence, parsePoundsToPence } from "./money.ts";
import type { Claim, ClaimEvent, ClaimStatus, Member, Plan, TreatmentType } from "./types.ts";

export const claimStatuses: readonly ClaimStatus[] = [
  "Submitted",
  "InReview",
  "InformationRequested",
  "Approved",
  "Rejected",
  "Paid",
];

export const treatmentTypes: readonly TreatmentType[] = [
  "Consultation",
  "Physiotherapy",
  "Diagnostic scan",
  "Dental check-up",
  "Talking therapy",
  "Eye test",
];

/** The words members see for each status. */
export const statusLabel: Record<ClaimStatus, string> = {
  Submitted: "Submitted",
  InReview: "In review",
  InformationRequested: "We need more information",
  Approved: "Approved",
  Rejected: "Not approved",
  Paid: "Paid",
};

/** The statuses a claim can move to next. Rejected and Paid are final. */
export const allowedTransitions: Record<ClaimStatus, readonly ClaimStatus[]> = {
  Submitted: ["InReview", "Rejected"],
  InReview: ["InformationRequested", "Approved", "Rejected"],
  InformationRequested: ["InReview"],
  Approved: ["Paid"],
  Rejected: [],
  Paid: [],
};

export const maxNotesLength = 400;

/** New claim references start after the ones already in use. */
export const firstNewClaimNumber = 5001;

export function canTransition(from: ClaimStatus, to: ClaimStatus): boolean {
  return allowedTransitions[from].includes(to);
}

/** Approved and Rejected are decisions. The date of the decision is kept on the claim. */
export function isDecision(status: ClaimStatus): boolean {
  return status === "Approved" || status === "Rejected";
}

export function isClaimStatus(value: unknown): value is ClaimStatus {
  return typeof value === "string" && (claimStatuses as readonly string[]).includes(value);
}

export function isTreatmentType(value: unknown): value is TreatmentType {
  return typeof value === "string" && (treatmentTypes as readonly string[]).includes(value);
}

export function isMemberRef(value: string): boolean {
  return /^CH-\d{6}$/.test(value);
}

export function isClaimRef(value: string): boolean {
  return /^CLM-\d{6}$/.test(value);
}

/** Claim references look like CLM-005001. */
export function formatClaimRef(claimNumber: number): string {
  return `CLM-${String(claimNumber).padStart(6, "0")}`;
}

/** Builds a text summary that contains claim details and timeline, but no member data. */
export function formatClaimSummary(claim: Claim, events: readonly ClaimEvent[]): string {
  const lines = [
    "Claim summary",
    `Claim reference: ${claim.claimRef}`,
    `Treatment: ${claim.treatmentType}`,
    `Clinic: ${claim.providerName}`,
    `Amount: ${formatPence(claim.amountPence)}`,
    `Status: ${statusLabel[claim.status]}`,
    `Submitted: ${claim.submittedOn}`,
    "Timeline:",
    ...events.map((event) => `- ${statusLabel[event.status]}: ${event.occurredOn}`),
  ];
  return `${lines.join("\n")}\n`;
}

export interface NewClaimInput {
  treatmentType: string;
  providerId: number | null;
  /** The amount as the member typed it, in pounds, for example "45.50". */
  amount: string;
  notes: string;
}

export type NewClaimResult =
  | { ok: true; amountPence: number }
  | { ok: false; errors: string[] };

/** Checks a new claim against the member's plan. Returns every problem, in the order of the form. */
export function validateNewClaim(input: NewClaimInput, member: Member, plan: Plan): NewClaimResult {
  if (member.planCode !== plan.code) {
    throw new Error(`Plan ${plan.code} is not the plan for member ${member.memberRef}.`);
  }

  const errors: string[] = [];
  const treatmentType = isTreatmentType(input.treatmentType) ? input.treatmentType : null;

  if (treatmentType === null) {
    errors.push("Choose a treatment.");
  }
  if (input.providerId === null) {
    errors.push("Choose a clinic.");
  }

  const amount = checkAmount(input.amount, plan);
  if ("error" in amount) {
    errors.push(amount.error);
  }

  if (treatmentType !== null && plan.excludedTreatments.includes(treatmentType)) {
    errors.push(`${treatmentType} is not covered by the ${plan.name} plan.`);
  }
  if (input.notes.trim().length > maxNotesLength) {
    errors.push(`Notes must be ${maxNotesLength} characters or fewer.`);
  }

  if (errors.length > 0 || "error" in amount) {
    return { ok: false, errors };
  }
  return { ok: true, amountPence: amount.amountPence };
}

function checkAmount(text: string, plan: Plan): { amountPence: number } | { error: string } {
  const trimmed = text.trim();
  const pence = parsePoundsToPence(trimmed);

  if (pence === null) {
    return isNegativeNumber(trimmed)
      ? { error: "Enter an amount more than £0." }
      : { error: "Enter an amount in pounds and pence, for example 45.50." };
  }
  if (pence <= 0) {
    return { error: "Enter an amount more than £0." };
  }
  if (pence > plan.perClaimLimitPence) {
    return {
      error: `Your plan pays up to ${formatPence(plan.perClaimLimitPence)} per claim. Enter a smaller amount.`,
    };
  }
  return { amountPence: pence };
}

function isNegativeNumber(text: string): boolean {
  return /^-\s*(\d+(\.\d*)?|\.\d+)$/.test(text);
}
