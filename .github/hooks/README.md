# Hooks

Hooks run a command at set moments while a GitHub Copilot agent works. Copilot reads every `.json` file in this folder.

| File | When it runs | What it does |
| --- | --- | --- |
| `guardrails.json` | Before Copilot uses a tool | Runs `scripts/guard-tool-use.mjs`. It stops Copilot from reading or changing `.env` files, force-pushing, pushing straight to `main`, deleting the project or anything outside it, dropping or emptying database tables, and publishing to npm. Copilot is told why, so it can take another route. |
| `audit.json` | When a session starts and ends, when you send a prompt, after each tool and when an error happens | Runs `scripts/audit-log.mjs`. It adds one line per event to `.copilot-logs/activity.jsonl` with the time, the event and the tool name. It never records what you typed or file contents, in line with house rule 2. |

Both scripts use Node.js, so the same command works in Bash and PowerShell. They are written so that, if something goes wrong inside them, Copilot carries on. `.copilot-logs/` is in `.gitignore`.

## Where hooks run

Copilot CLI, the Copilot app and the Copilot cloud agent use these hooks. The cloud agent supports some of the events only. Hooks in Visual Studio Code are in preview.

## Try the guard

Bash:

```bash
echo '{"toolName":"bash","toolArgs":{"command":"git push --force"}}' | node .github/hooks/scripts/guard-tool-use.mjs
```

PowerShell:

```powershell
'{"toolName":"bash","toolArgs":{"command":"git push --force"}}' | node .github/hooks/scripts/guard-tool-use.mjs
```

Both print the decision Copilot would get. A command that is allowed prints nothing.
