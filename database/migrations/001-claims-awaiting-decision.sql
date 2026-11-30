-- Run in: ContosoHealth
-- Adds a stored procedure to retrieve claims waiting more than 14 days for a decision.

CREATE OR ALTER PROCEDURE dbo.usp_ClaimsAwaitingDecision
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        s.ClaimRef,
        s.MemberRef,
        s.TreatmentType,
        s.ProviderName,
        CAST(s.AmountPence / 100.0 AS decimal(12, 2)) AS AmountPounds,
        DATEDIFF(day, s.SubmittedOn, GETUTCDATE()) AS DaysWaiting
    FROM dbo.vw_ClaimSummary AS s
    WHERE s.Status IN ('Submitted', 'InReview')
        AND DATEDIFF(day, s.SubmittedOn, GETUTCDATE()) > 14
    ORDER BY s.SubmittedOn ASC;
END;
GO
