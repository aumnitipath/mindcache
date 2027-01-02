# ความปลอดภัยและข้อมูลส่วนตัว

## จุดประสงค์

ตรวจขอบเขตความไว้ใจตามช่องทางเข้าและออกของข้อมูล

## ปัจจุบัน

- [Webhook](../../api/app.ts) ตรวจ X-Telegram-Bot-Api-Secret-Token ก่อนอ่านไม่เกิน 65536 bytes แล้ว [bot](../../api/integrations/telegram/bot.ts) ตรวจ private chat, chat.id และ from.id ตรงเจ้าของพร้อม update_id
- [Login](../../api/middleware/auth.ts) ตรวจ HMAC, เจ้าของและ auth_date การเข้าใหม่รับอายุไม่เกิน 300 วินาที ใช้ init_hash กัน replay อายุ session 30 นาที reload ต้องมี proof และหมุน Bearer โดยไม่ยืดอายุ [session](../../api/middleware/session.ts) ใช้ cookie Secure, HttpOnly, SameSite=Strict และถอน bearer/proof เมื่อออก
- [Shortcut](../../api/modules/shortcut/save.ts) แยกสิทธิ์ shortcut:save ตรวจ token hash, อายุและการถอน ใช้แทน session ไม่ได้
- [หน้าเว็บ](../../web/index.html) มี meta CSP จำกัด script ที่ self และ telegram.org, connect ที่ self และยังอนุญาต inline style
- [publicFetch](../../api/fetch.ts) ตรวจ HTTPS, host ใน allowlist, ข้อมูลอ่อนไหว, DNS และ IP สาธารณะ ค่า `*` ใน allowlist อนุญาตทุก host สาธารณะและเปิดเผยว่ามีการบันทึกลิงก์ให้เว็บปลายทางทราบ เงื่อนไขอื่นยังบังคับครบ HTML ที่ยาวเกิน 128 KB ใช้เฉพาะส่วนต้น ตรวจ redirect ใหม่ จำกัดชนิด ขนาดและเวลา การตรวจ DNS ก่อนเชื่อมต่อยังมีช่องว่างหากปลายทางเปลี่ยน IP

## ข้อกำหนด

ตรวจ input และสิทธิ์ที่ server เสมอ ใช้ bind กับค่าจากผู้ใช้ แสดงข้อความผ่าน React escaping และตรวจ URL ก่อนเปิด แยก URL ที่บันทึกได้จาก URL ที่ server ดึงได้ ใช้ [parser](../../web/features/settings/import.ts) แบบไม่โหลด resource ตรวจ version, digest และ TTL ก่อน commit import ตรวจ CSV formula และข้อมูลส่วนตัวใน JSON ก่อนส่งออก

## ข้อเสนอแนะ

ใช้ secret binding และค่า local ที่ไม่เข้า Git บันทึกเฉพาะรหัสเหตุการณ์ สถานะและระยะเวลา ทดสอบ CSP กับ Telegram จำลองก่อนปรับแหล่ง script ออกแบบ fixture ที่ไม่มีข้อมูลจริง

## ข้อห้าม

ห้าม log URL ส่วนตัว query, note, initData, cookie, token หรือ payload ดิบ ห้ามเชื่อ initDataUnsafe, inject HTML, ตาม redirect อัตโนมัติ หรืออ้างว่าการกรองป้องกันทุกกรณีได้

## ตรวจรับ

- [ ] ตรวจ owner ผิด ลายเซ็นผิด replay หมดอายุและ revoke
- [ ] ทดสอบ redirect เข้าเครือข่ายภายในและ HTML อันตรายด้วย mock
- [ ] ตรวจ export ด้วยข้อมูลสูตรและ import ที่เปลี่ยนหลัง preview
