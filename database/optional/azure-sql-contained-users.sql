-- Run in: ContosoHealth on Azure SQL Database (instead of 01-logins.sql and 05-users-and-permissions.sql)
-- Creates the two users inside the database, with their own passwords, and gives them the same access
-- as 05-users-and-permissions.sql:
--   contoso_app        the user the app signs in as
--   contoso_demo_dba   your user for SQL Server Management Studio
--
-- Run it in SQL Server Management Studio, connected to the ContosoHealth database:
--   1. Turn on SQLCMD mode (Query menu > SQLCMD Mode).
--   2. Add these two lines at the very top, with the passwords from your .env file:
--        :setvar APP_DB_PASSWORD "the value of APP_DB_PASSWORD"
--        :setvar DEMO_DBA_PASSWORD "the value of DEMO_DBA_PASSWORD"
--   3. Run the script, then remove the two lines again. Do not save them.
-- When you connect as one of these users, choose ContosoHealth under Connection Properties > Connect to database.

IF N'$(APP_DB_PASSWORD)' = N'$' + N'(APP_DB_PASSWORD)' OR N'$(DEMO_DBA_PASSWORD)' = N'$' + N'(DEMO_DBA_PASSWORD)'
BEGIN
    THROW 50000, N'Turn on SQLCMD mode and set APP_DB_PASSWORD and DEMO_DBA_PASSWORD first. See the comments at the top of this script.', 1;
END;

IF DATABASE_PRINCIPAL_ID(N'contoso_app') IS NULL
    CREATE USER contoso_app WITH PASSWORD = N'$(APP_DB_PASSWORD)';
ELSE
    ALTER USER contoso_app WITH PASSWORD = N'$(APP_DB_PASSWORD)';

IF DATABASE_PRINCIPAL_ID(N'contoso_demo_dba') IS NULL
    CREATE USER contoso_demo_dba WITH PASSWORD = N'$(DEMO_DBA_PASSWORD)';
ELSE
    ALTER USER contoso_demo_dba WITH PASSWORD = N'$(DEMO_DBA_PASSWORD)';
GO

-- The app can read, add and change data, but it cannot delete data or change the schema.
GRANT SELECT, INSERT, UPDATE ON SCHEMA::dbo TO contoso_app;
GO

-- contoso_demo_dba is your user for SQL Server Management Studio. It owns the database.
ALTER ROLE db_owner ADD MEMBER contoso_demo_dba;
GO
