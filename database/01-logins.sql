-- Run in: master
-- Creates the two SQL Server logins for Contoso Health, or sets new passwords if they already exist:
--   contoso_app        the login the app uses
--   contoso_demo_dba   your login for SQL Server Management Studio
--
-- The passwords come from two sqlcmd variables. npm run db:setup fills them in from your .env file.
-- To run this script in SQL Server Management Studio instead:
--   1. Turn on SQLCMD mode (Query menu > SQLCMD Mode).
--   2. Add these two lines at the very top, with the passwords from your .env file:
--        :setvar APP_DB_PASSWORD "the value of APP_DB_PASSWORD"
--        :setvar DEMO_DBA_PASSWORD "the value of DEMO_DBA_PASSWORD"
--   3. Run the script, then remove the two lines again. Do not save them.

IF N'$(APP_DB_PASSWORD)' = N'$' + N'(APP_DB_PASSWORD)' OR N'$(DEMO_DBA_PASSWORD)' = N'$' + N'(DEMO_DBA_PASSWORD)'
BEGIN
    THROW 50000, N'Turn on SQLCMD mode and set APP_DB_PASSWORD and DEMO_DBA_PASSWORD first. See the comments at the top of this script.', 1;
END;

IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = N'contoso_app')
    CREATE LOGIN contoso_app
        WITH PASSWORD = N'$(APP_DB_PASSWORD)', DEFAULT_DATABASE = ContosoHealth, CHECK_POLICY = ON;
ELSE
    ALTER LOGIN contoso_app
        WITH PASSWORD = N'$(APP_DB_PASSWORD)', DEFAULT_DATABASE = ContosoHealth, CHECK_POLICY = ON;

IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = N'contoso_demo_dba')
    CREATE LOGIN contoso_demo_dba
        WITH PASSWORD = N'$(DEMO_DBA_PASSWORD)', DEFAULT_DATABASE = ContosoHealth, CHECK_POLICY = ON;
ELSE
    ALTER LOGIN contoso_demo_dba
        WITH PASSWORD = N'$(DEMO_DBA_PASSWORD)', DEFAULT_DATABASE = ContosoHealth, CHECK_POLICY = ON;
GO
