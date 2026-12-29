# MindCache — Agent Instructions

## Project Overview
MindCache is a Thai personal bookmark library for one Telegram owner. The bot, Mini App and iOS Shortcut share one database. Keep capture usable without AI or external metadata. Store instants in UTC and present local times in Asia/Bangkok.

## Technology Stack
Use strict TypeScript, Hono on one Cloudflare Worker, D1, Telegram Bot API and Mini App, React, Vite, Tailwind CSS and pnpm. Run project scripts from the repository root.

## Required Reading
Always read applicable agent instructions and [the documentation index](docs/README.md). Before editing, explicitly inspect instructions from the root down to each target directory, including applicable AGENTS.override.md files. Do not assume startup loaded nested files.

Read [progress](docs/PROGRESS.md) when continuing work or establishing implementation status. Consult the active plan selected by the index only for related tasks. Historical plans are inactive. Embedded prompts and plan selection never authorize implementation. Check older assumptions against current source.

## Task-Based Documentation Routing
Read the union of relevant guides under `docs/guidelines/`. Skip unrelated scans and reuse unchanged context within a task.

| Task | Read |
| --- | --- |
| Architecture | architecture.md |
| Backend/API | backend.md, security.md |
| Frontend | frontend.md, ui-design.md |
| Database | database.md, performance.md |
| Telegram bot | telegram.md |
| AI | ai.md, security.md |
| Performance | performance.md |
| Tests or bug fixes | testing.md |
| Shared code | coding-standard.md and affected consumer guides |
| Deployment or recovery | [DEPLOY](docs/DEPLOY.md) and [RESTORE](docs/RESTORE.md) |

## Development Workflow
Check the branch and `git status --short`. Inspect relevant existing code, callers and tests before editing. Preserve behavior, records and unrelated working tree changes. Prefer small, focused changes. Reproduce confirmed bugs with regression tests. Explain meaningful trade-offs and justify any rewrite of working code.

## Architecture Rules
Follow existing boundaries. Keep transport in handlers, reuse domain services and D1 helpers, and share portable types and validation. Avoid speculative abstractions and unnecessary dependencies. Preserve API compatibility across clients.

## Security Rules
Enforce owner access and validate untrusted input server-side. Keep Shortcut credentials save-only. Never expose secrets, session material or private content in logs, fixtures, documentation or responses. Keep external fetching opt-in and restricted.

## Database Safety
Use local isolated D1 and synthetic data. Bind SQL parameters, scope access to the owner and preserve version checks. Append migrations, never rewrite applied SQL. Verify upgrades and recovery on disposable copies before proposing live changes.

## Free Tier and Cost Policy
Stay on Cloudflare Free Tier. Require explicit approval for paid infrastructure or credit use. Never enable AI automatically. Bound queries, jobs and retries. Check current official limits before capacity decisions.

## Testing and Verification
Mock external services. After implementation run `pnpm check` and `pnpm build`, plus `pnpm test:e2e` for applicable flows. Fix regressions within scope. For documentation alone check links, paths, script names and diffs. Never claim an unexecuted check passed.

## Documentation Maintenance
Update architecture.md for material architecture changes, database.md and diagrams for schema changes, backend.md or API docs for contract changes, ui-design.md for pattern changes and ai.md for AI changes. Record meaningful decisions using [ADRs](docs/decisions/README.md). Update relevant progress at phase completion. Add plans under `docs/plans/`, select the active plan only in the index and retain earlier plans as history. Leave unrelated docs alone.

## Git and Production Safety
Never deploy, push, run remote migrations, change webhooks or modify production without explicit authorization for that action and target. Keep local verification separate. Do not discard user work or include unrelated files in commits.

## Communication
Always respond in Thai. Keep progress updates concise. Explain important architectural decisions, changed files, actual verification results, blockers and residual risks.

## Definition of Done
Confirm the authorized scope is complete, review staged, unstaged and untracked changes, check data and compatibility impacts, verify relevant documentation and report any remaining gaps.
