import { useRef, useState } from "react";
import type { Item } from "../../../shared/bookmarks";
import { canonical } from "../../../shared/url";
import { Sheet } from "../../components/Sheet";
import { api } from "../../services/client";

export function AddSheet({
	onClose,
	onAdded,
}: {
	onClose: () => void;
	onAdded: () => void;
}) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const saving = useRef(false);
	async function save(data: FormData) {
		if (saving.current) return;
		const original_url = String(data.get("url")).trim();
		try {
			canonical(original_url);
		} catch {
			setError("กรอกลิงก์ http:// หรือ https:// ที่ถูกต้อง");
			return;
		}
		const title = String(data.get("title")).trim();
		saving.current = true;
		setBusy(true);
		setError("");
		try {
			if (!title) {
				const { status } = await api<{
					status: "added" | "duplicate" | "trashed";
				}>("bookmarks", "POST", { url: original_url });
				if (status === "added") onAdded();
				else if (status === "trashed") setError("ลิงก์นี้อยู่ในถังขยะ กู้คืนได้จากถังขยะ");
				else setError("ลิงก์นี้มีอยู่แล้วในคลัง");
				return;
			}
			// Named links still use the atomic import path. Capture has no title field.
			const item: Item = {
				original_url,
				title,
				note: "",
				tags: [],
				path: ["Inbox"],
				favorite: 0,
				is_read: 0,
				created_at: Date.now(),
				deleted_at: null,
				summary: null,
			};
			const input = { version: 1, items: [item] };
			const preview = await api<{ added: number }>("import", "POST", {
				...input,
				commit: false,
			});
			const added =
				preview.added &&
				(
					await api<{ added: number }>("import", "POST", {
						...input,
						commit: true,
					})
				).added;
			if (added) onAdded();
			else setError("ลิงก์นี้มีอยู่แล้วในคลังหรือถังขยะ");
		} catch {
			setError("บันทึกลิงก์ไม่ได้ ตรวจการเชื่อมต่อแล้วลองใหม่");
		} finally {
			saving.current = false;
			setBusy(false);
		}
	}
	return (
		<Sheet title="เพิ่มลิงก์" onClose={onClose} busy={busy}>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					void save(new FormData(event.currentTarget));
				}}
			>
				<div className="sheet-body">
					<label>
						ลิงก์
						<input
							name="url"
							inputMode="url"
							placeholder="https://example.com"
							maxLength={2048}
							required
							readOnly={busy}
						/>
					</label>
					<label>
						ชื่อ (ไม่บังคับ)
						<input name="title" maxLength={250} readOnly={busy} />
					</label>
					<p>บันทึกไว้ใน Inbox</p>
				</div>
				{error && (
					<p className="sheet-error" role="alert">
						{error}
					</p>
				)}
				<div className="sheet-actions">
					<button type="submit" className="primary" disabled={busy}>
						{busy ? "กำลังบันทึก…" : "บันทึกลิงก์"}
					</button>
				</div>
			</form>
		</Sheet>
	);
}
