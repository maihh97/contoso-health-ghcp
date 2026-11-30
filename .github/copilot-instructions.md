# Contoso Health: instructions for GitHub Copilot

Contoso Health is a **fictional** health insurance claims app used for demos and training. All people, clinics and claims in it are made up.

## How to run and test
- Node.js 22.18 or later (24 recommended). Node runs the TypeScript files directly. There is no build step.
- `npm test` runs every test with Node's built-in test runner. It needs no database and no `npm install`.
- `npm run start:memory` runs the app with in-memory demo data on http://localhost:3000.
- `npm start` uses SQL Server when `.env` sets `DB_MODE=sql`.

## House rules (these apply to every change)
1. **No real personal or health data.** Never add real names, email addresses, dates of birth, addresses or medical details to code, tests, fixtures, logs or commit messages. Fake data must look fake (for example `@example.com`, and member references like `CH-9xxxxx`).
2. **Never log personal data.** Logs may contain claim references (`claimRef`) and member references (`memberRef`). Never log names, email addresses, dates of birth, addresses or claim notes.
3. **Every change comes with tests.** Add or update tests in `test/` and run `npm test` before you finish.
4. **Plain English for members.** Anything a member reads uses short sentences, no jargon and British spelling. Use the status labels in `src/domain/claimRules.ts`.
5. **Accessible by default.** Pages must meet WCAG 2.2 AA: every input has a visible label, errors are announced, and colour is never the only signal.
6. **Money is stored in pence** as whole numbers. Show it in pounds with two decimal places.
7. **SQL:** parameterised queries only, no `SELECT *`, and no personal data in reports.

## Code conventions
- TypeScript with Node type stripping: use `import type` for types, include the `.ts` extension in relative imports, and do not use `enum`, `namespace` or constructor parameter properties.
- Keep dependencies to a minimum. Do not add a package without explaining why in the pull request.
- Keep functions small and give them plain-English names.
- Pull requests: fill in the pull request template and link the ticket (for example `Fixes #2`).
