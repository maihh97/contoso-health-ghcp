---
applyTo: ".github/workflows/**"
---
# GitHub Actions workflows

- Give each workflow the least `permissions` it needs, for example `contents: read`.
- Use Node.js 24 with `actions/setup-node`, and run the tests with `npm test`, as `ci.yml` does.
- Never print secrets or write them to files. Read them from `secrets` only.
- In `copilot-setup-steps.yml`, keep the job name `copilot-setup-steps`. Copilot only uses a job with exactly that name.
- Keep workflows short, and add a comment above any step whose purpose is not obvious.
