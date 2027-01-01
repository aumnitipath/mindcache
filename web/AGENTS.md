# Telegram Mini App

Read [frontend](../docs/guidelines/frontend.md) and [UI design](../docs/guidelines/ui-design.md). Apply target designs only within the requested feature scope.

- Trace main.tsx, app/App.tsx and app/LibraryShell.tsx before moving state. Keep settings and import parsing separate. Use React hooks for lifecycle cleanup and guard against stale responses when filters change.
- Keep Vite’s /app/ base and use services/telegram.ts for Telegram initialization and theme updates, and services/client.ts for API calls and logout. Preserve the direct-open fallback when initData is absent.
- Start with the mobile layout. Check Thai combining marks, long URLs, text-only entries, safe areas and the virtual keyboard. Provide a touch and keyboard alternative to drag actions.
- Prefer semantic controls with accessible names and visible focus. Check loading, empty, conflict and expired-session states. Review fixture screenshots on mobile and desktop using the [testing guide](../docs/guidelines/testing.md).
