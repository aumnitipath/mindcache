// Local checks never invoke Wrangler. Privileged modes require protected main.
import { execFileSync } from "node:child_process";
import { appendFileSync, readdirSync, readFileSync } from "node:fs";

const env = process.env;
const repo = "aumnitipath/mindcache";
const db = "mindcache-db";
const sha = /^[a-f0-9]{40}$/;
const run = (cmd, ...args) =>
	execFileSync(cmd, args, {
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
	}).trim();
const git = (...args) => run("git", ...args);
const gh = (path) => JSON.parse(run("gh", "api", `repos/${repo}/${path}`));
const wrangler = (...args) =>
	run(
		"node",
		"node_modules/wrangler/bin/wrangler.js",
		...args,
		"--config",
		"wrangler.jsonc",
	);
const summary = (line) => appendFileSync(env.GITHUB_STEP_SUMMARY, `${line}\n`);
function requireGate(pass) {
	if (!pass) throw new Error("Gate closed");
}

export function migrationPlan(files, applied) {
	requireGate(
		files.length > 0 &&
			files.every(
				(name, i) =>
					/^\d{4}_[a-z0-9_]+\.sql$/.test(name) &&
					Number(name.slice(0, 4)) === i + 1,
			),
	);
	requireGate(
		Array.isArray(applied) &&
			applied.length <= files.length &&
			applied.every((name, i) => name === files[i]),
	);
	return files.slice(applied.length);
}

export function authorize(files, response, mode, e) {
	requireGate(
		Array.isArray(response) &&
			response.length === 1 &&
			response[0].success === true,
	);
	const pending = migrationPlan(
		files,
		response[0].results.map((row) => row.name),
	);
	if (mode === "deploy") requireGate(!pending.length);
	else
		requireGate(
			mode === "migrate" &&
				pending.length > 0 &&
				e.REQUESTED_FILES === pending.join(",") &&
				e.APPROVED_FILES === e.REQUESTED_FILES &&
				sha.test(e.GITHUB_SHA) &&
				e.RECOVERY_VERIFIED_SHA === e.GITHUB_SHA,
		);
	return pending;
}

function checkFiles(files, base) {
	migrationPlan(files, []);
	if (base && !/^0{40}$/.test(base)) {
		requireGate(sha.test(base));
		requireGate(
			!git(
				"diff",
				"--no-renames",
				"--name-only",
				"--diff-filter=DMT",
				base,
				"HEAD",
				"--",
				"migrations/*.sql",
			),
		);
	}
}

export function approvedMerge(pr, head, source) {
	return (
		sha.test(head) &&
		sha.test(source) &&
		pr.merged_at &&
		pr.merge_commit_sha === head &&
		pr.head.repo?.full_name === repo &&
		pr.head.ref === "develop" &&
		pr.head.sha === source &&
		pr.base.repo.full_name === repo &&
		pr.base.ref === "main"
	);
}

function provenance(head, source) {
	requireGate(gh("git/ref/heads/main").object.sha === head);
	requireGate(
		gh(`commits/${head}/pulls`).some((pr) => approvedMerge(pr, head, source)),
	);
	requireGate(
		git("show", "-s", "--format=%P", head).split(" ").length === 2 &&
			git("rev-parse", "HEAD^2") === source &&
			!git("diff", "--name-only", source, head),
	);
	if (env.GITHUB_EVENT_NAME === "workflow_dispatch") {
		const runs = gh(
			`actions/workflows/ci.yml/runs?branch=main&event=push&head_sha=${head}`,
		);
		const run = runs.workflow_runs[0];
		requireGate(
			run.head_sha === head &&
				run.event === "push" &&
				run.head_branch === "main",
		);
		const jobs = gh(`actions/runs/${run.id}/jobs`);
		requireGate(
			jobs.jobs.some(
				(job) =>
					job.head_sha === head &&
					job.name === "MindCache verification" &&
					job.conclusion === "success",
			),
		);
	}
}

