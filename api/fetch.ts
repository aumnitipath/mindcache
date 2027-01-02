import { Parser } from "htmlparser2";
import { valid } from "../shared/validation";
import { sensitive, url } from "../shared/url";
export function permitted(raw: string, allow: string) {
	const u = url(raw);
	valid(u.protocol === "https:" && !u.port && !sensitive(u) && !u.hash);
	valid(
		/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/i.test(u.hostname) &&
			!/(^|\.)(localhost|local|internal|lan|corp|home|test|example|invalid|onion|arpa|alt|private)$/i.test(
				u.hostname,
			),
	);
	// "*" lets the owner opt in to every public host. All other checks still apply.
	const hosts = allow
		.toLowerCase()
		.split(",")
		.map((x) => x.trim());
	valid(hosts.includes("*") || hosts.includes(u.hostname));
	return u;
}
export async function limited(
	body: ReadableStream<Uint8Array> | null,
	max: number,
	decoder = new TextDecoder(),
	cut = false,
) {
	valid(body);
	const reader = body.getReader();
	let size = 0,
		text = "";
	for (;;) {
		const { value, done } = await reader.read();
		if (done) return text + decoder.decode();
		size += value.byteLength;
		if (size > max) {
			void reader.cancel();
			if (!cut) throw Error("size");
			return text + decoder.decode(value.subarray(0, max - size));
		}
		text += decoder.decode(value, { stream: true });
	}
}
function publicAddress(ip: string) {
	if (ip.includes(":"))
		return (
			/^[23][0-9a-f]{3}:/i.test(ip) &&
			!/^2001:(?:0*:|0?[01][0-9a-f]{0,2}:|db8:)|^2002:|^3fff:/i.test(ip)
		);
	const [a, b, c] = ip.split(".").map(Number);
	return (
		a > 0 &&
		a < 224 &&
		![10, 127].includes(a) &&
		!(a === 100 && b >= 64 && b <= 127) &&
		!(a === 169 && b === 254) &&
		!(a === 172 && b >= 16 && b <= 31) &&
		!(a === 192 && [0, 88, 168].includes(b)) &&
		!(a === 198 && ([18, 19].includes(b) || (b === 51 && c === 100))) &&
		!(a === 203 && b === 0 && c === 113)
	);
}
export type Send = (url: string, init: RequestInit) => Promise<Response>;
async function resolve(host: string, send: Send, signal: AbortSignal) {
	const results = await Promise.all(
		["A", "AAAA"].map(async (type) => {
			const r = await send(
				"https://cloudflare-dns.com/dns-query?name=" + host + "&type=" + type,
				{
					signal,
					redirect: "error",
					headers: { accept: "application/dns-json" },
				},
			);
			valid(r.ok);
			const dns = JSON.parse(await limited(r.body, 16384));
			valid(dns.Status === 0);
			return (dns.Answer ?? [])
				.filter((a: { type: number }) => [1, 28].includes(a.type))
				.map((a: { data: string }) => a.data) as string[];
		}),
	);
	const addresses = results.flat();
	valid(addresses.length && addresses.every(publicAddress));
}
export async function publicFetch(
	raw: string,
	allow: string,
	headers: Record<string, string> = {},
	send: Send = fetch,
	timeout = 4000,
	kind: "html" | "feed" | "check" = "html",
) {
	const controller = new AbortController(),
		signal = controller.signal;
	let timer: ReturnType<typeof setTimeout> | undefined;
	async function run() {
		let u = permitted(raw, allow);
		for (let i = 0; i <= 2; i++) {
			await resolve(u.hostname, send, signal);
			const r = await send(u.href, {
				signal,
				redirect: "manual",
				credentials: "omit",
				headers: {
					// Many sites refuse a request that does not name its client.
					...(kind === "html" && { "user-agent": "MindCache/1.0 link preview" }),
					...(i ? {} : headers),
				},
				method: kind === "check" ? "HEAD" : "GET",
			});
			if ([301, 302, 303, 307, 308].includes(r.status)) {
				void r.body?.cancel();
				const next = r.headers.get("location");
				valid(next);
				u = permitted(new URL(next, u).href, allow);
				continue;
			}
			if (!r.ok || kind === "check") {
				void r.body?.cancel();
				return { status: r.status, headers: r.headers, text: "" };
			}
			const mime = r.headers
				.get("content-type")
				?.split(";")[0]
				.trim()
				.toLowerCase();
			valid(
				mime &&
					(kind === "html"
						? ["text/html", "application/xhtml+xml"]
						: [
								"text/xml",
								"application/rss+xml",
								"application/atom+xml",
								"application/xml",
							]
					).includes(mime),
			);
			return {
				status: r.status,
				headers: r.headers,
				text: await limited(
					r.body,
					128 * 1024,
					undefined,
					// Title and description sit in <head>, so the start of a page is enough.
					kind === "html",
				),
			};
		}
		throw Error("redirect");
	}
	try {
		return await Promise.race([
			run(),
			new Promise<never>((_, reject) => {
				timer = setTimeout(() => {
					reject(Error("timeout"));
					controller.abort();
				}, timeout);
			}),
		]);
	} finally {
		clearTimeout(timer);
		controller.abort();
	}
}
export function metadata(html: string) {
	let title = "",
		og = "",
		description = "",
		inside = false;
	new Parser({
		onopentag(name, attrs) {
			inside = name === "title";
			if (name === "meta") {
				const key = attrs.property ?? attrs.name;
				if (key === "og:title") og = attrs.content;
				if (key === "description" || key === "og:description")
					description = attrs.content;
			}
		},
		onclosetag() {
			inside = false;
		},
		ontext(t) {
			if (inside) title += t;
		},
	}).end(html);
	return {
		title: (og || title).trim().slice(0, 250),
		description: (description || "").trim().slice(0, 500),
	};
}
