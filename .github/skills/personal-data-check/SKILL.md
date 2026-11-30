---
name: personal-data-check
description: Checks Contoso Health code for personal data in log messages, such as names, email addresses, dates of birth, addresses, phone numbers and claim notes. Use this when you review or write code that adds or changes logging.
---
# Personal data check

House rule 2: logs may contain `claimRef` and `memberRef`, and nothing else that identifies a person.

## Steps

1. From the repository root, run:

   ```bash
   node .github/skills/personal-data-check/check-logs.mjs
   ```

   It reads every `logger` and `console` call in `src/` and lists any that mention a personal data field. It exits with code 1 when it finds one. To check another folder, add it at the end, for example `scripts`.
2. Read each hit in the code. The check is simple and can be wrong in both directions, so it does not replace reading the change.
3. For each real problem, suggest logging the `claimRef` or `memberRef` instead. The status change log in `src/app.ts` is a good example: `logger.info("claim status changed", { claimRef, from, to })`.
4. Personal data can also leak through error messages sent to the browser, exception text and test output. Check those too.
