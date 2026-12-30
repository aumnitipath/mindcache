import { useEffect, useState } from "react";
import { BookmarkCheck } from "lucide-react";
import { start } from "../services/client";
import { LibraryShell } from "./LibraryShell";

export function App() {
	const [logged, setLogged] = useState<boolean>();
	useEffect(() => {
		const logout = () => setLogged(false);
		window.addEventListener("logout", logout);
		start().then(setLogged).catch(logout);
		return () => window.removeEventListener("logout", logout);
	}, []);
	return logged ? (
		<LibraryShell />
	) : (
		<div className="gate">
			<div className="brand">
				<span>
					<BookmarkCheck />
				</span>
				MindCache
			</div>
			<h1>
				{logged === false ? "เปิด MindCache จาก Telegram" : "กำลังตรวจสอบ…"}
			</h1>
			{logged === false && <p>เปิดแชตกับบอต แล้วกดปุ่มเมนูหรือพิมพ์ /app</p>}
		</div>
	);
}
