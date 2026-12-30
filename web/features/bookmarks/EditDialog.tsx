import { useEffect, useRef, type ReactNode } from "react";
import { Trash2, X } from "lucide-react";
import type { Patch, Row } from "../../../shared/bookmarks";

export function EditDialog({
	editing,
	error,
	options,
	onClose,
	patch,
}: {
	editing: Row | undefined;
	error: string;
	options: ReactNode;
	onClose: () => void;
	patch: (items: Row[], data: Patch) => void;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		if (editing) dialog.current?.showModal();
		else dialog.current?.close();
	}, [editing]);
	return (
		<dialog ref={dialog} onClose={onClose}>
			{editing && (
				<form
					key={editing.id}
					onSubmit={(e) => {
						e.preventDefault();
						const data = new FormData(e.currentTarget);
						patch([editing], {
							title: String(data.get("title")),
							note: String(data.get("note")),
							folder_id: Number(data.get("folder")),
							tags: String(data.get("tags")).split(/\s+/).filter(Boolean),
						});
					}}
				>
					<div className="title">
						<h2>แก้ไขบุ๊กมาร์ก</h2>
						<button type="button" aria-label="ปิด" onClick={onClose}>
							<X />
						</button>
					</div>
					{editing.original_url && <p>{editing.original_url}</p>}
					{editing.original_content &&
						editing.original_content !== editing.original_url && (
							<details>
								<summary>ข้อความต้นฉบับจาก iPhone</summary>
								<p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
									{editing.original_content}
								</p>
							</details>
						)}
					<label>
						ชื่อ
						<input
							required
							name="title"
							maxLength={250}
							defaultValue={editing.title}
						/>
					</label>
					<label>
						หมวด
						<select name="folder" defaultValue={editing.folder_id}>
							{options}
						</select>
					</label>
					<label>
						แท็ก
						<input name="tags" defaultValue={editing.tags.join(" ")} />
					</label>
					<label>
						โน้ต
						<textarea
							name="note"
							maxLength={1500}
							rows={4}
							defaultValue={editing.note}
						/>
					</label>
					{editing.link_status && <p>ตรวจลิงก์ · {editing.link_status}</p>}
					{editing.summary && <p>จากข้อมูลหน้าเว็บ · {editing.summary}</p>}
					{error && <p role="alert">{error}</p>}
					<div className="flex justify-between">
						<button
							type="button"
							onClick={() =>
								patch([editing], {
									deleted_at: editing.deleted_at ? null : Date.now(),
								})
							}
						>
							<Trash2 />
							{editing.deleted_at ? "กู้คืน" : "ลบ"}
						</button>
						<button type="submit" className="primary">
							บันทึก
						</button>
					</div>
				</form>
			)}
		</dialog>
	);
}
