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
	const children = new Map<number | null, FolderRow[]>();
	for (const folder of folders) {
		const siblings = children.get(folder.parent_id);
		if (siblings) siblings.push(folder);
		else children.set(folder.parent_id, [folder]);
	}
	function tree(parent: number | null = null, depth = 0): ReactNode {
		return children.get(parent)?.map((f) => (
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
