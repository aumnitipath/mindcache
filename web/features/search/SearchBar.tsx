import type { RefObject } from "react";
import { RefreshCw, Search } from "lucide-react";

export function SearchBar({
	search,
	query,
	onQuery,
	onRefresh,
}: {
	search: RefObject<HTMLInputElement | null>;
	query: string;
	onQuery: (value: string) => void;
	onRefresh: () => void;
}) {
	return (
		<search className="search-bar">
			<label className="search">
				<span className="sr-only">ค้นหา</span>
				<Search aria-hidden="true" />
				<input
					ref={search}
					type="search"
					placeholder="ค้นชื่อ ลิงก์ โน้ต หรือแท็ก…"
					maxLength={200}
					value={query}
					onChange={(e) => onQuery(e.target.value)}
				/>
			</label>
			<button
				type="button"
				className="icon refresh"
				aria-label="โหลดใหม่"
				onClick={onRefresh}
			>
				<RefreshCw aria-hidden="true" />
			</button>
		</search>
	);
}
