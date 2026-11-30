# Contoso Health database

These scripts create the `ContosoHealth` database for SQL Server 2025 (or Azure SQL Database) and fill it with made-up demo data.

The scripts have no `USE` statements. The first line of each script says which database to run it in.

## The scripts, in order

| Script | Run in | What it does |
| --- | --- | --- |
| `00-create-database.sql` | `master` | Creates the `ContosoHealth` database. If it already exists, it is deleted first. |
| `01-logins.sql` | `master` | Creates the two logins, or sets new passwords if they exist: `contoso_app` (used by the app) and `contoso_demo_dba` (your login for SQL Server Management Studio). Needs SQLCMD mode. |
| `02-schema.sql` | `ContosoHealth` | Creates the tables, the `dbo.ClaimNumbers` sequence and the indexes. |
| `03-seed.sql` | `ContosoHealth` | Loads the demo data. Dates are worked out from the time you run it, so the data always looks recent. |
| `04-views-and-procedures.sql` | `ContosoHealth` | Creates the `dbo.vw_ClaimSummary` view and the report procedures. |
| `05-users-and-permissions.sql` | `ContosoHealth` | Gives the logins access. `contoso_app` can read, add and change data. `contoso_demo_dba` owns the database. |
| `06-copilot-database-instructions.sql` | `ContosoHealth` | Adds instructions for GitHub Copilot in SQL Server Management Studio as extended properties: `CONSTITUTION.md` for the database and `AGENTS.md` for some tables, a view and a column. |

Optional scripts in `optional/`:

| Script | Run in | What it does |
| --- | --- | --- |
| `07-copilot-read-only-execution.sql` | `ContosoHealth` | Makes GitHub Copilot run its queries as `copilot_reader`, a user that can read claims but not `dbo.Members`. |
| `08-undo-read-only-execution.sql` | `ContosoHealth` | Undoes script 07. |
| `azure-sql-contained-users.sql` | `ContosoHealth` | For Azure SQL Database: creates the two users inside the database. Use it instead of 01 and 05. Needs SQLCMD mode. |

## The quick way: npm

From the project folder, with SQL Server running and a `.env` file (see the main README):

```bash
npm run db:setup
```

This runs scripts 00 to 06 for you, using the passwords in `.env`, and then shows how many rows each table has. Running it again deletes the database and creates it again, so it is also the way to reset the demo data.

To add the read-only user for GitHub Copilot as well:

```bash
npm run db:setup -- --with-read-only-copilot
```

`npm run db:setup` signs in as `sa` with `MSSQL_SA_PASSWORD`. To use a different administrator login, set `SQL_ADMIN_USER` and `SQL_ADMIN_PASSWORD` in `.env`.

## In SQL Server Management Studio

1. Connect to the server as an administrator (for example `sa`).
2. Open each script in order. Before you run it, choose the database named on its first line in the database list on the toolbar.
3. For `01-logins.sql`, turn on SQLCMD mode first (Query menu > SQLCMD Mode) and set the two passwords at the top of the script, as its comments explain. Do not save the passwords in the file.

## Azure SQL Database

Scripts 00, 01 and 05 are for SQL Server only. On Azure SQL Database, create the database in the Azure portal and use contained users (users with their own passwords inside the database) instead of logins:

1. Create a database called `ContosoHealth` in the Azure portal.
2. Connect to it in SQL Server Management Studio as the server administrator, with `ContosoHealth` chosen under Connection Properties > Connect to database.
3. Run `02-schema.sql`, `03-seed.sql`, `04-views-and-procedures.sql`, `optional/azure-sql-contained-users.sql` (in SQLCMD mode) and `06-copilot-database-instructions.sql`, in that order.
4. In `.env`, set `SQL_SERVER` to your server name (for example `your-server.database.windows.net`) and `SQL_TRUST_SERVER_CERTIFICATE=false`.

To reset the data later, run `02-schema.sql`, `03-seed.sql`, `04-views-and-procedures.sql` and `06-copilot-database-instructions.sql` again.

## Changing the schema

Put each schema change in a new numbered script in `migrations/`, with a matching rollback script. See `migrations/README.md`.

## Changing the demo data

The demo data comes from `scripts/generate-seed.ts`. Change the generator, then run:

```bash
npm run seed:generate
```

This writes both `seed/seed-data.json` (used by the app when it runs without a database) and `03-seed.sql`. Commit both files. A test checks that they match.
