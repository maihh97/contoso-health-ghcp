---
applyTo: "test/**/*.ts"
---
# Tests

- Use Node's built-in test runner: `import { describe, test } from "node:test";` and `import assert from "node:assert/strict";`.
- Name each test as a plain-English sentence about behaviour, for example `test("refuses a status change that skips a step", ...)`.
- Use the helpers in `test/helpers.ts`: `fixedNow` for the date, `loadTestSeed()` for the demo data and `readRepoFile()` to read a file.
- Test against the in-memory repository. Tests must not need SQL Server, the network or `npm install`.
- API tests start the app with the `startServer()` helper in `test/app.test.ts` and close it when they finish.
- Cover the unhappy paths as well: invalid input, not found and not allowed.
- Made-up people must look made up, for example `@example.com` email addresses and member references like `CH-9xxxxx`.
- Run `npm test` and make sure every test passes before you finish.
