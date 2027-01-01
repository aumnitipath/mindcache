import type { ReactNode } from "react";
import type { Patch, Row } from "../../../shared/bookmarks";

export function BulkBar({
	chosen,
	options,
	patch,
	view,
	busy,
}: {
	chosen: Row[];
	options: ReactNode;
	patch: (items: Row[], data: Patch) => void;
	view: string;
	busy: boolean;
}) {
	return (
		<div className="bulk">
			<span>เลือก {chosen.length}</span>
			{view !== "trash" && (
				<>
					<select
						aria-label="ย้ายไป"
						disabled={busy}
						value=""
						onChange={(e) =>
							patch(chosen, { folder_id: Number(e.target.value) })
						}
					>
						<option value="" disabled>
							ย้ายไป
						</option>
						{options}
					</select>
					<button
						type="button"
						disabled={busy}
						onClick={() => patch(chosen, { is_read: 1 })}
					>
						อ่านแล้ว
					</button>
				</>
			)}
			<button
				type="button"
				disabled={busy}
				onClick={() =>
					patch(chosen, {
						deleted_at: view === "trash" ? null : Date.now(),
					})
				}
			>
				{view === "trash" ? "กู้คืน" : "ลบ"}
			</button>
		</div>
	);
}
