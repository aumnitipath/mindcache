# React Mini App

## จุดประสงค์

ให้การค้นหาและแก้ไขบนมือถือทำงานสอดคล้องกับ session ของ Telegram

## ปัจจุบัน

[main.tsx](../../web/main.tsx) มี App, LibraryApp และ Dashboard ใช้ React hooks เก็บตัวกรอง รายการและสถานะหน้าจอ มี debounce 250 ms เมื่อมีคำค้น [settings](../../web/settings.tsx) จัดการนำเข้าและตั้งค่า ส่วน [import](../../web/import.ts) แปลงข้อมูล Vite ใช้ base /app/ และ [style.css](../../web/style.css) นำเข้า Tailwind

[client](../../web/client.ts) อ่าน Telegram.WebApp.initData เรียก ready และ expand ตามธีมผ่าน themeChanged ลอง session แล้ว session/reload เก็บ token ในหน่วยความจำ เมื่อได้ 401 จะล้าง token และส่ง logout ส่วน 409 แจ้งให้โหลดใหม่

## ข้อกำหนด

ใช้ api<T> ผ่าน client เดิม แสดงวิธีเปิดผ่าน Telegram เมื่อไม่มี initData แยกกำลังโหลด ผลว่าง และผิดพลาด ป้องกันกดบันทึกซ้ำ ตรวจความยาวและรูปแบบก่อนส่งพร้อม version คงการตรวจซ้ำที่ server ให้ keyboard และ touch ทำงานเดียวกันได้

## ข้อเสนอแนะ

เมื่อแยก component ให้ส่วนแสดงผลรับ props และให้ hook ดูแล request กับ cleanup ตรวจผลลัพธ์เก่าเมื่อเปลี่ยนคำค้น วัดจำนวน render ก่อนเพิ่ม memoization ใช้ [แนวทาง UI](ui-design.md) แยกเป้าหมายใหม่จากหน้าปัจจุบัน

## ข้อห้าม

ห้ามเก็บ Bearer ใน localStorage แสดง HTML นำเข้าด้วย innerHTML หรือแสดงข้อมูลเดิมหลัง logout

## ตรวจรับ

- [ ] จำลองเปิดตรง เปิดใน Telegram และ session หมดอายุ
- [ ] ตรวจคำค้นเร็ว เครือข่ายช้า focus และ layout สองธีม
