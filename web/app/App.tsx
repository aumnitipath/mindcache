import { useEffect, useState } from "react";
import { Brand } from "./LibraryNavigation";
import { start } from "../services/client";
import { LibraryShell } from "./LibraryShell";

type Gate = "loading" | "library" | "telegram" | "expired" | "offline";

export function App() {
	const [gate, setGate] = useState<Gate>("loading");
	const [attempt, retry] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: an explicit retry starts another authentication attempt.
	useEffect(() => {
		let live = true;
		const expire = () => setGate("expired");
		const logout = () => setGate("telegram");
		window.addEventListener("session-expired", expire);
		window.addEventListener("logout", logout);
		start()
			.then((logged) => {
				if (live) setGate(logged ? "library" : "telegram");
			})
			.catch(() => {
				if (live) setGate("offline");
			});
		return () => {
			live = false;
			window.removeEventListener("logout", logout);
			window.removeEventListener("session-expired", expire);
		};
	}, [attempt]);
	if (gate === "library") return <LibraryShell />;
	return (
		<div className="gate">
			<Brand />
			{gate === "loading" ? (
				<h1 role="status">กำลังตรวจสอบ…</h1>
			) : gate === "offline" ? (
				<>
					<h1>เชื่อมต่อ MindCache ไม่ได้</h1>
					<button
						type="button"
						className="primary"
						onClick={() => {
							setGate("loading");
							retry((count) => count + 1);
						}}
					>
						ลองใหม่
					</button>
				</>
			) : (
				<>
					<h1>เปิด MindCache จาก Telegram</h1>
					{gate === "expired" && (
						<>
							<p role="status">เซสชันหมดอายุ เปิดแอปจาก Telegram อีกครั้ง</p>
							<p>
								หากนำเข้าค้างอยู่ ให้ไปที่ตั้งค่าแล้วเลือกไฟล์เดิม ระบบจะข้ามรายการที่บันทึกแล้ว
							</p>
						</>
					)}
					<p>เปิดแชตกับบอต แล้วกดปุ่มเมนูหรือพิมพ์ /app</p>
				</>
			)}
		</div>
	);
}
