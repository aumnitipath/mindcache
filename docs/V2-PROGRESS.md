# MindCache V2 · บันทึกตรวจรับ

## แก้ P2 จาก Final Review

สาขา `fix/v2-final-review` จาก develop ในเครื่อง `f4d15f153a591956cb25338676efd493fc9d47a0` ไม่ได้ fetch ใหม่ในรอบนี้ แก้สี่ข้อใน [รายงาน](V2-FINAL-REVIEW.md) ส่วน P3 ยังไม่แก้

- **P2-1 บอตเงียบ:** [การ์ดและสรุปรายสัปดาห์](../api/integrations/telegram/transport.ts) ไม่ใส่ปุ่มลิงก์เมื่อ host ใน URL ดิบไม่มีจุด ถ้าการ์ดยังถูกปฏิเสธ บอตส่งข้อความยืนยันแบบไม่มีปุ่มแทนแล้วส่งใบถัดไปต่อ แต่ 429 และผลที่ไม่ทราบยังหยุดส่ง
- **P2-2 คิวค้าง:** [คิว](../api/jobs/queue.ts) ปิดงานที่ Worker หยุดกลางทางครบสามครั้งเป็น failed โดยไม่รันซ้ำ ใช้หนึ่งรอบ cron ในการปิด งาน export ปิดรอบและแจ้งเจ้าของครั้งเดียว ถ้ารอบเสร็จไปแล้วจะไม่แจ้งผิด ถ้า D1 ล้มตอนปิดจะลองใหม่แบบจำกัดครั้ง
- **P2-3 export:** [0007](../migrations/0007_export_revision.sql) นับ revision เฉพาะข้อมูลในไฟล์สำรอง การตรวจลิงก์ด้วย `/check` จึงไม่ทำให้รอบล้ม ข้อความในบอตแนะนำ Mini App และบอกเวลา จำนวนงานต่อส่วนยังเท่าเดิม 100 รายการยังใช้ราว 33 รอบ cron หรือ 2.8 ชั่วโมง **ข้อจำกัดที่เหลือ:** การบันทึกลิงก์ใหม่, RSS, การตั้งชื่ออัตโนมัติ, รายการหมดอายุ หรือการแก้ข้อมูลในไฟล์สำรองระหว่างนั้นยังทำให้ต้องเริ่มใหม่
- **P2-4 URL:** [ตัวตรวจ](../shared/url.ts) รับ `%` นอก UTF-8 และยังตรวจ path ที่อ่อนไหวได้ เทียบกับโค้ดเดิมด้วย URL สุ่ม 300,000 แบบ ทุก URL ที่เดิมใช้ได้ให้ key และผลตรวจเท่าเดิม

| ตรวจในสำเนาแยกที่ไม่มี `.dev.vars` | ผล |
| --- | --- |
| `pnpm check` | 157/157 เพิ่มจาก 138 |
| `pnpm build` | ผ่านแบบ dry-run, Worker gzip 89.33 KiB |
| `pnpm test:e2e` | 66/66 desktop และ mobile |
| release guards | 6/6 |
| `wrangler d1 migrations apply --local` | 0001–0007 ผ่าน รอบสองไม่มีรายการค้าง |
| อัปเกรดจาก 0006 | แถว, revision และรอบ export ที่เปิดอยู่เท่าเดิม |

เทสต์เดิมสองจุดใช้ `https://example.org/%ff` เป็นตัวอย่างลิงก์ผิด ซึ่งตอนนี้บันทึกได้ตามที่ตั้งใจ จึงย้ายไปเป็นกรณีบันทึกสำเร็จและใช้ลิงก์ที่มีชื่อผู้ใช้แทนใน E2E

**ตรวจอิสระรอบแรกที่ `b84ff23`:** test-verifier ให้ผ่านทั้งห้าเกณฑ์ code-reviewer ให้ผ่านเมื่อแก้เพิ่ม ไม่พบ P0 หรือ P1

- แก้แล้วใน `238343f` และ `2a07dc2`: ข้อความ `/export` ที่ไม่ได้บอกว่าการเพิ่มลิงก์ทำให้รอบล้ม, การตรวจ host หลังแปลงแทน URL ดิบ และรอบ export ที่ค้างเงียบเมื่อ D1 ล้มตอนปิดงาน
- รับเป็นข้อจำกัด: งาน AI ที่เจ้าของกดเองแล้ว Worker หยุดครบสามครั้งจะปิดโดยไม่มีคำตอบ และฟีดเดิมที่มีลิงก์ `%` นอก UTF-8 อาจนำเข้ารายการเก่านั้นหนึ่งครั้งหลังอัปเกรด ไม่เกิน 20 รายการต่อฟีด ทั้งสองส่วนปิดเป็นค่าเริ่มต้น
- มีมาก่อน ยังไม่แก้: ถ้า D1 ล้มตอนปิดรอบในความพยายามครั้งที่สามของงาน export ที่ไม่ได้ถูก Worker หยุด รอบยังค้างจนหมดอายุ 24 ชั่วโมงโดยไม่แจ้ง

ยังไม่ได้ตรวจ CI, Telegram จริง และ CPU จริง ไม่มีการ push, deploy หรือเปลี่ยนฐานจริง

**ย้อนกลับ:** ย้อน Worker ได้โดยคง 0007 ไว้ เพราะไม่มีตารางหรือคอลัมน์เปลี่ยน ลิงก์ที่บันทึกด้วย `%` นอก UTF-8 ยังอยู่ แต่ Worker รุ่นก่อนจะปฏิเสธเมื่อบันทึกซ้ำหรือนำเข้า

**ร่าง PR เข้า develop:** `fix: resolve the four P2 findings from the V2 final review`

- Keep the bot responding after saving links whose host has no dot, and confirm in plain text when Telegram still rejects a card
- Close jobs whose Worker stopped three times instead of reclaiming them forever, and report a stopped export once
- Add migration 0007 so only exported bookmark columns invalidate a running export. Adding bookmarks or editing exported fields still restarts it. Apply it separately through the approved migration workflow
- Accept URLs whose percent encoding is not UTF-8 without changing existing bookmark keys
- Local checks: 157/157 tests, build dry-run and 66/66 Playwright cases. Hosted CI and real Telegram are not verified


## Phase D4 · ประสิทธิภาพและงานเบื้องหลัง

