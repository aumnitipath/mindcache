# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

The project rules live in AGENTS.md (imported above): documentation routing, git and approval gates, security, Free Tier. Put rule changes there, not here. This file only adds commands and a map of the code.

Each of `api/`, `web/`, `shared/`, `migrations/`, `tests/` and `scripts/` has its own AGENTS.md. Read it before editing in that directory. The `test-verifier`, `code-reviewer` and `release-reviewer` roles are defined for Codex in `.codex/agents/*.toml`, so use those files as the role brief if you delegate a review.

## Commands

Node 22.22.3 and pnpm 10.34.3, always from the repository root.

```bash
pnpm install --frozen-lockfile
pnpm check        # biome lint + tsc --noEmit + all node:test suites
pnpm build        # vite build to dist/app, then wrangler deploy --dry-run (never deploys)
pnpm test:e2e     # pnpm build, then Playwright in installed Chrome, desktop and mobile
```

Single tests:

```bash
pnpm exec tsx --test tests/search.test.ts
pnpm exec tsx --test --test-name-pattern="part of test name" tests/search.test.ts
pnpm build && pnpm exec playwright test tests/library.spec.ts --project=mobile -g "A4"
```

Playwright starts no server. The specs intercept every request to `https://test.example`, so calling `playwright test` directly uses whatever is already in `dist/app`. Rebuild after any change in `web/`.

Local Worker with a local D1:

```bash
pnpm exec wrangler d1 migrations apply mindcache-db --local
pnpm exec wrangler dev --local --ip 127.0.0.1 --port 8799
pnpm smoke -- http://127.0.0.1:8799
```

Opening `/app/` directly in a browser only shows an "open from Telegram" message because there is no `initData`. Use the E2E specs to exercise the library UI.

Other:

- `pnpm exec tsx tests/benchmark.ts` measures queries and D1 rows read on synthetic data.
- `node .github/release.mjs check` is the CI guard for append-only, gapless migration numbering. It reads `BASE_SHA`.
- `pnpm bot:*` scripts can contact the real Telegram API. Do not run them as part of development checks.

Biome is used for linting only and has no config file. Match the surrounding style (tabs, double quotes).

## Architecture

One Cloudflare Worker serves the API, the Telegram webhook, a cron handler and the static Mini App. `api/index.ts` exports `fetch` (the Hono app in `api/app.ts`) and `scheduled` (every 5 minutes). Everything belongs to a single owner, `OWNER_TELEGRAM_ID`, but every query still filters by `owner_id`.

### Entry paths and their credentials

| Path | Credential |
| --- | --- |
| `POST /telegram/webhook` | Webhook secret header, then owner ID on both chat and sender |
| `POST /api/shortcut/save` | Save-only Shortcut token. Registered before `/api` so it skips the browser session and Origin checks |
| Other `/api/*` | `api/middleware/session.ts`: exact Origin, then a 30 minute Bearer session created from signed Telegram `initData` |
| `scheduled` | None, internal |

### One write path

Bot, Mini App quick capture, Shortcut, JSON/HTML import and RSS feeds all end in the private `insert()` in `api/modules/bookmarks/writes.ts`, reached through `save`, `captureBookmark`, `saveShortcut` and `merge`. User edits and accepted AI suggestions go through `edit()` in the same file, bulk changes through `bulk.ts`. Background code also updates rows directly: `api/jobs/metadata.ts` (title, folder) and `api/modules/automation/automation.ts` (expiry, link status). Behavior that spans these files:

- **Gated batches.** Writes are one `DB.batch`. Credentials, feed state and folder ownership are rechecked in SQL inside that batch, because they can change while a request body is streaming. Later statements find the rows just written through a random `stamp`, not through IDs.
- **Dedup** relies on `UNIQUE(owner_id, canonical_url)`, and trashed rows count. Text-only Shortcut entries store a `text:<hash>` key there. `canonical()` and `itemKey()` in `shared/` therefore define identity for stored data, so changing them affects existing rows.
- **Optimistic versions.** Edits need the current `version`. A mismatch changes zero rows and raises `Invalid`.
- **Locks.** A manual title or folder change sets `title_locked` / `folder_locked`, which stops the metadata job from overwriting it and AI suggestions from moving a locked folder.

### Errors

`valid()` in `shared/validation.ts` throws `Invalid` for bad input and stale versions alike. Hono maps `Invalid` to 409 and anything else to 500, and `web/services/client.ts` turns 409 into `Conflict`. So 409 is also the validation error status. Background failures go through `api/jobs/background.ts`, which never logs the original error.

### Jobs and Telegram delivery

`jobs` is a D1 table used as a queue. `drain()` in `api/jobs/queue.ts` claims work with a lease, runs at most 3 jobs after a webhook and 1 per cron tick, and retries up to 3 attempts. A claim beyond that means the Worker died mid-job, so the job is closed as `failed` without running. Telegram sends cannot be rolled back, so a send with no known outcome becomes `unknown` and is not retried. Keep that distinction when touching `Delivery` errors in `api/integrations/telegram/transport.ts`.

Webhook updates are claimed in `processed_updates`. Saves and edit replies finalize that claim in the same batch as the data, so a redelivered update cannot be applied twice.

Triggers bump `library_revision` on folder, tag and exported bookmark-column changes (`migrations/0007_export_revision.sql`). A new column in the backup must be added to that trigger. An export run is tied to one revision and is rejected if the library changes midway.

### Optional features are off by default

External fetching (metadata, feeds, link checks) only reaches HTTPS hosts in `FETCH_ALLOWLIST`, via `api/fetch.ts`. AI needs both provider config and the owner's consent stored in `settings`, and is checked again when a result is applied. Saving and searching must work with both disabled.

### Mini App

`web/app/App.tsx` starts the session, and `LibraryShell.tsx` owns view, query, selection and open sheets. `useLibraryData.ts` handles the list, cursors and folder/tag menus and discards stale responses. `useBookmarkActions.ts` handles mutations and undo. Settings and Dashboard are lazy-loaded through `SecondaryPage.tsx`.

`GET /api/bookmarks` returns a plain array by default and `{items,nextCursor,hasMore}` only with `paged=1`. Older clients depend on the array form.

### Tests

`tests/db.ts` builds a fresh Miniflare D1 from the real migrations. Pass a count to `fixture(n)` to stop at an earlier schema for upgrade tests. `tests/library-api.ts` adds a signed-in API client. Bot senders and AI providers are injected as function arguments, so tests need no network.
