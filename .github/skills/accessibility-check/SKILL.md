---
name: accessibility-check
description: Checks the Contoso Health web pages in public/ for common WCAG 2.2 AA problems, such as form fields without labels, errors that screen readers do not announce and images without alt text. Use this when a request is about accessibility.
---
# Accessibility check

House rule 5: every page meets WCAG 2.2 AA.

## Steps

1. From the repository root, run:

   ```bash
   node .github/skills/accessibility-check/check-pages.mjs
   ```

   It reads each HTML file in `public/` and lists form fields without a label, error areas that are not announced (no `role="alert"` or `aria-live`), images without `alt` text and pages without a `lang`. It exits with code 1 when it finds a problem.
2. The script only reads the HTML. Also check by hand: the order you reach things with the Tab key, a visible focus style, colour contrast, and how `public/app.js` shows errors.
3. If the Playwright MCP server is available, start the app with `npm run start:memory`, open http://localhost:3000 and try the form with the keyboard only.
4. Fix what the request asks for. List anything else you find in the pull request description.
5. Add or update tests in `test/publicPages.test.ts` for each fix, then run `npm test`.
