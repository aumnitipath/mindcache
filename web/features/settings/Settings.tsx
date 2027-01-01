import { useEffect, useState } from "react";
import type { Item } from "../../../shared/bookmarks";
import { api, Conflict, signOut } from "../../services/client";
import { getAppearance, setAppearance } from "../../services/telegram";
import { exportData } from "./export";
import type { readImport } from "./import";
import { maxBackupBytes, envelope, importGroups } from "./transfer";
type Preview = ReturnType<typeof readImport> & {
	added: number;
	pending: Item[][];
};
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
	const [controller] = useState(() => new AbortController());
	const [files, setFiles] = useState<Blob[]>([]);
	const [appearance, chooseAppearance] = useState(getAppearance);
	const [status, setStatus] = useState("กำลังโหลด…"),
		[aiState, setAIState] = useState<SettingsResponse["aiState"]>(),
		[preview, setPreview] = useState<Preview>(),
		[message, setMessage] = useState(""),
		[busy, setBusy] = useState(false),
		[cursor, setCursor] = useState(0);
	useEffect(() => {
		api<SettingsResponse>("settings", "GET", undefined, controller.signal)
			.then(({ ai, aiState }) => {
				setStatus(ai);
				setAIState(aiState);
			})
			.catch(() => setStatus("โหลดสถานะไม่ได้"));
		return () => controller.abort();
	}, [controller]);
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
	async function inspectGroups(
		groups: Item[][],
		invalid: number,
		duplicates: number,
	) {
		setPreview(undefined);
		setCursor(0);
		const pending: Item[][] = [];
		let added = 0;
		for (const [index, items] of groups.entries()) {
			const result = await api<{ added: number }>(
				"import",
				"POST",
				envelope(items, false),
				controller.signal,
			);
			if (result.added) pending.push(items);
			added += result.added;
			setMessage(`ตรวจแล้ว ${index + 1} / ${groups.length} ชุด`);
		}
		setPreview({ items: groups.flat(), added, invalid, duplicates, pending });
	}
	async function inspect(file: File) {
		setPreview(undefined);
		if (file.size > maxBackupBytes) throw Error();
		const { readImport } = await import("./import");
		const parsed = readImport(await file.text());
		await inspectGroups(
			importGroups(parsed.items),
			parsed.invalid,
			parsed.duplicates,
		);
		setMessage("");
	}
	async function commit({ pending }: Preview) {
		let dirty = false;
		try {
			for (let i = cursor; i < pending.length; i++) {
				try {
					await api(
						"import",
						"POST",
						envelope(pending[i], true),
						controller.signal,
					);
				} catch (error) {
					// A 409 can also be a validation conflict. Never retry a write silently.
					if (!(error instanceof Conflict)) throw error;
					await inspectGroups(pending.slice(i), 0, 0);
					setMessage(
						"ผลตรวจเดิมใช้ไม่ได้ ตรวจส่วนที่เหลือใหม่แล้ว กรุณาตรวจยอดก่อนยืนยันอีกครั้ง",
					);
					return;
				}
				dirty = true;
				setCursor(i + 1);
				setMessage(`บันทึกแล้ว ${i + 1} / ${pending.length} ชุด`);
			}
			setMessage("นำเข้าสำเร็จ");
			setPreview(undefined);
		} finally {
			if (dirty) changed();
		}
	}
	async function download() {
		setFiles([]);
		const downloads = await exportData(controller.signal);
		if (controller.signal.aborted) return;
		if (!downloads.length) {
			setMessage("ไฟล์เกิน 16 MB กรุณาส่ง /export ใน Telegram เพื่อรับไฟล์แยกส่วน อาจใช้หลายชั่วโมงและควรงดเพิ่มหรือแก้รายการจนกว่าจะเสร็จ");
			return;
		}
		if (downloads.length === 1) save(downloads[0], "mindcache.json");
		else setFiles(downloads);
	}
	function save(file: Blob, name: string) {
		const a = document.createElement("a");
		a.href = URL.createObjectURL(file);
		a.download = name;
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
							onClick={() => run(() => commit(preview))}
						>
							{cursor ? "ทำต่อ" : "ยืนยันนำเข้า"}
						</button>
					</>
				)}
				<p>หากปิดหน้าหรือโหลดใหม่ ให้เลือกไฟล์เดิมเพื่อตรวจและนำเข้าเฉพาะรายการที่ยังขาด</p>
				<p role="status">{message}</p>
				<button
					type="button"
					disabled={busy}
					onClick={() => run(download, "ชุดสำรองไม่สมบูรณ์ กรุณาส่งออกใหม่")}
				>
					ส่งออก JSON
				</button>
				{files.length > 1 && (
					<>
						<p>ดาวน์โหลดให้ครบ {files.length} ไฟล์ แล้วนำเข้าทีละไฟล์ตามลำดับ</p>
						{files.map((file, index) => {
							const name = `mindcache-${index + 1}-of-${files.length}.json`;
							return (
								<button
									type="button"
									key={name}
									onClick={() => save(file, name)}
								>
									ดาวน์โหลดส่วนที่ {index + 1} จาก {files.length}
								</button>
							);
						})}
					</>
				)}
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
