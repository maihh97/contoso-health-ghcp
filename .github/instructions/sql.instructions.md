---
applyTo: "database/**/*.sql,src/data/**/*.ts"
---
# SQL and data access

- Use parameters for every value that comes from a user or the API. Never build SQL by joining strings.
- List columns explicitly. Never use `SELECT *`.
- Reports and views must not return `FullName`, `Email` or `DateOfBirth`.
- Schema changes go in a new numbered script under `database/migrations/`, with a matching rollback script.
