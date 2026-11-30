---
name: sql-claims-report
description: Writes safe SQL Server reports on Contoso Health claims from dbo.vw_ClaimSummary, with amounts in pounds and no personal data. Use this when someone asks for a claims report, count or total from the database.
---
# Claims reports in SQL Server

## Rules

1. Start from `dbo.vw_ClaimSummary`. Its columns are `ClaimRef`, `MemberRef`, `TreatmentType`, `ProviderName`, `AmountPence`, `Status`, `SubmittedOn`, `LastUpdatedOn` and `DecisionOn`. It has no personal data.
2. Never add `FullName`, `Email` or `DateOfBirth` from `dbo.Members`. Use `MemberRef` when you need to identify a member.
3. Name every column. Never use `SELECT *`.
4. Show money in pounds with two decimal places, for example `CAST(SUM(AmountPence) / 100.0 AS decimal(12, 2)) AS TotalPounds`. Put the unit in the column name.
5. Filter dates with a range, `>=` the first day and `<` the day after the last, so SQL Server can use an index.
6. Put the values a reader may want to change, such as dates and statuses, in variables at the top.
7. Start the script with `-- Run in: ContosoHealth`. Do not use `USE`.

## Template

`report-template.sql` in this folder counts claims and totals the amounts by status and treatment type for one month. Copy it as a starting point.

## Where to run it

Run reports in SQL Server Management Studio, connected to the `ContosoHealth` database as a user who can read the view.
