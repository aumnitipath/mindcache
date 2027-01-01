# Operational scripts

Read [deployment](../docs/DEPLOY.md), [recovery](../docs/RESTORE.md) and [security](../docs/guidelines/security.md) before changing operational behavior.

- Trace package scripts to bot.mjs and smoke.mjs. Distinguish exported helpers from CLI execution. Use injected call, ask and health checks as in [script tests](../tests/scripts.test.mjs).
- Treat bot commands, including status lookups, as potentially live. Confirm the exact environment, bot and authorized action before any production operation. Preserve existing webhook safeguards, the pause prompt and pending updates.
- Validate the base URL before sending requests. For local smoke checks target only the intended loopback server. Never fall back to a remote origin on failure.
- Keep secret loading at the CLI boundary. Do not print request URLs containing tokens, environment contents, raw API errors or private updates. Test refusal and cancellation paths with synthetic values.
