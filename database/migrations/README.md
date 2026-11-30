# Migrations

Every change to the database schema after the first release goes in this folder.

- Give each change a numbered script, for example `001-add-claim-channel.sql`.
- Add a matching rollback script that undoes it, for example `001-add-claim-channel.rollback.sql`.
- Start each script with a comment that says which database to run it in, for example `-- Run in: ContosoHealth`. Do not use `USE` statements.
- Write scripts that can run more than once without failing, for example with `IF NOT EXISTS` or `CREATE OR ALTER`.

`npm run db:setup` runs the scripts in this folder in name order, after the main scripts. It does not run the rollback scripts.
