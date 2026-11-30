---
name: release-notes
description: Writes plain-English release notes for Contoso Health from the pull requests merged since the last release. Use this when someone asks for release notes, a changelog entry or a summary of recent changes.
---
# Release notes

1. Find what changed since the last release:

   ```bash
   git describe --tags --abbrev=0
   git log --merges --pretty="%h %s" <last-tag>..HEAD
   ```

   If there are no tags yet, use the merges from the last month. With the GitHub CLI, `gh pr list --state merged --limit 30` also lists them.
2. Sort the changes under three headings: "New for members", "New for the support team" and "Behind the scenes" (tests, tools and fixes members will not notice).
3. Write one short sentence per change in British English, and add the pull request number, for example `(#12)`.
4. Never include personal data, passwords or internal server names.
5. Add the notes to the top of `CHANGELOG.md` under the release date, for example `## 15 January 2027`. Create the file if it does not exist.
