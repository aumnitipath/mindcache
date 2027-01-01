# Backend และ REST API

## จุดประสงค์

รักษาสัญญาที่ Mini App และ Shortcut พึ่งพา

## ปัจจุบัน

[Hono entry](../../api/app.ts) ลงทะเบียน POST /api/shortcut/save ก่อน mount [routes](../../api/routes.ts) ที่ /api เส้นทางนี้ใช้ [สิทธิ์เฉพาะ](../shortcut-api.md) ส่วน Mini App ตรวจ origin, no-store และ [session](../../api/middleware/auth.ts) ก่อนเข้าธุรกิจ ยกเว้นการสร้างและ reload session ที่ตรวจ initData แทน Bearer

| ตัวอย่าง | สัญญาปัจจุบัน |
| --- | --- |
| POST /api/session | body เป็น initData ไม่เกิน 8192 bytes ส่งกลับ `{token}` พร้อม cookie |
| GET /api/bookmarks?page=1 | array ตาม filter ปกติไม่เกิน 10 รายการ |
| GET /api/bookmarks?paged=1 | `{items,nextCursor,hasMore}` ส่ง cursor ที่ได้กลับมาพร้อมตัวกรองเดิม |
| POST /api/bookmarks | Quick Capture รับ `{url,note?,tags?,folder_id?}` คืน `{status,id,version}` ใช้ 201 เมื่อเพิ่ม และ 200 เมื่อซ้ำหรืออยู่ในถังขยะ |
| POST /api/bookmarks/bulk | `{items:[{id,version}],patch}` จำนวน 1–10 id ไม่ซ้ำ ระบุ folder_id, is_read หรือ deleted_at อย่างใดอย่างหนึ่ง สำเร็จคืน `{updated}` เมื่อขัดแย้งคืน 409 ทั้งชุด |
| GET /api/export?part=1 | ส่งต่อด้วย run และ part ที่ได้จาก next ตรวจ checksum ทุกส่วน รับ manifest เมื่อครบเท่านั้น ชุดไม่สมบูรณ์คืน 409 ให้เริ่มใหม่ ส่วน after เดิมมีไว้สำหรับ client เก่า ไม่รับรองความต่อเนื่องข้ามคำขอ |
| GET หรือ PATCH /api/settings | คงข้อความ ai และเพิ่ม aiState จากการตรวจสิทธิ์เดียวกัน PATCH รองรับการปิด |
| PATCH /api/bookmarks/:id | รับ `{version,patch}` คืนรายการจาก edit |
| DELETE /api/session | ถอน bearer และ proof คืน `{ok:true}` |
| POST /api/import | preview และ commit คืน `{added}` ผลตรวจแต่ละชุดมีอายุครึ่งหนึ่งของเวลาเซสชันที่เหลือตอนตรวจเสร็จ หากผลตรวจหมดอายุคืน 409 ให้ตรวจใหม่และยืนยันก่อนเขียน หากเซสชันหมดอายุคืน 401 ให้เข้าใหม่จาก Telegram |

middleware ใช้ 401 เมื่อสิทธิ์ใช้ไม่ได้ และ 403 เมื่อ origin ผิด ส่วน onError คืน JSON `{error}` ด้วย 409 สำหรับ Invalid รวมข้อมูลผิดหรือ version เก่า และ 500 สำหรับข้อผิดพลาดอื่น webhook ใช้ 400 เมื่ออ่าน body ไม่สำเร็จ

## ข้อกำหนด

จำกัด JSON ผ่าน body เดิมที่ 131072 bytes แล้วตรวจแต่ละ field ฝั่ง server กรอง owner จาก config ใช้ [edit และ insert](../../api/modules/bookmarks/writes.ts) กับ SQL bind และตรวจ version ขณะเขียน ตรวจผลเมื่อไม่มีแถวเปลี่ยน ใช้ update_id สำหรับ Telegram และกฎ canonical ของเจ้าของสำหรับรายการซ้ำ

### Quick Capture จาก Mini App

