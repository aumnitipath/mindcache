# Cloudflare D1 และการรักษาข้อมูล

## จุดประสงค์

ให้ตรวจผลกระทบของการเขียนและ upgrade จาก schema ที่มีจริง

## ปัจจุบัน

อ่าน SQL ตามเลขนำหน้า ตารางด้านล่างสรุปหน้าที่และดัชนีที่ตั้งชื่อไว้ นอกเหนือจาก PK และ UNIQUE ในตาราง

| Migration | ตารางและหน้าที่ | Index |
| --- | --- | --- |
| [0001](../../migrations/0001_core.sql) | folders ลำดับชั้น, bookmarks รายการและถังขยะ, tags และ bookmark_tags ความสัมพันธ์หลายต่อหลาย | folder_path, stamp_lookup, recent, unread, saved, folder_items, favorites, by_tag |
| 0001 | processed_updates กัน update ซ้ำ, settings สิทธิ์และบทสนทนา, jobs คิวพร้อม lease | due_jobs |
| 0001 | ai_usage จองงบ, ai_cache ผลตาม hash, suggestions ข้อเสนอตาม version | ai_day, ai_month |
| [0002](../../migrations/0002_automation.sql) | reminders นัดเตือน, feeds แหล่ง RSS/Atom, feed_items กันข่าวซ้ำ, delivery_log สถานะราย occurrence เพิ่มวันหมดอายุและสถานะลิงก์ใน bookmarks และค่าระบบอัตโนมัติใน settings | expiry, reminders_due, feeds_due, deliveries_recent |
| [0003](../../migrations/0003_app.sql) | sessions สิทธิ์เข้าแอป, opens ประวัติเปิด, previews digest ก่อน import | session_expiry, opened_at |
| [0004](../../migrations/0004_shortcut.sql) | shortcut_tokens เก็บ hash, scope, อายุและการถอนสิทธิ์ เพิ่ม capture_source และ original_content ใน bookmarks | shortcut_active เฉพาะ revoked_at IS NULL |
| [0005](../../migrations/0005_export.sql) | library_revision เพิ่มตาม trigger เมื่อแก้ bookmarks, folders, tags, bookmark_tags ส่วน export_runs เก็บรอบและสถานะ export_parts เก็บ checksum และ payload ระหว่างรอส่ง | export_expiry, export_bookmarks บน bookmarks(owner_id,id DESC) รวมถังขยะ, PK ตาม owner และ run |
| [0006](../../migrations/0006_state.sql) | bookmarks เพิ่ม title_locked และ folder_locked พร้อม backfill แถว manual/ai และ trigger รองรับการเขียนจาก Worker เดิม ส่วน bot_contexts แยก page, consent และ suggestion | context_expiry |
| [0007](../../migrations/0007_export_revision.sql) | แทน trigger revision_bookmarks_update ให้เพิ่ม library_revision เฉพาะเมื่อคอลัมน์ในไฟล์สำรอง, id หรือ owner_id เปลี่ยนจริง ไม่แก้ตารางหรือแถวเดิม | ไม่มี |

เส้นแสดง FK ที่ประกาศจริง ตารางอื่นผูกด้วยเงื่อนไขในโค้ด ไม่มี FK ไปตารางผู้ใช้

```mermaid
erDiagram
    folders o|--o{ folders : parent_id
    folders ||--o{ bookmarks : folder_id
    folders o|--o{ feeds : folder_id
    bookmarks o|--o{ bookmark_tags : bookmark_id
    tags o|--o{ bookmark_tags : tag_id
    bookmarks ||--o| suggestions : bookmark_id
    bookmarks o|--o{ reminders : bookmark_id
    bookmarks o|--o{ opens : bookmark_id
    feeds o|--o{ feed_items : feed_id
    export_runs ||--o{ export_parts : owner_id_run_id
```

