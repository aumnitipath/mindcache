import { valid } from "./validation";
export function url(raw: string) {
	valid(
		typeof raw === "string" &&
			raw.length <= 2048 &&
			/^https?:\/\/[^/?#]+/i.test(raw) &&
			!/[\s\\\p{Cc}]/u.test(raw),
	);
	let u: URL;
	try {
		u = new URL(raw);
	} catch {
		throw new Error("URL");
	}
	valid(!u.username && !u.password && !raw.split(/[/?#]/)[2].includes("@"));
	return u;
}
// Older sites encode paths in legacy charsets, and a bare % is common in slugs.
// Replace only the bad bytes, so they cannot hide the rest from the checks.
const decoder = new TextDecoder("utf-8", { ignoreBOM: true });
function decode(text: string) {
	return text.replace(/(?:%[0-9a-f]{2})+/gi, (run) =>
		decoder.decode(
			Uint8Array.from(run.slice(1).split("%"), (hex) => parseInt(hex, 16)),
		),
	);
}
export function sensitive(u: URL) {
	return (
		[...u.searchParams.keys()].some((k) =>
			/token|auth|sig|secret|key|pass|credential|session|expires|policy|jwt|code|hash|hmac|^x-amz|^x-goog/i.test(
				k,
			),
		) ||
		/\/(?:invite|private|login|reset|share|token)\/|[a-z0-9_-]{32,}/i.test(
			decode(u.pathname),
		)
	);
}
export function canonical(raw: string) {
	const u = url(raw);
	if (sensitive(u)) return raw;
	const tail = raw.slice(raw.indexOf("//") + 2).replace(/^[^/?#]+/, "");
	const [pre, ...fragment] = tail.split("#");
	const i = pre.indexOf("?");
	const query =
		i < 0
			? []
			: pre
					.slice(i + 1)
					.split("&")
					.filter(
						(pair) =>
							!/^(utm_.*|fbclid|gclid)$/i.test(
								decode(pair.split("=")[0]),
							),
					);
	return (
		u.origin +
		((i < 0 ? pre : pre.slice(0, i)) || "/") +
		(query.length ? "?" + query.join("&") : "") +
		(fragment.length ? "#" + fragment.join("#") : "")
	);
}
