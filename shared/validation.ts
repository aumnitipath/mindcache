export class Invalid extends Error {}
export function valid(ok: unknown): asserts ok {
	if (!ok) throw new Invalid("ข้อมูลไม่ถูกต้องหรือรายการถูกแก้ไขแล้ว กรุณาโหลดใหม่");
}
export function positive(n: unknown) {
	valid(Number.isSafeInteger(n) && Number(n) > 0);
	return Number(n);
}
export function str(s: unknown, max: number) {
	valid(typeof s === "string" && s.length <= max);
	return s.trim();
}
