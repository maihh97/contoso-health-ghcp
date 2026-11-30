-- Run in: master
-- Creates the ContosoHealth database.
-- If the database already exists, this script deletes it first, so all Contoso Health data starts again.

IF DB_ID(N'ContosoHealth') IS NOT NULL
BEGIN
    ALTER DATABASE ContosoHealth SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
    DROP DATABASE ContosoHealth;
END;
GO

CREATE DATABASE ContosoHealth;
GO
