# AGENTS.md

Guidance for AI coding agents working on Contoso Health. The house rules in `.github/copilot-instructions.md` always apply as well.

## Set up and check

- Node.js 22.18 or later (24 recommended). Tests need no `npm install` and no database.
- `npm test` runs every test in about 10 seconds. Run it before you finish.
- `npm run start:memory` runs the app with made-up data on http://localhost:3000.

## Where things are

| Folder | What is in it |
| --- | --- |
| `src/` | The server. `app.ts` has the routes, `domain/` the claim rules and money, `data/` the storage (in memory or SQL Server) and `mcp/` our MCP server for Copilot. |
| `public/` | The web pages: plain HTML, CSS and JavaScript, with no inline scripts. |
| `database/` | SQL Server scripts, run in number order. See `database/AGENTS.md`. |
| `test/` | Tests for Node's built-in test runner. |

## How to work

- Keep each change to what the issue asks for. If you notice an unrelated problem, mention it in the pull request description instead of fixing it.
- Add or update tests with every change.
- Fill in the pull request template and link the issue, for example `Fixes #12`.
- Never open, print or change `.env`. It holds local passwords. `.env.example` shows the setting names.
- The skills in `.github/skills/` explain common jobs step by step, such as adding an API route or checking logs for personal data.
