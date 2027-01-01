import { createHmac } from "node:crypto";
export function signed(id = 123, offset = 0, token = "fixture") {
	const params = new URLSearchParams({
		user: JSON.stringify({ id }),
		auth_date: String(Math.floor(Date.now() / 1000) + offset),
		query_id: crypto.randomUUID(),
	});
	params.sort();
	const secret = createHmac("sha256", "WebAppData").update(token).digest();
	const signature = createHmac("sha256", secret)
		.update(Array.from(params, ([k, v]) => k + "=" + v).join("\n"))
		.digest("hex");
	params.set("hash", signature);
	return params.toString();
}
