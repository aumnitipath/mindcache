# ประสิทธิภาพและ Free Tier

## จุดประสงค์

วัดต้นทุนต่อการใช้งานก่อนเพิ่ม query หรืองานเบื้องหลัง

## ปัจจุบัน

ตรวจเอกสารทางการวันที่ 2026-12-30 ตัวเลขเป็นข้อจำกัด Free Tier ที่เผยแพร่ ไม่ได้ตรวจการใช้จริงของบัญชี

| แหล่ง | ขอบเขตที่ใช้วางแผน |
| --- | --- |
| [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) | 100,000 requests/วัน, CPU 10 ms ต่อ HTTP request, memory 128 MB, 50 subrequests/request |
| [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) | 500 MB ต่อฐาน และรวม 5 GB ต่อบัญชี |
| [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) | อ่าน 5 ล้านแถว/วัน เขียน 100,000 แถว/วัน |

[รายการ](../../api/modules/bookmarks/queries.ts) ใช้ keyset อ่าน 11 ส่ง 10 เมื่อเลือก paged ส่วน client เดิมยังใช้ OFFSET และมี random แยก [เว็บ](../../web/app/useLibraryData.ts) หน่วงคำค้น 250 ms [drain](../../api/jobs/queue.ts) มีเพดานปกติ 3 งานต่อครั้ง [scheduled](../../api/index.ts) ทำความสะอาดและเรียก cron ทุก 5 นาทีตาม [config](../../wrangler.jsonc) แล้ว drain ไม่เกิน 1 งาน จึงมี 288 รอบตามตารางต่อวัน ไม่ใช่จำนวน query ทั้งหมด

[ผลวัด Phase A](../evidence/v2/perf-a.md) แสดงผลของดัชนี export_bookmarks ซึ่งใช้กับชุดส่งออกรวมถังขยะ ใช้ขอบบน ID เดียวจากค่าน้อยสุดระหว่าง ID สูงสุดของรอบกับ ID ท้ายส่วนก่อนหน้าลบหนึ่ง หลีกเลี่ยงการสแกนจากจุดเริ่มต้นซ้ำ

## ข้อกำหนด

ตรวจจำนวนแถวที่สแกนและเขียน รวมต้นทุนดูแล index และขนาดฐาน ไม่ใช้จำนวนผลลัพธ์แทน rows_read จำกัดงานต่อรอบ ขนาด batch และจำนวน retry รักษา lease และเวลา due ตรวจโควตาล่าสุดจากลิงก์ก่อนตัดสินใจ

## ข้อเสนอแนะ

เปรียบเทียบ EXPLAIN QUERY PLAN กับ fixture 100, 1,000 และ 10,000 รายการ ตรวจ recent, by_tag และ due_jobs โดยเฉพาะคำค้นและหน้าลึก เก็บ rows_read, rows_written เมื่อมี จำนวน request, median, p95 และจำนวนรอบ แยกเวลารอ local จาก CPU จริง เป้าหมาย V2 คือโหลดตาม view ยกเลิกคำค้นเก่า และรักษา cursor พร้อมรองรับ caller เดิม ใช้ ETag ของ feed และ cache ตาม owner โดยกำหนดการ invalidate

## ข้อห้าม

ห้าม cache response ส่วนตัวร่วมกัน วนคิวไม่จำกัด หรือเพิ่มบริการเสียเงินเพื่อแก้ปัญหาโดยยังไม่วัดและไม่ได้รับอนุญาต

## ตรวจรับ

- [ ] เทียบก่อนและหลังด้วย fixture เดียวกัน
- [ ] ตรวจคำค้นเร็ว หน้าลึก คิวค้างและต้นทุนต่อวันรวม cron
