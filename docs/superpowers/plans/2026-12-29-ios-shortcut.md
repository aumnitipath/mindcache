# iOS Shortcut Integration Implementation Plan

> Execute in order using Superpowers executing-plans and test-driven-development.

**Goal** — Save URLs or Thai/Unicode text directly from the iOS Share Sheet.

**Architecture** — A dedicated POST handler authenticates a save-only credential before calling the existing parser, bookmark batch and metadata queue. The existing owner and Telegram private chat control issuance. Text uses the same bookmark collection and has no clickable URL.

**Tech stack** — TypeScript, Hono, Cloudflare Workers, D1, React, Miniflare and Playwright.

**Spec** — User request “MindCache Feature: iOS Shortcut Integration”, sections 1–10.

## Global constraints

Local and simulated tests only. No production, live AI, paid resources, new packages, raw token storage or destructive SQL. Preserve owner isolation, existing session checks, canonical URLs and manual edits.

## Review focus

- Rotation or replay must not expose a previous token or leave two active credentials.
- A Shortcut credential must never read the Mini App or save to another owner.
- A duplicate or failed D1 batch must not enqueue extra work or return false success.
- Thai text must survive import, export and display without an invalid URL.
- Failed AI or metadata calls must leave original content intact.

## 1. Authentication
- [x] Use tests/shortcut.test.ts to exercise webhook issuance, private sender, scope, expiry, replay, rotation and revocation. Expect no token before implementation.
- [x] Add migrations/0004_shortcut.sql, api/shortcut.ts and command routing in api/bot.ts and scripts/bot.mjs. Use one active SHA-256 digest per user, 90-day expiry, 20 attempts per minute per credential, no Mini App session reuse.

## 2. Storage and API
- [x] Exercise app.request POST /api/shortcut/save against local D1, invalid requests, concurrent duplicates, mixed text, rollback and mocked AI outages. Expect 200 with string id and saved or already_saved only after persistence.
- [x] Extend api/bookmarks.ts and shared/bookmarks.ts, retaining existing URL metadata pipeline and separate capture_source. Handle text in web/main.tsx, web/import.ts and api/automation.ts. Register the exact endpoint in api/index.ts without weakening api/routes.ts.

## 3. Verification
- [x] Add a text item to tests/app.spec.ts. Check import/export and both viewports. Run local migrations, pnpm check and pnpm test:e2e. Verify that git diff --check is clean.
- [x] Update README.md, docs/ios-shortcut-setup.md and API/deployment documentation. Review the complete diff for authentication, privacy, rollback and compatibility before handoff.
