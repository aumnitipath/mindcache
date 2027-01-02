import { type Env, owner } from "../../database/db";
import { valid } from "../../../shared/validation";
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
	edit?: { messageId: number; markupOnly?: boolean },
) => Promise<unknown>;
const encoder = new TextEncoder();
const segmenter = new Intl.Segmenter("th", { granularity: "grapheme" });

export function isCallbackData(value: unknown): value is string {
	return (
		typeof value === "string" &&
		value.length > 0 &&
		value.length <= 64 &&
		encoder.encode(value).length <= 64
	);
}

export function button(text: string, callback_data: string): Button {
	valid(isCallbackData(callback_data));
	return { text, callback_data };
}

// Telegram rejects the whole message if a button URL has a host without a dot.
// Check the raw text that is sent, because URL turns 2130706433 into 127.0.0.1.
export function canLink(url: string) {
	return /^https?:\/\/(?:\[|[^/?#:]*\.[^/?#:])/i.test(url);
}

export function truncate(text: string, max: number) {
	if (text.length <= max) return text;
	for (const { index, segment } of segmenter.segment(text)) {
		if (index + segment.length >= max) return text.slice(0, index) + "…";
	}
	return text;
}

export class Delivery extends Error {}
export function telegram(e: Env): SendBot {
	return async (text, keys, callback, file, edit) => {
		const method = callback
			? "answerCallbackQuery"
			: file
				? "sendDocument"
				: edit
					? edit.markupOnly
						? "editMessageReplyMarkup"
						: "editMessageText"
					: "sendMessage";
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
							message_id: edit?.messageId,
							text: edit?.markupOnly ? undefined : truncate(text, 4096),
							link_preview_options: edit?.markupOnly
								? undefined
								: { is_disabled: true },
							reply_markup: keys ? { inline_keyboard: keys } : undefined,
						},
			);
		}
		try {
			const r = await fetch(
				"https://api.telegram.org/bot" + e.TELEGRAM_BOT_TOKEN + "/" + method,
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
				description?: string;
				parameters?: { retry_after: number };
				result?: { message_id?: number };
			};
			if (edit && r.status === 400 && result.error_code === 400) {
				const reason =
					typeof result.description === "string"
						? result.description.toLowerCase()
						: "";
				if (reason.startsWith("bad request: message is not modified")) return;
				if (
					[
						"bad request: message to edit not found",
						"bad request: message can't be edited",
					].includes(reason)
				)
					throw new Delivery("uneditable");
			}
			if (!r.ok || !result.ok)
				throw new Delivery(
					result.error_code === 429
						? "retry:" +
								Math.max(60, Number(result.parameters?.retry_after) || 60)
						: "rejected",
				);
			return result.result?.message_id;
		} catch (err) {
			throw err instanceof Delivery ? err : new Delivery("unknown");
		}
	};
}