D4 ใช้ค่าเดิมของ feeds.seeded ที่ 0 เมื่อยังไม่มีจุดเริ่มต้น และ 1 เมื่ออ่านแล้ว เพิ่มค่า 2 เมื่อเอกสารล่าสุดมีลิงก์ที่ผ่านการตรวจเกิน 20 รายการ บันทึกพร้อม ETag และรายการกันซ้ำ การตอบ 304 คงสถานะเดิม Worker ก่อน D4 ตรวจค่าเป็นจริงทั้ง 1 และ 2 จึงไม่เริ่มเก็บจุดตั้งต้นซ้ำ เมื่อรุ่นเก่าได้เอกสารใหม่จะเขียนกลับเป็น 1 และไม่แสดงคำเตือน ไม่มีการเปลี่ยน schema หรือแก้แถวเดิมล่วงหน้า

เมื่อ DELETE จริง FK ฝั่ง bookmark_tags.bookmark_id, suggestions, reminders, opens และ feed_items.feed_id มี ON DELETE CASCADE การตั้ง deleted_at ไม่กระตุ้น cascade

## ข้อกำหนด

ใช้ [sql](../../api/database/db.ts) กับ bind และ owner ทุกครั้งที่อ่านเขียนข้อมูลเจ้าของ รักษา UNIQUE(owner_id,canonical_url) รวมรายการในถังขยะ และ key ของข้อความจาก [storageKey](../../api/modules/bookmarks/writes.ts) ตรวจ version ใน WHERE และผลเขียนก่อนรายงานสำเร็จ

จัด statement ที่ต้องสำเร็จพร้อมกันใน DB.batch เดียว ความผิดพลาด SQL ย้อนชุดนั้นได้ แต่ UPDATE ที่ไม่พบแถวอาจสำเร็จโดยไม่แก้ข้อมูล ต้องผูกเงื่อนไข statement ถัดไปด้วย การอ่านก่อน batch และการส่ง Telegram อยู่คนละขอบเขต

เพิ่มไฟล์ NNNN_description.sql เลขถัดไป ให้โค้ดเดิมอ่านข้อมูลใหม่ได้ ถ้าเพิ่มคอลัมน์ bookmarks เข้าไฟล์สำรอง ต้องเพิ่มใน trigger revision_bookmarks_update ด้วย ใช้ค่าเริ่มต้นที่รักษาแถวเดิม ทดสอบฐานว่างและอัปเกรดสำเนา local พร้อมซ้อม [กู้คืน](../RESTORE.md) แยกฐาน JSON รายการไม่ครอบคลุม session คิวและประวัติงบ

## ข้อเสนอแนะ

### การอัปเกรด V2

ใช้ 0005, 0006 แล้ว 0007 ต่อจาก Shortcut ตรวจ [การซ้อมอัปเกรด](../../tests/upgrade.test.ts) ก่อนใช้งาน แถว rule ยังรับข้อมูลเว็บได้จนเจ้าของแก้ชื่อหรือหมวดเอง เมื่อจบงานให้ล้าง payload ที่เป็นข้อมูลส่วนตัว รอบส่งออกมีอายุ 24 ชั่วโมง งานบอตต่ออายุเมื่อมีความคืบหน้า การล้างรอบหมดอายุจำกัด 20 รอบต่อครั้งและลบ export_parts ผ่าน FK ห้ามล้าง ledger หรือประวัติเดิม

ทบทวน TTL ของ session และ preview ที่ scheduled ล้างอยู่แล้ว แยกอายุข้อมูลส่วนตัวจากระยะที่ต้องเก็บ dedup และยอด ai_usage สะสม

## ข้อห้าม

ห้ามเขียนทับ migration ที่ใช้แล้ว เปลี่ยน canonical ทั้งฐาน ล้างประวัติงบ หรือนำ backup เก่าทับฐานจริง

## ตรวจรับ

- [ ] เทียบจำนวน ID ค่า version และความสัมพันธ์ก่อนและหลัง upgrade
- [ ] ตรวจ foreign_key_check และจำลอง batch ล้มกลางทาง
- [ ] ทดสอบโค้ดเก่ากับ schema ใหม่และซ้อม restore บนสำเนา
