import { useRef, useState } from "react";
import type { Patch, Row } from "../../../shared/bookmarks";
import { api } from "../../services/client";

type Version = Pick<Row, "id" | "version">;

export function useBookmarkActions(
	reload: (menu?: "folders" | "tags") => void,
) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [undoItems, setUndoItems] = useState<Version[]>([]);
	const pending = useRef(false);

	async function run(write: () => Promise<void>, menu?: "folders" | "tags") {
		if (pending.current) return false;
		pending.current = true;
		setBusy(true);
		setError("");
		try {
			await write();
			reload(menu);
			return true;
		} catch (err) {
			setError((err as Error).message);
			return false;
		} finally {
			setBusy(false);
			pending.current = false;
		}
	}

	async function patch(rows: Row[], patch: Patch, bulk = false) {
		if (pending.current) return false;
		if (patch.deleted_at && !confirm("ย้าย " + rows.length + " รายการลงถังขยะ?"))
			return false;
		const items = rows.map(({ id, version }) => ({ id, version }));
		return run(
			async () => {
				if (bulk) {
					await api("bookmarks/bulk", "POST", { items, patch });
				} else {
					const { id, version } = items[0];
					await api("bookmarks/" + id, "PATCH", { version, patch });
				}
				if (patch.deleted_at) {
					// Bind undo to this write, even if the PATCH response sees a newer row.
					setUndoItems(
						items.map(({ id, version }) => ({ id, version: version + 1 })),
					);
				} else {
					setUndoItems((previous) =>
						previous.some(({ id }) => items.some((item) => item.id === id))
							? []
							: previous,
					);
				}
			},
			patch.tags !== undefined ? "tags" : undefined,
		);
	}

	function undo() {
		return run(async () => {
			await api("bookmarks/bulk", "POST", {
				items: undoItems,
				patch: { deleted_at: null },
			});
			setUndoItems([]);
		});
	}

	return {
		busy,
		error,
		setError,
		run,
		patch,
		undo,
		undoItems,
		dismissUndo: () => setUndoItems([]),
	};
}
