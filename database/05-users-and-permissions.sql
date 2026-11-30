-- Run in: ContosoHealth
-- Gives the two logins from 01-logins.sql access to this database.
-- On Azure SQL Database, run optional/azure-sql-contained-users.sql instead of 01 and 05.

IF DATABASE_PRINCIPAL_ID(N'contoso_app') IS NULL
    CREATE USER contoso_app FOR LOGIN contoso_app;
GO

IF DATABASE_PRINCIPAL_ID(N'contoso_demo_dba') IS NULL
    CREATE USER contoso_demo_dba FOR LOGIN contoso_demo_dba;
GO

-- The app can read, add and change data, but it cannot delete data or change the schema.
GRANT SELECT, INSERT, UPDATE ON SCHEMA::dbo TO contoso_app;
GO

-- contoso_demo_dba is your login for SQL Server Management Studio. It owns the database.
ALTER ROLE db_owner ADD MEMBER contoso_demo_dba;
GO
