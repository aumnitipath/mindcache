import { useState, type ReactNode } from "react";
import { Trash2 } from "lucide-react";
import { RelatedBookmarks } from "./RelatedBookmarks";
import { Sheet } from "../../components/Sheet";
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

export function EditSheet({
	editing,
	error,
	busy,
	options,
	onClose,
	patch,
}: {
	editing: Row;
	busy: boolean;
	error: string;
	options: ReactNode;
	onClose: () => void;
	patch: (items: Row[], data: Patch) => void;
}) {
	const [validation, setValidation] = useState("");
	return (
		<Sheet title="แก้ไขบุ๊กมาร์ก" onClose={onClose} busy={busy}>
			<form
				key={editing.id}
				onSubmit={(e) => {
					e.preventDefault();
					if (busy) return;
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
				<div className="sheet-body">
					{editing.original_url && (
						<details>
							<summary>ลิงก์ต้นฉบับ</summary>
							<p>{editing.original_url}</p>
						</details>
					)}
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
							readOnly={busy}
							defaultValue={editing.title}
						/>
					</label>
					<label>
						หมวด
						<select
							name="folder"
							defaultValue={editing.folder_id}
							disabled={busy}
						>
							{options}
						</select>
					</label>
					<label>
						แท็ก
						<input
							name="tags"
							readOnly={busy}
							defaultValue={editing.tags.join(" ")}
						/>
					</label>
					<label>
						โน้ต
						<textarea
							name="note"
							maxLength={1500}
							rows={4}
							readOnly={busy}
							defaultValue={editing.note}
						/>
					</label>
					{editing.link_status && <p>ตรวจลิงก์ · {editing.link_status}</p>}
					{(editing.summary || editing.description) && (
						<p>จากข้อมูลหน้าเว็บ · {editing.summary || editing.description}</p>
					)}
					{editing.deleted_at === null && <RelatedBookmarks id={editing.id} />}
				</div>
				{(error || validation) && (
					<p className="sheet-error" role="alert">
						{error || validation}
					</p>
				)}
				<div className="sheet-actions">
					<button
						type="button"
						disabled={busy}
						onClick={() =>
							patch([editing], {
								deleted_at: editing.deleted_at ? null : Date.now(),
							})
						}
					>
						<Trash2 aria-hidden="true" />
						{editing.deleted_at ? "กู้คืน" : "ลบ"}
					</button>
					<button type="submit" className="primary" disabled={busy}>
						บันทึก
					</button>
				</div>
			</form>
		</Sheet>
	);
}
