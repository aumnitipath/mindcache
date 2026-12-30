import { Bookmark, Folder, Library, Star } from "lucide-react";

const filters = [
	["library", "ทั้งหมด", Library],
	["unread", "ยังไม่อ่าน", Bookmark],
	["fav", "โปรด", Star],
] as const;

export function ViewFilters({
	view,
	onView,
	onFolders,
}: {
	view: string;
	onView: (view: string) => void;
	onFolders: () => void;
}) {
	return (
		<fieldset className="view-filters" aria-label="ตัวกรอง">
			{filters.map(([key, label, Icon]) => (
				<button
					type="button"
					key={key}
					aria-pressed={view === key}
					onClick={() => onView(key)}
				>
					<Icon aria-hidden="true" />
					{label}
				</button>
			))}
			<button
				className="mobile folder-filter"
				type="button"
				aria-haspopup="dialog"
				onClick={onFolders}
			>
				<Folder aria-hidden="true" />
				เลือกหมวด
			</button>
		</fieldset>
	);
}
