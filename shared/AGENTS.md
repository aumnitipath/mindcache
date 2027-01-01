# Shared contracts

Read [coding standards](../docs/guidelines/coding-standard.md) and the affected [backend](../docs/guidelines/backend.md) and [frontend](../docs/guidelines/frontend.md) sections.

- Keep validation.ts, url.ts and bookmarks.ts portable and deterministic. Pass inputs explicitly. Keep Worker bindings, Node APIs, browser state, React and network calls outside this directory.
- Trace Row, Patch and Item consumers before changing optional fields, nullability or serialized names. Account for existing backups and Shortcut text entries with no clickable URL.
- Narrow untrusted values with runtime checks. Reuse valid, positive and str where their semantics match. Preserve Invalid behavior relied on by API handlers.
- Treat changes to canonicalization and itemKey as potential changes to duplicate detection. Compare old and new fixtures for query strings, Unicode, tags and empty fields. Verify both the importing browser and server-side merge path.
