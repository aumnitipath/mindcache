import { Miniflare } from "miniflare";
import { readFileSync, readdirSync } from "node:fs";
import { after } from "node:test";
import type { Env } from "../api/database/db";
export const migrations = readdirSync("migrations")
	.filter((f) => f.endsWith(".sql"))
	.sort();
export async function migrate(DB: D1Database, files: string[]) {
	for (const file of files)
		await DB.batch(
			readFileSync("migrations/" + file, "utf8")
				.split(/;(?!\s*END\s*;)/i)
				.filter((x) => x.trim())
				.map((x) => DB.prepare(x)),
		);
}
export async function fixture(count = migrations.length) {
	const mf = new Miniflare({
		modules: true,
		script: "export default {fetch(){return new Response()}}",
		d1Databases: ["DB"],
		verbose: false,
	});
	after(() => mf.dispose());
	const DB = (await mf.getD1Database("DB")) as unknown as D1Database;
	await migrate(DB, migrations.slice(0, count));
	return {
		DB,
		OWNER_TELEGRAM_ID: "123",
		TELEGRAM_BOT_TOKEN: "fixture",
		WEBHOOK_SECRET: "fake",
		AI_PROVIDER: "none",
		FETCH_ALLOWLIST: "",
		PUBLIC_BASE_URL: "https://test.example",
	} as Env;
}
