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

export function prepareTelegram(app: NonNullable<typeof tg>) {
	app.ready();
	app.expand();
	const theme = () => {
		document.documentElement.dataset.theme = app.colorScheme;
	};
	theme();
	app.onEvent?.("themeChanged", theme);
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
