-- Run in: ContosoHealth
-- Creates the tables, the claim number sequence and the indexes for Contoso Health.
-- If the tables already exist, this script deletes them first (with all their data).

DROP VIEW IF EXISTS dbo.vw_ClaimSummary;
DROP PROCEDURE IF EXISTS dbo.usp_MemberClaimHistory;
DROP PROCEDURE IF EXISTS dbo.usp_ClaimsSubmittedInMonth;
DROP TABLE IF EXISTS dbo.ClaimEvents;
DROP TABLE IF EXISTS dbo.Claims;
DROP TABLE IF EXISTS dbo.Members;
DROP TABLE IF EXISTS dbo.Providers;
DROP TABLE IF EXISTS dbo.PlanExclusions;
DROP TABLE IF EXISTS dbo.Plans;
DROP SEQUENCE IF EXISTS dbo.ClaimNumbers;
GO

-- The plans members can buy. PerClaimLimitPence is the most we pay for one claim.
CREATE TABLE dbo.Plans
(
    PlanCode            varchar(12)   NOT NULL CONSTRAINT PK_Plans PRIMARY KEY,
    PlanName            nvarchar(50)  NOT NULL,
    PerClaimLimitPence  int           NOT NULL CONSTRAINT CK_Plans_PerClaimLimitPence CHECK (PerClaimLimitPence > 0)
);
GO

-- Treatments a plan does not cover.
CREATE TABLE dbo.PlanExclusions
(
    PlanCode       varchar(12)   NOT NULL CONSTRAINT FK_PlanExclusions_Plans REFERENCES dbo.Plans (PlanCode),
    TreatmentType  nvarchar(40)  NOT NULL,
    CONSTRAINT PK_PlanExclusions PRIMARY KEY (PlanCode, TreatmentType)
);
GO

-- People covered by a Contoso Health plan. FullName, Email and DateOfBirth are personal data.
CREATE TABLE dbo.Members
(
    MemberId     int            IDENTITY(1, 1) NOT NULL CONSTRAINT PK_Members PRIMARY KEY,
    MemberRef    varchar(12)    NOT NULL CONSTRAINT UQ_Members_MemberRef UNIQUE,
    FullName     nvarchar(100)  NOT NULL,
    Email        nvarchar(254)  NOT NULL,
    DateOfBirth  date           NOT NULL,
    PlanCode     varchar(12)    NOT NULL CONSTRAINT FK_Members_Plans REFERENCES dbo.Plans (PlanCode),
    JoinedOn     date           NOT NULL
);
GO

-- Clinics that members can claim for.
CREATE TABLE dbo.Providers
(
    ProviderId     int            NOT NULL CONSTRAINT PK_Providers PRIMARY KEY,
    ProviderName   nvarchar(100)  NOT NULL,
    City           nvarchar(60)   NOT NULL,
    TreatmentType  nvarchar(40)   NOT NULL
);
GO

-- One row per claim. AmountPence is in pence. All dates are UTC.
CREATE TABLE dbo.Claims
(
    ClaimId        int            IDENTITY(1, 1) NOT NULL CONSTRAINT PK_Claims PRIMARY KEY,
    ClaimRef       varchar(12)    NOT NULL CONSTRAINT UQ_Claims_ClaimRef UNIQUE,
    MemberId       int            NOT NULL CONSTRAINT FK_Claims_Members REFERENCES dbo.Members (MemberId),
    ProviderId     int            NOT NULL CONSTRAINT FK_Claims_Providers REFERENCES dbo.Providers (ProviderId),
    TreatmentType  nvarchar(40)   NOT NULL,
    AmountPence    int            NOT NULL CONSTRAINT CK_Claims_AmountPence CHECK (AmountPence > 0),
    Status         varchar(20)    NOT NULL CONSTRAINT CK_Claims_Status
        CHECK (Status IN ('Submitted', 'InReview', 'InformationRequested', 'Approved', 'Rejected', 'Paid')),
    SubmittedOn    datetime2(0)   NOT NULL,
    LastUpdatedOn  datetime2(0)   NOT NULL,
    DecisionOn     datetime2(0)   NULL,
    Notes          nvarchar(400)  NULL
);
GO

-- Everything that has happened to a claim, one row per status change.
CREATE TABLE dbo.ClaimEvents
(
    ClaimEventId  int            IDENTITY(1, 1) NOT NULL CONSTRAINT PK_ClaimEvents PRIMARY KEY,
    ClaimId       int            NOT NULL CONSTRAINT FK_ClaimEvents_Claims REFERENCES dbo.Claims (ClaimId),
    Status        varchar(20)    NOT NULL CONSTRAINT CK_ClaimEvents_Status
        CHECK (Status IN ('Submitted', 'InReview', 'InformationRequested', 'Approved', 'Rejected', 'Paid')),
    OccurredOn    datetime2(0)   NOT NULL,
    Note          nvarchar(400)  NULL
);
GO

-- New claims get their number from this sequence, for example 5001 becomes CLM-005001.
CREATE SEQUENCE dbo.ClaimNumbers AS int START WITH 5001 INCREMENT BY 1;
GO

CREATE INDEX IX_Claims_MemberId ON dbo.Claims (MemberId);
CREATE INDEX IX_Claims_SubmittedOn ON dbo.Claims (SubmittedOn);
CREATE INDEX IX_ClaimEvents_ClaimId ON dbo.ClaimEvents (ClaimId, OccurredOn);
GO
