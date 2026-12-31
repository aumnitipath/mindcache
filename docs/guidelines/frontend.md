# React Mini App

## จุดประสงค์

ให้การค้นหาและแก้ไขบนมือถือทำงานสอดคล้องกับ session ของ Telegram

## ปัจจุบัน

[main.tsx](../../web/main.tsx) mount [App](../../web/app/App.tsx) และ [LibraryShell](../../web/app/LibraryShell.tsx) ซึ่งเรียก [useLibraryData](../../web/app/useLibraryData.ts) กับ [useBookmarkActions](../../web/features/bookmarks/useBookmarkActions.ts) ใช้ React hooks เก็บตัวกรอง รายการและสถานะหน้าจอ มี debounce 250 ms เมื่อมีคำค้น [settings](../../web/features/settings/Settings.tsx) จัดการนำเข้าและตั้งค่า ส่วน [import](../../web/features/settings/import.ts) แปลงข้อมูล Vite ใช้ base /app/ และ [style.css](../../web/styles/style.css) นำเข้า Tailwind

[Telegram adapter](../../web/services/telegram.ts) ดูแล WebApp, ready, expand, themeChanged และ BackButton ของ sheet ส่วน [client](../../web/services/client.ts) ใช้ initData ลอง session แล้ว session/reload เก็บ token ในหน่วยความจำ เมื่อได้ 401 จะล้าง token และส่งสัญญาณเซสชันหมดอายุ หน้าคลังหายทันที การออกจากระบบเองใช้ DELETE session และล้าง token เช่นกัน หน้าลองใหม่แสดงเมื่อเปิดแอปแล้วเชื่อมต่อไม่ได้หรือเซิร์ฟเวอร์ไม่พร้อม

ธีมเริ่มต้นเป็นมืด [ตั้งค่า](../../web/features/settings/Settings.tsx) ให้เลือกมืด สว่าง หรือตาม Telegram เมื่อเลือกตาม Telegram เท่านั้นที่ themeChanged เปลี่ยนสีหน้าจอ หาก WebView บล็อก localStorage การเลือกยังมีผลในเซสชันปัจจุบัน

รายการใช้ cursor stack และ debounce 250 ms เมื่อค้นหา ผลที่มาช้าจากคำค้นก่อนหน้าจะถูกทิ้ง ถ้าหน้าปัจจุบันว่างหลังแก้ไขจะย้อนกลับหนึ่งหน้า การลองใหม่เก็บคำค้นและตัวกรองเดิม เก็บเฉพาะค่ารูปแบบ List หรือ Grid และธีมที่เลือกใน localStorage

[Sheet](../../web/components/Sheet.tsx) ใช้ native dialog สำหรับเมนูบนมือถือ เพิ่มลิงก์ และแก้ไข งานแก้ไขส่งเฉพาะฟิลด์ที่เปลี่ยน คงตัวเลือกหมวดเดิมขณะเมนูโหลด และเก็บร่างไว้เมื่อ API ตอบ 409 คะแนนโปรดและถังขยะยังใช้ version เดิม การเลิกทำใช้ bulk restore พร้อม version หลังย้ายเพื่อให้รายการทั้งชุดผ่านพร้อมกัน

[เพิ่มลิงก์](../../web/features/bookmarks/AddSheet.tsx) โดยเว้นชื่อว่างส่ง [Quick Capture](backend.md) ครั้งเดียว ระบบแยกข้อความเมื่อซ้ำในคลังหรืออยู่ในถังขยะและคงฟอร์มไว้ เมื่อระบุชื่อเองใช้ preview และ commit ของ import เดิมเพื่อบันทึกชื่อพร้อมลิงก์ใน Inbox โดยไม่ต้อง PATCH ตามหลัง ทั้งสองทางป้องกันการกดบันทึกซ้อนและไม่แก้รายการซ้ำ

[Settings และ Dashboard](../../web/app/SecondaryPage.tsx) โหลดโค้ดเมื่อเปิดหน้า สถิติเริ่มอ่านเมื่อเปิดภาพรวม หน้าตั้งค่าตรวจ [checksum และ manifest](../../web/features/settings/export.ts) ก่อนสร้างไฟล์ JSON v1 ตรวจจำนวนไบต์ของ Blob ทั้งไฟล์เทียบเพดานนำเข้า 16,000,000 ไบต์ หากเกินให้ใช้ /export ผ่าน Telegram การสำรองทั้งฐานใช้ไฟล์ SQL

เมื่อพิมพ์คำค้น เลือก “ค้นในสรุปด้วย” เพื่อรวมสรุปที่มีอยู่แล้วในผลค้นหา ตัวเลือกนี้เริ่มปิด ไม่บันทึกข้ามเซสชัน เปลี่ยนตัวเลือกแล้วกลับหน้าแรก ล้างคำแล้วปิดตัวเลือกด้วย [หน้ารายละเอียด](../../web/features/bookmarks/RelatedBookmarks.tsx) โหลดรายการที่เกี่ยวข้องเฉพาะเมื่อเปิดรายการนอกถังขยะ ใช้ลิงก์ HTTP(S) ที่ตรวจแล้ว หรือขยายอ่านข้อความจาก Shortcut ในหน้าเดิม คงร่างแก้ไขและซ่อนส่วนนี้เมื่อไม่มีข้อมูลหรือโหลดไม่สำเร็จ

[กลับมาอ่าน](../../web/features/bookmarks/ReadingList.tsx) มากับคำขอหน้าแรกของคลังที่ไม่มีตัวกรอง เปลี่ยนหน้า ค้นหา หรือโหลดใหม่แล้วซ่อนผลเดิมจนได้ข้อมูลปัจจุบัน ปุ่มซ่อนและแสดงจำการเลือกในหน่วยความจำจนปิดหรือโหลด Mini App ใหม่ ใช้ [ตัวแสดงรายการร่วม](../../web/features/bookmarks/BookmarkPreview.tsx) กับรายการที่เกี่ยวข้อง เปิดลิงก์ HTTP(S) ผ่าน Telegram หรือแท็บใหม่และบันทึกการเปิดเท่านั้น ข้อความจาก Shortcut พับขยายในหน้าเดิมได้ ทั้งสองแบบคงสถานะยังไม่อ่าน

## ข้อกำหนด

ใช้ api<T> ผ่าน client เดิม แสดงวิธีเปิดผ่าน Telegram เมื่อไม่มี initData แยกกำลังโหลด ผลว่าง และผิดพลาด ป้องกันกดบันทึกซ้ำ ตรวจความยาวและรูปแบบก่อนส่งพร้อม version คงการตรวจซ้ำที่ server ให้ keyboard และ touch ทำงานเดียวกันได้

## ข้อเสนอแนะ

เมื่อแยก component ให้ส่วนแสดงผลรับ props และให้ hook ดูแล request กับ cleanup ตรวจผลลัพธ์เก่าเมื่อเปลี่ยนคำค้น วัดจำนวน render ก่อนเพิ่ม memoization ใช้ [แนวทาง UI](ui-design.md) แยกเป้าหมายใหม่จากหน้าปัจจุบัน

## ข้อห้าม

ห้ามเก็บ Bearer ใน localStorage แสดง HTML นำเข้าด้วย innerHTML หรือแสดงข้อมูลเดิมหลัง logout

## ตรวจรับ

- [x] จำลองเปิดตรง เปิดใน Telegram และ session หมดอายุ
- [x] ตรวจการลองใหม่เมื่อค้นหาล้มเหลว, focus และ layout สองธีมใน Playwright
