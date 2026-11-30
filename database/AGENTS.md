# AGENTS.md for database work

These rules add to the root `AGENTS.md` for anything in `database/`.

- Scripts `00` to `06` build the database from nothing, in number order. `npm run db:setup` runs them, then the scripts in `migrations/`.
- Change the schema of a released database only with a migration. Follow `migrations/README.md`: a numbered script, a rollback script, `-- Run in: ContosoHealth` at the top, no `USE` statements, and safe to run twice.
- `seed/seed-data.json` is the made-up demo data that the tests rely on. Do not change it unless the issue asks for it.
- Parameterised queries only and no `SELECT *`. Reports never include `FullName`, `Email` or `DateOfBirth`. `dbo.vw_ClaimSummary` has no personal data, so start reports there.
- `AmountPence` is a whole number of pence. Show pounds with `CAST(AmountPence / 100.0 AS decimal(12, 2))`.
- Script `06` stores instructions for GitHub Copilot in SQL Server Management Studio as extended properties. Keep them in step with these rules.
- Never run `DROP DATABASE`, `DROP TABLE` or `TRUNCATE TABLE` yourself. Put destructive changes in a script for a person to review.
