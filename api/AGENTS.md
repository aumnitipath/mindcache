# Worker and API

Read [backend](../docs/guidelines/backend.md) and [security](../docs/guidelines/security.md). Consult the [bot](../docs/guidelines/telegram.md) or [AI](../docs/guidelines/ai.md) guide when touching those paths.

- Trace Hono registration in app.ts via index.ts before editing routes.ts. Keep the native Shortcut POST isolated from browser session middleware. Preserve exact origin, login, reload and revoke behavior.
- Validate size before parsing. Check owner and payload before mutations. Keep HTTP status and response shape compatible with web/services/client.ts and the [Shortcut contract](../docs/shortcut-api.md).
- Use Env and bound sql helpers in database/db.ts. Reuse modules/bookmarks/writes.ts for shared writes. Review owner filters, version predicates and zero-row results across the whole batch.
- For asynchronous effects, trace jobs/queue.ts and the scheduled handler. Preserve claims, lease expiry and handling of unknown delivery outcomes. Exercise duplicate requests and failures with injected transports.
