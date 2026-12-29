# D1 migrations

Read [database](../docs/guidelines/database.md), [performance](../docs/guidelines/performance.md) and the [restore procedure](../docs/RESTORE.md).

- Inspect the sorted SQL filenames and tests/db.ts. Allocate the next unused four-digit prefix with a descriptive suffix. Plan numbers may already be occupied. Never rewrite or renumber an applied migration.
- Prefer additive changes with defaults compatible with existing rows and old readers. Review nullable foreign keys, cascade effects, uniqueness across trashed records and the cost of each index.
- Test only on isolated local D1 fixtures. Exercise fresh installation and upgrades from populated prior schemas. Compare IDs, relationships, versions, usage totals and pending schedules. Check integrity and interrupted upgrades.
- Rehearse recovery into a separate local database and verify old code against the new schema. Record any need for a forward fix. Update the schema inventory and ER diagram together.
