-- Run in: ContosoHealth (optional, after 06-copilot-database-instructions.sql)
-- Makes GitHub Copilot in SQL Server Management Studio run its queries as copilot_reader,
-- a user that can only read claim data and cannot read dbo.Members.
-- npm run db:setup -- --with-read-only-copilot runs this script for you.
-- To undo it, run optional/08-undo-read-only-execution.sql.

IF DATABASE_PRINCIPAL_ID(N'copilot_reader') IS NULL
    CREATE USER copilot_reader WITHOUT LOGIN;
GO

GRANT SELECT ON OBJECT::dbo.vw_ClaimSummary TO copilot_reader;
GRANT SELECT ON OBJECT::dbo.Claims TO copilot_reader;
GRANT SELECT ON OBJECT::dbo.ClaimEvents TO copilot_reader;
GRANT SELECT ON OBJECT::dbo.Providers TO copilot_reader;
GRANT SELECT ON OBJECT::dbo.Plans TO copilot_reader;
GO

-- Lets the SQL Server Management Studio login run queries as copilot_reader.
GRANT IMPERSONATE ON USER::copilot_reader TO [contoso_demo_dba];
GO

-- The same rules as 06-copilot-database-instructions.sql, plus front matter that names the user to run queries as.
IF EXISTS (SELECT 1 FROM sys.fn_listextendedproperty(N'CONSTITUTION.md', NULL, NULL, NULL, NULL, NULL, NULL))
    EXEC sys.sp_dropextendedproperty @name = N'CONSTITUTION.md';

EXEC sys.sp_addextendedproperty
    @name = N'CONSTITUTION.md',
    @value = N'---
agentExecuteAsUser: copilot_reader
---
# Contoso Health database: rules for GitHub Copilot

All data in this database is made up for demos and training. The people, clinics and claims are fictional.

## Writing queries
- Always list the columns you need. Never use SELECT *.
- For claim reports, use the view dbo.vw_ClaimSummary. It has no personal data.
- Never return FullName, Email or DateOfBirth unless the user explicitly asks for them. Use MemberRef to identify a member.
- Money is stored in pence as whole numbers. To show pounds, use CAST(AmountPence / 100.0 AS decimal(10,2)).
- All dates and times are in UTC.

## Changing things
- Do not change data or the schema (INSERT, UPDATE, DELETE, MERGE, CREATE, ALTER or DROP) unless the user explicitly asks you to.';
GO
