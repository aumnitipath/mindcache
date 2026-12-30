# React Mini App

## จุดประสงค์

ให้การค้นหาและแก้ไขบนมือถือทำงานสอดคล้องกับ session ของ Telegram

## ปัจจุบัน

[main.tsx](../../web/main.tsx) mount [App](../../web/app/App.tsx) และ [LibraryShell](../../web/app/LibraryShell.tsx) ซึ่งเรียก [useLibraryData](../../web/app/useLibraryData.ts) และ [Dashboard](../../web/features/dashboard/Dashboard.tsx) ใช้ React hooks เก็บตัวกรอง รายการและสถานะหน้าจอ มี debounce 250 ms เมื่อมีคำค้น [settings](../../web/features/settings/Settings.tsx) จัดการนำเข้าและตั้งค่า ส่วน [import](../../web/features/settings/import.ts) แปลงข้อมูล Vite ใช้ base /app/ และ [style.css](../../web/styles/style.css) นำเข้า Tailwind

[Telegram adapter](../../web/services/telegram.ts) ดูแล WebApp, ready, expand และ themeChanged ส่วน [client](../../web/services/client.ts) ใช้ initData ลอง session แล้ว session/reload เก็บ token ในหน่วยความจำ เมื่อได้ 401 จะล้าง token และส่ง logout ส่วน 409 แจ้งให้โหลดใหม่

รายการใช้ cursor stack และล้างเมื่อเปลี่ยนตัวกรอง ถ้าหน้าว่างให้ย้อนกลับ การแก้ฟอร์มส่งเฉพาะส่วนที่เปลี่ยนหลัง trim เทียบชื่อและโน้ตกับค่าที่ช่องกรอกแสดงหลังปรับตัวขึ้นบรรทัดใหม่ คงตัวเลือกหมวดเดิมไว้แม้เมนูโหลดช้าหรือไม่มีหมวดนั้น หน้าจอหลายรายการส่ง bulk ครั้งเดียวและคงตัวเลือกที่ใช้ได้เมื่อโหลดใหม่หลัง conflict ในถังขยะให้แสดงเฉพาะคำสั่งกู้คืนบนแถบเลือกหลายรายการ ตรวจ [checksum และ manifest](../../web/features/settings/export.ts) ก่อนสร้างไฟล์ JSON v1 ตรวจจำนวนไบต์ของ Blob ทั้งไฟล์เทียบเพดานนำเข้า 16,000,000 ไบต์ หากเกินให้แนะนำ /export ผ่าน Telegram ห้ามใช้ไฟล์ดังกล่าวแทนสำเนา SQL ทั้งฐาน

## ข้อกำหนด

ใช้ api<T> ผ่าน client เดิม แสดงวิธีเปิดผ่าน Telegram เมื่อไม่มี initData แยกกำลังโหลด ผลว่าง และผิดพลาด ป้องกันกดบันทึกซ้ำ ตรวจความยาวและรูปแบบก่อนส่งพร้อม version คงการตรวจซ้ำที่ server ให้ keyboard และ touch ทำงานเดียวกันได้

## ข้อเสนอแนะ

เมื่อแยก component ให้ส่วนแสดงผลรับ props และให้ hook ดูแล request กับ cleanup ตรวจผลลัพธ์เก่าเมื่อเปลี่ยนคำค้น วัดจำนวน render ก่อนเพิ่ม memoization ใช้ [แนวทาง UI](ui-design.md) แยกเป้าหมายใหม่จากหน้าปัจจุบัน

## ข้อห้าม

ห้ามเก็บ Bearer ใน localStorage แสดง HTML นำเข้าด้วย innerHTML หรือแสดงข้อมูลเดิมหลัง logout

## ตรวจรับ

- [ ] จำลองเปิดตรง เปิดใน Telegram และ session หมดอายุ
- [ ] ตรวจคำค้นเร็ว เครือข่ายช้า focus และ layout สองธีม
