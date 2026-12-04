# Contoso Health

Contoso Health is a **fictional** health insurance company. This is its claims app: members can see their claims, follow what has happened to each one and submit a new claim.

The app is for demos and training. All people, clinics and claims in it are made up. Contoso Health is not a real company.

- Node.js and TypeScript, with no build step (Node runs the TypeScript files directly)
- A small web server built on Node's `node:http` module, with plain HTML, CSS and JavaScript pages
- Demo data in memory, or SQL Server 2025 (in Docker, on your own computer or as Azure SQL Database)

## Quick start (no database)

You need [Node.js](https://nodejs.org/) 22.18 or later. Version 24 is recommended.

```bash
npm test
npm run start:memory
```

Then open http://localhost:3000. The app starts with demo data in memory. Changes are lost when you stop it.

`npm test` runs every test with Node's built-in test runner. It needs no database and no `npm install`.

## Full set-up with SQL Server in Docker

You need Node.js, [Docker Desktop](https://www.docker.com/products/docker-desktop/) and an x86-64 computer (see Troubleshooting if you have an Arm computer).

1. Install the packages. Commit the `package-lock.json` file this creates.

   ```bash
   npm install
   ```

2. Create your `.env` file with new random passwords. The file stays on your computer: git ignores it.

   ```bash
   npm run setup:env
   ```

3. Start SQL Server 2025 in Docker. The first start takes a minute or two.

   ```bash
   docker compose up -d
   ```

4. Create the database and load the demo data.

   ```bash
   npm run db:setup
   ```

5. Check that the app can sign in and read claims.

   ```bash
   npm run db:check
   ```

6. Start the app. It uses SQL Server because `.env` sets `DB_MODE=sql`.

   ```bash
   npm start
   ```

`npm run db:setup` deletes the database and creates it again each time, so run it whenever you want to reset the demo data.

## Connect SQL Server Management Studio

1. Open SQL Server Management Studio and choose **Connect** > **Database Engine**.
2. Fill in:
   - **Server name:** `localhost,1433`
   - **Authentication:** SQL Server Authentication
   - **Login:** `contoso_demo_dba`
   - **Password:** the value of `DEMO_DBA_PASSWORD` in your `.env` file
   - Tick **Trust server certificate**.
3. Choose **Connect**, then open the `ContosoHealth` database.

`contoso_demo_dba` owns the `ContosoHealth` database. The app uses a separate login, `contoso_app`, which can read and change data but cannot change the schema.

## Without Docker

You can use SQL Server 2025 Developer edition installed on your own computer:

1. In SQL Server Configuration Manager, turn on TCP/IP and make sure SQL Server listens on port 1433.
2. Turn on SQL Server and Windows Authentication mode (server properties > Security), then restart SQL Server.
3. Run `npm run setup:env`, then add an administrator login to `.env`:

   ```
   SQL_ADMIN_USER=your-admin-login
   SQL_ADMIN_PASSWORD=its-password
   ```

4. Run `npm run db:setup`, `npm run db:check` and `npm start` as above.

## Azure SQL Database

You can also use Azure SQL Database. Create a database called `ContosoHealth`, then follow the steps in [database/README.md](database/README.md#azure-sql-database). In `.env`, set `SQL_SERVER` to your server name and `SQL_TRUST_SERVER_CERTIFICATE=false`.

## GitHub Copilot customisations

Everything in this table lives in the repository, so it travels with the code.

| Feature | Where | What it does | Used by |
| --- | --- | --- | --- |
| Repository instructions | `.github/copilot-instructions.md` | House rules for every change: fake data only, no personal data in logs, tests with every change, plain English, accessibility, money in pence and safe SQL. | VS Code, Copilot app, Copilot CLI, cloud agent, code review |
| Path-specific instructions | `.github/instructions/*.instructions.md` | Extra rules picked by file path: SQL, web pages, TypeScript, tests, docs and workflows. `code-review.instructions.md` is a checklist for Copilot code review only. | VS Code, Copilot app, Copilot CLI, cloud agent, code review |
| Agent instructions | `AGENTS.md`, `database/AGENTS.md` | How to run, test and scope a change. The `AGENTS.md` nearest to the file being changed applies. | VS Code, Copilot app, Copilot CLI, cloud agent |
| Custom agents | `.github/agents/*.agent.md` | Test writer, Accessibility reviewer, Planner (read-only, with a button in VS Code that hands the plan to the agent), Security reviewer, SQL specialist and Docs writer. | VS Code, Copilot app, Copilot CLI, cloud agent |
| Skills | `.github/skills/*/SKILL.md` | Know-how that Copilot loads when a job needs it: claim rules, claims reports in SQL, a personal data check, an accessibility check, adding an API route and release notes. Some include a script. | VS Code (agent), Copilot app, Copilot CLI, cloud agent, code review |
| Prompt files | `.github/prompts/*.prompt.md` | Reusable chat prompts, such as `/explain-code` and `/new-migration`. See `.github/prompts/README.md`. | VS Code only |
| Hooks | `.github/hooks/*.json` | `guardrails.json` stops risky actions, such as reading `.env` or force-pushing. `audit.json` records which tools Copilot used in `.copilot-logs/`, never what you typed. See `.github/hooks/README.md`. | Copilot CLI, Copilot app, cloud agent (some events); VS Code (preview) |
| Our own MCP server | `src/mcp/`, listed in `.vscode/mcp.json` and `.github/mcp.json` | Lets Copilot look up claims, plans and claim rules. It only reads data and never returns personal data. See "MCP server" below. | VS Code, Copilot CLI |
| Other MCP servers | `.vscode/mcp.json` | Playwright, to drive a browser, and Microsoft Learn, for official documentation. | VS Code |
| MCP for the cloud agent | `.github/copilot/cloud-agent-mcp.example.json` | An example to paste into the repository's Copilot settings on GitHub. The cloud agent does not read this file itself. | Cloud agent, once pasted |
| Copilot settings | `.github/copilot/settings.json` | Tells Copilot to fix merge conflicts with a merge rather than a rebase. | Copilot CLI |
| Editor settings | `.vscode/settings.json` | Turns on `AGENTS.md` files in sub-folders, and sets the house style for commit messages and pull request descriptions that Copilot writes. | VS Code |
| Environment set-up | `.github/workflows/copilot-setup-steps.yml` | Prepares the environment for the cloud agent. | Cloud agent sessions that run on GitHub Actions |
| Templates | `.github/ISSUE_TEMPLATE/`, `.github/pull_request_template.md` | Shape new issues and pull requests, including ones Copilot writes. | GitHub, Copilot app, Copilot CLI |
| Database instructions | `database/06-copilot-database-instructions.sql` | Instructions for GitHub Copilot in SQL Server Management Studio, stored in the database as extended properties. | SQL Server Management Studio |

### Switched on in GitHub settings, not in files

- Content exclusion, to hide chosen files from Copilot. Not every Copilot feature honours it.
- Automatic Copilot code review on pull requests, through a ruleset.
- MCP servers for the cloud agent, and their secrets. Secret names must start with `COPILOT_MCP_`.
- Approval before workflows run on pull requests that Copilot opens.
- Agent Merge, which needs the "Enable automations" policy.
- Custom agents and instructions for the whole organisation.

## MCP server

`src/mcp/` is a small MCP server written for Contoso Health. MCP (Model Context Protocol) is the open standard that GitHub Copilot uses to call tools. With this server, Copilot can look up claims, plans and the claim rules while it works, instead of guessing.

| Tool | What it returns |
| --- | --- |
| `claim_status_rules` | Each claim status, the label members see, the statuses it can move to and whether it is final |
| `find_claims` | Claims for a member, a status or both, newest first, with amounts in pounds |
| `get_claim` | One claim and its status history |
| `list_plans` | The plans, the most each one pays per claim and the treatments each one does not cover |

- It only reads data, and it never returns names, email addresses, dates of birth or claim notes.
- It uses the same storage as the app: the built-in demo data, or SQL Server when `DB_MODE=sql` is set.
- It has no dependencies. It speaks MCP over stdin and stdout, one JSON message per line, and `test/mcpServer.test.ts` tests it. For a bigger server, use the official MCP SDK.

### Use it

- In VS Code, it is listed in `.vscode/mcp.json` as `contoso-health`. Start it from the MCP servers list, then ask in agent mode, for example: "Show the claims for member CH-100004 and explain each status in plain English."
- In Copilot CLI, it is listed in `.github/mcp.json`. Start `copilot` in the repository folder and trust the folder when asked. Type `/mcp` to see it.
- To try it by hand, send it one message:

```bash
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | node src/mcp/server.ts
```

To use SQL Server from VS Code, add `"--env-file-if-exists=${workspaceFolder}/.env"` before the script path in `.vscode/mcp.json`.

## Project layout

```
.github/            Copilot instructions, agents, skills, prompts, hooks, workflows and templates
.vscode/            VS Code settings and MCP servers for Copilot
database/           SQL scripts, in the order you run them, and the demo data
  optional/         Optional scripts, including Azure SQL Database users
  migrations/       Schema changes after the first release
  seed/             seed-data.json, the demo data the app uses without a database
public/             The web pages: index.html, app.js and styles.css
scripts/            Set-up scripts: .env, database set-up and check, demo data generator
src/
  app.ts            Routes, JSON responses and static files
  server.ts         Starts the web server
  config.ts         Reads settings from environment variables
  logger.ts         Writes one JSON line per log message
  domain/           Claim rules, money and types
  data/             Storage: in memory or SQL Server
  mcp/              MCP server that lets Copilot look up claims, plans and rules
test/               Tests for Node's built-in test runner
```

## API

| Method and path | What it does |
| --- | --- |
| `GET /api/health` | Says the app is running and where it stores data. |
| `GET /api/plans` | The plans and what they cover. |
| `GET /api/providers` | The clinics. |
| `GET /api/members` | Member references and names, for the "Viewing as" list. |
| `GET /api/members/{memberRef}` | One member. |
| `GET /api/claims?memberRef=&status=` | Claims, newest first. Both filters are optional. |
| `GET /api/claims/{claimRef}` | One claim and everything that has happened to it. |
| `GET /api/claims/{claimRef}/summary` | Downloads a plain-text file named `{claimRef}-summary.txt`. Includes the claim reference, treatment, clinic, amount in pounds, status, submission date and timeline. Returns 404 if the claim is not found. Leaves out member names, email addresses, dates of birth and free-text notes. |
| `POST /api/claims` | Submits a claim: `{ memberRef, providerId, treatmentType, amount, notes }`, with the amount in pounds, for example `"45.50"`. |
| `PATCH /api/claims/{claimRef}/status` | Moves a claim to a new status: `{ status, note }`. |

## Troubleshooting

- **Port 3000 is already in use.** Stop the other app, or set `PORT` to another number in `.env` (or before `npm run start:memory`).
- **`npm run db:setup` says it cannot reach SQL Server.** Is Docker running? Start Docker Desktop, then run `docker compose up -d`. Run `docker compose ps` to check that the `sql` service is running.
- **SQL Server does not accept the `sa` password.** The container keeps the password it was first started with. If you created a new `.env` since then, remove the container and its data with `docker compose down -v`, then run `docker compose up -d` again.
- **SQL Server will not start on an Arm computer** (for example a Mac with Apple silicon). The SQL Server container needs an x86-64 computer. Use Azure SQL Database instead.
- **`npm start` says `DB_MODE is sql`, but there are no login details.** Run `npm run setup:env`, or use `npm run start:memory`.
