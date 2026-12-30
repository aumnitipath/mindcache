import { type Env, owner } from "../../database/db";
export type Button = {
	text: string;
	callback_data?: string;
	url?: string;
	web_app?: { url: string };
};
export type SendBot = (
	text: string,
	keys?: Button[][],
	callback?: string,
	file?: string,
) => Promise<void>;
export const button = (text: string, callback_data: string) => ({
	text,
	callback_data,
});
export class Delivery extends Error {}
export function telegram(e: Env): SendBot {
	return async (text, keys, callback, file) => {
		let body: BodyInit,
			headers: Record<string, string> = {};
		if (file) {
			const form = new FormData();
			form.set("chat_id", owner(e));
			form.set("document", new Blob([text]), file);
			body = form;
		} else {
			headers = { "content-type": "application/json" };
			body = JSON.stringify(
				callback
					? { callback_query_id: callback, text }
					: {
							chat_id: owner(e),
							text: text.slice(0, 4096),
							link_preview_options: { is_disabled: true },
							reply_markup: keys ? { inline_keyboard: keys } : undefined,
						},
			);
		}
		try {
			const r = await fetch(
				"https://api.telegram.org/bot" +
					e.TELEGRAM_BOT_TOKEN +
					"/" +
					(callback
						? "answerCallbackQuery"
						: file
							? "sendDocument"
							: "sendMessage"),
				{
					body,
					headers,
					method: "POST",
					redirect: "error",
					signal: AbortSignal.timeout(8000),
				},
			);
			const result = (await r.json()) as {
				ok: boolean;
				error_code: number;
				parameters?: { retry_after: number };
			};
			if (!r.ok || !result.ok)
				throw new Delivery(
					result.error_code === 429
						? "retry:" +
								Math.max(60, Number(result.parameters?.retry_after) || 60)
						: "rejected",
				);
		} catch (err) {
			throw err instanceof Delivery ? err : new Delivery("unknown");
		}
	};
}