ส่ง JSON แบบ UTF-8 ที่ถูกต้องผ่าน session และ Origin เดิม เช่น `{"url":"https://example.org/read","note":"อ่านคืนนี้","tags":["ไทย"],"folder_id":7}` โดยหมวด 7 ต้องอยู่ในคลังของเจ้าของ ใช้ URL แบบ HTTP(S) สูงสุด 2,048 หน่วย UTF-16 โน้ตสูงสุด 1,500 หน่วย แท็กไม่เกิน 20 ค่า ค่าละไม่เกิน 40 หน่วย ตัดช่องว่างหัวท้ายของโน้ตและแท็ก ตัดแท็กว่างและซ้ำ ปฏิเสธฟิลด์อื่น รวมถึง title, owner_id และ update_id คำขอผิดรูป เกินขนาด หรือระบุหมวดที่ใช้ไม่ได้คืน 409

- [captureBookmark](../../api/modules/bookmarks/writes.ts) ตรวจ session ซ้ำใน batch หลังรับ body หากสิทธิ์หมดคืน 401 ตรวจหมวดก่อนเขียนแม้ URL ซ้ำ ใช้ canonical และ UNIQUE ตามเจ้าของร่วมกับบอตและ import
- `201 {"status":"added","id":1,"version":1}` เริ่มด้วยชื่อโดเมนไม่เกิน 250 หน่วยโดยเก็บ URL เต็มและ source แบบ rule ถ้าไม่ระบุหมวดให้เริ่มใน Inbox หมวดที่ระบุเองจะล็อกไว้ งาน metadata ตรวจล็อกและถังขยะใน batch ก่อนสร้างหรือเปลี่ยนหมวด สร้างงาน metadata เฉพาะแถวใหม่เมื่อไม่ได้เปิด LOCAL_ONLY และ URL ผ่าน [permitted](../../api/fetch.ts) ตาม FETCH_ALLOWLIST ลิงก์ที่ดึงไม่ได้ยังบันทึกได้ ไม่มีการเรียกเว็บระหว่างบันทึก และตรวจสิทธิ์ซ้ำตอนดึงจริง
- `200` พร้อม status เท่ากับ `duplicate` หรือ `trashed` คืน id และ version ปัจจุบัน ไม่คืนเนื้อหา ไม่แก้แถวเดิม ไม่กู้คืนหรือสร้างงานซ้ำ การสร้าง Inbox, บุ๊กมาร์ก, แท็กและงานคิวอยู่ใน batch เดียวกัน ไม่มี import preview หรือการจอง update_id
- สำหรับ iPhone ใช้การแชร์เข้า Telegram หรือ [Shortcut ที่มีอยู่](../shortcut-api.md) สิทธิ์บันทึกของ Shortcut ใช้แทน session นี้ไม่ได้ ดู [กรณีทดสอบ](../../tests/capture.test.ts)

### ค้นหาและรายการที่เกี่ยวข้อง

- `GET /api/bookmarks?paged=1&q=SQL&summary=1` ค้นในชื่อ แท็ก โน้ต URL และข้อความเดิมจาก Shortcut เพิ่มสรุปเมื่อส่ง `summary=1` เท่านั้น ละค่านี้หรือส่ง `0` เพื่อค้นแบบปกติ ค่าอื่นคืน 409 เช่นเดียวกับคำค้นเกิน 200 หน่วย UTF-16 ก่อนตัดช่องว่าง คำว่างใช้ลำดับคลังเดิม
- [ตัวค้น](../../api/modules/bookmarks/queries.ts) ใช้ instr และ lower ของ SQLite จึงค้นส่วนของคำไทยได้และถือ % กับ _ เป็นตัวอักษร ปรับตัวพิมพ์เล็กใหญ่เฉพาะ ASCII ชื่อหรือแท็กตรงทั้งคำมาก่อน ตามด้วยคำขึ้นต้นและคำที่อยู่ตำแหน่งอื่น ใช้ ID มากก่อนเมื่ออันดับเท่ากัน
- ส่งไม่เกิน 10 รายการต่อหน้า คงรูปแบบ array สำหรับ page และ object สำหรับ paged=1 ให้ส่ง nextCursor กลับทั้งค่าโดยใช้ตัวกรองเดิม เช่น `0:2` คืออันดับ 0 จบที่ ID 2 เปลี่ยนคำหรือตัวกรองให้เริ่มใหม่ เมนู Telegram เก่าที่ส่งเลขหน้าหรือ cursor ตัวเลขยังอ่านต่อเรียงตาม ID การแก้ไขที่เปลี่ยนอันดับระหว่างหน้าอาจทำให้เห็นรายการซ้ำหรือข้ามไป
- `GET /api/bookmarks/12/related` ใช้ session และ owner เดียวกัน ส่ง array สูงสุด 3 รายการ แต่ละรายการมี id, title, original_url, original_content (เฉพาะข้อความที่ไม่มี URL นอกนั้นเป็น null) และ reason เช่น “แท็กเดียวกัน #MSSQL” หรือ “หมวดเดียวกัน Inbox” คืน [] เมื่อไม่พบหลักฐาน ต้นทางไม่ใช่ของเจ้าของหรืออยู่ในถังขยะ รหัสที่แปลงเป็นจำนวนเต็มบวกที่ปลอดภัยไม่ได้คืน 409 ไม่บันทึกการเปิดจนกว่าจะคลิกลิงก์

