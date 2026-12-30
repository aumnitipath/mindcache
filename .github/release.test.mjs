import assert from "node:assert/strict";
import { test } from "node:test";
import {
	authorize,
	approvedMerge,
	migrationPlan,
	safeTarget,
} from "./release.mjs";

const head = "a".repeat(40);
const source = "b".repeat(40);
const files = ["0001_core.sql", "0002_expand.sql"];
const ledger = (...names) => [
	{ success: true, results: names.map((name) => ({ name })) },
];
const approval = {
	GITHUB_SHA: head,
	RECOVERY_VERIFIED_SHA: head,
	REQUESTED_FILES: files[1],
	APPROVED_FILES: files[1],
};

test("deploy requires exact ordered D1 ledger, including no unexpected rows", () => {
	assert.deepEqual(authorize(files, ledger(...files), "deploy"), []);
	for (const response of [
		null,
		[],
		[{}],
		[{ success: false, results: [] }],
		ledger(),
		ledger(files[0]),
		ledger(...files.toReversed()),
		ledger(...files, files[1]),
		ledger(files[0], files[0]),
	]) {
		assert.throws(() => authorize(files, response, "deploy"));
	}
});

test("reject gaps, duplicate numbers and invalid migration names", () => {
	for (const list of [[], [files[1]], [files[0], files[0]], ["0001_a.sql;"]]) {
		assert.throws(() => migrationPlan(list, []));
	}
});

test("migration requires exact pending set and recovery for that SHA, fails on replay", () => {
	const attempt = (e) => authorize(files, ledger(files[0]), "migrate", e);
	assert.deepEqual(attempt(approval), [files[1]]);
	for (const key of Object.keys(approval)) {
		assert.throws(() => attempt({ ...approval, [key]: "" }));
		assert.throws(() => attempt({ ...approval, [key]: source }));
	}
	assert.throws(() => authorize(files, ledger(...files), "migrate", approval));
	assert.throws(() => authorize(files, ledger(), "migrate", approval));
});

test("release must come from approved same-repository develop PR into main", () => {
	const repo = { full_name: "aumnitipath/mindcache" };
	const pr = {
		merged_at: "2026-01-01",
		merge_commit_sha: head,
		base: { repo, ref: "main" },
		head: { repo, ref: "develop", sha: source },
	};
	assert.ok(approvedMerge(pr, head, source));
	for (const patch of [
		{ merged_at: null },
		{ merge_commit_sha: source },
		{ head: { ...pr.head, repo: null } },
		{ head: { ...pr.head, ref: "feat/x" } },
		{ head: { ...pr.head, sha: head } },
		{ base: { repo, ref: "develop" } },
	]) {
		assert.ok(!approvedMerge({ ...pr, ...patch }, head, source));
	}
	assert.ok(!approvedMerge(pr, head, ""));
});

test("target changes, external fetching and AI are denied", async () => {
	const ts = (await import("typescript")).default;
	const config = ts.readConfigFile("wrangler.jsonc", ts.sys.readFile).config;
	assert.ok(safeTarget(config));
	assert.ok(!safeTarget({ ...config, name: "other" }));
	assert.ok(
		!safeTarget({
			...config,
			d1_databases: [{ ...config.d1_databases[0], database_id: "other" }],
		}),
	);
	for (const key of [
		"AI_LIVE",
		"AI_PROVIDER",
		"ALLOW_OPENAI",
		"FETCH_ALLOWLIST",
	]) {
		assert.ok(
			!safeTarget({ ...config, vars: { ...config.vars, [key]: "true" } }),
		);
	}
});

test("deny alternate routes, entry points, builds and retained variables", async () => {
	const ts = (await import("typescript")).default;
	const config = ts.readConfigFile("wrangler.jsonc", ts.sys.readFile).config;
	for (const patch of [
		{ route: "example.test/*" },
		{ routes: ["example.test/*"] },
		{ main: "other.ts" },
		{ assets: { ...config.assets, directory: "./other" } },
		{ build: { command: "unexpected" } },
		{ keep_vars: true },
		{ env: { production: {} } },
		{ services: [{ binding: "other" }] },
	])
		assert.equal(safeTarget({ ...config, ...patch }), false);
});
