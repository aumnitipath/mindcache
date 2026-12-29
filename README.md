# MindCache

คลังบุ๊กมาร์กภาษาไทยสำหรับเจ้าของ Telegram คนเดียว บอตกับ Mini App อ่านข้อมูลจาก D1 ชุดเดียวกันบน Worker หนึ่งตัว เก็บเวลา UTC และแสดงเวลาไทย ค่าเริ่มต้นปิด AI, digest และการดึงเว็บภายนอก

## บันทึกจาก iPhone

หลังอัปเดต Worker และ D1 ถึง `0004_shortcut.sql` ให้เปิดแชตส่วนตัวของบอต พิมพ์ `/shortcut` และ `/shortcut_token` แล้วตั้ง [Save to MindCache ทีละขั้นตอน](docs/ios-shortcut-setup.md) จากนั้นใช้เมนูแชร์เพื่อบันทึกลิงก์ ข้อความไทยหลายบรรทัด หรือทั้งสองอย่างโดยตรง การขอ Token ใหม่ใช้แทนตัวเดิมทุกเครื่อง ใช้ `/shortcut_revoke` หากทำเครื่องหาย ห้ามแชร์คำสั่งลัดที่มี Token

ดู [API และวิธีทดสอบ cURL ในเครื่อง](docs/shortcut-api.md) กับ [การเปิดใช้และย้อนกลับ](docs/DEPLOY.md#ios-shortcut) ใช้ `SHORTCUT_DISABLED=true` เพื่อปิดรับข้อมูลและหยุดออก Token ชั่วคราว โดยไม่กระทบการอ่านคลังและการเพิกถอนสิทธิ์

## ตรวจในเครื่องบน Mac

ใช้ Node ตาม .node-version, pnpm ตาม packageManager และ Google Chrome ที่ติดตั้งในเครื่องสำหรับ Playwright รันจาก root

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm exec wrangler d1 migrations apply mindcache-db --local
pnpm check
pnpm test:e2e
pnpm exec wrangler dev --local --ip 127.0.0.1 --port 8799
```

เปิด Terminal อีกหน้าที่ root แล้วรัน `pnpm smoke -- http://127.0.0.1:8799` จากนั้นกด x ใน Wrangler เพื่อหยุด เปิด /app/ ตรงจะเห็นวิธีเข้าทาง Telegram

- `pnpm check` รัน lint, TypeScript strict, unit, UI parser, สคริปต์จำลองและ D1 integration ใน Miniflare
- `pnpm build` สร้าง dist/app ด้วย Vite แล้วตรวจ Worker ด้วย Wrangler dry-run
- `pnpm test:e2e` build แล้วทดสอบ Chrome สอง viewport ด้วย Telegram จำลองและ D1 local ดูภาพ fixture ที่ test-results/
- [ตั้งค่าและเปิดใช้งาน](docs/DEPLOY.md) · [สำรองและกู้คืน](docs/RESTORE.md) · [เกณฑ์รับงานและผลทดสอบ](docs/PROGRESS.md)

## ใช้บอต

ส่ง `https://github.com/microsoft/TypeScript อ่านวันเสาร์ #dev #ภาษา` ในแชตส่วนตัว รับได้ 5 URL ต่อข้อความ รวม caption และข้อความที่ฝังลิงก์ ระวังลิงก์ส่วนตัวและข้อมูลใน query เพราะบอตเก็บ URL ต้นฉบับไว้เปิดและส่งออก

ระหว่างแก้ชื่อ หมวด หรือแท็ก หากข้อความมีลิงก์ บอตจะบันทึกลิงก์และออกจากโหมดแก้ไขเมื่อบันทึกสำเร็จ ในโหมด **โน้ต** ให้ขึ้นต้นด้วยลิงก์เพื่อบันทึกบุ๊กมาร์ก หรือพิมพ์ข้อความนำหน้าเพื่อเก็บลิงก์ในโน้ต เช่น `ที่มา https://example.com` ลิงก์ในคำบรรยายรูปหรือวิดีโอจะบันทึกเป็นบุ๊กมาร์กเสมอ

| งาน | คำสั่งและวิธีใช้ |
| --- | --- |
| เริ่มและเปิดแอป | /start, /help, /app |
| ดูคลัง | /list, /fav, /unread, /random, /stats, /search ภาษา, /folder, /tags กดชื่อรายการเพื่อดูปุ่มแก้ไข |
| แก้ไข | เลือกชื่อ หมวด แท็ก หรือโน้ต แล้วตอบภายใน 10 นาที ใช้ / คั่นหมวดย่อย เว้นวรรคระหว่างแท็ก ออกจากโหมดด้วย /cancel |
| เตือน | /remind 1 2027-01-15 20:00 ใช้วันอนาคต เวลาไทย ปัดขึ้นรอบ 5 นาที /reminders เลื่อนหรือยกเลิกได้ ปุ่มเตือนเลือกพรุ่งนี้หรืออีก 7 วัน |
| สรุปและงานอัตโนมัติ | /digest on หรือ off สรุปวันอาทิตย์ 19.00 น. /automation status, /automation off, /automation on ควบคุมงานเตือน สรุป RSS และหมดอายุ |
| ฟีด | /rss add https://example.org/feed.xml ข่าว, /rss list, /rss remove 1 เพิ่ม URL เดิมพร้อมชื่อหมวดเพื่อเปลี่ยนปลายทาง ตั้ง allowlist ก่อน |
| ดูแลลิงก์ | /check ตรวจครั้งละ 3 รายการ /expire 1 2027-12-01 ย้ายลงถังขยะเที่ยงคืนไทย /trash, /restore 1 การลบถาวรต้องยืนยันในถังขยะ |
| สำรองและ AI | /export ส่ง JSON และ CSV เป็นส่วน /ai status, /ai off, /ai auto off ดูเงื่อนไขเปิดในคู่มือ |

Mini App ใช้ปุ่มเมนูในแชต พิมพ์ / บนคีย์บอร์ดเพื่อค้นหา กดชื่อเพื่อแก้ไข ลากการ์ดลงหมวดทางซ้าย หรือเลือกหลายรายการแล้วใช้เมนูย้าย บนมือถือกดเมนูมุมซ้ายบนเพื่อดูหมวดและแท็ก เลือกหมวดแล้วกด + เพื่อเพิ่มหมวดย่อย เปิดภาพรวมเพื่อดูแนวโน้ม 30 วันและยอดกดเปิดจากแอป

## โครงสร้าง

- [api/](api/) เป็น Cloudflare Worker เริ่มที่ `api/index.ts` รับ webhook และ Cron มี REST API, Telegram Bot, D1 และงานเบื้องหลัง
- [web/](web/) เป็น Telegram Mini App ที่ `/app/` ใช้ React, Vite และ Tailwind เริ่มที่ `web/main.tsx`
- [shared/](shared/) เก็บชนิดข้อมูลบุ๊กมาร์กและกฎตรวจ URL กับข้อมูลนำเข้าที่ทั้งสองฝั่งใช้ร่วมกัน
- [migrations/](migrations/) เก็บ SQL สำหรับ D1 ส่วน [tests/](tests/) และ [scripts/](scripts/) ใช้จาก root ของโปรเจกต์

รันคำสั่ง pnpm จาก root ทั้งสองฝั่งใช้ package.json และ lockfile ร่วมกัน Wrangler รวม API และไฟล์เว็บจาก dist/app ไว้ใน Worker เดียว
