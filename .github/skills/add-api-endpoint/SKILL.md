---
name: add-api-endpoint
description: Steps and patterns for adding or changing a JSON API route in the Contoso Health app, from the data layer to tests and the README. Use this when a change needs a new or changed /api route.
---
# Add or change an API route

The existing routes in `src/app.ts` are the pattern to follow.

1. Data. If the route needs new data, add a method to the `ClaimRepository` interface in `src/data/repository.ts`. Implement it in both storage versions in `src/data/`, in memory and SQL Server, with parameterised SQL.
2. Rules. Put any business rule in `src/domain/` as a small, pure function, not in the route handler.
3. Handler. Write a handler in `src/app.ts` and add it to the `routes` list, for example `{ method: "GET", pattern: /^\/api\/providers\/([^/]+)$/, handle: getProvider }`. Check every value from the request first, and reply with `sendJson`. Follow the existing handlers for 400 and 404 responses, with a plain-English message.
4. Logging. Log `claimRef` and `memberRef` only (house rule 2).
5. Tests. Add API tests to `test/app.test.ts` with its `startServer()` helper, including the unhappy paths. Add storage tests to `test/memoryRepository.test.ts`, and to `test/sqlRepository.test.ts` when the SQL changes.
6. Docs. Add the route to the API section of `README.md`.
7. Run `npm test`.
