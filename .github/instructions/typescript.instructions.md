---
applyTo: "src/**/*.ts,scripts/**/*.ts"
---
# TypeScript in src and scripts

- Node runs these files directly with type stripping. Use `import type` for types, include the `.ts` extension in relative imports, and do not use `enum`, `namespace` or constructor parameter properties.
- Import Node's built-in modules with the `node:` prefix, for example `import { readFile } from "node:fs/promises";`.
- In `src/`, write log messages with the logger in `src/logger.ts`, not `console.log`. Log `claimRef` and `memberRef` only, never personal data.
- Claim statuses, labels and reference checks live in `src/domain/claimRules.ts`. Reuse them instead of writing new checks.
- Money is a whole number of pence. Use the helpers in `src/domain/money.ts` to show it in pounds.
- Keep business rules in small, pure functions in `src/domain/` so they are easy to test. Pass the current date in as a parameter instead of reading the clock inside the rule.
- Throw an `Error` with a plain-English message that says what went wrong and what to do next.
