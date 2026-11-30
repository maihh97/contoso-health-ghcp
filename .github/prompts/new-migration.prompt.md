---
description: Create a numbered SQL Server migration and its rollback script
agent: agent
argument-hint: Describe the schema change
---
Create a database migration for this change: ${input:change:Describe the schema change}

- Follow `database/migrations/README.md` and `database/AGENTS.md`.
- Use the next free number in `database/migrations/` and write both the migration and its rollback script.
- If the data access code in `src/data/` needs to change, change the in-memory and SQL Server versions together, and add tests.
- Run `npm test` when you finish.
