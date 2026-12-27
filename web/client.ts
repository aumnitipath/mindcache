declare global {
	interface Window {
		Telegram?: {
			WebApp: {
				initData: string;
				ready: () => void;
				expand: () => void;
				colorScheme: string;
				onEvent?: (name: string, cb: () => void) => void;
				openLink?: (url: string) => void;
			};
		};
	}
}
export const tg = window.Telegram?.WebApp;
let token = "";
export async function start() {
	if (!tg?.initData) return false;
	tg.ready();
	tg.expand();
	const theme = () => {
		document.documentElement.dataset.theme = tg.colorScheme;
	};
	theme();
	tg.onEvent?.("themeChanged", theme);
	for (const path of ["session", "session/reload"]) {
		const r = await fetch("/api/" + path, {
			method: "POST",
			body: tg.initData,
		});
		if (r.ok) {
			token = ((await r.json()) as { token: string }).token;
			return true;
		}
	}
	return false;
}
export async function api<T>(
	path: string,
	method = "GET",
	data?: unknown,
): Promise<T> {
	const r = await fetch("/api/" + path, {
		method,
		headers: {
			Authorization: "Bearer " + token,
			"Content-Type": "application/json",
		},
		body: JSON.stringify(data),
		cache: "no-store",
	});
	if (r.status === 401) {
		token = "";
		window.dispatchEvent(new Event("logout"));
	}
	if (!r.ok)
		throw Error(
			r.status === 409
				? "รายการเปลี่ยนไปหรือข้อมูลไม่ถูกต้อง โหลดใหม่อีกครั้ง"
				: "ทำรายการไม่สำเร็จ กรุณาลองใหม่",
		);
	return r.json();
}
