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

export function prepareTelegram(app: NonNullable<typeof tg>) {
	app.ready();
	app.expand();
	const theme = () => {
		document.documentElement.dataset.theme = app.colorScheme;
	};
	theme();
	app.onEvent?.("themeChanged", theme);
}
