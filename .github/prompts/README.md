# Prompt files

These `.prompt.md` files are reusable prompts for Copilot Chat in Visual Studio Code. Type `/` in the chat box and pick one, for example `/explain-code`.

| Prompt | What it does | Does the same job everywhere |
| --- | --- | --- |
| `/explain-code` | Explains the selected code in plain English | Ask in any Copilot chat |
| `/write-tests` | Writes tests for the selected code | Test writer agent |
| `/review-changes` | Reviews your uncommitted changes against the house rules | Security reviewer agent and the `personal-data-check` skill |
| `/new-migration` | Creates a numbered migration and its rollback script | SQL specialist agent |

Prompt files only work in Visual Studio Code, in its Local agent harness, which is deprecated and due to be removed by February 2027. Copilot CLI, the Copilot app and the cloud agent do not use them. For anything you want everywhere, write a skill in `.github/skills/` or a custom agent in `.github/agents/` instead.
