import { useEffect, useState } from "react";
import type { Item } from "../../../shared/bookmarks";
import { api, signOut } from "../../services/client";
import { getAppearance, setAppearance } from "../../services/telegram";
import { exportData } from "./export";
import type { readImport } from "./import";
const maxBackupBytes = 16_000_000;
type Preview = ReturnType<typeof readImport> & { added: number };
type SettingsResponse = {
	ai: string;
	aiState: { enabled: boolean; auto: boolean };
};
const appearances = [
	["dark", "มืด"],
	["light", "สว่าง"],
	["telegram", "ตาม Telegram"],
] as const;

export function Settings({ changed }: { changed: () => void }) {
	const [appearance, chooseAppearance] = useState(getAppearance);
	const [status, setStatus] = useState("กำลังโหลด…"),
		[aiState, setAIState] = useState<SettingsResponse["aiState"]>(),
		[preview, setPreview] = useState<Preview>(),
		[message, setMessage] = useState(""),
		[busy, setBusy] = useState(false),
		[cursor, setCursor] = useState(0);
	useEffect(() => {
		api<SettingsResponse>("settings")
			.then(({ ai, aiState }) => {
				setStatus(ai);
				setAIState(aiState);
			})
			.catch(() => setStatus("โหลดสถานะไม่ได้"));
	}, []);
	async function run(
		fn: () => Promise<void>,
		failure = "ดำเนินการไม่สำเร็จ ตรวจไฟล์และลองอีกครั้ง",
	) {
		setBusy(true);
		setMessage("");
		try {
			await fn();
		} catch {
			setMessage(failure);
		} finally {
			setBusy(false);
		}
	}
	async function transfer(items: Item[], commit: boolean) {
		let added = 0;
		const encoder = new TextEncoder();
		// Each folder segment may require a D1 round trip. Keep deep imports below the per-request limit.
		for (let i = commit ? cursor : 0; i < items.length; ) {
			// Reserve space for the JSON envelope. Preview and commit need identical groups.
			let end = i,
				bytes = 64,
				levels = 0;
			while (
				end < items.length &&
				end - i < 10 &&
				levels + items[end].path.length <= 30
			) {
				const size = encoder.encode(JSON.stringify(items[end])).length + 1;
				if (bytes + size > 131072) break;
				bytes += size;
				levels += items[end].path.length;
				end++;
			}
			if (end === i) throw Error("Item exceeds import limit");
			const result = await api<{ added: number }>("import", "POST", {
				items: items.slice(i, end),
				version: 1,
				commit,
			});
			added += result.added;
			if (commit) setCursor(end);
			setMessage(
				(commit ? "บันทึก" : "ตรวจแล้ว") + " " + end + " / " + items.length,
			);
			i = end;
		}
		return added;
	}
	async function inspect(file: File) {
		setPreview(undefined);
		setCursor(0);
		if (file.size > maxBackupBytes) throw Error();
		const { readImport } = await import("./import");
		const parsed = readImport(await file.text());
		const added = await transfer(parsed.items, false);
		setPreview({ ...parsed, added });
		setMessage("");
	}
	async function download() {
		const data = await exportData();
		const file = new Blob([JSON.stringify(data)], { type: "application/json" });
		if (file.size > maxBackupBytes) {
			setMessage("ไฟล์เกิน 16 MB กรุณาส่ง /export ใน Telegram เพื่อรับไฟล์แยกส่วน");
			return;
		}
		const a = document.createElement("a");
		a.href = URL.createObjectURL(file);
		a.download = "mindcache.json";
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 30000);
	}
	return (
		<section className="settings">
			<div className="panel appearance-panel">
				<h2 id="appearance-heading">ธีมหน้าจอ</h2>
				<fieldset
					className="appearance-options"
					aria-labelledby="appearance-heading"
				>
					{appearances.map(([value, label]) => (
						<button
							type="button"
							key={value}
							aria-pressed={appearance === value}
							onClick={() => {
								setAppearance(value);
								chooseAppearance(value);
							}}
						>
							{label}
						</button>
					))}
				</fieldset>
			</div>
			<div className="panel">
				<h2>นำเข้าและสำรองข้อมูล</h2>
				<label>
					Chrome Bookmarks HTML หรือ MindCache JSON
					<input
						type="file"
						accept=".html,.htm,.json"
						disabled={busy}
						onChange={(ev) => {
							const f = ev.target.files?.[0];
							if (f) void run(() => inspect(f));
							ev.target.value = "";
						}}
					/>
				</label>
				{preview && (
					<>
						<p>
							ใหม่ {preview.added} · ซ้ำ{" "}
							{preview.duplicates + preview.items.length - preview.added} ·
							ผิดรูปแบบ {preview.invalid}
						</p>
						<p>
							หมวด{" "}
							{[...new Set(preview.items.map((i) => i.path.join(" / ")))].join(
								", ",
							)}
						</p>
						<button
							type="button"
							className="primary"
							disabled={busy || !preview.added}
							onClick={() =>
								run(async () => {
									await transfer(preview.items, true);
									setMessage("นำเข้าสำเร็จ");
									setPreview(undefined);
									changed();
								})
							}
						>
							{cursor ? "ทำต่อ" : "ยืนยันนำเข้า"}
						</button>
					</>
				)}
				<p role="status">{message}</p>
				<button
					type="button"
					disabled={busy}
					onClick={() => run(download, "ชุดสำรองไม่สมบูรณ์ กรุณาส่งออกใหม่")}
				>
					ส่งออก JSON
				</button>
			</div>
			<div className="panel">
				<h2>ผู้ช่วย AI</h2>
				{aiState && (
					<p>
						สถานะการทำงาน · {aiState.enabled ? "เปิด" : "ปิด"} · อัตโนมัติ{" "}
						{aiState.auto ? "เปิด" : "ปิด"}
					</p>
				)}
				<p className="whitespace-pre-line">{status}</p>
				<button
					type="button"
					disabled={busy}
					onClick={() =>
						run(async () => {
							const result = await api<SettingsResponse>("settings", "PATCH", {
								ai: "off",
							});
							setStatus(result.ai);
							setAIState(result.aiState);
						}, "ปิด AI ไม่สำเร็จ กรุณาลองใหม่")
					}
				>
					ปิด AI
				</button>
			</div>
			<button
				type="button"
				onClick={() =>
					run(async () => {
						await signOut();
					})
				}
			>
				ออกจากระบบ
			</button>
		</section>
	);
}
