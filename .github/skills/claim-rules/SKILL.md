---
name: claim-rules
description: Contoso Health claim rules, covering statuses, the labels members see, allowed status changes, reference formats and the checks on a new claim. Use this when you change or test anything to do with claims.
---
# Contoso Health claim rules

The source of truth is `src/domain/claimRules.ts`. Read it before you change how claims behave, and reuse its functions instead of writing new checks. This skill is a summary.

## Statuses

| Status | Label members see | Can move to |
| --- | --- | --- |
| `Submitted` | Submitted | `InReview`, `Rejected` |
| `InReview` | In review | `InformationRequested`, `Approved`, `Rejected` |
| `InformationRequested` | We need more information | `InReview` |
| `Approved` | Approved | `Paid` |
| `Rejected` | Not approved | Nothing. This is final. |
| `Paid` | Paid | Nothing. This is final. |

- `canTransition(from, to)` says whether a status change is allowed. The API refuses any other change.
- `Approved` and `Rejected` are decisions (`isDecision`). The date of the decision is kept on the claim.
- Members always see the label, never the status code. Use `statusLabel`.

## References

- Claim references look like `CLM-001001`. Use `formatClaimRef` to make one and `isClaimRef` to check one.
- Member references look like `CH-100004`. Use `isMemberRef` to check one. Made-up members in new tests use `CH-9xxxxx`.
- New claims are numbered from `firstNewClaimNumber` (5001), so the first new claim is `CLM-005001`.

## New claims

- `validateNewClaim` checks a new claim against the member and their plan, and returns plain-English messages. Reuse those messages; do not write new wording for the same problem.
- Treatment types are listed in `treatmentTypes`.
- Notes are optional and at most `maxNotesLength` (400) characters. Notes can hold personal details, so never log them.
- Amounts are whole numbers of pence.

## Check your work

Run `npm test`. The rules are tested in `test/claimRules.test.ts`.