### กลับมาอ่าน

ส่ง `GET /api/bookmarks?paged=1&view=library&rediscovery=1` เพื่อรับ `rediscovery` เพิ่มจากหน้าเดิมเมื่อมีรายการในคลัง ใช้ session และ owner เดิม เฉพาะหน้าแรกที่ไม่มีคำค้น หมวด แท็ก หรือ cursor และ view เป็น library หรือละไว้ คำขอแบบ array หน้าอื่น ตัวกรองอื่น คลังว่าง และคำขอที่ละตัวเลือกหรือใช้ `0` คงรูปแบบเดิม ค่าที่ไม่ใช่ `0` หรือ `1` คืน 409

[คำสั่งอ่าน](../../api/modules/bookmarks/queries.ts) เลือกไม่เกิน 3 รายการ เรียง created_at แล้ว id จากน้อยไปมาก ต้องยังไม่อ่าน อยู่นอกถังขยะและเก่ากว่า 168 ชั่วโมง ณ ตอนเรียก (เวลาเดียวกันในไทยเมื่อ 7 วันก่อน ไม่นับกรณีเท่ากัน) แต่ละรายการมี id, title, created_at เป็นมิลลิวินาที UTC, original_url และ original_content เฉพาะข้อความที่ไม่มี URL นอกนั้นเป็น null หากไม่มีรายการเข้าเกณฑ์หรือคำสั่งเสริมล้มเหลว ส่ง [] โดยยังใช้หน้าคลังได้

[งานเบื้องหลัง](../../api/jobs/background.ts) แยกผลล้างข้อมูลชั่วคราว ล้างรอบส่งออก cron และ drain ตามลำดับ หากขั้นใดล้มจะลองขั้นถัดไปและแจ้ง scheduled ล้มเมื่อจบรอบ ข้อผิดพลาดที่หลุดจากงานเหล่านี้หรือ waitUntil ของ webhook บันทึกเฉพาะชื่อขั้น ประเภทที่กำหนดไว้และตัวนับ ผ่าน console.error การเก็บ log ย้อนหลังขึ้นกับระบบที่เปิดใช้อยู่ ไม่มีการเปิด telemetry เพิ่ม การส่งที่ทราบผลยังใช้สถานะและ lease เดิม

## ข้อเสนอแนะ

ทดสอบ client เดิมก่อนปรับ response เลือก pagination แบบ opt-in เมื่อต้องใช้ metadata แยกงานช้าที่ retry ได้ผ่าน [jobs](../../api/jobs/queue.ts) พร้อม key คงที่และ lease

## ข้อห้าม

ห้ามบังคับเปลี่ยน array เป็น object ทันที ห้าม retry mutation โดยไม่รู้ผลเดิม หรือขยายข้อยกเว้น Origin ของ Shortcut ไป route อื่น

## ตรวจรับ

- [ ] ทดสอบสิทธิ์ ขนาด body และ response จริงรวม error ที่ไม่มี JSON
- [ ] จำลองสองคำขอใช้ version เดียวกันและตรวจข้อมูลหลัง conflict
