# Backend และ REST API

## จุดประสงค์

รักษาสัญญาที่ Mini App และ Shortcut พึ่งพา

## ปัจจุบัน

[Hono entry](../../api/index.ts) ลงทะเบียน POST /api/shortcut/save ก่อน mount [routes](../../api/routes.ts) ที่ /api เส้นทางนี้ใช้ [สิทธิ์เฉพาะ](../shortcut-api.md) ส่วน Mini App ตรวจ origin, no-store และ [session](../../api/auth.ts) ก่อนเข้าธุรกิจ ยกเว้นการสร้างและ reload session ที่ตรวจ initData แทน Bearer

| ตัวอย่าง | สัญญาปัจจุบัน |
| --- | --- |
| POST /api/session | body เป็น initData ไม่เกิน 8192 bytes ส่งกลับ `{token}` พร้อม cookie |
| GET /api/bookmarks?page=1 | array ตาม filter ปกติไม่เกิน 10 รายการ |
| PATCH /api/bookmarks/:id | รับ `{version,patch}` คืนรายการจาก edit |
| DELETE /api/session | ถอน bearer และ proof คืน `{ok:true}` |
| POST /api/import | ขั้น commit คืน `{added}` |

middleware ใช้ 401 เมื่อสิทธิ์ใช้ไม่ได้ และ 403 เมื่อ origin ผิด ส่วน onError คืน JSON `{error}` ด้วย 409 สำหรับ Invalid รวมข้อมูลผิดหรือ version เก่า และ 500 สำหรับข้อผิดพลาดอื่น webhook ใช้ 400 เมื่ออ่าน body ไม่สำเร็จ

## ข้อกำหนด

จำกัด JSON ผ่าน body เดิมที่ 131072 bytes แล้วตรวจแต่ละ field ฝั่ง server กรอง owner จาก config ใช้ [edit และ insert](../../api/bookmarks.ts) กับ SQL bind และตรวจ version ขณะเขียน ตรวจผลเมื่อไม่มีแถวเปลี่ยน ใช้ update_id สำหรับ Telegram และกฎ canonical ของเจ้าของสำหรับรายการซ้ำ

## ข้อเสนอแนะ

ทดสอบ client เดิมก่อนปรับ response เช่น เพิ่ม pagination แบบ opt-in หากต้องการ metadata แยกงานช้าที่ retry ได้ผ่าน [jobs](../../api/jobs.ts) พร้อม key คงที่และ lease

## ข้อห้าม

ห้ามบังคับเปลี่ยน array เป็น object ทันที ห้าม retry mutation โดยไม่รู้ผลเดิม หรือขยายข้อยกเว้น Origin ของ Shortcut ไป route อื่น

## ตรวจรับ

- [ ] ทดสอบสิทธิ์ ขนาด body และ response จริงรวม error ที่ไม่มี JSON
- [ ] จำลองสองคำขอใช้ version เดียวกันและตรวจข้อมูลหลัง conflict
