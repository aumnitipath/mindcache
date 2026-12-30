export type Stats = {
	total: number;
	unread: number;
	favorites: number;
	opens: number;
	trend: { day: string; n: number }[];
	top: { name: string; n: number }[];
};

export function Dashboard({ data }: { data: Stats }) {
	const days = Array.from({ length: 30 }, (_, i) => {
		const day = new Date(Date.now() + 25200000 - (29 - i) * 86400000)
			.toISOString()
			.slice(0, 10);
		return { day, n: data.trend.find((t) => t.day === day)?.n ?? 0 };
	});
	const max = Math.max(1, ...days.map((d) => d.n));
	return (
		<section className="settings">
			<div className="panel">
				<h2>
					บันทึกทั้งหมด {data.total} · ยังไม่อ่าน {data.unread}
				</h2>
				<p>เปิดจากปุ่มในแอป {data.opens} ครั้ง ใน 30 วัน</p>
				<h2>บันทึกย้อนหลัง 30 วัน</h2>
				<div className="chart">
					{days.map((d) => (
						<span
							key={d.day}
							title={d.day + " · " + d.n}
							style={{ height: Math.max(2, (100 * d.n) / max) + "%" }}
						/>
					))}
				</div>
				<div className="flex justify-between">
					<small>{days[0].day}</small>
					<small>วันนี้</small>
				</div>
			</div>
			<div className="panel">
				<h2>หมวดที่ใช้บ่อย</h2>
				{data.top.map((t) => (
					<p key={t.name}>
						{t.name} · {t.n}
					</p>
				))}
			</div>
		</section>
	);
}
