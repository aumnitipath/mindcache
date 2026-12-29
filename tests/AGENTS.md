# Test isolation

Use the [testing matrix](../docs/guidelines/testing.md) to select coverage.

- Put node:test cases in top-level *.test.ts or *.test.mjs files and browser flows in *.spec.ts. Reproduce a confirmed bug before changing behavior, then keep the regression test.
- Use db.ts for local Miniflare D1 fixtures and signed.ts for synthetic authentication inputs. Isolate data and close resources. Control timestamps, leases and provider completion instead of sleeping.
- Inject Telegram senders, AI providers and script clients. Intercept browser traffic before navigation and reject unexpected network requests. Never contact real Telegram, AI, public websites or production services.
- Assert persisted effects as well as responses. Include duplicate delivery, stale versions and partial failures when relevant. Inspect mobile and desktop screenshots with fictional Thai data and keep generated output out of fixtures.