export function safeTarget(config) {
	const [binding] = config.d1_databases;
	const v = config.vars;
	// New destinations, build hooks and bindings need a separate release review.
	const allowed = new Set([
		"name",
		"main",
		"workers_dev",
		"assets",
		"compatibility_date",
		"ratelimits",
		"d1_databases",
		"triggers",
		"vars",
		"observability",
	]);
	return (
		Object.keys(config).every((key) => allowed.has(key)) &&
		config.main === "api/index.ts" &&
		config.assets?.directory === "./dist" &&
		config.assets.not_found_handling === "none" &&
		JSON.stringify(config.assets.run_worker_first) ===
			JSON.stringify(["/api/*", "/telegram/*", "/healthz"]) &&
		config.name === "mindcache" &&
		config.workers_dev === true &&
		config.d1_databases.length === 1 &&
		binding.binding === "DB" &&
		binding.database_name === db &&
		binding.database_id === "bb2d8c0d-1b91-4c3c-972a-a1f4e8b864f9" &&
		binding.migrations_dir === "migrations" &&
		!binding.migrations_table &&
		!binding.migrations_pattern &&
		v.PUBLIC_BASE_URL === "https://mindcache.aumnitipath.workers.dev" &&
		v.AI_PROVIDER === "none" &&
		v.ALLOW_OPENAI === "false" &&
		!v.AI_LIVE &&
		v.FETCH_ALLOWLIST === "" &&
		v.OPENAI_TOTAL_CAP_USD === "0" &&
		v.OPENAI_MONTHLY_CAP_USD === "0"
	);
}

async function release(mode, files) {
	const head = env.GITHUB_SHA;
	requireGate(
		env.GITHUB_ACTIONS === "true" &&
			env.GITHUB_REPOSITORY === repo &&
			env.GITHUB_REF === "refs/heads/main" &&
			env.GITHUB_REF_PROTECTED === "true" &&
			sha.test(head) &&
			git("rev-parse", "HEAD") === head &&
			sha.test(env.APPROVED_SOURCE),
	);
	checkFiles(files, git("rev-parse", "HEAD^1"));
	if (mode === "provenance") return provenance(head, env.APPROVED_SOURCE);
	requireGate(
		(mode === "deploy" && env.GITHUB_EVENT_NAME === "push") ||
			(mode === "migrate" && env.GITHUB_EVENT_NAME === "workflow_dispatch"),
	);
	requireGate(
		env.CLOUDFLARE_API_TOKEN &&
			env.CLOUDFLARE_ACCOUNT_ID &&
			!git("status", "--porcelain", "--untracked-files=all"),
	);
	const { default: ts } = await import("typescript");
	const parsed = ts.parseConfigFileTextToJson(
		"wrangler.jsonc",
		readFileSync("wrangler.jsonc", "utf8"),
	);
	requireGate(!parsed.error && safeTarget(parsed.config));
	const status = () =>
		JSON.parse(
			wrangler(
				"d1",
				"execute",
				db,
				"--remote",
				"--json",
				"--command",
				"SELECT name FROM d1_migrations ORDER BY id",
			),
		);
	const pending = authorize(files, status(), mode, env);
	if (mode === "migrate") {
		summary(`Approved D1 changes: ${pending.join(", ")}`);
		wrangler("d1", "migrations", "apply", db, "--remote");
		authorize(files, status(), "deploy", env);
		summary("D1 migration ledger verified.");
		return;
	}
	const names = JSON.parse(wrangler("secret", "list", "--format", "json"))
		.map((s) => s.name)
		.sort();
	requireGate(
		names.join(",") === "OWNER_TELEGRAM_ID,TELEGRAM_BOT_TOKEN,WEBHOOK_SECRET",
	);
	const output = wrangler("deploy", "--message", `Verified main ${head}`);
	const version = output.match(/Current Version ID:\s*([a-f0-9-]{36})/i);
	requireGate(version);
	summary(`Cloudflare Worker version: ${version[1]}`);
}

if (import.meta.main) {
	const mode = process.argv[2];
	try {
		const files = readdirSync("migrations")
			.filter((f) => f.endsWith(".sql"))
			.sort();
		if (mode === "check") checkFiles(files, env.BASE_SHA);
		else await release(mode, files);
	} catch {
		// Raw CLI and API errors can contain sensitive values.
		console.error(
			"Release check failed. Inspect the failed step, target, permissions and ledger before retrying.",
		);
		process.exitCode = 1;
	}
}
