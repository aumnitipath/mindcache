import { Component, lazy, Suspense, type ReactNode } from "react";

const Settings = lazy(() =>
	import("../features/settings/Settings").then(({ Settings }) => ({
		default: Settings,
	})),
);
const Dashboard = lazy(() =>
	import("../features/dashboard/Dashboard").then(({ Dashboard }) => ({
		default: Dashboard,
	})),
);

class PageBoundary extends Component<
	{ children: ReactNode },
	{ failed: boolean }
> {
	state = { failed: false };

	static getDerivedStateFromError() {
		return { failed: true };
	}

	render() {
		if (this.state.failed)
			return (
				<div className="empty">
					<p role="alert">เปิดหน้านี้ไม่ได้ ตรวจการเชื่อมต่อแล้วโหลดแอปใหม่</p>
					<button type="button" onClick={() => window.location.reload()}>
						โหลดแอปใหม่
					</button>
				</div>
			);
		return this.props.children;
	}
}

export function SecondaryPage({
	view,
	revision,
	reload,
}: {
	view: "settings" | "stats";
	revision: number;
	reload: () => void;
}) {
	return (
		<PageBoundary key={view}>
			<Suspense fallback={<p role="status">กำลังเปิดหน้า…</p>}>
				{view === "settings" ? (
					<Settings changed={reload} />
				) : (
					<Dashboard revision={revision} retry={reload} />
				)}
			</Suspense>
		</PageBoundary>
	);
}
