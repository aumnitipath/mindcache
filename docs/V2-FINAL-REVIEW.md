# MindCache V2 · Final Review

**Verdict: CONDITIONAL**

ไม่พบ P0 หรือ P1 ชุดทดสอบในเครื่องผ่านทุกคำสั่ง แต่มี P2 สี่ข้อ สองข้อแรกควรแก้ก่อนเปิด PR `develop → main` และยังขาดหลักฐานที่เครื่องนี้ให้ไม่ได้ คือผล CI ของ SHA นี้, Telegram บนอุปกรณ์จริง และการสำรองกับซ้อมกู้คืนฐานจริง

> **หลังรีวิว:** P2 ทั้งสี่ข้อแก้แล้วบน `fix/v2-final-review` ดู[ผลและข้อจำกัด](V2-PROGRESS.md#แก้-p2-จาก-final-review) รายงานและ verdict ด้านล่างเป็นของ SHA ที่ตรวจเท่านั้น ยังไม่ได้ตรวจใหม่ทั้งรอบ

## Candidate

| รายการ | ค่า |
| --- | --- |
| Branch | `develop` ตรงกับ `origin/develop` ที่ fetch ไว้ล่าสุด |
| Candidate SHA | `f4d15f153a591956cb25338676efd493fc9d47a0` |
| Baseline ก่อน V2 | `1d8412ee716e4f76d48bf8677208e2d92babd655` เป็นบรรพบุรุษของ candidate |
| ขนาด diff | 153 ไฟล์ +16,262/−2,578 |
| วันที่ตรวจ | 2 ม.ค. 2027 (Asia/Bangkok) |

วิธีตรวจ: อ่านโค้ดเทียบ baseline แล้วรันคำสั่งทั้งหมดในสำเนา clone แยกที่ SHA เดียวกัน ไม่มี `.dev.vars` ใช้ D1 จำลองและข้อมูลปลอม สคริปต์จำลองปัญหาอยู่นอก repo ไม่ได้แก้ source, tests หรือ migrations และไม่ได้รันคำสั่ง remote ของ Git, Wrangler หรือบอต มีการเปิดอ่านเอกสารสาธารณะของ Cloudflare และ source สาธารณะของ TDLib เท่านั้น

ผู้ตรวจคนเดียวทำทั้งรอบ ไม่ได้เรียก release-reviewer, test-verifier หรือ code-reviewer แยกตามที่ 0.G4 ระบุ จึงยังไม่นับเป็นการตรวจอิสระจากหลายบทบาท

## ผลรันจริง

| คำสั่ง | ผล |
| --- | --- |
| `git status --short` | ว่างก่อนเริ่มตรวจ |
| `git rev-parse HEAD` | `f4d15f153a591956cb25338676efd493fc9d47a0` ทั้ง repo และสำเนา |
| `pnpm install --frozen-lockfile --offline` | สำเร็จ มีคำเตือนว่าไม่รัน build scripts ของ esbuild และ workerd |
| `pnpm check` | exit 0, 138/138 ไม่มี skip |
| `pnpm build` | exit 0, Wrangler `--dry-run`, Worker gzip 88.82 KiB |
| `pnpm test:e2e` | exit 0, 66/66 ทั้ง desktop และ mobile |
| `git diff --check` | exit 0 ทั้ง working tree และช่วง baseline ถึง HEAD |
| `node --test .github/release.test.mjs` | exit 0, 6/6 |
| `node .github/release.mjs check` ด้วย `BASE_SHA` เป็น baseline | exit 0, migrations เป็นแบบเพิ่มต่อท้าย |
| `wrangler d1 migrations apply --local` สองรอบ | exit 0, ติดตั้ง 0001–0006 ครบ รอบสองไม่มีงานค้าง |
| `wrangler dev --local` และ `pnpm smoke` บน 127.0.0.1:8799 | exit 0 |

**NOT RUN:** hosted CI ของ SHA นี้, Telegram จริงบน iPhone และ Desktop, CPU และโควตาจริงบน Cloudflare, การตั้งค่าจริงของ environments และ branch protection, backup, restore, migration และ rollback บนระบบจริง

## Findings

### P2-1 · บอตเงียบเมื่อบันทึกลิงก์ที่ชื่อ host ไม่มีจุด

- **ตำแหน่ง:** [card.ts:88](../api/integrations/telegram/card.ts#L88), [bot.ts:314](../api/integrations/telegram/bot.ts#L314), [bot.ts:357](../api/integrations/telegram/bot.ts#L357), [automation.ts:391](../api/modules/automation/automation.ts#L391)
- **ที่มา:** การ์ดเป็น regression ของ Phase B เพราะ baseline แสดง URL เป็นข้อความ ไม่มีปุ่ม `url` ส่วน digest มีปัญหานี้ตั้งแต่ baseline
- **Root cause:** `url()` รับ host เช่น `localhost` หรือ `nas` แต่ Telegram ปฏิเสธปุ่มที่ host ไม่มีจุด ([TDLib LinkManager](https://github.com/tdlib/td/blob/master/td/telegram/LinkManager.cpp) คืน `Wrong HTTP URL`) `transport.ts` แปลงเป็น `Delivery("rejected")` แล้ว `webhook()` ปิดงานโดยไม่แจ้งเจ้าของ
- **Evidence:** จำลอง Telegram ให้ตอบ 400 ตามกฎนี้ แล้วส่ง `http://localhost:3000/a https://example.com/b` ข้อมูลลง D1 ทั้งสองรายการ แต่การ์ดแรกถูกปฏิเสธและการ์ดที่สองไม่ถูกส่งเลย กด `show:1:1` ก็ไม่ได้การ์ด ส่วน digest ที่มี `http://nas/a` ถูกบันทึกเป็น `failed` แล้วเลื่อนไปสัปดาห์หน้า ยังไม่ได้ทดสอบกับ Telegram จริง
- **Impact:** เจ้าของไม่รู้ว่าบันทึกสำเร็จ และจัดการรายการนั้นผ่านการ์ดไม่ได้ digest จะล้มทุกสัปดาห์ตราบใดที่ลิงก์แบบนี้อยู่ในห้ารายการเก่าสุดที่ยังไม่อ่าน ข้อมูลไม่หาย
- **Fix ที่เสนอ:** ใช้ helper เดียวตัดสินว่า URL ใช้เป็นปุ่มได้หรือไม่ ถ้าไม่ได้ให้ละปุ่มและแสดง host เป็นข้อความ ใช้ทั้งใน card และ digest และให้ลูปส่งการ์ดทำรายการถัดไปต่อเมื่อใบหนึ่งถูกปฏิเสธ
- **Regression test:** ส่งลิงก์ host ไม่มีจุดคู่กับลิงก์ปกติ ตรวจว่าได้การ์ดครบและไม่มีปุ่ม `url` ที่ใช้ไม่ได้ และตรวจ digest แบบเดียวกัน

### P2-2 · งานที่ตายกลางทางถูกหยิบซ้ำไม่จำกัดและบล็อกคิว

- **ตำแหน่ง:** [queue.ts:31](../api/jobs/queue.ts#L31), [queue.ts:63](../api/jobs/queue.ts#L63)
- **ที่มา:** มีตั้งแต่ baseline และ Phase A กับ D ยังไม่ได้ปิด
- **Root cause:** เพดานสามครั้งตรวจเฉพาะใน `catch` ถ้า Worker ถูกหยุดก่อนถึงคำสั่งปิดงาน แถวจะยังเป็น `pending` และ `due` ไม่เปลี่ยน คำสั่งหยิบงานไม่ตรวจ `attempts` และเรียงตาม `due` จึงเลือกงานเดิมก่อนเสมอ
- **Evidence:** จำลอง Worker ที่หยุดหลังหยิบงาน 10 รอบ ห่างกัน 5 นาที งานแรกมี `attempts=10` และยัง `pending` งาน export ที่ตามหลังมี `attempts=0`
- **Impact:** cron ทำได้รอบละหนึ่งงาน งานเดียวจึงหยุด export, metadata และ AI ที่รออยู่ได้ทั้งหมด ขัดกับกฎจำกัด retry ใน AGENTS.md โอกาสเกิดต่ำเมื่อ `FETCH_ALLOWLIST` ว่าง และสูงขึ้นเมื่อเปิดดึงเว็บ เพราะต้อง parse HTML ถึง 128 KiB ภายใต้ CPU 10 ms
- **Fix ที่เสนอ:** ให้คำสั่งหยิบงานรับเฉพาะ `attempts < maxJobAttempts` และให้ cleanup ปิดงาน `pending` ที่ lease หมดและครบเพดานเป็น `failed` โดย export ต้องปิดรอบและแจ้งเจ้าของเหมือนเส้นทางเดิม ไม่ต้องเพิ่ม migration
- **Regression test:** จำลอง Worker หยุดหลังหยิบงานสามครั้ง ตรวจว่างานเป็น `failed` งานถัดไปได้ทำ และ export แจ้งเจ้าของหนึ่งครั้ง

### P2-3 · export ผ่านบอตแทบไม่มีโอกาสเสร็จเมื่อคลังใหญ่และยังใช้งานอยู่

- **ตำแหน่ง:** [0005_export.sql:37](../migrations/0005_export.sql#L37), [export.ts:92](../api/jobs/export.ts#L92), [automation.ts:182](../api/modules/automation/automation.ts#L182), [Settings.tsx:124](../web/features/settings/Settings.tsx#L124)
- **ที่มา:** ผลข้างเคียงของการแก้ความครบถ้วนใน Phase A โดย baseline ส่งต่อได้แต่ไฟล์อาจไม่ตรงกัน [V2-PROGRESS](V2-PROGRESS.md) บันทึกเรื่องใช้เวลาหลายวันไว้แล้ว
- **Root cause:** ทุก UPDATE บน `bookmarks` เพิ่ม `library_revision` รวมฟิลด์ที่ไม่อยู่ในไฟล์สำรอง เช่น `link_status` และ `misses` รอบ export ผูกกับ revision เดียวแต่ใช้ประมาณสามงานต่อ 10 รายการ
- **Evidence:** เมื่อเดินด้วย cron อย่างเดียว 10 รายการใช้ 6 รอบ, 50 ใช้ 18 รอบ และ 100 ใช้ 33 รอบ (2.8 ชั่วโมง) ประมาณต่อที่ 1,000 รายการคือราว 25 ชั่วโมง การอัปเดตแค่ `link_status` หนึ่งแถวระหว่างรอบทำให้ export ล้มพร้อมข้อความ “ชุดสำรองไม่สมบูรณ์”
- **Impact:** ระบบแจ้งเมื่อล้มและไม่ส่งชุดผิดว่าเป็นชุดสมบูรณ์ แต่เส้นทางสำรองนี้พึ่งไม่ได้ และ Settings ยังแนะนำให้ใช้เมื่อไฟล์ใหญ่เกินไป การส่งออกจาก Mini App ไม่ผูกกับ cron จึงเป็นทางหลักได้
- **Fix ที่เสนอ:** ระยะสั้น แก้ข้อความในบอตและ Settings ให้แนะนำ Mini App เป็นทางหลัก ระยะต่อไป เพิ่ม migration ให้ trigger นับเฉพาะคอลัมน์ที่อยู่ในไฟล์สำรอง และพิจารณารวม JSON กับ CSV เป็นงานน้อยลง ข้อหลังเปลี่ยน schema จึงต้องอนุมัติแยก
- **Regression test:** เริ่ม export แล้วอัปเดตเฉพาะ `link_status` รอบต้องเสร็จ ส่วนการแก้ชื่อระหว่างรอบต้องยังทำให้ล้ม

### P2-4 · URL จริงที่มี `%` นอกรูปแบบ UTF-8 บันทึกไม่ได้ทุกช่องทาง

- **ตำแหน่ง:** [url.ts:26](../shared/url.ts#L26), [url.ts:45](../shared/url.ts#L45), [api/url.ts:18](../api/url.ts#L18), [import.ts:60](../web/features/settings/import.ts#L60)
- **ที่มา:** มีตั้งแต่ baseline
- **Root cause:** `sensitive()` และ `canonical()` เรียก `decodeURIComponent` กับ path และชื่อ query โดยไม่รับ `URIError`
- **Evidence:** `https://example.com/100%`, `/50%-off`, `/%A1%D2%C3` (ภาษาไทยแบบ TIS-620) และ `/?%A1=1` ถูกปฏิเสธทั้งหมด API ตอบ 409 ส่วน `/?q=%A1%D2` ผ่าน
- **Impact:** เก็บลิงก์เว็บไทยรุ่นเก่าบางส่วนไม่ได้ ตอนนำเข้าระบบนับเป็น “ผิดรูปแบบ” โดยไม่บอกว่าเป็นรายการใด และบอตแจ้งว่าลิงก์ใช้ไม่ได้ทั้งที่เปิดได้
- **Fix ที่เสนอ:** ถอดรหัสแบบปลอดภัย ถ้าถอดไม่ได้ให้ใช้ข้อความเดิมตรวจต่อ canonical ของ URL ที่เคยบันทึกได้ไม่เปลี่ยน
- **Regression test:** บันทึก URL ทั้งสี่แบบผ่าน `canonical`, บอต, capture API และ import พร้อมตรวจว่า key ของ URL เดิมเท่าเดิม

### P3

| ข้อ | ตำแหน่งและสาเหตุ | ผลกระทบ | Fix และ test |
| --- | --- | --- | --- |
| P3-1 | [metadata.ts:15](../api/jobs/metadata.ts#L15), [ai.ts:30](../api/modules/ai/ai.ts#L30), [feeds.ts:181](../api/modules/automation/feeds.ts#L181) ถือว่า `LOCAL_ONLY` เปิดเมื่อมีค่าใดก็ได้ แต่ [writes.ts:64](../api/modules/bookmarks/writes.ts#L64) และ [save.ts:137](../api/modules/shortcut/save.ts#L137) ต้องเป็น `"true"` | ตั้ง `"false"` แล้ว fetch กับ AI ยังปิด เป็นความผิดพลาดฝั่งปลอดภัย แต่หาสาเหตุยาก | ใช้ helper เดียว ทดสอบค่า `"true"`, `"false"` และไม่ตั้งค่า |
| P3-2 | [Dashboard.tsx:62](../web/features/dashboard/Dashboard.tsx#L62) กราฟ 30 วันมีข้อมูลเฉพาะใน `title` ของ `span` | screen reader, คีย์บอร์ด และจอสัมผัสอ่านค่ารายวันไม่ได้ | เพิ่มสรุปหรือรายการข้อความที่เข้าถึงได้ ทดสอบด้วย role และชื่อ |
| P3-3 | [app.ts:23](../api/app.ts#L23) เทียบ webhook secret ด้วย `!==` มีตั้งแต่ baseline | ความเสี่ยงจาก timing ต่ำมากผ่านเครือข่าย | เทียบ digest แบบเวลาคงที่ ทดสอบ secret ผิดความยาวและผิดค่า |
| P3-4 | [DEPLOY.md:75](DEPLOY.md#L75) ยังอ้าง `api/ai.ts` และ [PROGRESS.md:16](PROGRESS.md#L16) กับบรรทัด 18 อ้างไฟล์ก่อนย้าย | ทำตามคู่มือแล้วหาไฟล์ไม่พบ | แก้เป็น `api/modules/ai/ai.ts` และใส่หมายเหตุในบันทึกเก่า ตรวจ path ด้วยสคริปต์ |
| P3-5 | [ai.ts:20](../api/modules/ai/ai.ts#L20) ตารางราคา OpenAI หมดอายุ 27 ม.ค. 2027 | เส้นทาง OpenAI ปิดเองหลังวันนั้น เป็นการออกแบบให้ปลอดภัย ไม่กระทบค่าเริ่มต้นที่ปิด AI | ทวนราคาก่อนเปิดใช้ ไม่ต้องแก้ตอนนี้ |

## ผลตามหัวข้อ

| หัวข้อ | ผล |
| --- | --- |
| Cross-phase regression | ชุดเดิมและชุดใหม่ผ่าน พบ regression หนึ่งจุดที่ P2-1 |
| Architecture | ทุกช่องทางบันทึกยังจบที่ `insert()` เดียว ไฟล์ย้ายตาม feature และ `package.json` ไม่เปลี่ยนจาก baseline |
| API compatibility | `GET /api/bookmarks` ยังคืน array เมื่อไม่ส่ง `paged=1` และ client เก่ายังใช้ OFFSET ได้ |
| Auth และ owner isolation | ยิง 15 คำขอใส่ข้อมูลของเจ้าของอื่น ไม่มีข้อมูลรั่ว คำขอเขียนได้ 409 และแถวเป้าหมายไม่เปลี่ยน |
| D1 และ migrations | 0004–0006 เป็นไฟล์เพิ่มใหม่ upgrade จาก schema 0003 รักษาค่าเดิม ตั้ง lock ตรงตาม `source` และ `foreign_key_check` กับ `quick_check` ผ่าน |
| Race conditions | version, lease, nonce ของ webhook, feed state และ session ตรวจซ้ำในคำสั่งเขียน ช่องที่เหลือคือ P2-2 |
| Telegram 64 byte | callback ยาวสุดที่ ID และ version เท่า `MAX_SAFE_INTEGER` คือ 43 byte ข้อความไทย 63 byte ผ่านและ 66 byte ถูกปฏิเสธ |
| UI และ accessibility | contrast ของข้อความต่ำสุด 5.15:1 และเส้นขอบ control ต่ำสุด 3.91:1 ทั้งสองธีม ภาพ mobile และ desktop ไม่พบการล้น เหลือ P3-2 |
| Performance | รอบ cron ที่หนักสุดในการจำลอง (3 เตือน, digest, ฟีดใหม่ 20 รายการ) เรียก D1 39 ครั้ง บันทึก 5 ลิงก์ผ่านบอตเรียก D1 5 ครั้ง |
| Free Tier | ต่ำกว่าเพดาน 1,000 queries ต่อ invocation ซึ่งนับ batch เป็นหนึ่ง และ 50 external subrequests ค่าเริ่มต้นปิด AI และ fetch การนำเข้า 10,000 รายการในวันเดียวยังเกินโควตาเขียนตามที่บันทึกใน [perf-d4](evidence/v2/perf-d4.md) CPU 10 ms ยังไม่ได้วัดจริง |
| Secrets | สแกนบรรทัดที่เพิ่มใน diff ด้วยรูปแบบ token ที่พบบ่อย ไม่พบ |
| CI/CD และ rollback | deploy ต้องมี `MINDCACHE_AUTO_DEPLOY=approved` บน protected `main` migration แยก workflow และต้องยืนยัน SHA, รายชื่อไฟล์และหลักฐาน recovery ตรวจจากไฟล์เท่านั้น |

## Acceptance criteria

| เกณฑ์จากแผน V2 หัวข้อ 4 | สถานะ |
| --- | --- |
| Phase 0 มีตารางย้ายไฟล์และผลเปรียบเทียบ | ผ่านตามบันทึกใน [V2-PROGRESS](V2-PROGRESS.md) ไม่ได้ทำซ้ำทั้งตาราง |
| A1–A5 มีผลก่อนและหลัง | ผ่านตามบันทึก และ regression tests ผ่านในรอบนี้ |
| fresh install, legacy migration, export round trip, batch failure | ผ่านในชุดทดสอบรอบนี้ |
| downgrade compatibility | ผ่านบางส่วน ชุดทดสอบจำลองการแก้ข้อมูลจาก Worker รุ่นเก่าบน schema ใหม่ (`tests/integrity.test.ts:203`) รอบนี้ไม่ได้รัน Worker baseline ทั้งตัวบน schema 0006 |
| tests เดิมและใหม่ผ่าน ไม่ลบ assertion เพื่อให้ผ่าน | ผ่าน มี assertion เดิมถูกเปลี่ยนสองบรรทัด คือรูปแบบเรียก `accept` ที่เปลี่ยนไปใช้ ref และข้อความตอบของบอต |
| ภาพ Bot และ Mini App | มีภาพ Playwright จากรอบนี้ ส่วน Telegram จริงยังไม่ได้ตรวจ |
| performance, budget และไม่มี secret | มีผลวัดในเครื่องแยกจากประมาณการ การสแกน secret ไม่พบ |
| CI ของ Phase 0–D ผ่านก่อน final review (0.G4) | **ยังไม่ยืนยัน** เพราะรอบนี้ห้ามใช้คำสั่ง remote |

## เงื่อนไขก่อนเปลี่ยนเป็น READY

1. แก้ P2-1 และ P2-2 บน `fix/v2-final-review` จาก `develop` ล่าสุด พร้อม regression tests แล้วตรวจซ้ำบน SHA หลัง merge
2. เจ้าของตัดสินใจเรื่อง P2-3 และ P2-4 ว่าจะแก้ในรอบเดียวกันหรือรับเป็นข้อจำกัด
3. ยืนยันว่า `MindCache verification` ผ่านบน SHA สุดท้ายของ `develop`
4. ตรวจ Telegram จริงบน iPhone และ Desktop โดยเน้นการ์ด, Back button, คีย์บอร์ด และการดาวน์โหลดไฟล์สำรอง

ก่อนเปลี่ยนระบบจริงต้องอนุมัติแยกอีกชั้น: สำรอง SQL เต็ม, ซ้อม restore, ตรวจงานค้างในคิว, apply เฉพาะ migration ที่ค้างตาม ledger จริง แล้วจึง deploy ตาม [DEPLOY](DEPLOY.md) และ [RESTORE](RESTORE.md)

`origin/main` ที่เห็นในเครื่องยังเป็น commit แรก `ed43278` และไม่มี migrations PR `develop → main` จึงนำทั้งโปรเจกต์ขึ้น ไม่ใช่เฉพาะ V2 ผู้อนุมัติควรดู diff เต็ม และตรวจ ledger ของฐานจริงแยก เพราะการเทียบไฟล์กับ `main` เดิมไม่ได้บอกว่าฐานจริงอยู่ที่ migration ใด
