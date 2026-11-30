-- Run in: ContosoHealth
-- Creates the claim summary view and the stored procedures used for reports.

-- One row per claim with the clinic name and the member reference. No personal data.
CREATE OR ALTER VIEW dbo.vw_ClaimSummary
AS
SELECT
    c.ClaimRef,
    m.MemberRef,
    c.TreatmentType,
    p.ProviderName,
    c.AmountPence,
    c.Status,
    c.SubmittedOn,
    c.LastUpdatedOn,
    c.DecisionOn
FROM dbo.Claims AS c
JOIN dbo.Members AS m ON m.MemberId = c.MemberId
JOIN dbo.Providers AS p ON p.ProviderId = c.ProviderId;
GO

-- Every claim for one member, newest first.
CREATE OR ALTER PROCEDURE dbo.usp_MemberClaimHistory
    @MemberRef varchar(12)
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        s.ClaimRef,
        s.TreatmentType,
        s.ProviderName,
        s.AmountPence,
        s.Status,
        s.SubmittedOn,
        s.LastUpdatedOn,
        s.DecisionOn
    FROM dbo.vw_ClaimSummary AS s
    WHERE s.MemberRef = @MemberRef
    ORDER BY s.SubmittedOn DESC;
END;
GO

-- Every claim submitted in one calendar month, oldest first.
CREATE OR ALTER PROCEDURE dbo.usp_ClaimsSubmittedInMonth
    @Year int,
    @Month int
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        c.ClaimRef,
        m.MemberRef,
        c.TreatmentType,
        p.ProviderName,
        c.AmountPence,
        c.Status,
        c.SubmittedOn
    FROM dbo.Claims AS c
    JOIN dbo.Members AS m ON m.MemberId = c.MemberId
    JOIN dbo.Providers AS p ON p.ProviderId = c.ProviderId
    WHERE YEAR(c.SubmittedOn) = @Year AND MONTH(c.SubmittedOn) = @Month
    ORDER BY c.SubmittedOn;
END;
GO
