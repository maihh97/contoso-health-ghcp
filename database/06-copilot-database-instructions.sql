-- Run in: ContosoHealth
-- Adds instructions for GitHub Copilot in SQL Server Management Studio. They are stored as extended properties:
--   CONSTITUTION.md on the database holds the rules for the whole database.
--   AGENTS.md on a table, view or column explains that object.
-- You can run this script again. It replaces the instructions each time.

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

IF EXISTS (SELECT 1 FROM sys.fn_listextendedproperty(N'AGENTS.md', N'SCHEMA', N'dbo', N'TABLE', N'Claims', NULL, NULL))
    EXEC sys.sp_dropextendedproperty
        @name = N'AGENTS.md',
        @level0type = N'SCHEMA', @level0name = N'dbo',
        @level1type = N'TABLE', @level1name = N'Claims';

EXEC sys.sp_addextendedproperty
    @name = N'AGENTS.md',
    @value = N'# dbo.Claims

Each row is one claim: a member asking us to pay for a treatment they have had at a clinic.

## Status
- Submitted: the member has sent the claim. Nobody has looked at it yet.
- InReview: a claims handler is checking the claim.
- InformationRequested: we have asked the member for more information and are waiting for it.
- Approved: we have agreed to pay the claim.
- Rejected: we will not pay the claim. Members see this as "Not approved".
- Paid: we have paid the claim.

## Useful definitions
- "Waiting for a decision" means Status is Submitted or InReview.
- Days waiting = DATEDIFF(day, SubmittedOn, SYSUTCDATETIME()).
- DecisionOn is when the claim was approved or rejected. It is NULL until then.
- Every status change is also recorded in dbo.ClaimEvents.
- To show who a claim belongs to, join dbo.Members on MemberId and return MemberRef only.',
    @level0type = N'SCHEMA', @level0name = N'dbo',
    @level1type = N'TABLE', @level1name = N'Claims';
GO

IF EXISTS (SELECT 1 FROM sys.fn_listextendedproperty(N'AGENTS.md', N'SCHEMA', N'dbo', N'TABLE', N'Members', NULL, NULL))
    EXEC sys.sp_dropextendedproperty
        @name = N'AGENTS.md',
        @level0type = N'SCHEMA', @level0name = N'dbo',
        @level1type = N'TABLE', @level1name = N'Members';

EXEC sys.sp_addextendedproperty
    @name = N'AGENTS.md',
    @value = N'# dbo.Members

Each row is a member: a fictional person covered by a Contoso Health plan.

- FullName, Email and DateOfBirth are personal data. Do not return them unless the user explicitly asks for them.
- Use MemberRef (for example CH-100004) to identify a member in results.
- PlanCode links to dbo.Plans.',
    @level0type = N'SCHEMA', @level0name = N'dbo',
    @level1type = N'TABLE', @level1name = N'Members';
GO

IF EXISTS (SELECT 1 FROM sys.fn_listextendedproperty(N'AGENTS.md', N'SCHEMA', N'dbo', N'VIEW', N'vw_ClaimSummary', NULL, NULL))
    EXEC sys.sp_dropextendedproperty
        @name = N'AGENTS.md',
        @level0type = N'SCHEMA', @level0name = N'dbo',
        @level1type = N'VIEW', @level1name = N'vw_ClaimSummary';

EXEC sys.sp_addextendedproperty
    @name = N'AGENTS.md',
    @value = N'# dbo.vw_ClaimSummary

One row per claim, with the clinic name and the member reference. It has no personal data.

Use this view for claim reports, lists and counts. Join other tables only if you need a column that the view does not have.',
    @level0type = N'SCHEMA', @level0name = N'dbo',
    @level1type = N'VIEW', @level1name = N'vw_ClaimSummary';
GO

IF EXISTS (SELECT 1 FROM sys.fn_listextendedproperty(N'AGENTS.md', N'SCHEMA', N'dbo', N'TABLE', N'Claims', N'COLUMN', N'AmountPence'))
    EXEC sys.sp_dropextendedproperty
        @name = N'AGENTS.md',
        @level0type = N'SCHEMA', @level0name = N'dbo',
        @level1type = N'TABLE', @level1name = N'Claims',
        @level2type = N'COLUMN', @level2name = N'AmountPence';

EXEC sys.sp_addextendedproperty
    @name = N'AGENTS.md',
    @value = N'The amount claimed, in pence, as a whole number. Divide by 100.0 to get pounds, for example CAST(AmountPence / 100.0 AS decimal(10,2)).',
    @level0type = N'SCHEMA', @level0name = N'dbo',
    @level1type = N'TABLE', @level1name = N'Claims',
    @level2type = N'COLUMN', @level2name = N'AmountPence';
GO
