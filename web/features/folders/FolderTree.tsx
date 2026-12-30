import { Folder } from "lucide-react";
import type { ReactNode } from "react";
import type { Folder as FolderRow } from "../../../shared/bookmarks";

export function FolderTree({
	folders,
	activeFolderId,
	go,
	onMove,
}: {
	folders: FolderRow[];
	activeFolderId?: number;
	go: (key: string) => void;
	onMove: (id: number, folderId: number) => void;
}) {
	function tree(parent: number | null = null, depth = 0): ReactNode {
		return folders
			.filter((f) => f.parent_id === parent)
			.map((f) => (
				<div key={f.id}>
					<button
						type="button"
						aria-current={activeFolderId === f.id ? "page" : undefined}
						style={{ paddingLeft: 12 + Math.min(depth, 8) * 12 }}
						onClick={() => go("folder:" + f.id)}
						onDragOver={(e) => e.preventDefault()}
						onDrop={(e) =>
							onMove(Number(e.dataTransfer.getData("text/plain")), f.id)
						}
					>
						<Folder aria-hidden="true" />
						<span>{f.name}</span>
					</button>
					{tree(f.id, depth + 1)}
				</div>
			));
	}
	return tree();
}
