import { statusLabel } from "./claimRules.ts";
import { formatPence } from "./money.ts";
import type { Claim, ClaimEvent } from "./types.ts";

const shortDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Europe/London",
});

export function formatClaimSummary(claim: Claim, events: ClaimEvent[]): string {
  // Free-text claim and timeline notes can contain personal details, so leave them out.
  return [
    `Claim reference: ${claim.claimRef}`,
    `Treatment: ${claim.treatmentType}`,
    `Clinic: ${claim.providerName}`,
    `Amount: ${formatPence(claim.amountPence)}`,
    `Status: ${statusLabel[claim.status]}`,
    `Submitted: ${shortDate.format(new Date(claim.submittedOn))}`,
    "",
    "What has happened",
    ...events.map((event) => `${shortDate.format(new Date(event.occurredOn))}: ${statusLabel[event.status]}`),
    "",
  ].join("\n");
}
