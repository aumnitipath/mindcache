export const bookmarkDate = (time: number) =>
	new Date(time).toLocaleDateString("th-TH", {
		timeZone: "Asia/Bangkok",
		day: "numeric",
		month: "short",
		year: "2-digit",
	});
