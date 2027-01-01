# สถาปัตยกรรม MindCache

## จุดประสงค์

ระบุจุดรับงาน ขอบเขตข้อมูล และจุดที่อาจเกิดผลข้างเคียงเมื่อส่งซ้ำ

## ปัจจุบัน

[Wrangler](../../wrangler.jsonc) กำหนด Worker เดียว [entry point](../../api/index.ts) ส่ง HTTP เข้า Hono และมี scheduled handler แยกกัน [Vite](../../vite.config.ts) สร้าง static assets สำหรับ /app/ บน origin เดียวกัน

```mermaid
flowchart LR
  TG[Telegram] -->|webhook| W[api/index.ts]
  IOS[iOS Shortcut] -->|POST save| W
  Assets[Static assets] --> UI[web/main.tsx]
  UI -->|web/services/client.ts| W
  W --> B[api/integrations/telegram/bot.ts]
  W --> R[api/routes.ts + middleware/session.ts]
  W --> S[api/modules/shortcut/save.ts]
  B & R & S --> M[api/modules/bookmarks/writes.ts]
  M --> D[(D1)]
  UI & M --> U[shared]
  Cron[scheduled] --> A[api/modules/automation/automation.ts]
  A --> F[api/modules/automation/feeds.ts]
  F --> M
  W --> J[api/jobs/queue.ts]
  J & A --> D
  J --> AI[api/modules/ai/ai.ts]
  J & F --> H[api/fetch.ts]
  B & J & A --> T[api/integrations/telegram/transport.ts]
  T --> TG
```

ตัวอย่างบันทึกลิงก์ผ่านบอตแล้วเปิดดูใน Mini App เมื่อ session ใหม่ถูกต้อง

```mermaid
sequenceDiagram
  participant T as Telegram
  participant W as Worker
  participant D as D1
  participant M as Mini App
  T->>W: POST /telegram/webhook
  W->>W: ตรวจ secret และเจ้าของ
  W->>D: จอง update_id และบันทึกด้วย batch
  W->>T: ส่งผลบันทึกผ่าน Bot API
  W-->>T: HTTP 204
  Note over W,D: waitUntil เรียก drain เมื่อ webhook คืนค่าจริง
  M->>W: POST /api/session พร้อม initData
  W->>D: ตรวจ replay และสร้าง session
  W-->>M: token และ cookie สำหรับ reload
  M->>W: GET /api/bookmarks พร้อม Bearer
  W->>D: อ่านรายการของเจ้าของ
  W-->>M: array เดิม หรือ page เมื่อเลือก paged=1
```

ทุก 5 นาทีเมื่อ config พร้อม ระบบล้าง session, preview, bot_contexts และรอบ export หมดอายุ เปลี่ยนงาน sending ที่ lease หมดเป็น unknown แล้วเรียก [cron](../../api/modules/automation/automation.ts) และ [drain](../../api/jobs/queue.ts) อีกไม่เกินหนึ่งงาน

## ขอบเขตโมดูล V2

[app](../../api/app.ts) ลงทะเบียน native POST ก่อน [session](../../api/middleware/session.ts) ส่วน index ประกอบ fetch และ scheduled
เส้นทาง HTTP และบอตใช้ [queries](../../api/modules/bookmarks/queries.ts), [writes](../../api/modules/bookmarks/writes.ts) และ [tree](../../api/modules/folders/tree.ts) ร่วมกัน คงการเขียนที่ต้องสำเร็จด้วยกันใน batch เดียว
[queue](../../api/jobs/queue.ts) รับผิดชอบ lease และ retry ตัวจัดการ metadata, export และ AI แยกไฟล์ ขอบเขตเรียกผู้ให้บริการอยู่ใน integrations

ฝั่งเว็บ main ทำหน้าที่ mount จากนั้น App เริ่ม session และ LibraryShell ถือ query, selection และ sheet ส่วน [useLibraryData](../../web/app/useLibraryData.ts) จัดการผลค้นหาและ cursor [useBookmarkActions](../../web/features/bookmarks/useBookmarkActions.ts) จัดการ mutation และ undo [SecondaryPage](../../web/app/SecondaryPage.tsx) แยก bundle ของ Settings และ Dashboard ให้โหลดเมื่อเข้าใช้งาน
เก็บองค์ประกอบตาม feature ให้เรียกบริการใน web/services และใช้ shared สำหรับโค้ดที่ทำงานได้ทั้งสองฝั่งเท่านั้น

## ข้อกำหนด

ให้ handler ตรวจ protocol และสิทธิ์ก่อนเรียก [บริการบุ๊กมาร์ก](../../api/modules/bookmarks/writes.ts) ใช้ [db](../../api/database/db.ts) สำหรับ binding และ prepared statements ให้ทั้ง web และ api พึ่ง [shared](../../shared/) ทางเดียว แยกการเรียก Telegram, เว็บภายนอก และ AI ไว้ใน adapter ที่จำลองได้

## ข้อเสนอแนะ

เมื่อเพิ่มทางรับข้อมูล ให้ไล่ผลต่อ dedup, export, การกู้คืน และงานเบื้องหลังทุกทาง เขียน [ADR](../decisions/README.md) เมื่อเปลี่ยนขอบเขตระบบสำคัญ

## ข้อห้าม

ห้ามให้ browser เข้าถึง D1 หรือ secret โดยตรง ห้ามถือว่าการส่งไปบริการภายนอกย้อนกลับพร้อม SQL ได้

## ตรวจรับ

- [ ] เทียบเส้นทาง HTTP และ scheduled กับ entry point
- [ ] ตรวจกรณีส่งซ้ำและบริการภายนอกล้มเหลวโดยใช้ mock
