-- Run in: ContosoHealth (optional)
-- Undoes optional/07-copilot-read-only-execution.sql: GitHub Copilot in SQL Server Management Studio
-- runs queries as your own login again, and the copilot_reader user is removed.

IF EXISTS (SELECT 1 FROM sys.fn_listextendedproperty(N'CONSTITUTION.md', NULL, NULL, NULL, NULL, NULL, NULL))
    EXEC sys.sp_dropextendedproperty @name = N'CONSTITUTION.md';

EXEC sys.sp_addextendedproperty
    @name = N'CONSTITUTION.md',
    @value = N'# Contoso Health database: rules for GitHub Copilot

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

DROP USER IF EXISTS copilot_reader;
GO
