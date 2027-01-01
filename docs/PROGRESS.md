# MindCache

งาน V2 ใช้ [บันทึกร่วม Phase 0 และ A](V2-PROGRESS.md) และ [ขั้นตอน Git](guidelines/git-workflow.md) ส่วนด้านล่างเป็นประวัติรุ่นเดิม

- [x] Phase 1 — ตรวจโค้ดและรัน pnpm test 7/7, pnpm typecheck ผ่าน
  - [x] api/index.ts, bot.ts, telegram.ts, url.ts — ตรวจ secret ก่อนอ่าน body, owner ทั้งสอง ID, ปุ่มอ้าง version, entity/caption, ขีดจำกัด, help, คำสั่งค้นและแก้ไข (tests/bot.test.ts, security.test.ts)
  - [x] migrations/0001_core.sql, bookmarks.ts, jobs.ts — batch rollback และส่งซ้ำ, ค้นไทยและ wildcard, export CSV/JSON และ merge รอบกลับ, lease และ TTL (tests/bot.test.ts, security.test.ts)
  - [x] fetch.ts — DNS, allowlist, redirect, MIME, ขนาด และ timeout (tests/security.test.ts, bot.test.ts)
  - [x] ai.ts — สิทธิ์ผู้ให้บริการ, งบจอง, cache, ตรวจผลก่อนรับ, ปิดระหว่างรอ (tests/ai.test.ts ใช้ provider จำลอง)
  - รีวิวพบ SQL ตารางเชื่อมแท็กมีคอลัมน์เกิน แก้และทดสอบซ้ำแล้ว
- [x] Phase 2 — pnpm test ผ่าน 11/11 รวม Phase 1
  - [x] migrations/0002_automation.sql, automation.ts, jobs.ts — ฐานเดิม, เตือน/เลื่อน/ยกเลิก, สรุป, เช็กลิงก์, ถังขยะ, เวลาไทย, สถานะ, lease และ retry (tests/automation.test.ts)
  - [x] feeds.ts — RSS/Atom, กันซ้ำ, ปฏิเสธ DTD, baseline, เงื่อนไข HTTP (tests/automation.test.ts ทดสอบ parser และ ingest)
  - รีวิวพบกรณี worker หยุดขณะส่ง ทดสอบให้ล้มก่อนแก้ แล้วตรวจหมด lease เป็น unknown และไม่ส่งซ้ำ
- [x] Phase 3 — ตรวจสิทธิ์และการทำงานร่วมกัน
  - [x] migrations/0003_app.sql, api/auth.ts, api/routes.ts — ลายเซ็น อายุ ผู้ใช้ replay, proof สำหรับ reload, revoke, origin, no-store, version และ folder cycle (tests/api.test.ts, review.test.ts)
  - [x] web/main.tsx, style.css, client.ts — UI ไทย, คลัง, ค้นหา, Grid/List, ธีม, คีย์บอร์ด, ลากหรือเลือกย้าย, จัดการหลายรายการ และภาพรวม การดูภาพและ E2E ใช้ข้อมูลสมมติที่ 390×844 และ 1366×900
  - [x] web/import.ts, settings.tsx — Chrome HTML ไม่มีการโหลด resource, JSON v1, preview ต่อ batch, ทำต่อและ merge, ปิด AI ผ่าน service ร่วม (tests/ui.test.ts, app.spec.ts)
  - [x] scripts/bot.mjs, smoke.mjs, README.md, DEPLOY.md, RESTORE.md — ทดสอบเงื่อนไข webhook เดิม, การยืนยันหยุด, เก็บ pending และ smoke จำลอง (tests/scripts.test.mjs)
  - รีวิวพบว่า reload หลัง 5 นาทีต้องหมุน bearer ด้วย proof และรักษาอายุเดิม แก้พร้อมตรวจหมดอายุ 30 นาที แก้การนับ JSON ผิดรูปแบบเป็นรายรายการ

## การตรวจซ้ำทั้งระบบในเครื่อง

- [x] pnpm install --frozen-lockfile --offline ผ่านจากแคช ตรวจ git diff และ ignore ไฟล์ local
- [x] pnpm exec wrangler d1 migrations apply mindcache-db --local ผ่านทั้ง 3 migrations
- [x] pnpm check ผ่าน lint, TypeScript strict และ 23 เทสต์ รวม tests/retry.test.ts ที่ป้องกันโน้ตซ้ำกลายเป็นลิงก์ใหม่
- [x] tests/consent.test.ts, ai.test.ts ตรวจการยืนยันเปิด AI, เปลี่ยนสิทธิ์ระหว่างรอ, กรองข้อมูล, cache, ต้นทุนพร้อมกัน, งบข้ามเดือน และ timeout ผ่าน provider จำลอง
- [x] tests/review.test.ts ตรวจ export แยกสถานะต่อไฟล์และไม่ให้คิวที่ติด backoff ขวางงานถึงกำหนด
- [x] pnpm build และ Wrangler deploy --dry-run ผ่าน ตรวจเส้นทางใน Wrangler dev --local ด้วย pnpm smoke -- http://127.0.0.1:8799 ผ่าน 4 จุด
- [x] pnpm test:e2e ผ่านทั้งสอง viewport ทดสอบเปิดตรง, pagination, การแก้จากบอต, HTML อันตราย และส่งออกสองส่วนจากบอตจำลองแล้วกู้ 12 รายการผ่าน Mini App ขณะ AI ปิด

## รอการอนุญาตสำหรับระบบจริง

- [ ] สร้างหรือเลือกฐานจริง ตั้ง secret และ URL, remote migrations, deploy, smoke บน workers.dev แล้วจึงผูก webhook
- [ ] ตรวจการส่งจริงและ Mini App ใน Telegram iPhone, Mac และ Desktop รวมสิทธิ์บัญชีอื่น เมนู และ download
- [ ] ตรวจ Cron จริง, ETag/Last-Modified กับเว็บสาธารณะที่อนุญาต, CPU และจำนวนแถว D1, สำเนา SQL จากระบบจริง
- [ ] ตรวจราคาและเครดิตในบัญชีจริงก่อนเปิด AI แยกต่างหากหากต้องการ
