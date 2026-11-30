---
applyTo: "**"
excludeAgent: "cloud-agent"
---
# Code review checklist

Use this checklist when you review a pull request for Contoso Health. Comment only where there is a real problem, say why it matters and suggest a fix.

1. Personal data: no names, email addresses, dates of birth, addresses or claim notes in logs, error messages, tests or commit messages (house rule 2). `claimRef` and `memberRef` are fine.
2. Tests: new behaviour has tests in `test/`, including the unhappy paths.
3. Plain English: text that members read is short and clear, uses British spelling and uses the status labels in `src/domain/claimRules.ts`.
4. Accessibility: form fields have visible labels, errors are announced, and colour is never the only signal.
5. Money: stored in pence as whole numbers and shown in pounds with two decimal places.
6. SQL: parameterised queries only, no `SELECT *` and no personal data in reports.
7. Scope: the change does what the pull request says, and nothing unrelated.

Mark anything that breaks a house rule as "Must fix". Keep the tone friendly and direct.
