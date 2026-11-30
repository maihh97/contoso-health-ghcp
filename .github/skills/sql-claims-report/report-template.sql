-- Run in: ContosoHealth
-- Claims and amounts by status and treatment type for one month.
-- No personal data: dbo.vw_ClaimSummary has no names, email addresses or dates of birth.

DECLARE @MonthStart date = '2026-11-01';
DECLARE @NextMonthStart date = DATEADD(month, 1, @MonthStart);

SELECT
    s.Status,
    s.TreatmentType,
    COUNT(*) AS Claims,
    CAST(SUM(s.AmountPence) / 100.0 AS decimal(12, 2)) AS TotalPounds
FROM dbo.vw_ClaimSummary AS s
WHERE s.SubmittedOn >= @MonthStart
  AND s.SubmittedOn < @NextMonthStart
GROUP BY s.Status, s.TreatmentType
ORDER BY s.Status, s.TreatmentType;
