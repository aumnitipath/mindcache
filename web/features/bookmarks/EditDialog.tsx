import { useEffect, useRef, useState, type ReactNode } from "react";
import { Trash2, X } from "lucide-react";
import { cleanTags, type Patch, type Row } from "../../../shared/bookmarks";

function changes(row: Row, data: FormData): Patch {
	const title = String(data.get("title")).trim();
	const note = String(data.get("note")).trim();
	const folderId = Number(data.get("folder"));
	const patch: Patch = {};
	// Compare against the values the input and textarea actually display.
	if (title !== row.title.replace(/[\r\n]/g, "").trim()) patch.title = title;
	if (note !== row.note.replace(/\r\n?/g, "\n").trim()) patch.note = note;
	if (folderId !== row.folder_id) patch.folder_id = folderId;
	// Imported tags may contain spaces. Leave their boundaries intact on unrelated edits.
	const input = String(data.get("tags"));
	if (input === row.tags.join(" ").replace(/[\r\n]/g, "")) return patch;
	const tags = cleanTags(input.split(/\s+/).filter(Boolean));
	if (
		tags.length !== row.tags.length ||
		tags.some((tag) => !row.tags.includes(tag))
	)
		patch.tags = tags;
	return patch;
}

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
	const [validation, setValidation] = useState("");
	useEffect(() => {
		setValidation("");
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
						if (!String(data.get("title")).trim()) {
							setValidation("กรุณาระบุชื่อ");
							return;
						}
						let diff: Patch;
						try {
							diff = changes(editing, data);
						} catch {
							setValidation("ใช้ได้ไม่เกิน 20 แท็ก แท็กละไม่เกิน 40 ตัวอักษร");
							return;
						}
						setValidation("");
						if (Object.keys(diff).length) patch([editing], diff);
						else onClose();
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
					{(validation || error) && <p role="alert">{validation || error}</p>}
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
