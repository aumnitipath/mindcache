# การทดสอบในเครื่อง

## จุดประสงค์

เลือกหลักฐานให้ตรงความเสี่ยงและทำซ้ำได้โดยไม่ใช้บริการจริง

## ปัจจุบัน

[scripts](../../package.json) ใช้ pnpm จาก root โดย `pnpm test` รัน node:test ผ่าน tsx แบบทีละไฟล์สำหรับ *.test.ts และ *.test.mjs [fixture D1](../../tests/db.ts) ใช้ Miniflare อ่าน migration ตามชื่อ ส่วน `pnpm check` รวม lint, typecheck และ test

`pnpm build` รัน Vite แล้ว Wrangler deploy --dry-run ส่วน `pnpm test:e2e` build ก่อนรัน [Playwright](../../playwright.config.ts) ใน Chrome หนึ่ง worker ที่ 390×844 และ 1366×900 [app.spec.ts](../../tests/app.spec.ts) ดัก request และบันทึก library.png

## ข้อกำหนด

สร้าง regression test สำหรับบั๊กที่ยืนยันแล้ว ให้เห็นความล้มเหลวก่อนแก้และรันซ้ำหลังแก้ แยกฐานและเวลาแต่ละกรณี หลังแก้โค้ดรัน pnpm check และ pnpm build เพิ่ม E2E ตามผลกระทบ

| งาน | ชุดตรวจและกรณีสำคัญ |
| --- | --- |
| Unit และ parser | [ui](../../tests/ui.test.ts) และ [security](../../tests/security.test.ts) ตรวจ HTML และ URL ผิดรูป |
| API และ D1 | [api](../../tests/api.test.ts) ตรวจ session และเขียนชน version |
| สัญญารุ่นเดิม | [REST](../../tests/contracts.test.ts) และ [Telegram](../../tests/bot-characterization.test.ts) ตรวจการตอบกลับและผลที่บันทึก |
| ความถูกต้อง V2 | [export](../../tests/export.test.ts) ตรวจ checksum, retry, lease และคิวเก่า [integrity](../../tests/integrity.test.ts) ตรวจ bulk, metadata และ cursor |
| ตรวจรับ schema | [upgrade](../../tests/upgrade.test.ts) สำรองและกู้คืนฐานจำลอง ตรวจ interrupted batch, FK, integrity และแผน SQL ที่จับจากโค้ดจริง |
| Migration | [automation](../../tests/automation.test.ts) และ [shortcut](../../tests/shortcut.test.ts) เพิ่ม fixture ฐานว่างและฐานรุ่นก่อน ตรวจ FK และ rollback |
| Bot และคิว | [bot](../../tests/bot.test.ts) และ [retry](../../tests/retry.test.ts) จำลอง SendBot, update ซ้ำ, 429 และ timeout |
| AI | [ai](../../tests/ai.test.ts) และ [consent](../../tests/consent.test.ts) ใช้ provider จำลอง แข่งจองงบและถอนสิทธิ์ระหว่างรอ |
| สคริปต์ | [scripts](../../tests/scripts.test.mjs) จำลอง Telegram และ smoke |
| Mini App | pnpm test:e2e ตรวจ flow กับ D1 และ [ชุดจำลองคลัง](../../tests/library.spec.ts) ทั้งสอง viewport |
| เอกสาร | ตรวจลิงก์ คำสั่ง สถานะ Git และ whitespace |

## ข้อเสนอแนะ

ใช้ Promise ที่ควบคุมจังหวะได้สำหรับ concurrency ตรวจผลในฐานด้วย เปิดดู screenshot จริงเทียบข้อความไทย การล้นและปุ่มถูกบัง แยกรายงานผ่าน ล้มเหลว และยังไม่ได้รัน

## ข้อห้าม

ห้ามเรียก Telegram, AI, เว็บภายนอกหรือ production จริงในการทดสอบอัตโนมัติ ห้ามใช้ token จริงหรือถือว่า screenshot ที่สร้างแล้วผ่านการตรวจภาพ

## ตรวจรับ

- [ ] ตรวจ mock ปิดทางออกเครือข่ายและปิด fixture หลังใช้
- [ ] ระบุคำสั่ง ผลจริง และส่วนที่ยังไม่ได้พิสูจน์