สาขา `feat/v2-phase-d` ต่อจาก D3 `265b1bcc9816c6939d374dacc5c70783c519cf4f` ตรวจ [PR #4](https://github.com/aumnitipath/mindcache/pull/4) รวมเข้า develop แล้ว [CI](https://github.com/aumnitipath/mindcache/actions/runs/52846543519) ผ่านตรงกับฐาน `3ba67d097f1a80ec38a18da2e4bf8e7b563676c3` และ develop บน GitHub ก่อนเริ่ม

- [คลัง](../web/app/useLibraryData.ts) ใช้ AbortController ร่วมกับการทิ้งผลเก่า แยกข้อผิดพลาดและลองโหลดเฉพาะหมวดหรือแท็ก ปรับเมนูตามข้อมูลที่เขียน ใช้ Map สำหรับต้นไม้และเส้นทาง D3 โหลดสถิติและรายการแยกหน้าถูกต้องอยู่แล้ว
- [นำเข้าและส่งออก](../web/features/settings/transfer.ts) ตรึงชุด preview ตาม UTF-8 ของ JSON รวมซอง 131,072 ไบต์ ตรวจชุดที่เหลือเมื่อ commit ได้ 409 และให้ยืนยันใหม่ เมื่อโหลดหน้าใหม่เลือกไฟล์เดิมเพื่อตรวจข้อมูลซ้ำกับฐานโดยไม่เก็บไฟล์ใน storage แบ่ง JSON ที่ตรวจครบแล้วไม่เกิน 16,000,000 ไบต์ต่อไฟล์ ดู [วิธีกู้คืน](RESTORE.md)
- [Worker](../api/index.ts) แยกผลแต่ละงานเพื่อให้คิวทำต่อเมื่อ cron ล้ม เก็บเฉพาะชนิดงาน ประเภทข้อผิดพลาด และตัวนับ [RSS](guidelines/telegram.md) แสดงข้อจำกัด 20 ลิงก์และสถานะอ่านได้บางส่วน ตรวจการปิด automation ก่อนเขียน รายการก่อนปิดที่เขียนหรือส่งสำเร็จแล้วยังคงอยู่
- [ผลวัดและ dry-run ประวัติ](evidence/v2/perf-d4.md) วัดเทียบ 18 กรณีที่ 100, 1,000 และ 10,000 รายการ หลังเปลี่ยนดาว GET ลด 3 เหลือ 1 ที่ขนาดใหญ่สุดการเปิดคลังอ่าน 10,055 เหลือ 2,056 แถว การสุ่มอ่าน 6–11 แถว ส่วนสำรองหน้าแรกแบบเดิมอ่าน 2,049 เหลือ 139 แถว แต่ที่ขนาดเล็กสุดอ่านเพิ่ม 69 เป็น 104 แถว ไม่เพิ่ม retention หรือการลบ และไม่เปลี่ยน migration, dependency, การตั้งค่า AI หรือ fetch

### แก้สองข้อจากการตรวจ D4 หลัง `3329315`

- `27d602c` อ่านชื่อแท็ก Atom ตอนเปิดและปิดตรงกัน [เทสต์ฟีด](../tests/background.test.ts) ตรวจ 19, 20 และ 21 รายการทั้งสองรูปแบบ รวมถึง ETag การกันซ้ำและสถานะอ่านได้บางส่วนหลัง 304 ฟีดเดิมที่เคยข้ามรายการต้องรอเอกสารใหม่จากต้นทาง ไม่มีการดึงย้อนหลัง
- `5baa675` ให้ผลตรวจนำเข้าใช้ได้ครึ่งหนึ่งของเวลาเซสชันที่เหลือ โดยคงอายุเซสชันเดิม [เทสต์ API](../tests/transfer.test.ts) ตรวจขอบเวลาก่อนและตอนหมดอายุ [เทสต์เว็บ](../tests/library.spec.ts) ตรวจการยืนยันใหม่หลัง 409 และการเลือกไฟล์เดิมหลัง 401 ตาม [คู่มือกู้คืน](RESTORE.md)
- ก่อนแก้ เทสต์ฟีดและอายุผลตรวจล้มทั้งคู่ และจอมือถือไม่มีคำแนะนำหลัง 401 หลังแก้ code-reviewer และ test-verifier ตรวจสำเนาตรงกัน 160 ไฟล์ (SHA-256 ของรายการไฟล์ขึ้นต้น `ec4c923e`) ไม่พบข้อค้าง ผู้ตรวจทดสอบซ้ำด้วย SQLite จำลองเนื่องจาก sandbox จำกัด Miniflare และ Chrome
- Main ผ่าน `pnpm check` 138/138, `pnpm build` แบบ dry-run, `pnpm test:e2e` 66/66, release 6/6, smoke ในเครื่อง 4/4 และการเข้าใหม่ด้วยข้อมูลจำลอง ทั้งหมด exit 0 ลง migration เดิม 6 รายการและรันซ้ำโดยไม่มีงานเพิ่ม สำเนากู้คืนผ่าน integrity และ foreign key หลังเปิดสำเนาให้ SQLite สร้างไฟล์ประกอบได้ ไม่มีการเปลี่ยน schema หรือเขียน remote

### หลักฐานตรวจรับ D4

- FAILED ก่อนแก้ [คิวและฐาน](../tests/background.test.ts) พบ cron ล้มแล้วคิวไม่เดิน, RSS ไม่แจ้งตัดรายการและสำรองอ่านหมวดทั้งหมด ส่วน [เว็บ](../tests/library.spec.ts) โหลดเมนูซ้ำ แยกการลองใหม่ไม่ได้และไม่ตรวจผลหมดอายุซ้ำ ทดสอบก่อนแก้ SQL ครั้งแรกยังอ่าน 1,036 แถวใน fixture หมวด 1,000 แถว จึงปรับให้ใช้ rowid และแก้ลำดับ bind จุดสุ่มที่ทำให้ผลว่าง
- PASSED ตรึง SHA-256 รายการไฟล์ 160 ไฟล์รอบแรก `499e3d59` และรอบแก้ 1 `51807e21` ตรวจซ้ำก่อนและหลังตรงกัน code-reviewer (Astra High) พบ P2 สองข้อ จำลองให้ล้มก่อนแก้ทั้งคู่ แล้วปิดครบเมื่อทดสอบการปิด automation คั่นก่อนย้ายลงถังขยะและฟีด 20 → 21 → 200 ซ้ำ → 304 ไม่พบ P0–P3 ค้าง
- PASSED test-verifier (Sol บทบาท Medium) ตรวจ diff, CI, ผลวัด, ภาพมือถือและเดสก์ท็อป และการกู้คืน รัน build แยกและยืนยัน P2 ทั้งสองด้วย SQLite ในหน่วยความจำและบริการจำลอง ก่อนแก้ 0/2 หลังแก้ 2/2 การรันซ้ำเฉพาะใน sandbox ของผู้ตรวจติดข้อจำกัด IPC, localhost และ Chrome จึงตรวจผลเต็มจาก Main ประกอบ
- PASSED Main บนสำเนาแยก `pnpm install --frozen-lockfile --offline`, `pnpm check` รอบแรก 134/134 รอบแก้ 136/136 รวม [ภาษาไทยเต็มเพดานและนำเข้าไฟล์แยก](../tests/transfer.test.ts) และ [upgrade/recovery](../tests/upgrade.test.ts), `pnpm build` แบบ dry-run, `pnpm test:e2e` 66/66 ทั้งสองรอบ, `node --test .github/release.test.mjs` 6/6, `pnpm exec wrangler d1 migrations apply mindcache-db --local` 6 ไฟล์และรันซ้ำไม่มีค้าง, `pnpm smoke -- http://127.0.0.1:8842` 4/4, `git diff --check` และตรวจลิงก์ในเอกสาร ทุกชุดที่ระบุผ่าน exit 0 สำเนารอบแก้ต่างจากรายการที่ผู้ตรวจได้รับเฉพาะการปรับเวลาวัด Cron ซ้ำในรายงาน
- PASSED สำเนาแยกก่อน commit งานเบื้องหลังผ่าน typecheck, build และ 9 เทสต์ การอ่านข้อมูลฝั่ง Worker ผ่าน typecheck, build และชุด background 6 เทสต์หลังแก้ หน้าคลังผ่าน typecheck, build และ E2E เฉพาะจุด 6/6 ส่วนการถ่ายโอนข้อมูลผ่านพร้อมชุดเต็มข้างต้น
- NOT RUN สำหรับ Telegram บนอุปกรณ์จริงและ CI ระยะไกลของ Phase D ยังไม่มี PR URL หรือ merge SHA ของ Phase D ผลตรวจจาก HEAD และ SHA สุดท้ายระบุในรายงานส่งมอบ

ตรวจ hash ของ Git index และ tree หลัง commit ตรงสำเนาทีละชุด ได้แก่ `90f7304` งานเบื้องหลัง, `bcb4769` คิวรีและผลวัด, `9eba6cd` การโหลดคลัง และ `5baf103` การนำเข้าและสำรอง ตามด้วย commit คู่มือและบันทึกผล

### ร่าง PR รวม Phase D เข้า develop

**เพิ่ม Quick Capture การค้นหาและรายการกลับมาอ่าน พร้อมลดงานซ้ำในคลังและแยกผล Cron**

D1 เพิ่มการบันทึกในคำขอเดียวโดยไม่เขียนทับรายการเดิมหรือกู้ถังขยะเอง D2 จัดอันดับการค้นหา เลือกค้นในสรุปและดูรายการที่เกี่ยวข้อง D3 แนะนำรายการยังไม่อ่านอายุเกิน 7 วันโดยไม่ส่งแจ้งเตือน D4 ลดการอ่านซ้ำ รองรับไฟล์สำรองหลายส่วนและป้องกันงานเบื้องหลังขัดขวางกัน ใช้สิทธิ์เจ้าของเดิมทุกช่องทางและไม่ต้องเปิด AI

ผลทดสอบและข้อจำกัดอยู่ด้านบน การค้นข้อความย่อยยังมีต้นทุนตามจำนวนรายการ การสุ่มอาจไม่เท่ากันเมื่อ ID ขาดช่วง ฟีดที่เปลี่ยนเร็วอาจข้ามลิงก์ และตัวอย่างนำเข้า 10,000 รายการเกินโควตาเขียนต่อวัน หากต้องย้อนให้ใช้เว็บและ Worker จาก develop ก่อน Phase D พร้อมกัน เปิดหน้าค้นหาใหม่และรอเมนู cursor เก่าหมดอายุ คงฐานเดิมไว้ Worker เดิมอ่าน [สถานะฟีด](guidelines/database.md) เป็นเริ่มแล้วได้

รอเจ้าของตรวจและอนุมัติ `APPROVE PR CURRENT` ก่อน push หรือเปิด PR ตรวจ Actions และ integrations ซ้ำก่อนเขียน remote การ merge และ deployment ต้องอนุมัติแยก

## Phase D3 · กลับมาอ่าน

สาขา `feat/v2-phase-d` เริ่มจาก D2 `e537ca6a03c9fe3e1c311d16f9e0e781d87f208a` ฐาน develop `3ba67d097f1a80ec38a18da2e4bf8e7b563676c3` ยืนยัน [PR #4](https://github.com/aumnitipath/mindcache/pull/4) รวมแล้วและ [CI หลังรวม](https://github.com/aumnitipath/mindcache/actions/runs/52846543519) ผ่าน ตรึงโค้ดและเทสต์ 15 ไฟล์ (แก้ 11 ใหม่ 4 ไม่มี staged diff) ก่อนเขียนเอกสาร SHA-256 ของ manifest 155 ไฟล์ `0b60bd5151de3df4c051147e7aec84cc510e761bb5525e4a87c216d9148a2bfc`

- [API](guidelines/backend.md) เพิ่มตัวเลือก rediscovery=1 สำหรับหน้าแรกของคลัง คัด 1–3 รายการเก่าที่สุดของเจ้าของที่ยังไม่อ่านและไม่อยู่ในถังขยะ เกณฑ์คือเกิน 7 วันเต็ม ณ เวลาเดียวกันในไทย เรียง ID น้อยก่อนเมื่อบันทึกพร้อมกัน หากไม่มีรายการที่เข้าเกณฑ์จะไม่แสดงส่วนนี้
- [Mini App](guidelines/frontend.md) ซ่อนและแสดงได้ในเซสชันปัจจุบัน ใช้ตัวเปิดลิงก์ร่วมกับ D2 และแสดงข้อความจาก Shortcut ในหน้าเดิม การเปิดลิงก์บันทึกเฉพาะ opens ไม่เปลี่ยน is_read หรือ version ไม่มีคำแจ้งเตือนเพิ่ม ไม่แก้ digest, Cron, AI, fetch, schema, dependency หรือ configuration
- ก่อนเริ่ม D3 ชุดเดิมที่ HEAD ของ D2 ผ่าน pnpm check 124/124 และ Playwright 56/56 ในสำเนาแยก เมื่อลองเทสต์ D3 ใหม่กับ D2 พบว่าค่าตัวเลือกผิดรูปยังคืน 200 และหน้าแรกยังไม่มีส่วนกลับมาอ่าน หลังพัฒนา [เทสต์ D1 และ API](../tests/rediscovery.test.ts) ครอบคลุมไม่มีแท็ก ข้ามเดือนจาก 29 ก.พ. ค่าก่อนและหลังขอบ 1 ms ครบ 7 วันพอดี เจ้าของอื่น ถังขยะ และคำสั่งเสริมล้มเหลว [เทสต์กับ Worker](../tests/app.spec.ts) และ [ชุดจำลอง](../tests/library.spec.ts) ตรวจวันที่ไทย ปุ่มซ่อน การเปิด การกรอง URL และการล้างผลเมื่อเปลี่ยนหน้า ค้นหา หรือโหลดใหม่

### ผลวัด D3 ในเครื่อง

ใช้ [fixture สมมติ](../tests/benchmark.ts) ในสำเนาชั่วคราวบน Node 22.22.3 และ Miniflare เลื่อนเวลาบันทึกย้อนหลัง 8 วัน เทียบหน้าแรกเมื่อปิดและเปิดตัวเลือก อุ่น 3 รอบ วัด 20 รอบต่อกรณี รวมการตรวจ session ในคำขอ GET bookmarks หนึ่งครั้ง ขณะมีงานอื่นร่วมเครื่อง

| ขนาดคลัง | แถวอ่าน ปิด → เปิด | p50 / p95 ปิด (ms) | p50 / p95 เปิด (ms) |
| ---: | ---: | ---: | ---: |
| 100 | 49 → 52 | 21.9 / 24.7 | 36.3 / 51.0 |
| 1,000 | 49 → 52 | 23.3 / 29.2 | 33.6 / 51.6 |
| 10,000 | 49 → 52 | 27.0 / 42.2 | 38.0 / 47.1 |

[แผน SQL](../tests/upgrade.test.ts) ใช้ unread โดยไม่เรียงในตารางชั่วคราว จำนวนครั้งเรียก D1 เปลี่ยนจาก 2 เป็น 3 เขียน 0 แถว ไม่เพิ่ม HTTP หรือการเรียกบริการภายนอก หากเปิดหน้าแรกวันละ 20 ครั้งและได้ครบครั้งละ 3 รายการ ประมาณว่าอ่านเพิ่ม 60 แถวต่อวัน ยังไม่รวมการกดเปิดลิงก์หรืองานอื่น ตัวเลขเวลาเป็นเวลารวมในเครื่อง ยังไม่ได้วัด CPU ของ Worker หรือโควตาจริง ขนาด gzip เปลี่ยนจาก 81.51 เป็น 81.86 kB สำหรับ JS หลัก จาก 5.09 เป็น 5.27 kB สำหรับ CSS และจาก 87.54 เป็น 87.78 KiB สำหรับ Worker

### หลักฐานตรวจรับ D3

- PASSED exit 0 สำหรับ pnpm install --offline --frozen-lockfile, pnpm check 128/128 ไม่มี skip, pnpm build แบบ Wrangler dry-run, pnpm test:e2e 58/58, release guards 6/6, ตรวจ migration เทียบ develop และ git diff --check ตรวจภาพ 390×844 และ 1366×900 ทั้งสองธีม ชื่อไทยยาวยังเห็นเลขรายการและไอคอนเปิดลิงก์ พบคำเตือนเดิมจาก lucide-react ตอน build
- PASSED exit 0 สำหรับ local D1 ครบ 6 migrations รอบสองไม่มีงานค้าง foreign_key_check ว่างและ SQLite integrity_check ได้ ok ชุดหลักรวมการกู้คืนและ rollback จำลอง pnpm smoke ผ่าน 4 จุดบน loopback
- PASSED exit 0 สำหรับ API ใหม่กับเว็บ D2 ในสำเนาแยก pnpm check 128/128, pnpm build, pnpm test:e2e 56/56, release guards, local migrations และ smoke
- ผลตรวจอิสระรอบแรกพบ P3 สองข้อ แก้ในรอบที่ 1 โดยรอให้รายการโหลดเสร็จก่อนตรวจผลรีเฟรชซ้ำ และจัดลิงก์ชิดด้านบนของแถว เมื่อขยายข้อความข้างกันบน desktop เทสต์ก่อนแก้พบพื้นที่กดสูงจาก 65 เป็น 141 px หลังแก้สูงเท่าเดิม ทดสอบเพิ่มในสำเนาชั่วคราวด้วยข้อความ 90 บรรทัด ก่อนแก้คลิกพื้นที่ว่างใต้วันที่แล้วเปิดลิงก์ หลังแก้ไม่เปิดและไม่บันทึก opens
- PASSED ผู้รีวิวโค้ดตรวจซ้ำแล้วปิด P3 ทั้งสองข้อ ไม่มี P0–P3 ค้าง ผู้ทดสอบอิสระยืนยัน hash ทั้ง 155 ไฟล์ ตรวจผล Main และภาพ D3 ทั้ง 6 ภาพ รัน TypeScript, build และ Biome ผ่าน รอบแรกทดสอบ Hono กับ SQLite ในหน่วยความจำผ่าน 4 กลุ่มและทดสอบกู้คืนอีก 1 กลุ่ม ส่วน API และฐานข้อมูลไม่เปลี่ยนในรอบแก้
- BLOCKED เฉพาะการรันครบชุดซ้ำใน sandbox ผู้ทดสอบอิสระ รอบแรก tsx IPC, Miniflare, loopback และ Chrome ถูกปฏิเสธสิทธิ์ (exit 1) รอบแก้ Chrome เริ่มไม่ได้ทั้ง 4 กรณีที่เลือก (exit 1) และ pnpm lint ในสำเนานั้นออก 254 เรียก Biome โดยตรงด้วยอาร์กิวเมนต์เดียวกันผ่านทั้ง 93 ไฟล์ (exit 0)
- NOT RUN สำหรับ Telegram บนอุปกรณ์จริงและ CI ระยะไกลของ D3 ยังไม่มี PR URL หรือ merge SHA ของ Phase D

**ร่างส่วน D3 สำหรับ PR รวม Phase D** — เพิ่ม “กลับมาอ่าน” ในคลังโดยขอข้อมูลเสริมผ่าน session เดิม ใช้ดัชนี unread และกฎเวลาไทย เปิดลิงก์หรืออ่านข้อความได้โดยคงสถานะอ่าน ผลทดสอบและต้นทุนอยู่ด้านบน ตัวเลือกซ่อนมีผลเฉพาะการแสดงผล การเปิดหน้าแรกยังเรียกข้อมูลเสริมแม้พับอยู่ หากย้อนกลับใช้เว็บและ API รุ่น D2 ได้โดยคงฐานเดิม

บันทึกในเครื่อง `02b574a` สำหรับ API พร้อม regression และ `69e13fd` สำหรับ Mini App พร้อม E2E ทั้งสอง commit ตรงกับสำเนาที่ทดสอบ ระบุ SHA สุดท้ายพร้อมผลตรวจจาก HEAD ในรายงานส่งมอบ ขั้นถัดไปรอเจ้าของตรวจ D3 และอนุมัติ START D4 แยก ยังไม่ push หรือเปิด PR จนผ่าน D4 และได้รับอนุมัติ

## Phase D2 · ค้นหาและรายการที่เกี่ยวข้อง

สาขา `feat/v2-phase-d` ต่อจาก D1 `1e64ec5252f30f76f7fc42d62e77f66618ffecf0` ฐาน develop `3ba67d097f1a80ec38a18da2e4bf8e7b563676c3` ตรวจ [PR #4](https://github.com/aumnitipath/mindcache/pull/4) และ [CI หลังรวม](https://github.com/aumnitipath/mindcache/actions/runs/52846543519) ผ่าน ตรึงโค้ดและเทสต์ 14 ไฟล์ (แก้ 11 ใหม่ 3 ไม่มี staged diff) ก่อนบันทึกเอกสารด้วย manifest SHA-256 ของ 151 ไฟล์ `e180d924da93d4a1f2072443fb7c5912bfcfb215b929c87027d91eb84a7158de`

- [API](guidelines/backend.md) และ Telegram จัดอันดับคำค้นและแบ่งหน้าครั้งละ 10 รายการ คงเลขหน้า REST และเมนู Telegram เก่า [Mini App](guidelines/frontend.md) ให้เลือกค้นสรุปที่บันทึกไว้แล้ว และแสดงเหตุผลของรายการเกี่ยวข้องสูงสุด 3 รายการโดยไม่เรียก AI หรือดึงข้อมูลจากเว็บ
- ก่อนแก้ ชุด D1 ผ่าน 117/117 และ Playwright 54/54 บนสำเนาแยก เทสต์ใหม่ล้มตามคาดเพราะเรียงตาม ID อย่างเดียว ไม่มีตัวเลือกสรุป และ related คืน 404 ตรวจซ้ำด้วย [เทสต์การค้น](../tests/search.test.ts) และ [E2E](../tests/app.spec.ts)
- แผน SQL รุ่นแรกเลือกสแกนรายการทั้งหมดในการเชื่อมตาราง [เทสต์แท็กยอดนิยม](../tests/upgrade.test.ts) ล้มเมื่ออ่าน 130,107 แถวจาก 10,000 รายการ หลังบังคับลำดับด้วย CROSS JOIN เริ่มจาก ID ที่คัดไว้ก่อนค้นด้วย primary key เทสต์ผ่านเกณฑ์อ่านต่ำกว่า 500 แถวพร้อมใช้ทั้ง by_tag และ folder_items
- แก้ตามผลตรวจอิสระรอบแรกสองกรณี มีเทสต์ล้มก่อนแก้และผ่านหลังแก้ทั้งคู่ [เมนู Telegram V1](../tests/retry.test.ts) ที่ใช้ offset เคยคืน ID 2 ซ้ำแทน 1 ให้คงลำดับ ID ต่อไป ส่วน [รายการที่เกี่ยวข้อง](../api/modules/bookmarks/related.ts) เคยคืนผลว่างเมื่อ 13 รายการล่าสุดอยู่ในถังขยะ ให้กรองสถานะและเจ้าของก่อนจำกัดแยกตามแหล่ง จึงได้ ID 2 และ 3 ครบ

### ผลวัด D2 ในเครื่อง

ใช้ข้อมูลสมมติจาก [benchmark](../tests/benchmark.ts) ในสำเนาชั่วคราวบน Node 22.22.3 กับ Miniflare อุ่น 3 รอบ วัด 20 รอบต่อกรณี รวมตรวจ session ต่อคำขอ HTTP 1 ครั้ง เรียก D1 2 ครั้ง เขียน 0 แถว ไม่มีคำขอภายนอก วัดก่อนและหลังคนละรอบ ขณะมีงานอื่นรันร่วมเครื่อง ไม่ได้วัด CPU ของ Worker

| ขนาดคลัง | ค้นพบ เดิม → ใหม่ (แถว) | ไม่พบ เดิม → ใหม่ (แถว) | ค้นรวมสรุป (แถว) | เกี่ยวข้อง ID 10 (แถว) |
| ---: | ---: | ---: | ---: | ---: |
| 100 | 302 → 444 | 301 → 438 | 444 | 344 |
| 1,000 | 2,716 → 4,440 | 3,001 → 4,353 | 4,440 | 417 |
| 10,000 | 2,716 → 43,680 | 30,001 → 43,503 | 43,688 | 417 |

ที่ 10,000 รายการ p50/p95 (ms) เมื่อค้นพบเปลี่ยนจาก 20.3/22.6 เป็น 34.3/45.3 ค้นไม่พบจาก 24.6/25.7 เป็น 37.1/47.1 เปิดค้นสรุปในหน้าแรก 34.0/46.0 และรายการเกี่ยวข้อง 18.8/20.6 การค้นชื่อแท็กยอดนิยมด้วย q อ่านเพิ่มจาก 93 เป็น 49,074 แถว เพราะลำดับใหม่ต้องตรวจทุกแถวที่ผ่านตัวกรองและเรียงอันดับก่อนตัดหน้า ดู [ข้อจำกัด](guidelines/performance.md) ขนาด gzip ของ JS หลักเปลี่ยนจาก 81.23 เป็น 81.51 kB และ Worker จาก 86.17 เป็น 87.54 KiB

หากค้นไม่พบ 10 ครั้งและเปิดรายละเอียด 20 ครั้งต่อวันในคลังตัวอย่าง 10,000 รายการ ประมาณ 443,370 แถวอ่านต่อวันเฉพาะสองเส้นทางนี้ รวมกับกรณีปกติเดิมใน [แบบประมาณการ Phase A](evidence/v2/perf-a.md) โดยแทนที่การค้นไม่พบเดิม ได้ประมาณ 811,553 แถวอ่านและ 915 แถวเขียน รวม Cron 288 รอบ การนำเข้า 10,000 รายการเดิมยังมีความเสี่ยงเกินงบเขียนตาม [ราคา D1](https://developers.cloudflare.com/d1/platform/pricing/) ไม่ได้ตรวจโควตาบัญชีจริง

### การตรวจรับและร่าง PR สำหรับรวม Phase D ภายหลัง

- PASSED exit 0 บนสำเนาเต็มหลังแก้สำหรับ pnpm install --offline --frozen-lockfile, pnpm check 124/124 ไม่มี skip, pnpm build (Wrangler dry-run), pnpm test:e2e 56/56, release guards 6/6 และ git diff --check ตรวจภาพ 390×844 และ 1366×900 พบคำเตือนเดิมจาก lucide-react ตอน build
- PASSED exit 0 สำหรับ local D1 ทั้ง 6 migrations รอบสองไม่มีงานค้าง ตรวจ foreign_key_check ว่างและ SQLite integrity_check ได้ ok รวม upgrade, recovery และ rollback จำลองในชุดหลัก pnpm smoke ผ่าน 4 จุดด้วย Wrangler บน loopback
- ทดสอบแยก API กับเว็บเดิม รอบก่อนแก้ Chrome ปิดระหว่างตรวจปุ่มมือถือ 53/54 รอบหลังแก้รันใหม่ทั้งชุดผ่าน 54/54 และ pnpm check 124/124, build, release guards, smoke, migration ในสำเนานั้นผ่าน exit 0
- ผู้รีวิวโค้ดตรวจซ้ำแล้วไม่พบ P0–P3 ค้าง ผู้ทดสอบอิสระตรวจ hash ก่อนและหลัง ตรวจ lint, TypeScript, build, release guards 6/6 และรัน SQL ของโค้ดจริงด้วย SQLite ในหน่วยความจำ 3 กลุ่มผ่าน รวมกรณีข้ามถังขยะ 3,009 แถว ส่วนการรันชุดเต็มซ้ำของผู้ทดสอบติด sandbox (tsx IPC, Miniflare, Chrome และ loopback ถูกปฏิเสธด้วย EPERM, exit 1) จึงตรวจผลชุดเต็มและภาพจากสำเนาหลักที่ hash ตรงกันด้วย
- Codex Security Diff Scan ชุดหลังแก้ `afc77773-35df-4beb-9024-52b7040c16f3` เสร็จแล้ว 0 findings ครอบคลุม diff ของโค้ดและเทสต์ 14 ไฟล์ หลังกลับมาทำงานต่อปลั๊กอินไม่ยอมใช้ประวัติ checkout เดิม จึงสแกนสำเนา Git ในเครื่องที่มี HEAD, diff และ manifest เดียวกัน ตรวจรายงานที่สร้างแล้ว ไม่รวมเอกสารที่เขียนภายหลัง
- ทดสอบเสริมในสำเนาชั่วคราวผ่าน 2/2 เมนู V1 ที่มี 21 ผลลัพธ์กดจากหน้า 2 ไป 3 ได้ครบ ส่วน related ที่ต้นทางมี 20 แท็กในคลัง 10,000 รายการ อ่าน 3,799 แถวเมื่อไม่มีรายการลบ เทียบกับ 47,900 แถวเมื่อ 9,000 รายการล่าสุดอยู่ในถังขยะ ตัวเลขนี้วัดเฉพาะ SQL แนะนำให้เผื่อโควตาสำหรับการข้ามแถวที่ลบ
- NOT RUN สำหรับ Telegram และอุปกรณ์จริง รวมถึง CI ของ D2 ยังไม่มี PR URL หรือ merge SHA ของ Phase D ไม่มี migration หรือ dependency ใหม่ ไม่เปลี่ยน configuration, AI หรือ fetch

**ร่างส่วน D2 สำหรับ PR รวม Phase D** — จัดอันดับผลการค้นหาและแสดงรายการที่มีแท็กหรือหมวดร่วมกันใน Mini App เพิ่มการค้นในสรุปแบบเลือกเปิด ใช้การตรวจ session เดิมและข้อมูลที่มีอยู่ใน D1 ผลการทดสอบและต้นทุนอยู่ด้านบน หากย้อนโค้ดกลับ D1 ให้เปิดหน้าค้นหาใหม่และรอเมนูที่ใช้ cursor แบบใหม่หมดอายุภายใน 10 นาที คง schema และข้อมูลเดิม

บันทึกในเครื่อง `3efdbd3` สำหรับ API และ regression กับ `4e6555c` สำหรับ Mini App และ E2E ตรวจ tree ทั้งสองชุดตรงสำเนาที่ทดสอบ ระบุ SHA ของเอกสารและผลตรวจซ้ำจาก HEAD ในรายงานส่งมอบ ขั้นถัดไปรอเจ้าของตรวจ D2 และอนุมัติ START D3 แยก ยังไม่ push หรือเปิด PR จนผ่าน D4 และได้รับอนุมัติ

## Phase D1 · Quick Capture

สาขา `feat/v2-phase-d` จาก develop `3ba67d097f1a80ec38a18da2e4bf8e7b563676c3` หลัง [PR #4](https://github.com/aumnitipath/mindcache/pull/4) รวมงานแก้ Phase C แล้ว [CI ของ merge commit](https://github.com/aumnitipath/mindcache/actions/runs/52846543519) ผ่าน ขั้น release ถูกข้าม

- [API](guidelines/backend.md) เพิ่ม `POST /api/bookmarks` ใช้ session เดิม ตรวจสิทธิ์ซ้ำใน batch ส่งผล added, duplicate หรือ trashed พร้อม id และ version คงโน้ต แท็กและสถานะเมื่อซ้ำ ไม่มี migration หรือ dependency ใหม่
- [ฟอร์มเพิ่มลิงก์](guidelines/frontend.md) ใช้คำขอเดียวเมื่อเว้นชื่อ ถ้าตั้งชื่อยังใช้ import เพื่อเก็บชื่อพร้อมลิงก์โดยไม่เพิ่มฟิลด์นอกสัญญา D1 ฟิลด์ note, tags และ folder_id เป็นตัวเลือกฝั่ง API แบบฟอร์มเดิมยังมีเฉพาะลิงก์และชื่อ
- iPhone ใช้ Share เข้า Telegram หรือ [Shortcut เดิม](shortcut-api.md) ต่อไป ไม่เพิ่มอุปกรณ์หรือเส้นทาง /capture/v1 ซึ่งเป็นตัวเลือกแยก ขอบเขตครั้งนี้ไม่รวม D2–D4

### หลักฐานในเครื่อง

ตรึง base และ HEAD ก่อน commit ที่ `3ba67d0` ไม่มี staged diff ตรวจไฟล์แก้ 9 ไฟล์และ [เทสต์ใหม่](../tests/capture.test.ts) รวมใน manifest SHA-256 ของ 148 ไฟล์ `6bf9687a69329acddf69dc24b84fc27da35d84e7fa9a087f658a2773e894184a` ก่อนเพิ่มบันทึกนี้

| รายการ | ผล |
| --- | --- |
| ก่อนแก้ | PASSED ชุดเดิม 107/107 และ Playwright 54/54 จากนั้น FAILED ตามคาด เทสต์ใหม่ 5 ข้อได้ 404 และ [ฟอร์ม](../tests/app.spec.ts) ส่ง import สองครั้ง |
| หลังแก้ | PASSED exit 0 สำหรับ pnpm check 115/115 ไม่มี skip, pnpm build แบบ dry-run, pnpm test:e2e 54/54 ทั้งสอง viewport, release guards 6/6 และ git diff --check |
| ฐานและ smoke | PASSED ติดตั้ง 6 migrations บน local D1 รันซ้ำไม่มีงานค้าง ทดสอบ upgrade และ recovery ในชุดหลัก foreign_key_check ว่าง Wrangler ปฏิเสธ integrity_check ด้วย SQLITE_AUTH จึงตรวจไฟล์ local ด้วย SQLite แบบอ่านอย่างเดียวได้ ok และ pnpm smoke ผ่าน 4 จุด |
| ตรวจอิสระ | PASSED ผู้ตรวจโค้ดไม่พบ P0–P3 ค้างหลังแก้ ผู้ทดสอบตรวจ manifest, รัน lint, typecheck, build, release guards และ SQLite แยกเอง ส่วนการรันชุดเต็มซ้ำใน sandbox ติด IPC, Chrome และ loopback จึงตรวจ log และภาพจากสำเนาหลักที่ hash ตรงกัน |

แก้หลังตรวจอิสระ 1 รอบ ยืนยันด้วยเทสต์ที่ล้มก่อนแก้ 4 กรณี แล้วผ่านชุด capture 8/8

- P2 จำกัดชื่อโดเมนที่สร้างอัตโนมัติให้ส่งออกและกู้คืน JSON v1 ได้ ทดสอบโดเมนยาว 250–253 ตัวและ URL เต็มผ่าน [ตัวอ่านไฟล์](../web/features/settings/import.ts) และ merge เข้าอีกฐาน
- P3 ปฏิเสธ UTF-8 ผิดรูปเฉพาะ Quick Capture และทดสอบอักษรไทยที่แบ่งหลาย chunk
- P3 [งาน metadata](../api/jobs/metadata.ts) สร้างหมวดตามกฎและแก้รายการใน batch เดียว ตรวจล็อกและถังขยะตอนเขียน ป้องกันหมวดว่างเมื่อเลือกหมวดเองหรือย้ายรายการระหว่างรอ

ทดสอบคำขอพร้อมกัน การถอน session ระหว่างส่งข้อมูล หมวดต่างเจ้าของ หมวดซ้อน การล็อกหมวดเมื่อรับ metadata การย้อนทั้งชุดเมื่อคิวล้ม และลิงก์ในถังขยะ ตรวจภาพคลังจำลองบนมือถือและเดสก์ท็อป ไม่ได้ทดสอบกับ Telegram หรืออุปกรณ์จริง

### เปรียบเทียบการเพิ่มลิงก์แบบไม่ตั้งชื่อ

ใช้ seed และการนับ D1 จาก [benchmark](../tests/benchmark.ts) ในสำเนาชั่วคราว เพิ่มกรณี URL ใหม่ใน Inbox ไม่มีแท็ก เปรียบเทียบ import เดิมกับ capture ภายใต้ session ที่เปิดแล้ว ปิด AI และ fetch อุ่น 3 รอบ วัด 20 รอบต่อกรณีด้วย Node 22.22.3 และ Miniflare มีชุดทดสอบอื่นรันร่วมเครื่อง เวลานี้ไม่ใช่ Worker CPU

| ขนาดคลัง | แถวอ่านเดิม / ใหม่ | แถวเขียนเดิม / ใหม่ | p50 เดิม / ใหม่ (ms) | p95 เดิม / ใหม่ (ms) |
| ---: | ---: | ---: | ---: | ---: |
| 100 | 27 / 14 | 16 / 12 | 90.6 / 47.5 | 132.7 / 72.1 |
| 1,000 | 117 / 14 | 16 / 12 | 85.5 / 45.4 | 122.1 / 64.3 |
| 10,000 | 1,017 / 14 | 16 / 12 | 83.2 / 37.6 | 107.8 / 40.6 |

คำขอ HTTP ลดจาก 2 เหลือ 1 และเรียก D1 จาก 7 เหลือ 2 ครั้ง การส่งซ้ำแบบไม่ระบุหมวดอ่าน 13 แถว เขียน 0 แถวในตัวอย่างทั้งสามขนาด JS เริ่มต้นหลัง gzip เพิ่มจาก 81.15 เป็น 81.22 kB ส่วน Worker จาก 86.53 เป็น 87.27 KiB หากเพิ่ม 5 ลิงก์ต่อวันแบบเดียวกันจะอ่านประมาณ 70 แถว เขียน 60 แถว เฉพาะการบันทึก ไม่รวมการโหลดคลังซ้ำและงานอื่น ดู [ราคา D1](https://developers.cloudflare.com/d1/platform/pricing/) และ [ข้อจำกัด Worker](https://developers.cloudflare.com/workers/platform/limits/) ยังไม่ได้วัดโควตาจริง

### สถานะส่งมอบ

- `d9ba0ce feat(api): capture bookmarks atomically under the Mini App session`
- `fc2b96f feat(web): save untitled links in one request and distinguish trash`

ตรวจ tree ของทั้งสอง commit ตรงสำเนาที่ผ่าน pnpm check 115/115, build และ Playwright 54/54 รวมกรณี API ใหม่กับเว็บเดิม บันทึก SHA และผลตรวจจาก HEAD หลัง commit เอกสารในรายงานส่งมอบ

**ร่างสำหรับ PR รวม Phase D** เพิ่ม Quick Capture แบบคำขอเดียวใน Mini App ตรวจเจ้าของและ session ใน D1 batch ป้องกันการเขียนทับและการกู้คืนโดยไม่ตั้งใจ รักษาการตั้งชื่อและสิทธิ์ของ Shortcut ถ้าต้องย้อน ให้นำ Mini App รุ่นเดิมกลับก่อนหรือพร้อม Worker รุ่นเดิม ข้อมูลยังใช้ schema เดิมได้

**ขั้นต่อไป** รอเจ้าของตรวจ D1 และสั่ง `START D2` บนสาขาเดิม PR ของ D เปิดหลัง D4 และอนุมัติแยกเท่านั้น PR URL, CI ของสาขา D และ merge SHA ยังไม่มี (NOT RUN) ไม่มีการ push หรือเปลี่ยนระบบจริง

## Phase C · Mini App Redesign

สาขา `feat/v2-phase-c` เริ่มจาก `9fd2ca81a647037dc092cef8f170f2e3284f28ff` ตรงกับ develop บน GitHub หลัง [PR #2](https://github.com/aumnitipath/mindcache/pull/2) รวม Phase B แล้ว [CI ของ merge SHA](https://github.com/aumnitipath/mindcache/actions/runs/52788334817/job/163394764321) ผ่าน เจ้าของอนุมัติการพัฒนาและ commits ในเครื่องสำหรับ Phase C

- [หน้าคลังและรูปแบบ](guidelines/ui-design.md) เน้นค้นหา มือถือเริ่มที่ List เดสก์ท็อปมี sidebar 232px และ Grid 2–3 คอลัมน์ เปิดรายละเอียดด้วยชื่อ เปิดเว็บและสลับโปรดจากปุ่มแยก เลือกหลายรายการด้วย checkbox และลากย้ายบนเดสก์ท็อปได้
- [การทำงานฝั่งเว็บ](guidelines/frontend.md) เพิ่ม sheet ที่คืนโฟกัส ใช้ Escape และ Telegram BackButton เมื่อรองรับ เก็บ draft เมื่อชน version และแยกสถานะคลังว่าง ผลค้นหาว่าง การเชื่อมต่อล้มเหลว และเซสชันหมดอายุ โหลด Settings, Dashboard และสถิติเมื่อเปิดหน้า
- เพิ่มลิงก์ใน Inbox ผ่าน preview และ commit ของ `POST /api/import` เดิม ลิงก์ซ้ำไม่เปลี่ยนชื่อหรือ version ของรายการเดิม เลิกทำผูกกับเวอร์ชันหลังย้ายลงถังขยะ รายการที่ถูกเขียนทับจากอีกไคลเอนต์จะชน version guard ก่อนกู้คืน ในชุดแรกเก็บเฉพาะค่า List/Grid ใน localStorage
- ขอบเขตคือ React, CSS, regression tests และคู่มือ UI/API client ที่เกี่ยวข้อง ใช้ owner/session, CSP, schema, API และ dependencies เดิม หากต้องย้อน ให้ย้อนเฉพาะ assets ของ Mini App ไปยังรุ่นก่อนหน้า ข้อมูลที่เพิ่มหรือแก้ยังเปิดจากรุ่นเดิมได้

### ปรับหน้าตาตามคำขอเพิ่มเติมหลังตรวจรับ Phase C

ต่อจาก `d9e4480` ใช้ธีมมืดเป็นค่าเริ่มต้น จัดช่องค้นหาและตัวกรองในแผงเดียวกับชื่อคลัง ใช้เส้นคั่นระหว่างรายการบนมือถือ และเพิ่มตัวเลือกธีมในตั้งค่า เก็บ `mindcache-appearance` เพิ่มจาก `mindcache-layout` เพื่อจำสีที่เจ้าของเลือกตาม [คู่มือหน้าจอ](guidelines/ui-design.md) หากปิด storage การเลือกมีผลเฉพาะเซสชันนี้

### ผลวัดในเครื่องของชุดแรก

เทียบชุด request ตาม [Playwright](../tests/library.spec.ts) ผ่าน Worker จริงใน Miniflare ด้วย fixture จาก [benchmark](../tests/benchmark.ts) อุ่น 3 รอบและวัด 20 รอบต่อกรณี ตัวเลขไม่รวมการเปิด session และการดาวน์โหลด static assets การเพิ่มลิงก์วัดเฉพาะ preview กับ commit การเปิดภาพรวมวัดแยกจากหน้าคลัง

| จำนวนรายการ | เปิดคลัง Phase B → C | แถวอ่านตอนเปิดคลัง | เวลา p50 ในเครื่อง | เปิดภาพรวม | เพิ่มลิงก์ แถวอ่าน / เขียน |
| --- | ---: | ---: | ---: | ---: | ---: |
| 100 | 4 → 3 requests | 752 → 154 | 97.9 → 52.1 ms | 598 แถวอ่าน | 27 / 16 |
| 1,000 | 4 → 3 requests | 7,002 → 1,054 | 98.7 → 51.4 ms | 5,948 แถวอ่าน | 117 / 16 |
| 10,000 | 4 → 3 requests | 69,507 → 10,054 | 133.0 → 56.9 ms | 59,453 แถวอ่าน | 1,017 / 16 |

สมมติคลัง 10,000 รายการ เปิดคลัง 20 ครั้ง เปิดภาพรวม 2 ครั้ง และเพิ่ม 5 ลิงก์ต่อวัน งานส่วนนี้รวมประมาณ 325,071 แถวอ่านและ 80 แถวเขียน เพิ่มลิงก์แต่ละครั้งอาจตามด้วยการ refresh รายการและเมนูเดิมอีกหนึ่งชุด ตัวอย่างนับเพิ่ม 5 ชุดจึงเป็นประมาณ 375,341 แถวอ่าน ตัวเลขยังต้องรวมงานบอต Cron การค้นหาและการเขียนทางอื่นตามการใช้งานจริง ดู [D1 Free Tier](https://developers.cloudflare.com/d1/platform/pricing/) และ [Workers Free Tier](https://developers.cloudflare.com/workers/platform/limits/) อัตราเวลาในเครื่องไม่ใช้แทน CPU หรือโควตาของบัญชีจริง

ไฟล์เริ่มต้นที่ Vite รายงานหลัง gzip เปลี่ยนจาก JS 79.64 kB และ CSS 3.38 kB เป็น JS 81.03 kB และ CSS 4.51 kB เพิ่มรวม 2.52 kB โดย Settings 2.22 kB และ Dashboard 0.88 kB โหลดตามหน้า คำเตือน Vite เรื่อง directive ของ lucide-react พบทั้ง baseline และ candidate

### ตรวจรับในเครื่องและผลรีวิวอิสระ

ตรึง candidate สุดท้าย 147 ไฟล์ด้วย manifest SHA-256 `5e4a53e134c2ce552b6140b9e541f8d276039b6b8ab4bca15c91d9427d05e54a` บน base `9fd2ca81` ผู้ตรวจทั้งสองใช้สำเนาเดียวกันตาม hash และแยกผลทดสอบออกจาก working tree

| รายการ | ผล |
| --- | --- |
| Baseline | **PASSED** `pnpm check` 107/107, dry-run build และ Playwright 28/28 |
| Candidate สุดท้าย | **PASSED** `pnpm check` 107/107 ไม่มี skip, `pnpm build` dry-run, `pnpm test:e2e` 48/48 ทั้ง desktop และ mobile, `git diff --check` ผ่าน |
| D1 และ smoke | **PASSED** ติดตั้งและรันซ้ำ 6 migrations, foreign_key_check ว่าง, SQLite integrity_check ผ่าน, smoke 4 จุดบน loopback และ upgrade/recovery ผ่านในชุดเต็ม |
| Release guards | **PASSED** 6/6 ในสำเนาผู้ตรวจ พร้อมตรวจ workflow และเส้นทางที่ได้รับผลกระทบ |
| Review | **PASSED** code-reviewer ไม่พบ P0–P3 ค้าง และ test-verifier เทียบ source, hash, ผลรันและภาพบน candidate เดียวกัน การรัน tsx โดยตรงของ verifier ถูก sandbox จำกัด IPC จึงตรวจหลักฐานจากการรันของ Main บนสำเนาแยกที่ hash ตรงกัน |
| อุปกรณ์จริงและ Phase C Hosted CI | **NOT RUN** ใช้ Chrome, D1 และ Telegram จำลอง ภาพและเทสต์จำลอง visual viewport พร้อม safe area, focus trap, focus restore และการเลื่อน แต่ยังไม่มีผลคีย์บอร์ดจริงใน Telegram |

- ก่อนแก้ พบว่าค้นหาไม่สำเร็จแต่ยังแสดงรายการจากคำค้นก่อนหน้า ทดสอบให้ล้มบน baseline แล้วผ่านเมื่อแยกผลตามคำค้นและให้ลองใหม่โดยคงตัวกรอง
- รอบแรกแก้ P1 ให้ Undo ผูกกับ version ของการย้ายครั้งนั้น แม้ PATCH ตอบแถวใหม่กว่าที่เขียน และแก้ P2 เรื่องเปิดแก้ขณะ refresh, undo ค้างหลังกู้เอง, คำอธิบายค้นหา, session 503 และ logout ทดสอบก่อนแก้พบสี่กรณีล้มตามสาเหตุ เพิ่มการยืนยันตำแหน่งเลื่อน/หน้ารายการหลังปิด sheet, ขอบเขตของช่องโฟกัสเมื่อจำลอง viewport เตี้ย และผลลบของตัวกรองโปรดบน D1
- รอบสองแก้ test fixture ให้เข้ากับ ES2023 และยืนยันว่าหน้า 2 ยังมีรายการที่ควรแสดง ส่วนกรณีกรองโปรดต้องตัดรายการที่ไม่โปรดออก

### Git

- Snapshot ที่ stage สำหรับ commit โค้ดผ่าน build dry-run และ E2E ที่เกี่ยวข้อง 22/22
- โค้ดและ regression tests อยู่ใน `2ef1562d8fc5d8582e5a4b7a6f6aa541e350503d` คู่มือและบันทึกตรวจรับอยู่ใน commit ถัดมา
- สถานะ READY FOR HUMAN REVIEW หลังตรวจสำเนาจาก HEAD สุดท้าย ผลจริงและ SHA สุดท้ายอยู่ในรายงานส่งมอบ
- [PR #3](https://github.com/aumnitipath/mindcache/pull/3) รวม Phase C จาก `d8461a8` เข้า develop ที่ `1fc7d601e2613a6d9499ec34dd5af4a5a4b2709d` แล้ว [CI ของ PR](https://github.com/aumnitipath/mindcache/actions/runs/52806245443) และ [CI หลัง merge](https://github.com/aumnitipath/mindcache/actions/runs/52807646389) ผ่าน เนื้อหาตรงกันทั้ง 147 ไฟล์

### Phase C หลัง merge · ให้เห็นปุ่มเลิกทำเมื่อเลื่อนถึงท้ายหน้า

สาขา `fix/v2-phase-c-undo` จาก develop `1fc7d60` แก้ใน `11f9f1e` พร้อม [เทสต์](../tests/library.spec.ts) และ [คู่มือ UI](guidelines/ui-design.md) รวม 4 ไฟล์ บันทึกผลแยกใน commit เอกสารสุดท้าย ดู SHA และผลตรวจ HEAD ในรายงานส่งมอบ

- **FAILED ก่อนแก้** ชุดเดิมผ่าน 107/107 และ Playwright 52/52 แต่เทสต์ใหม่ล้มทั้งมือถือและเดสก์ท็อป (exit 1) เมื่อย้ายรายการท้ายหน้าลงถังขยะ ปุ่มเลิกทำอยู่เหนือส่วนที่มองเห็น การตรวจว่าปุ่มมีอยู่แล้วคลิกทันทีทำให้ Playwright เลื่อนไปหาเอง
- **PASSED หลังแก้** แยกแถบเลิกทำออกจากพื้นที่เลื่อนใน [LibraryShell](../web/app/LibraryShell.tsx) และจัดแถวด้วย [CSS](../web/styles/style.css) ตรวจการเห็นเต็มปุ่มก่อนกดและยืนยันว่ากู้รายการเดิมได้ที่ version 3 ตรวจเพิ่มด้วยข้อมูลสมมติที่ 320, 430, 768 และ 844px พร้อม safe area 22px ผ่าน 4/4
- **PASSED** code-reviewer ยืนยันว่าแก้ P3 แล้ว ไม่มีข้อค้าง ตรวจร่วมกับ test-verifier บน manifest SHA-256 `f66cda142823b1fe90f465bc7ab2c9b2557519d566482055ee09a02b2ba86d66` ผู้ทดสอบอิสระตรวจผลจากสำเนาของ Main และภาพทั้งสองขนาด เพราะ sandbox จำกัด IPC, loopback และ Chrome
- **PASSED** คำสั่งต่อไปนี้จบด้วย exit 0 ในสำเนาแยก `pnpm check` 107/107 รวม upgrade และ recovery, `pnpm test:e2e` รวม build แบบ dry-run 54/54, release guards 6/6, D1 local 6 migrations รันซ้ำไม่มีค้าง, SQLite integrity และ FK ผ่าน, `pnpm smoke` 4 จุด และ `git diff --check` ตรวจซ้ำจาก staged snapshot ด้วย `pnpm build` และ Playwright ที่เกี่ยวข้อง 12/12
- **NOT RUN** ยังไม่ได้ตรวจ Telegram บนอุปกรณ์จริง หรือรัน CI ของสาขาแก้ไข ยังไม่มี PR หรือ merge SHA สำหรับงานแก้ รอเจ้าของตรวจและอนุมัติ `APPROVE PR CURRENT` ตาม [Git workflow](guidelines/git-workflow.md) ก่อน push และเปิด PR ส่วน Phase D1 ต้องอนุมัติแยก

**ร่าง PR · แสดงปุ่มเลิกทำหลังย้ายบุ๊กมาร์กลงถังขยะเมื่อเลื่อนถึงท้ายหน้า**

จาก `fix/v2-phase-c-undo` เข้า `develop` แสดงแถบใต้คลังและเหนือเมนูมือถือโดยไม่บังรายการ ใช้การตรวจเวอร์ชันและสิทธิ์เดิม ไม่มี request เพิ่ม ไม่มีการเปลี่ยน API, schema, dependency หรือขั้นตอน deploy ผลทดสอบและรีวิวอยู่ด้านบน หากต้องย้อนให้คืนเฉพาะหน้าเว็บรุ่นก่อนแก้ ข้อมูลและเวอร์ชันในฐานยังใช้ได้

## Phase B · Telegram Bot Redesign

สาขา `feat/v2-phase-b` เริ่มจาก develop และ merge SHA `d515861cdf020725dd65bce64da2bd2bdfd6613c` ตรงกับ GitHub ตอนเริ่มงาน [PR #1](https://github.com/aumnitipath/mindcache/pull/1) รวม Phase 0+A แล้ว [CI ก่อน merge](https://github.com/aumnitipath/mindcache/actions/runs/52745717556) และ [CI บน develop](https://github.com/aumnitipath/mindcache/actions/runs/52745764374) ผ่าน งาน Phase B นี้ได้รับอนุมัติสำหรับสาขาและ commits ในเครื่อง

- [การ์ดและเมนู](guidelines/telegram.md) แสดงชื่อและสถานะย่อพร้อมสี่ปุ่มสำหรับลิงก์ และสามปุ่มสำหรับข้อความล้วน เพิ่มเติมและย้อนกลับเปลี่ยนเฉพาะปุ่ม โปรดและอ่านแล้วแก้ข้อความเดิม การย้ายลงถังขยะและลบถาวรมีขั้นยืนยันแยก
- ปุ่มรุ่นเดิมยังรับได้ด้วย owner และ version guards เดิม การแก้ข้อความที่ล้มแบบชัดเจนตามที่รองรับส่งการ์ดใหม่ได้ครั้งเดียว Timeout และ 429 ไม่มีการ retry ส่งหรือเขียนซ้ำ สถานะล่าสุดเรียกกลับได้จากปุ่มเดิมหรือ /list
- เปลี่ยนเฉพาะ Telegram handler, ตัวแสดงการ์ด, transport, ชนิดข้อความ และ [ชุดทดสอบ](../tests/bot-redesign.test.ts) จึงย้อนกลับที่โค้ดได้โดยไม่ต้องแก้ฐาน ไม่มี migration ใหม่ สิทธิ์และ API สำหรับ Mini App กับ Shortcut ใช้สัญญาเดิม

### หลักฐานและ Quality Gates

Main และผู้ตรวจอิสระใช้ SHA ฐานเดียวกัน Manifest สุดท้ายครอบคลุม 141 ไฟล์รวม test ใหม่ มี SHA-256 `73d43a87614be588b7dcf1e27103c62b6c3612129e70943b3a43b0f645412c63` ก่อนเพิ่มบันทึกส่วนนี้ Core commit `1d9e370841ee4dce2e84207619982bca437b09fe` ตรงกับ manifest ของผู้ตรวจ เช็ก SHA สุดท้ายของทั้งสาขาในรายงานส่งมอบ

| รายการตรวจในสำเนาแยก | ผล |
| --- | --- |
| Baseline develop | **PASSED** `pnpm check` 92/92, E2E 28/28 และ build dry-run รวม Worker gzip 85.28 KiB |
| Regression B1 | **PASSED** 15/15 บน candidate สุดท้าย ชุดแรก RED 11/11 ก่อนแก้ ตรวจปุ่มเก่า, consent, text-only, trash, ลบจริง, UTF-8, ชื่อไทย, URL และการตอบช้าด้วย mock |
| Full local checks | **PASSED** `pnpm check` 107/107 ไม่มี skip, `pnpm build` dry-run Worker gzip 86.53 KiB, `pnpm test:e2e` 28/28 ผ่าน desktop และ mobile, `git diff --check` ผ่าน ทุกคำสั่ง exit 0 |
| D1 และ smoke | **PASSED** ติดตั้งและ apply ซ้ำ 6 migrations, foreign_key_check ว่าง, integrity_check ผ่านจาก SQLite แบบอ่านอย่างเดียวหลังปิด D1, upgrade/recovery ในชุดเต็ม และ smoke 4 จุดบน loopback ทุกคำสั่ง exit 0 |
| Test verifier | **PASSED** ตรวจ candidate ตาม manifest และผลชุดเต็มจากสำเนากับพอร์ตแยก ตรงกับ Main รวม release guards 6/6 และตรวจภาพ Mini App จำลอง |
| Code reviewer | **PASSED** ตรวจ owner, version, replay, กติกา fallback และผลข้างเคียงของ URL รอบสุดท้ายไม่พบ P0–P3 ค้าง |
| Hosted CI Phase B และ Telegram บนอุปกรณ์จริง | **NOT RUN** งานรอบนี้ใช้ mock และสาขาในเครื่องเท่านั้น |

รอบแรกแก้ P2 เรื่อง query จาก URL ไม่มี scheme และ AI สำหรับรายการข้อความล้วน เพิ่ม assertion ป้ายโปรด/อ่านแล้วตาม P3 รอบตรวจซ้ำแก้ fixture ที่ไม่ได้สร้างรายการจริง และเพิ่ม regression ให้คงชื่อ `Node.js/TypeScript` กับข้อความ `1.5/2` ยืนยัน RED ด้วย fixture ที่สร้างสำเร็จแล้วก่อนตรวจ GREEN ใน candidate สุดท้าย การทดสอบ `PRAGMA integrity_check` ตรงผ่าน Wrangler เจอ `SQLITE_AUTH` จึงแยก foreign-key check ผ่าน Wrangler และตรวจ integrity จากฐานจำลองที่ปิดแล้วด้วย SQLite

### ผลวัดและประมาณการ

วัด webhook จริงในเครื่องด้วย Miniflare และ Telegram mock ใส่แท็กสี่ตัว อุ่นเครื่องสามรอบแล้ววัด 20 รอบทั้ง baseline และ candidate ใช้ metadata ของ D1 นับแถว ระยะเวลาเป็น wall time ในเครื่อง ภาพการ์ดก่อนและหลังจาก payload เดียวกัน render ด้วย Playwright เก็บในไฟล์แนบในเครื่อง พร้อมตรวจ Mini App desktop และ mobile ทั้งธีมสว่างและมืด ภาพทั้งสี่ไฟล์ตรงกับ baseline ทุกไบต์

| กรณี | Telegram calls ก่อน → หลัง | ข้อความใหม่ ก่อน → หลัง | แถว D1 อ่าน / เขียน ก่อน → หลัง | p50 ก่อน → หลัง |
| --- | ---: | ---: | --- | ---: |
| บันทึกลิงก์ | 1 → 1 | 1 → 1 | 69–75 / 33 → 69–75 / 33 | 83.9 → 82.3 ms |
| โปรด | 2 → 2 | 1 → 0 | 35 / 6 → 35 / 6 | 58.9 → 56.0 ms |
| อ่านแล้ว | 2 → 2 | 1 → 0 | 35 / 6 → 35 / 6 | 57.9 → 57.0 ms |
| เพิ่มเติม | — → 2 | — → 0 | — → 12 / 2 | — → 38.9 ms |

ประมาณการเพิ่มการแตะโปรดหรืออ่านแล้วรวม 20 ครั้ง และเปิดเมนู 10 ครั้งต่อวันในตัวอย่าง [Phase A ที่มี Cron 288 รอบ](evidence/v2/perf-a.md) คิดเพิ่ม 820 แถวอ่านและ 140 แถวเขียนเป็นราว 669,013 / 1,055 แถวต่อวัน ตัวอย่างนำเข้า 10,000 รายการยังเกินเพดานเขียนใน [D1 Free Tier](https://developers.cloudflare.com/d1/platform/pricing/) Phase B ใช้งาน D1 และ Telegram เดิม และการเปิดเมนูไม่เรียกผู้ให้บริการ AI

ข้อจำกัดที่เหลือคือยังต้องตรวจการแก้การ์ดบน Telegram iPhone และ Desktop จริง การตอบกลับคนละ callback อาจสลับลำดับและทำให้เห็นปุ่ม version เก่าชั่วคราว ซึ่งแตะแล้ว refresh โดยไม่เขียนย้อน ค่าเวลาในตารางไม่ใช้สรุป CPU หรือโควตาบัญชีจริง

## สถานะ Phase 0 + A · ตรวจรับในเครื่อง

เจ้าของอนุมัติ FIX APPROVED FINDINGS สำหรับ P1 และ P2 รวม regression tests และ atomic commits ในเครื่องเท่านั้น หยุดก่อน push, PR, merge, deploy และ Phase B

- สาขา `feat/v2-phase-0-a` แตกจาก develop ที่ `1f3ec4c031b5cc6b9790c317add6c796e1eca7c3` ก่อน commit มี 34 ไฟล์แก้ไข 14 ไฟล์ย้ายออกจากตำแหน่งเดิม และไฟล์ใหม่ 67 ไฟล์ ไม่มี staged changes ภาพทดสอบและ Graphify เก็บเฉพาะในเครื่อง
- เทียบ [แผนและหลักฐานเดิม](plans/MindCache-V2-Codex.md) จาก 1d8412e พบ Shortcut และ 0004 เพิ่ม จึงรักษา endpoint และใช้ 0005–0006 ไม่แก้ migration 0001–0004
- ขอบเขตที่อนุมัติจบที่ A5 [ไฟล์ที่เปลี่ยนเทียบ develop ก่อนเพิ่ม workflow](evidence/v2/changed-files.txt) และ [กราฟ import หลัง A](evidence/v2/imports-after.txt)
- ยังไม่มี PR URL หรือ merge SHA ส่วน Remote CI/CD **NOT RUN** ข้อมูลสาธารณะขณะตรวจระบุว่า main และ develop ยังไม่ protected ไม่มี ruleset และยังไม่มี remote workflow ไม่ยืนยัน plan หรือ integrations อื่น ดู [checklist](DEPLOY.md) และ [Git workflow](guidelines/git-workflow.md)
- Manifest ที่ review มี 132 ไฟล์ ยกเว้น progress ฉบับนี้ รูปภาพและไฟล์ตัวอย่าง environment ค่า SHA-256 รอบแรก `ba7594e26688fc70234eb3860940e478498dbd341ecf318ceac723356bed6aba` หลังแก้ CI/CD `52624ab4e7d1ddb0fe37f1661853decb7240e58d4f6e3a91154c267963e85f3a` ทั้งสองรอบ base และ HEAD ตรงกัน

## ผลตรวจหลัง FIX APPROVED FINDINGS

- รอบ A3/A1 เทียบ hash 132 ไฟล์กับ manifest `daa9603b0bed136c24a2aba9aa38ec90526326027d198c4eb4e4e9f43031754c` บนฐานเดิม ทั้งสองบทบาทยืนยันผล 91/91 และ E2E 26/26 จากสำเนาที่ตรงกัน ผู้ตรวจอิสระรัน build และ release tests ได้ ส่วน IPC, Chrome และพอร์ต local ถูก sandbox ปฏิเสธ จึงตรวจหลักฐานการรันของ Main ประกอบ
- รอบ A2 หลังผู้ตรวจพบปัญหาเพิ่ม เปลี่ยน 4 ไฟล์ ตรึง manifest `4d79ae2589dc26b4a11dae3115f7629d3a4903db6371299bf51566930076e447` บนฐานเดิม ยกเว้นบันทึกนี้ รูปและตัวอย่าง env ทั้ง test-verifier และ code-reviewer หยุดครั้งหนึ่งเพราะเครดิต workspace หมด เรียกซ้ำแล้วตรวจผ่านบนชุดเดียวกัน ไม่มี P0–P2 ที่ยืนยันค้าง อัปเดต Graphify เฉพาะไฟล์ที่เปลี่ยน ตรวจ hash ครบ 77 ไฟล์
- **PASSED** ชุดที่ทดสอบ 92 ไฟล์ตรงกับ source ทั้งหมด Main รัน pnpm check 92/92, build dry-run, E2E 28/28, D1 จำลอง 6 migrations พร้อม reapply และ smoke 4 จุด ทุกคำสั่ง exit 0 รายละเอียดในตารางตรวจรับรวม
- **NOT RUN** hosted Actions, branch protection, deployment, remote migration และการกู้คืนจริง

### Findings ที่แก้แล้ว

- **P1 A3** [ตัวแก้ไขใน Phase A](https://github.com/aumnitipath/mindcache/blob/9fd2ca81a647037dc092cef8f170f2e3284f28ff/web/features/bookmarks/EditDialog.tsx) เทียบชื่อและโน้ตตามรูปแบบบรรทัดของช่องกรอก [หน้าคลัง](../web/app/LibraryShell.tsx) รักษาหมวดเดิมเมื่อเมนูไม่ครบหรือโหลดช้า ตรวจ PATCH เฉพาะฟิลด์ที่เปลี่ยนและย้ายหมวดโดยตั้งใจ ทดสอบเพิ่มในสำเนาแยกเมื่อหมวด 3 เลื่อนจากตัวเลือกแรกไปท้ายรายการระหว่าง refresh ผ่านทั้งสอง viewport
- **P2 A1** [ตั้งค่า](../web/features/settings/Settings.tsx) ใช้เพดานเดียวกันทั้งนำเข้าและส่งออก ไฟล์ JSON รวม manifest ขนาด 16,000,000 ไบต์ดาวน์โหลดได้ เกินหนึ่งไบต์แจ้งให้ใช้ /export ใน Telegram ทดสอบ UTF-8 ด้วย manifest จำลอง รวม A3 และ A1 พบอาการเดิม 8/8 ก่อนแก้ ผ่าน 8/8 หลังแก้
- **P2 A2** [แถบคำสั่ง](../web/features/bookmarks/BulkBar.tsx) ให้กู้คืนทั้งชุดในถังขยะ ซ่อนย้ายและอ่านแล้วที่ API ปฏิเสธ ก่อนแก้ล้ม 2/2 หลังระบุปุ่มกู้คืนเฉพาะแถบและแก้ UI ผ่าน 2/2 [ทดสอบ API](../tests/integrity.test.ts) ยืนยัน 409 และข้อมูลเดิมครบเมื่อเลือกเฉพาะรายการลบหรือปะปนกับรายการปกติ
- **ข้อจำกัด** ก่อนดาวน์โหลดยังรวมข้อมูลในหน่วยความจำ ไม่ได้จำลองกู้คืนคลังจริงขนาด 16 MB การส่งออกหลายส่วนผ่านบอตอาจนานหลายวันหากอาศัย cron อย่างเดียว และต้องเริ่มใหม่เมื่อข้อมูลเปลี่ยน การแก้ช่องแท็กเองยังใช้ช่องว่างแยกคำ

## ประวัติการตรวจ Phase 0+A และ workflow ก่อนอนุมัติแก้

| รายการ | ผลและหลักฐาน |
| --- | --- |
| Native agents | Codex CLI 0.163.0 อ่าน project config 2 คนพร้อมกัน ลึก 1 บน V1 ตรวจ discovery ด้วยไฟล์ซ้ำในสำเนาแยก runtime เรียกทั้งสาม role ตามชื่อได้จริง test-verifier ใช้ Sol Medium ส่วน code-reviewer และ release-reviewer ใช้ Astra High บทบาทหลังตรวจ capability เท่านั้น ยังไม่มี final release verdict |
| การประสานงาน | test-verifier เทียบ hash สำเนารัน 92 ไฟล์ code-reviewer พบ P1 และ P2 ด้านล่าง การตรวจซ้ำครั้งแรกหยุดเพราะ workspace แจ้งเครดิตหมด หลังกลับมาทำต่อเรียกสองบทบาทโดยตรง ตรวจซ้ำ 4 ไฟล์ที่แก้ตรงกับ manifest ล่าสุด ผ่านเฉพาะส่วน CI/CD |
| Graphify 0.9.114 | ตรวจความสดจาก hash 77 ไฟล์ รวม 346 nodes และ 1,561 edges ใช้ 0 API tokens บันทึก base, สถานะ working tree และ hashes ที่ graphify-out/source.json ซึ่ง Git ignore ตรวจ HTML แบบ offline ได้ 1 canvas ไม่มีคำขอภายนอก ขาด SQL parser 6 ไฟล์และไม่มีสัญลักษณ์ในโค้ด 8 ไฟล์ พบ 3 self-loops กับ 38 edges ที่รวมคู่ปลายทางเดียวกัน ตรวจ SQL, tests และ .github จากไฟล์จริง |
| PASSED · exit 0 | pnpm check 91/91 ไม่มี skip, pnpm build dry-run Worker gzip 85.30 KiB, pnpm test:e2e 18/18, smoke บน loopback 4 จุด, local migrations 6/6 รันซ้ำไม่มีค้างและ foreign_key_check ว่าง ใช้หลักฐานเดิมทดสอบโค้ดเก่า 47/47 บน schema ใหม่ |
| PASSED · exit 0 | actionlint 1.7.9 ครบ 3 YAML, Biome lint scripts ใหม่, node .github/release.mjs check, git diff --check และ staged diff check ชุด node --test .github/release.test.mjs จาก 5 ผ่าน 1 ล้มก่อนแก้ เป็น 6/6 หลังแก้ ทดสอบ privileged modes ทั้งสามถูกปฏิเสธเมื่อไม่มีบริบท GitHub |
| FAILED · exit 1 | Playwright ชั่วคราวแยกจาก tests เดิม 2 กรณี × desktop/mobile ล้มเหลวครบ 4 ครั้ง แก้ในรอบ A3 ด้านบน |
| NOT RUN | Verification บน committed candidate, hosted Actions, การตั้งค่าจริงของ environments และ secrets, deployment, remote migration และ rollback จริง |

- **แก้ในขอบเขตแล้ว** P2 [release guard](../.github/release.mjs) ปฏิเสธ route, build hook, main, assets และ keep_vars ที่ไม่อนุมัติ เพิ่ม negative tests P2 [CI](../.github/workflows/ci.yml) เก็บเฉพาะภาพคลังจำลองเมื่อชุดทดสอบล้มเหลวและมีภาพจริง ระบุข้อจำกัดในคู่มือ P3 อัปเดตสถานะ workflow และผลตรวจในเอกสารนี้

## Phase 0 · จุดเริ่มต้นและแผนย้อนกลับ

สำเนา git archive แยกจาก .dev.vars และ D1 เดิม ใช้ Node 22.22.3, pnpm 10.34.3 install --offline --frozen-lockfile สำเร็จ ชุดเดิม check ผ่าน 47, build ผ่าน Vite และ Wrangler dry-run, Playwright ผ่าน 2, migration และ smoke ที่ localhost:8799 ผ่าน health, assets, ปฏิเสธ API/webhook ผิดสิทธิ์
เพิ่ม tests/contracts.test.ts 2 และ tests/bot-characterization.test.ts 4 ผ่านก่อนย้าย ตรวจ cookie และ JSON, trash/restore, version, v1 round trip, ปุ่ม, update ซ้ำ, TTL, 429, timeout และปิด AI ส่วน replay/reload/revoke กับ cron ซ้อนมี tests/api และ automation เดิม

[แผนผัง import และ public exports ก่อนย้าย](evidence/v2/imports-before.txt) และ [หลังย้าย](evidence/v2/imports-phase0.txt) รวม tests, scripts, dynamic imports และ config จุดเริ่ม Worker ยังเป็น api/index.ts มี named app และ default fetch/scheduled เหมือนเดิม Vite เริ่ม web/index.html ไม่มี runtime dependency เพิ่ม ย้อนการย้ายเป็นรายโมดูลตามตารางพร้อมแก้ import ผู้เรียกและรันชุดเดิม ไม่ย้อนไฟล์ทั้ง repo

| เดิมใต้ api/ | ใหม่ใต้ api/ |
|---|---|
| index.ts | index.ts คง scheduled และ app.ts ประกอบ Hono ตามลำดับเดิม |
| routes.ts, auth.ts | routes.ts, middleware/session.ts และ middleware/auth.ts |
| bookmarks.ts | modules/bookmarks/{queries,writes,backup}.ts, modules/folders/tree.ts รวม SQL สร้างและย้ายหมวดจาก routes |
| bot.ts, telegram.ts | integrations/telegram/{bot,card,transport}.ts |
| automation.ts, feeds.ts | modules/automation/{automation,feeds}.ts |
| ai.ts, shortcut.ts | modules/ai/ai.ts, integrations/ai/provider.ts และ modules/shortcut/save.ts |
| jobs.ts, db.ts | jobs/{queue,metadata,export,ai}.ts และ database/db.ts |
| url.ts, fetch.ts | คงไว้เป็น utility ใช้ร่วมหลายฟีเจอร์ |

ตรวจ typecheck และชุดที่เกี่ยวข้องหลังย้าย Hono 21, bookmarks 23, bot 18, automation 4 และ AI/jobs 7 ผ่านแยกกัน (มีเทสต์ซ้ำระหว่างกลุ่ม) แก้ import type แบบ dynamic ของ Button ที่พบระหว่างย้ายและ mock ScheduledController.noRetry ใน benchmark โดยไม่แตะพฤติกรรมจริง
ภาพบอต mock ก่อนปรับ ในเครื่อง `evidence/v2/bot-before.png` · [ผลก่อนปรับ 100/1k/10k](evidence/v2/perf-before.md)

### Phase 0 · Mini App

HEAD `1f3ec4c031b5cc6b9790c317add6c796e1eca7c3` สาขา develop เริ่มจาก working tree สะอาด ทดสอบบน Chrome จำลอง Telegram และดักทุกคำขอด้วย Playwright

| เดิม | ใหม่ใต้ web/ |
| --- | --- |
| index.html → main.tsx | entry เดิม → app/App.tsx → app/LibraryShell.tsx |
| main.tsx · โหลดรายการและเมนู | app/useLibraryData.ts เก็บ effect, debounce 250 ms และ live guard ส่วน query, page, selection, editing อยู่ใน LibraryShell |
| main.tsx · Dashboard และ Stats | features/dashboard/Dashboard.tsx |
| main.tsx · การ์ด, รายการ, แก้ไข, เลือกหลายรายการ | features/bookmarks/{BookmarkCard,BookmarkList,EditDialog,BulkBar}.tsx |
| main.tsx · เมนูหมวดและค้นหา | features/folders/FolderTree.tsx และ features/search/SearchBar.tsx |
| settings.tsx และ import.ts | features/settings/Settings.tsx และ features/settings/import.ts ใช้ dynamic import เดิม ผู้เรียก readImport ภายนอกอยู่ใน tests/{ui,review,shortcut}.test.ts |
| client.ts | services/client.ts ส่งออก start, api และ services/telegram.ts ส่งออก tg, prepareTelegram |
| style.css | styles/style.css โหลดจาก main.tsx |

ตรวจ import จาก entry, tests, config และ scripts แล้ว เส้นทางจาก app ไป features ไป services หรือ shared ไม่มีวงจร ไม่มี dependency เพิ่ม ใช้เฉพาะ component ตาม feature ที่มีผู้ใช้งานจริง ไม่มี UI กลางที่ใช้ร่วมหลาย feature

#### ผลตรวจเว็บ

- ก่อนและหลัง `pnpm exec vite build` ผ่าน มีคำเตือนเดิมของ lucide-react เรื่อง use client
- ขนาดไฟล์จริง JS หลัก 243547 → 244636 bytes (+1089) จากการแยก component และส่ง props, CSS 10332 → 10351 bytes (+19) จาก Tailwind สแกนแหล่งใหม่, import chunk 166664 bytes เท่าเดิม JS หลัก gzip 77.32 → 77.80 kB
- `pnpm exec playwright test tests/library.spec.ts` ผ่าน 2/2 ก่อนและหลัง ตรวจ themeChanged, ค้นหาไทย, แบ่งหน้า, ปุ่ม /, Enter, Esc และคืน focus, แก้โน้ต, เลือกสองรายการ, drag บน desktop, เลือกหมวดบน mobile, openLink และหมด session ตรวจผลที่บันทึกใน mock ด้วย
- คำขอเริ่มต้นที่วัดจริง 10 → 10 ทั้งสอง viewport นับ HTML, JS, CSS, Telegram script จำลอง รวม 4 และ API 6 ครั้ง (POST session 401 → POST session/reload สำเร็จ, GET folders, tags, stats, bookmarks) ทดสอบกรณี reload จึงมี POST สองครั้ง
- ภาพจาก 11 รายการจำลอง เวลา 2026-05-18T03:00:00Z ใน docs/evidence/v2/web0-{before,after}-{mobile,desktop}-{light,dark}.png ตรงกันระดับ byte ทั้ง 4 คู่ ตรวจด้วยตาแล้วทั้ง 390×844 และ 1366×900 ข้อความไทย ปุ่ม และการ์ดที่ปรากฏใน viewport แสดงตามเดิม
- รอบแรก Chrome ใน sandbox หยุดด้วย SIGABRT จึงใช้โปรไฟล์ชั่วคราวภายนอก sandbox ชุดทดสอบใหม่แก้ locator ที่ซ้ำกับคำว่า “ถัดไป” ในเนื้อหา และตรวจปุ่มเมนูที่ซ่อนบนมือถือ พร้อมคลิกเพื่อเปิดฟอร์มซ้ำหลังตรวจ Esc และการคืน focus
- `pnpm typecheck` ผ่านหลังแก้ import ของ tests ทั้งสามไฟล์ ช่วงย้ายไฟล์พบ TS2307 ก่อนแก้ path ส่วน `pnpm exec biome` หยุดผิดปกติ ตรวจซ้ำด้วย binary Biome 2.6.12 โดยตรง `lint --diagnostic-level=warn web tests/library.spec.ts` ผ่าน 19 ไฟล์
- หลังย้าย `pnpm exec playwright test --output /private/tmp/mindcache-web0-all` ผ่าน 4/4 ทั้ง app.spec.ts และ library.spec.ts สอง viewport รวม import/export กับ D1 จำลอง
- ยังต้องตรวจ Telegram บนอุปกรณ์จริง การทดสอบใช้ข้อมูลจำลองทั้งหมด

### ผลตรวจรวม Phase 0

pnpm check 53/53, pnpm build (Worker gzip 78.84 → 79.06 KiB จากการแยกไฟล์), pnpm test:e2e 4/4, smoke สำเนา local และ git diff --check ผ่าน แก้ lint import type แล้วตรวจ Biome ตรง 69 ไฟล์และ typecheck ผ่าน ไม่มี schema เปลี่ยน ทวนกราฟ import ไม่มีวงจรหรือ import ข้ามชั้นต้องห้าม เปรียบเทียบ benchmark 42 กลุ่ม × 20 ครั้ง พบจำนวน HTTP, calls, SQL, แผนและ rows written ตรงกันทุกกลุ่ม ต่างเฉพาะช่วง rows read ของ random ที่ขึ้นกับการสุ่ม

## Phase A · เกณฑ์ตรวจรับและการแก้บั๊ก

ตารางนี้อ้างไฟล์เดิมที่ฐาน 1f3ec4c และบรรทัดทดสอบใน working tree ทดสอบอาการก่อนแก้และตรวจซ้ำกับ D1 จำลอง

| ระดับ | ปัญหาเดิมและผลกระทบ | สิ่งที่แก้และหลักฐาน |
| --- | --- | --- |
| P0 A1 | api/jobs.ts:41–73 อ่านรายการซ้ำแยก JSON/CSV จึงอาจได้ #12 แทน #2 หรือข้อมูลสองไฟล์ไม่ตรงกัน api/bookmarks.ts:462 ส่งหน้าว่างท้ายชุดเมื่อครบสิบ | [export](../api/modules/bookmarks/export.ts) ตรึง owner, revision และ ID สูงสุด อ่าน 11 ส่ง 10 เก็บ payload บอตต่อส่วนเพื่อ retry ตรวจ revision ก่อนส่งและก่อนปิดชุด แยก failed กับ unknown ทดสอบ 0/1/9/10/11/20/21 ตรวจทั้งค่ารายแถวและ manifest รวมเพิ่ม แก้ purge แท็ก ย้าย parent หมดอายุ 429 และ timeout ใน tests/export.test.ts:38–232,345–ท้ายไฟล์ |
| P1 A2 | web/main.tsx:207 วน PATCH ทำให้แถวแรกเปลี่ยนก่อนเจอ version เก่า ชุดทดสอบ endpoint ใหม่เริ่มที่ 404 | [bulk](../api/modules/bookmarks/bulk.ts) ใช้ UPDATE RETURNING ครั้งเดียว ตรวจเจ้าของ หมวด สถานะ และ version ผ่าน CTE ที่ materialize ครั้งเดียว ทุกแถวสำเร็จหรือ 409 ทั้งชุด ตรวจ stale ต้น กลาง ท้าย ID ซ้ำ ข้าม owner และสองคำขอพร้อมกันที่ชนะเพียงหนึ่งใน tests/integrity.test.ts:11,184 และ tests/upgrade.test.ts:217 |
| P1 A3 | web/main.tsx:597 กับ api/bookmarks.ts:542 ส่งค่าที่ไม่ได้เปลี่ยนแล้วตั้ง manual ทั้งแถว งาน api/jobs.ts:15 อาจเขียนทับการแก้ระหว่างรอเว็บ | [edit](../api/modules/bookmarks/writes.ts) ตรวจ diff ซ้ำหลัง normalize ฝั่ง server ส่วน [metadata](../api/jobs/metadata.ts) ตรวจล็อกชื่อและหมวดแยกกัน ณ จังหวะเขียน แก้โน้ตยังเติมชื่อได้ ตรวจแท็กซ้ำและเพดาน 20 ใน tests/integrity.test.ts:102,120 และ tests/library.spec.ts:543 |
| P1 A4 | api/bot.ts:81–112 ใช้ conversation ช่องเดียวและถือว่า 10 แถวต้องมีหน้าต่อ เปิดเมนูแล้วการแก้โน้ตหาย | [listPage](../api/modules/bookmarks/queries.ts) เพิ่ม paged=1 คง array เดิม แยก random และ export แยก [page และ consent](../api/integrations/telegram/contexts.ts) ด้วย owner, purpose, ref และ TTL 10 นาที ผูก consent กับ provider และ epoch ใช้ครั้งเดียว ตรวจเมนูสลับกัน ข้อความ ลิงก์ caption หมดอายุ /cancel และ retry ใน tests/retry.test.ts:41–ท้ายไฟล์ และ tests/integrity.test.ts:142 |
| P1 A5 | api/ai.ts:290,335 รอผลแล้วเขียน suggestion แม้สิทธิ์หรือรายการเปลี่ยน api/bot.ts:162 อ่านสถานะจากข้อความ | [บริการ AI](../api/modules/ai/ai.ts) ใช้ typed state ตรวจซ้ำที่ conditional write ทั้ง cache hit/miss ก่อนส่งและตอนกดปุ่ม ผูก ref กับผลและ version แยกบัญชีต้นทุนจากสิทธิ์แสดงผล ตรวจปิด เปลี่ยน epoch, provider, auto, edit, trash, ปุ่มเก่า cache และแข่งจองงบใน tests/consent.test.ts:42,99,167,275 ใช้ mock เท่านั้น |

### ผลรีวิวและตรวจซ้ำ

ทวน diff เทียบ develop รวมไฟล์ใหม่ ตรวจร่วมกับผู้รีวิวแยกแบบอ่านอย่างเดียวและจำลองอาการที่ยืนยันได้ในเครื่อง ข้อด้านล่างแก้ในขอบเขต A แล้ว

| ระดับ | ตำแหน่งที่แก้ | สาเหตุ หลักฐาน ผลกระทบ และการแก้ |
| --- | --- | --- |
| P1 | migrations/0006_state.sql:20 | Worker เก่าไม่รู้จักคอลัมน์ล็อก ทำให้ชื่อที่ตั้งเองกลายเป็น Public หลัง enrich เพิ่ม trigger จับเฉพาะฟิลด์ที่เปลี่ยนในช่วงเปลี่ยนรุ่น ตรวจ tests/integrity.test.ts:203 |
| P1 | web/features/bookmarks/EditDialog.tsx:14 | ฟอร์มแยกแท็กนำเข้า “อ่าน ทีหลัง” เป็นสองแท็กตอนแก้โน้ต พบ PATCH เกินจริงทั้งสอง viewport ข้ามการแยกถ้าข้อความแท็กเดิมไม่เปลี่ยน ตรวจ tests/library.spec.ts:524 |
| P2 | api/modules/bookmarks/bulk.ts:25 | การย้ายชุดผสมเปลี่ยนแถวที่อยู่ปลายทางเป็น manual แล้วล็อกหมวดโดยไม่จำเป็น รักษา source และล็อกเดิมของแถวนั้น คงเพิ่ม version ครั้งเดียวตามสัญญา bulk ตรวจ tests/integrity.test.ts:80 |
| P2 | api/modules/bookmarks/queries.ts:109 | เมนูเก่าใช้ offset แล้วไปหน้าสามไม่ได้ เก็บ offset เฉพาะการอ่านแบบเดิมแล้วเปลี่ยนเป็น cursor ตรวจ 21 รายการใน tests/integrity.test.ts:172 และ tests/retry.test.ts:69 |
| P2 | api/jobs/export.ts:67,110,270 | การสร้างงานต่อไปล้มสามครั้งแล้วผู้ใช้ไม่ได้รับแจ้ง การตรวจซ้ำพบ 429 ของข้อความแรกใช้จำนวนครั้งที่หมดแล้ว แยก export_notice และบันทึกพร้อมปิด run และล้าง payload จำลอง SQL abort และ retry_after 300 วินาทีใน tests/export.test.ts:233 |
| P2 | migrations/0005_export.sql:18 และ api/modules/bookmarks/queries.ts:88 | ดัชนีเดิมจัดตามสถานะก่อน ID ต้อง sort ทั้งคลัง ใน fixture 1,000 รายการอ่าน 2,798 แถว เพิ่ม index แล้วเหลือ 123 เพราะยังเริ่มที่ขอบบนเดิม จึงรวมขอบบนกับ ID ก่อนหน้าเป็นค่าเดียว ตรวจ SQL จริงใน tests/upgrade.test.ts:173 ว่าอ่านต่ำกว่า 100 แถว คืน ID 899–889 และไม่ sort พร้อมตรวจเพดาน 50 และ 0 |
| P3 | api/index.ts:19 และ api/jobs/export.ts:272 | เอกสารรุ่นเก่าที่ค้าง sending ไม่มีงานปิดชุด จึงเงียบเมื่อ lease หมด บันทึก unknown และเข้าคิวแจ้งเจ้าของโดยไม่ส่งเอกสารซ้ำ ตรวจทั้งงาน pending และหมด lease ใน tests/export.test.ts:280,304 |

### Phase A · Mini App

| รหัส | โค้ดและการตรวจ |
| --- | --- |
| A1 | settings/export.ts ส่ง part ตาม run เดียว ตรวจ SHA-256 และ manifest ครบก่อนดาวน์โหลด JSON v1 ทดสอบ 409 และ manifest ไม่ตรงแล้วไม่มีไฟล์ ทดสอบ retry และส่งออกหนึ่งส่วนกลับเข้า importer ได้ |
| A2 | LibraryShell ส่ง POST /bookmarks/bulk ครั้งเดียวจากแถบเลือกหลายรายการพร้อม version ทดสอบ conflict ไม่เปลี่ยนรายการและยังเห็นว่ารายการใดถูกเลือก |
| A3 | EditDialog normalize ค่าและส่ง diff เท่านั้น ข้าม PATCH เมื่อไม่มีผลต่าง แจ้งเมื่อเกิน 20 แท็ก ทดสอบโน้ตที่มีช่องว่างและกรณีแท็กซ้ำ |
| A4 | useLibraryData ใช้ paged=1 เก็บ cursor สำหรับถัดไปและย้อนกลับ คืนหน้าก่อนเมื่อหน้าปัจจุบันว่าง ทดสอบลบรายการสุดท้ายจากหน้าสองแล้วกลับหน้าที่มี 10 รายการโดยปิดปุ่มถัดไป |
| A5 | Settings แสดงสถานะเปิดและอัตโนมัติจาก aiState พร้อมสถานะข้อความของ API ปุ่มปิด AI ยังใช้งานได้เพื่อถอนความยินยอมเมื่อระบบแสดงว่า AI ไม่พร้อม |

- Red ก่อนแก้ UI รัน Chrome mock desktop 6 กรณี ล้มเหลวทั้ง 6 รายการใน /private/tmp/mindcache-web-a-red เช่น PATCH ส่งฟิลด์ที่ไม่ได้แก้ ส่ง bulk เป็น PATCH ทีละรายการ และหน้าสองค้างหลังลบ
- Green `pnpm exec playwright test tests/library.spec.ts --output /private/tmp/mindcache-web-a-final` ผ่าน 14/14 รวม 390×844 และ 1366×900 และ typecheck เฉพาะ frontend ผ่าน
- ตรวจ `pnpm exec vite build` และ Biome binary ใน web, tests/library.spec.ts, tests/app.spec.ts แล้วผ่าน คำเตือน Vite เดิมมาจาก lucide-react
- การตรวจใช้ข้อมูลจำลองและปิดคำขอภายนอก ยังไม่ได้ตรวจใน Telegram จริง

### การตรวจรับรวมหลังแก้และตรวจซ้ำ

| การตรวจ | ผลในเครื่อง |
| --- | --- |
| pnpm check | ผ่าน lint 78 ไฟล์, TypeScript strict และ Node 92/92 ไม่มี skip หรือ todo รวม regression tests เดิม |
| pnpm build | ผ่าน Vite และ Wrangler dry-run ฝั่งเว็บ JS หลัก gzip 79.64 kB และ Worker gzip 85.30 KiB ขนาดเพิ่มจาก Phase 0 เพราะเพิ่ม export, bulk, cursor และ consent มีคำเตือน directive เดิมของ lucide-react |
| pnpm test:e2e | 28/28 บน Chrome จำลอง desktop 1366×900 กับ mobile 390×844 รวม D1, ดาวน์โหลด JSON สองส่วน, การแก้โน้ตที่มีแท็กหลายคำ และข้อผิดพลาดระหว่างโหลด |
| ภาพและพฤติกรรม | เปรียบเทียบไฟล์ภาพหน้าแรกทั้งสองธีมกับ Phase 0 ตรงกันทั้ง 4 คู่ มือถือ ในเครื่อง `evidence/v2/web0-after-mobile-light.png` · เดสก์ท็อป ในเครื่อง `evidence/v2/web0-after-desktop-dark.png` · บอตก่อน ในเครื่อง `evidence/v2/bot-before.png` · บอตหลัง ในเครื่อง `evidence/v2/bot-after.png` ภาพบอตสร้างจาก payload จำลอง |
| Wrangler local และ smoke | สำเนาใหม่ไม่มี .dev.vars ใช้ LOCAL_ONLY และ fixture บน 127.0.0.1:8799 ผ่าน health, assets และการปฏิเสธ API/webhook ผิดสิทธิ์ ติดตั้งครบ 6 migrations รันซ้ำไม่มีค้าง foreign_key_check ว่าง |
| Upgrade และ recovery | tests/upgrade.test.ts:31 สำรองฐานที่มีข้อมูล 0001–0003 กู้ลงที่ใหม่เทียบทุกคอลัมน์เดิม เพิ่ม 0004 และ token จำลองก่อนอัปเกรด 0005–0006 ตรวจ owner, version, งบ, คิวและความสัมพันธ์ ทดสอบ DDL และ DML ล้มกลาง batch แล้วไม่เขียนบางส่วน foreign_key_check ว่าง Miniflare ปฏิเสธ integrity_check จึงเปิดไฟล์ SQLite หลังปิดฐานแบบอ่านอย่างเดียว ได้ ok |
| รองรับโค้ดเก่า | ใช้ git archive ของ 1f3ec4c กับ schema 0001–0006 ในสำเนาแยก pnpm test เดิมผ่าน 47/47 เปลี่ยนเฉพาะการแยก statement ใน test fixture ให้รองรับ trigger ไม่แก้ Worker เก่าหรือ assertions |
| ตรวจโค้ดและ Git | ทวนการจองงาน การแจ้ง 429 หลังหมด retry การเปลี่ยน version และขอบเขต SQL หลังแก้ ตรวจ import ทั้ง 73 ไฟล์ ไม่มีวงจรหรือการข้ามชั้นที่ห้าม ไม่มีการเพิ่ม dependency หรือแก้ wrangler.jsonc ตรวจ git diff --check รวมตรวจไฟล์ใหม่แยกต่างหาก |

[ผลวัด Phase A และแบบประมาณการ](evidence/v2/perf-a.md) ใช้ข้อมูล 100/1,000/10,000 รายการ 17 กรณีต่อขนาด วัด 20 รอบหลังอุ่นเครื่อง ที่ 10,000 รายการการเพิ่มดัชนีลดการอ่านส่วนแรกของ export V2 จาก 42,047 เป็น 2,059 แถว การนำเข้า 10 รายการขั้นเขียนเพิ่มจาก 153 เป็น 213 แถวเทียบ baseline เมื่อรวม trigger และดัชนี

### ความเสี่ยงและการย้อนกลับ

- D1 กับ Telegram ทำธุรกรรมร่วมกันไม่ได้ ถ้าข้อมูลเปลี่ยนระหว่างส่ง อาจได้รับเอกสารหรือ manifest ก่อนข้อความแจ้งไม่ครบ เมื่อได้รับแจ้งให้ส่งออกใหม่ การแจ้งยังขึ้นกับ D1 และ Telegram พร้อมใช้งาน หากไม่ทราบผลการส่งจะไม่ส่งซ้ำอัตโนมัติ
- JSON v1 ใช้กู้บุ๊กมาร์กและ path เท่านั้น ไม่ครอบคลุมฐานเต็ม รุ่นเดิมที่เรียก after ไม่รับประกันความต่อเนื่องข้ามหน้า ควรใช้ Mini App ที่ตรวจ manifest ปุ่ม AI เก่าที่ไม่มี ref ใช้แทนคำแนะนำใหม่ไม่ได้
- ยังไม่ได้ทดสอบ Telegram หรือ iPhone จริง ไม่ได้วัด CPU, การใช้โควตา, ขนาดฐานจริง และระบบ CI ภายนอก งานนำเข้า 10,000 รายการในวันเดียวมีแนวโน้มเกิน Free Tier แม้ปิด AI การอ่านหมวดทุกส่วนและการแบ่งไฟล์ขนาดใหญ่เป็นงานในแผนภายหลัง
- ก่อนเปลี่ยนระบบจริง ต้องอนุมัติแยกตามงาน ตรวจฐานและโควตา สำรอง SQL เต็มและซ้อม [restore](RESTORE.md) แยก ตรวจงานค้าง แล้วใช้ 0005 ต่อด้วย 0006 ก่อน Worker รุ่นใหม่ ปิด AI และ fetch ต่อไป ตรวจ smoke, owner, คิว และการแจ้งเตือนหลังเปลี่ยน
- หากมีปัญหาให้หยุดรับงานใหม่และตรวจคิวก่อนย้อน Worker ห้ามให้รุ่นเดิมอ่านงาน export หรือ AI รูปแบบใหม่ที่ยังค้าง เก็บ schema แบบเพิ่มไว้ ถ้าย้อนแอปไม่ปลอดภัยให้แก้ไปข้างหน้า ไม่ DROP ไม่คืนฐานเก่าทับข้อมูลใหม่ การทดสอบ 47 ข้อไม่ได้รับรองการรันคิวผสมทุกสถานะ

### Atomic commits ในเครื่อง

ตรวจแต่ละชุดตามลำดับ dependency บนสำเนาแยก ชุด 1–8 ผ่าน pnpm check จำนวน 53, 53, 65, 79, 91, 91, 91 และ 92 ข้อตามลำดับ พร้อม build และ Playwright จำนวน 4, 4, 4, 4, 18, 24, 26 และ 28 กรณี ชุด 3 Chrome ปิดระหว่างทดสอบ mobile ครั้งแรก รันชุดเดิมซ้ำผ่าน 4/4 ชุดเครื่องมือและ CI ตรวจ TOML, actionlint และ release guards 6/6

1. `8cf702f refactor(core): separate Worker and Mini App modules with characterization tests`
2. `c4f0206 feat(db): add export revisions, bookmark locks and bot context storage`
3. `2836e49 fix(export): verify paged backups and keep delivery on one revision`
4. `121f9bb fix(bot): preserve conversation state and guard asynchronous updates`
5. `8950c5a fix(library): apply bulk edits atomically and preserve field-level changes`
6. `5b70cfb fix(editor): preserve missing folders and multiline values on unrelated edits`
7. `901ae01 fix(export): prevent downloads exceeding the import byte limit`
8. `76f1607 fix(trash): offer only restore for bulk selections`
9. `03c68fb chore(agents): configure independent reviews and exclude local artifacts`
10. `bcfa9f0 ci: verify candidates and gate deployment on the same release SHA`
11. `aabc170 ci(db): require explicit approval for production migrations`
12. `docs: record phase 0 and A verification and engineering workflow`

ตรวจ SHA และผลทดสอบจาก HEAD ของชุดเอกสารสุดท้ายในรายงานส่งมอบเพื่อไม่ต้องแก้ commit ย้อนหลัง

**Proposed PR title**

MindCache V2 Phase 0+A — แยกโมดูล ป้องกันข้อมูลคลาดเคลื่อน และเพิ่ม CI/CD ที่ต้องผ่านการอนุมัติ

**Proposed PR description**

- จาก feat/v2-phase-0-a เข้า develop แยก Worker และ React ตามฟีเจอร์ รักษาสิทธิ์ owner, Shortcut และ API เดิม เพิ่ม export ที่ตรวจ revision, atomic bulk, cursor และการตรวจ consent รวม 0005_export และ 0006_state
- เพิ่ม native agents, required check และ gate สำหรับ release แยก migration ออกจาก deploy ไม่เพิ่ม runtime dependency ประเมิน queries และภาระการเขียนจาก triggers ตามผลวัดด้านบน
- ทดสอบในเครื่อง 92/92 และ Chrome 28/28 ผ่านการตรวจซ้ำของทั้งสองบทบาท หากต้องย้อนรุ่นให้ตรวจงานค้างและ compatibility ก่อน คง schema ตาม [แผนกู้คืน](RESTORE.md)

**ขั้นตอนถัดไป** รอเจ้าของตรวจผลและอนุมัติแยกตาม [Git workflow](guidelines/git-workflow.md) ยังไม่มีการเผยแพร่หรือเริ่ม Phase B
