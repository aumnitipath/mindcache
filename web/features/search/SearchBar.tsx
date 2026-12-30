import type { RefObject } from "react";
import { Menu, RefreshCw, Search } from "lucide-react";

export function SearchBar({
	search,
	query,
	onQuery,
	onMenu,
	onRefresh,
}: {
	search: RefObject<HTMLInputElement | null>;
	query: string;
	onQuery: (value: string) => void;
	onMenu: () => void;
	onRefresh: () => void;
}) {
	return (
		<header>
			<button
				type="button"
				aria-label="เมนู"
				className="mobile"
				onClick={onMenu}
			>
				<Menu />
			</button>
			<label className="search">
				<span className="sr-only">ค้นหา</span>
				<Search />
				<input
					ref={search}
					type="search"
					placeholder="ค้นหาชื่อ ลิงก์ โน้ต หรือแท็ก"
					maxLength={200}
					value={query}
					onChange={(e) => onQuery(e.target.value)}
				/>
			</label>
			<button type="button" title="โหลดใหม่" onClick={onRefresh}>
				<RefreshCw />
			</button>
		</header>
	);
}
