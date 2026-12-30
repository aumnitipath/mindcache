declare global {
	interface Window {
		Telegram?: {
			WebApp: {
				initData: string;
				ready: () => void;
				expand: () => void;
				colorScheme: string;
				isVersionAtLeast?: (version: string) => boolean;
				BackButton?: {
					show: () => void;
					hide: () => void;
					onClick: (callback: () => void) => void;
					offClick: (callback: () => void) => void;
				};
				onEvent?: (name: string, cb: () => void) => void;
				openLink?: (url: string) => void;
			};
		};
	}
}
export const tg = window.Telegram?.WebApp;

export type Appearance = "dark" | "light" | "telegram";
const appearanceKey = "mindcache-appearance";

export function getAppearance(): Appearance {
	return appearance;
}

function storedAppearance(): Appearance {
	try {
		const value = localStorage.getItem(appearanceKey);
		if (value === "light" || value === "telegram") return value;
	} catch {
		// The WebView may block storage; dark remains usable.
	}
	return "dark";
}

let appearance = storedAppearance();

export function applyAppearance() {
	const theme = appearance === "telegram" ? tg?.colorScheme : appearance;
	document.documentElement.dataset.theme = theme === "light" ? "light" : "dark";
}

export function setAppearance(choice: Appearance) {
	appearance = choice;
	try {
		localStorage.setItem(appearanceKey, choice);
	} catch {
		// Apply the appearance for this session when storage is unavailable.
	}
	applyAppearance();
}

export function prepareTelegram(app: NonNullable<typeof tg>) {
	app.ready();
	app.expand();
	applyAppearance();
	app.onEvent?.("themeChanged", applyAppearance);
}

export function showTelegramBackButton(callback: () => void) {
	const back = tg?.BackButton;
	if (!back || tg?.isVersionAtLeast?.("6.1") === false) return;
	back.onClick(callback);
	back.show();
	return () => {
		back.offClick(callback);
		back.hide();
	};
}
