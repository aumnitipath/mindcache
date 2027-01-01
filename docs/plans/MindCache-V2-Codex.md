# MindCache V2 · ผลตรวจโค้ดและ Master Prompt สำหรับ Codex

30 ธันวาคม 2569 • [aumnitipath/mindcache ที่ตรวจ](https://github.com/aumnitipath/mindcache/tree/1d8412ee716e4f76d48bf8677208e2d92babd655) • develop • `1d8412ee716e4f76d48bf8677208e2d92babd655`

## วิธีใช้

วางไฟล์นี้ไว้ที่ docs/plans/MindCache-V2-Codex.md ในสำเนาที่ใช้พัฒนา และตั้งเป็น Active Development Plan ใน docs/README.md หากใช้ดัชนีนี้ เปิด Codex แล้วส่งข้อความในกรอบนี้ งานรอบที่จัดทำเอกสารนี้อ่าน GitHub เท่านั้น คำสั่งด้านล่างสำหรับรอบพัฒนาในเครื่องของผู้ใช้

```text
อ่าน AGENTS.md และ nested AGENTS.md, docs/README.md, docs/plans/MindCache-V2-Codex.md ทั้งไฟล์ และ progress/guidelines ที่เกี่ยวข้อง ใช้ Execution & Git Workflow ด้านล่างแทนคำสั่งเดิมที่ให้ทำต่อเนื่อง ตรวจสถานะจริงก่อนเริ่ม รักษางานที่ทำแล้ว ดำเนินการเฉพาะ phase ที่ได้รับอนุมัติ (รอบปัจจุบัน Phase A และตรวจรับ Phase 0) แล้วหยุดรอเจ้าของ ห้ามเริ่ม phase ถัดไปเอง Phase E ยังไม่ดำเนินการ
รักษา Telegram single-owner, ภาษาไทย, Asia/Bangkok, TypeScript strict, Hono, React/Vite/Tailwind, pnpm, Worker/D1 เดิม และ Free Tier ปิด AI/fetch โดยปริยาย ใช้ local fixture, D1 local และ mock เท่านั้น ห้าม deploy, remote migration, อ่าน secrets, เรียก AI หรือแตะ production
เขียน regression tests ก่อนแก้ bug ตรวจ acceptance criteria และบันทึกหลักฐานจริงใน docs/V2-PROGRESS.md ใช้ Git ตาม approval gates ด้านล่าง สร้าง local atomic commits เมื่อผ่านเกณฑ์เท่านั้น การ push/PR และ merge ต้องรออนุมัติแยก
```

## 0. Execution & Git Workflow (บังคับใช้ทุก Phase)

### 0.G1 สถานะและ Branch

ใช้ [กฎถาวร](../../AGENTS.md) และ [Git workflow](../guidelines/git-workflow.md) ทุกครั้ง main เป็น Production Branch และ develop เป็น Integration Branch ใช้หนึ่งสาขาต่อ phase หรือ feature เก็บ 0+A ที่เริ่มไปแล้วในสาขาเดียว และตรวจรับ D1–D4 ทีละส่วนในสาขา D

- ตรวจ git status (รวม untracked), current branch, HEAD, git diff, staged diff, remotes และ progress ก่อนเริ่มทุกครั้ง ห้ามอ่านหรือแสดง secrets จาก config/remote URL ตรวจความแตกต่างจาก SHA audit เดิมและบันทึก baseline จริง ห้าม reset, clean, discard, force push, stash อัตโนมัติ หรือเขียนทับงานผู้ใช้
- รอบปัจจุบัน: Phase 0 และ A อาจอยู่ใน working copy เดียวกัน ให้รักษาทั้งหมด หากอยู่บน feature branch ที่เหมาะสมให้ใช้ต่อ หากอยู่บน develop/main และสามารถสร้าง branch จาก HEAD ปัจจุบันโดยไม่สูญเสียงาน ให้ใช้ feat/v2-phase-0-a ตรวจ ancestry และ diff กับ develop ก่อน PR หากมีงานอื่นปะปนหรือ base ไม่ถูกต้อง ให้หยุดรายงาน ห้ามฝืนแยกย้อนหลัง
- Phase ใหม่ต้องแตกจาก develop ล่าสุดที่รวม PR ก่อนหน้าแล้ว ใช้ fetch และ fast-forward only เมื่อ working tree ปลอดภัย หาก diverged ให้หยุด ไม่ rebase/reset อัตโนมัติ

| Phase               | Branch                                        | Model / Reasoning ที่แนะนำ                   |
| ------------------- | --------------------------------------------- | -------------------------------------------- |
| 0 + A (รอบปัจจุบัน) | feat/v2-phase-0-a หรือ branch เดิมที่ตรวจแล้ว | GPT-6.3 Astra High                           |
| B                   | feat/v2-phase-b                               | GPT-6.2 Sol Medium                           |
| C                   | feat/v2-phase-c                               | GPT-6.2 Sol High                             |
| D1–D4               | feat/v2-phase-d                               | D1/D4 Astra High, D2 Sol High, D3 Sol Medium |
| Final fixes         | fix/v2-final-review                           | Astra High                                   |
| Independent review  | develop ที่ตรึง SHA                           | Astra High ใน Chat ใหม่พร้อม release-reviewer                      |

ชื่อโมเดลเป็นคำแนะนำ ให้เจ้าของเลือกใน Codex ไม่อ้างว่าสามารถสลับโมเดลเองได้ Phase D ใช้ branch เดียว แต่หยุดทุก subphase

### 0.G2 Approval gates และ state machine

ทุก START และ CONTINUE A ทำงานตาม [Git workflow](../guidelines/git-workflow.md) ให้ครบในหน่วยที่อนุมัติ ตรวจ merge และ CI ของ PR ก่อนหน้า เก็บ baseline เขียน regression test ก่อนแก้บั๊ก พัฒนาและตรวจเต็มชุดตามหัวข้อ 3–4 ตรึง base, HEAD และ diff รวมไฟล์ใหม่

- ทุก Phase และ subphase เรียก test-verifier (Sol Medium) และ code-reviewer (Astra High) อัตโนมัติ ใช้ release-reviewer (Astra High) เมื่อตรวจ migration ความเสี่ยงสูงและ Final Review ตรวจโมเดลจริงก่อนใช้ ไม่เปลี่ยนเอง
- รอผลครบ ยืนยันหลักฐาน แก้เฉพาะในขอบเขต ตรวจซ้ำไม่เกินสองรอบ ตรวจเต็มชุด อัปเดต guidelines และ [progress](../V2-PROGRESS.md) หากต้องเปลี่ยน scope, architecture, contract, schema, dependency สำคัญ, ค่าใช้จ่ายหรือเสี่ยงต่อข้อมูล ให้หยุดขออนุมัติ
- เกณฑ์จบ Phase รวม atomic local commits และ verification บน final HEAD ที่ตรงกับผล review เสมอ ร่าง PR แล้วหยุด READY FOR HUMAN REVIEW หรือ BLOCKED การอนุมัติเริ่มงานไม่รวม remote actions ใช้ Merge Commit ทั้งสองขั้น

### 0.G3 คำสั่งสั้นสำหรับเจ้าของ (ส่งใน Codex)

| คำสั่ง                         | ผลที่อนุญาต                                                                        |
| ------------------------------ | ---------------------------------------------------------------------------------- |
| CONTINUE A                     | รักษางานเดิม ทำ A1–A5 ให้ครบ ตรวจรับ 0+A แล้วหยุด                                  |
| START B / START C / START D1   | ตรวจ PR ก่อนหน้า merge และ CI ผ่านแล้ว สร้าง branch ตามตาราง ทำเฉพาะงานที่ระบุ                |
| START D2 / START D3 / START D4 | ทำ subphase ที่ระบุบน branch D เดิม หลังอนุมัติ subphase ก่อนหน้า                  |
| REVIEW CURRENT                 | ตรวจอย่างเดียว รายงาน findings และหยุด                                             |
| FIX APPROVED FINDINGS          | แก้เฉพาะ findings ที่เจ้าของอนุมัติและทดสอบซ้ำ                                     |
| APPROVE PR CURRENT             | push เฉพาะ commits ที่ตรวจแล้วและเปิด PR เข้า develop ไม่อนุมัติ merge หรือ deploy |
| CHECK MERGE                    | ตรวจ PR/CI และ sync develop อย่างปลอดภัย แล้วหยุด                                  |
| FINAL REVIEW                   | ตรวจ develop ล่าสุดใน Chat ใหม่พร้อม release-reviewerตาม 0.G4 ไม่แก้ source                              |
| START FINAL FIXES | กลับบริบท implementation แก้ findings ที่อนุมัติและผ่าน gates เดิม |
| APPROVE AUTO DEPLOY | อนุมัติเปิด gate ตามเงื่อนไข release แยกจาก merge และ remote migration |
| FINAL VERIFICATION | ตรวจอิสระบน develop ล่าสุดหลัง merge งานแก้ทั้งหมด ทวน SHA, findings และผลทดสอบเต็มชุด แล้วหยุดรออนุมัติ release |
| APPROVE RELEASE PR             | สร้าง PR develop → main หลัง final verification เท่านั้น ไม่อนุมัติ merge/deploy   |

ทุกคำสั่งต้องตรวจสถานะจริงและ quality gates ก่อนทำงาน REVIEW CURRENT และ FIX APPROVED FINDINGS ใช้เสริมเมื่อเจ้าของต้องการเท่านั้น รอ START ใหม่เสมอแม้ CHECK MERGE ผ่านแล้ว D1–D4 เป็น subphase ของ PR เดียว จึงรออนุมัติทีละ subphase และเปิด PR ของ D เมื่อ D4 ผ่านครบเท่านั้น

คำสั่งทุกข้อยังอยู่ภายใต้ AGENTS.md และข้อห้ามด้าน production; หากกฎขัดกันให้รายงานและรอเจ้าของ ไม่แก้ AGENTS.md เพื่อหลบข้อจำกัด

### 0.G4 Final review และ Release

หลัง Phase 0–D merge เข้า develop และ CI ผ่านแล้ว ใช้ Chat ใหม่พร้อม release-reviewerใน working copy ที่ตรงกับ develop ล่าสุด ตรึง SHA และตรวจเทียบ baseline ก่อน V2 ตรวจ cross-phase regression, architecture, API, auth, data integrity, migration, race conditions, Telegram, UI/accessibility, performance, Free Tier และ acceptance criteria ทั้งหมด รวม CI/CD readiness, exact SHA, protected environments, การปิด deploy โดยปริยายและแผน rollback เรียกผู้ทดสอบและผู้ตรวจโค้ดตามความเสี่ยง ไม่เกินสองคนพร้อมกัน รันชุดทดสอบหัวข้อ 4 จริง สร้าง docs/V2-FINAL-REVIEW.md ระบุ findings P0–P3, file:line, root cause, evidence, impact, fix และ regression test พร้อม verdict READY / CONDITIONAL / NOT READY / BLOCKED ห้ามแก้ source/tests ในรอบ review

หากพบปัญหา ให้กลับ Chat implementation สร้าง fix/v2-final-review จาก develop ล่าสุด แก้เฉพาะ findings ที่อนุมัติ ผ่าน gates เดิม แล้วให้ reviewer ตรวจซ้ำบน SHA หลัง merge หาก review artifact ต้องเก็บใน repo ให้ stage ผ่าน PR ที่ได้รับอนุมัติ ไม่ direct push

เมื่อ final verification ผ่านและเจ้าของอนุมัติ release จึงสร้าง PR develop → main ตรวจ CI และ automation ที่อาจ deploy อีกครั้ง เจ้าของเป็นผู้อนุมัติ merge แยกต่างหาก ตรวจ SHA และ tree ก่อนและหลัง merge ทุกครั้ง ถ้าเปลี่ยนให้ประเมินและทวนผลใหม่ การเปิด automatic deploy ต้องได้รับ APPROVE AUTO DEPLOY หลังยืนยัน migration safety และทบทวน gate ที่เปลี่ยนเท่านั้น ใช้เฉพาะ release ที่ผ่าน [เงื่อนไขระบบจริง](../DEPLOY.md) การสำรองข้อมูล, remote migration และ webhook ต้องอนุมัติแยกเสมอ

### 0.G5 การใช้เป็นกฎถาวร

กฎถาวรอยู่ใน AGENTS.md และ git-workflow.md ส่วนแผนนี้กำหนด scope, branches, model recommendations, คำสั่งและเกณฑ์ V2 ให้บันทึก phase/subphase, branch, PR URL, CI, merge SHA และ next allowed action ตามจริงใน progress ทุกครั้ง

## 1. ข้อสรุปสำหรับเจ้าของ

เริ่มด้วยการเก็บ baseline และจัดโครงสร้างใน Phase 0 จากนั้นแก้ความถูกต้องของ export และการแก้ข้อมูล แล้วลดขั้นตอนที่ใช้บ่อยที่สุดคือ “แชร์ → เห็นว่าบันทึกแล้ว → ค้นเจออีกครั้ง” เก็บ Dashboard เป็นหน้ารอง บอตใช้บันทึกเร็ว ส่วน Mini App ใช้ค้นและจัดการ เหตุผลที่ยังไม่เริ่มด้วย RAG คือข้อมูลที่ระบบมีจากเว็บเป็นเพียง title/description และหลายลิงก์ไม่มีแม้แต่ metadata

### หลักฐานและขอบเขต

อ่านโค้ดจาก GitHub connector โดยตรึง SHA ข้างต้น ตรวจตามเส้นทางเรียกใช้งานและชุดทดสอบที่พบ ไม่ได้ยืนยันรายการไฟล์ทุกไฟล์จาก recursive tree หรือสถานะที่ deploy แล้ว ไม่มีการทดสอบเจาะระบบ ไม่มีการอ่าน secrets หรือเรียก Telegram, AI, D1 จริง

- ฝั่ง Worker ตรวจ index, routes, auth, db, bookmarks, bot, telegram, url, fetch, jobs, feeds, automation, ai ใน api/ และ shared/{bookmarks,url,validation}.ts
- ฝั่งเว็บตรวจ web/{index.html,main.tsx,client.ts,style.css,settings.tsx,import.ts} และการตั้งค่า Vite/Playwright, package, Wrangler, migrations 0001–0003
- ตรวจกรณีทดสอบใน bot, retry, api, security, ai, consent, automation, review, ui, scripts และ app.spec รวม fixture ที่เกี่ยวข้อง ระดับความลึกต่างกันตามจุดเสี่ยง ไม่ใช่การรับรองความปลอดภัยทุกบรรทัด
- รันจริง Node 24.24.0 ใน scratch แยกจาก repo ใช้ node --test tests/scripts.test.mjs ผ่าน 2/2 ด้วย mock ทดสอบฟังก์ชันจริงจาก api/bookmarks.ts โดยเติมนามสกุล import ในสำเนาชั่วคราว ใช้ node:sqlite ในหน่วยความจำกับ migration จริง 3 ไฟล์และตัวแปลง prepare/bind/batch จำลอง D1 ไม่มีการจำลอง network หรือ React ในการทดลองนี้
- ติดตั้ง offline ด้วย pnpm 11.25.0 ไม่ผ่าน ERR_PNPM_NO_OFFLINE_META ของ Biome จึงไม่ได้รัน pnpm check, Miniflare, build หรือ Playwright ครบชุด รุ่นที่ repo ระบุคือ Node 22.22.3 และ pnpm 10.34.3 ผลเก่าใน docs/PROGRESS.md เป็นบันทึกคนละรอบ อย่านับเป็นผลปัจจุบัน

### ผลทดลองที่ทำซ้ำได้

| รหัส   | ลำดับการทดลองในเครื่อง                                                                                    | ผลที่พบ                                                              |
| ------ | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| A1     | สร้าง id 1–11 เรียก backup() เก็บ next แล้วเพิ่ม 12 อ่านหน้าแรกใหม่และหน้าที่สองด้วย next เดิมตาม jobs.ts | ได้ 11 แถวเท่าเดิม แต่ 12 เข้ามาแทน 2 ในไฟล์จำลอง ฐานต้นทางไม่ได้หาย |
| A2     | ดึง 10 แถว แก้แถวที่สองจากอีกทาง แล้วใช้ version เดิมวน edit favorite ทีละแถวแบบหน้าเว็บ                  | แถวแรกสำเร็จ แถวสองขัดแย้ง เหลือ favorite 1 รายการ                   |
| A3     | ส่ง title, folder_id, tags ค่าเดิมพร้อมแก้เฉพาะ note ตามฟอร์ม                                             | source เปลี่ยนจาก rule เป็น manual                                   |
| A4     | มี 10 แถว เรียก list หน้า 1, 2 และ backup ต่อด้วย next                                                    | ได้ 10, 0 และ next=1 นำไปสู่ชุดว่าง                                  |
| ควบคุม | ค้นคำไทยในแท็กแล้ว merge ซ้ำ JSON ทั้ง 10 แถว                                                             | พบ 10 และเพิ่มซ้ำ 0                                                  |

### เทียบของเดิมกับ V2

| งาน         | ของเดิมที่ตรวจพบ                                                                                   | การตัดสินใจ                                                                           |
| ----------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Capture     | webhook ตรวจ secret, owner ทั้งผู้ส่งและแชต, รองรับ 5 URL, caption/entity, note, tag, กันซ้ำ       | รักษากฎ pending edit จาก commit ล่าสุด เพิ่มฟอร์มในแอปและทางเลือก Shortcut            |
| Library     | Grid/List, favorites, unread, trash, โฟลเดอร์ซ้อน, drag, bulk, import Chrome/JSON, CSV/JSON, สถิติ | ใช้ service เดิม แก้ความครบถ้วนก่อนออกแบบใหม่                                         |
| ค้นหา       | instr/lower ชื่อ URL โน้ต แท็ก และตัวกรอง มี debounce 250 ms                                       | เพิ่ม summary การจัดลำดับและลิงก์เกี่ยวข้องแบบไม่เรียก AI                             |
| Automation  | Cron 5 นาที เตือน digest RSS/Atom ตรวจลิงก์ expiry และ delivery log                                | เพิ่มหยิบกลับมาอ่านแบบดึงเมื่อเปิดแอป ไม่เพิ่ม Cron                                   |
| AI          | rule + แนะนำหมวด แท็ก สรุปไทยจาก metadata มี consent, cache, epoch, budget และปุ่มยอมรับ           | ใช้ของเดิม แก้ผลกลับช้าและแสดงสถานะตรงจริง                                            |
| ช่องทางอื่น | ไม่พบ route รับ iOS Shortcut โดยตรงใน routes.ts หรือระบบเก็บไฟล์ต้นฉบับ                            | แยกสิทธิ์รับลิงก์ออกจาก session ส่วนรูป/PDF/OCR และ semantic เลื่อนจนพิสูจน์ต้นทุนได้ |

## 2. รายการแก้และเกณฑ์รับงาน

### Phase 0 · ปรับโครงสร้าง Backend และ Frontend โดยรักษาพฤติกรรมเดิม

เป้าหมายคือให้ทีมตามเส้นทางจากหน้าจอหรือคำสั่งบอตไปถึงกฎธุรกิจและ SQL ได้ง่าย ทดสอบแยกส่วนได้ และเปลี่ยนโค้ดทีละส่วน ใช้ modular monolith บน Worker เดียว คงระบบ build และ deploy เดิม โครงสร้างด้านล่างเป็นแนวทาง ให้ปรับตาม HEAD จริงและบันทึกเหตุผลที่ต่าง ห้ามสร้างโฟลเดอร์เปล่า คลาสกลาง หรือ interface ที่ไม่มีผู้ใช้จริง

#### 0.1 เก็บหลักฐานก่อนแก้

1. อ่าน AGENTS.md ที่ root และในตำแหน่งต้นทางและปลายทาง รวม docs/README.md, guidelines ที่เกี่ยวข้อง และ progress ที่มี ตรวจ git status ทั้ง tracked/untracked และ HEAD แยกงานผู้ใช้ออกจากการเปลี่ยนรอบนี้ ถ้ามีงาน V2 ทำแล้วให้ตรวจซ้ำและข้ามเฉพาะส่วนที่มีหลักฐานผ่าน
2. บันทึกแผนผัง import, public exports, entry points และตารางเส้นทางเก่า → ใหม่ใน docs/V2-PROGRESS.md ตรวจ import จาก tests, scripts, config, dynamic imports และ path ที่เขียนในเอกสารด้วย เก็บ URL อ้างอิง SHA และผล audit เดิมไว้เป็นประวัติ
3. ใช้ fixture แยกจากข้อมูลจริงและคำสั่งในหัวข้อ 4 เก็บ baseline ของ lint, typecheck, unit/integration, build, E2E และ local smoke พร้อมจำนวน test ที่ถูกค้นพบแต่ละชุด เก็บภาพมือถือ 390×844 และ desktop 1366×900 ธีมสว่างและมืดด้วยข้อมูลและเวลาคงที่ บันทึกขนาด bundle และจำนวน request ของหน้าเริ่มต้น
4. เพิ่ม characterization tests ก่อนย้ายโค้ดในส่วนที่ยังไม่มี coverage ยืนยันพฤติกรรมที่ต้องคงไว้ตามตาราง 0.4 บันทึกกรณีผิดเดิม A1–A5 แยกไว้ ห้ามสร้าง assertion ถาวรที่บังคับให้คง bug ห้ามแก้ bug ปนกับการย้ายไฟล์
5. ถ้า baseline ติดปัญหา ให้แยกปัญหาเดิมออกจาก regression ทำส่วนอิสระที่ตรวจได้ต่อ แต่ห้ามนับว่าผ่านหรือทำการย้ายที่ตรวจผลไม่ได้ ห้ามปิด test หรือลดความเข้มของ assertion เพื่อให้ผ่าน

#### 0.2 Backend · จัดตาม feature และขอบเขตงาน

```text
api/
  index.ts                   Worker entry และ scheduled export
  app.ts                     ประกอบ Hono, route และ middleware ตามลำดับเดิม
  middleware/                session, origin, error mapping ที่ใช้ร่วม
  modules/
    bookmarks/               การบันทึก แก้ไข ค้นหา และ export
    folders/                 การจัดหมวดและลำดับชั้น
    automation/              reminders, digest, expiry, feeds
    ai/                      consent, budget, suggestion
  integrations/
    telegram/                webhook handlers, card, callback, transport
    ai/                      provider adapters ที่มีอยู่
  jobs/                      claim, dispatch, retry
  database/                  D1 helpers ที่หลาย feature ใช้
```

- เริ่มจากแยกส่วนประกอบ Hono ออกจาก api/index.ts รักษา named export app และ default fetch/scheduled ตามที่ใช้อยู่ ตรวจการ mount /api, /healthz, /telegram/webhook พร้อมลำดับ middleware จากนั้นจัด bookmarks เป็น feature แรก ทดสอบให้ผ่านก่อนย้าย bot, automation และ AI ทีละส่วน
- แยก route/handler สำหรับแปลง input และ response, service สำหรับ use case, repository สำหรับ SQL เมื่อมีความรับผิดชอบแยกกันจริง ใช้ฟังก์ชัน TypeScript และ dependency ที่ส่งเข้ามาตามเดิม ไม่บังคับทุก feature มีไฟล์ครบทุก layer แยก tags, search, reminders เพิ่มเมื่อมีเหตุผล
- HTTP และ Telegram เรียกกฎธุรกิจร่วมกันต่อไป รักษาขอบเขต batch, transaction, lease, nonce, epoch และการตรวจ version ห้ามแยก SQL ที่ต้องสำเร็จพร้อมกันเป็นคนละ request ห้ามเพิ่มรอบ D1 เพียงเพื่อให้ตรงโครงสร้าง
- รักษา imports เดิมด้วย re-export ชั่วคราวเมื่อมีผู้ใช้เหลืออยู่ ห้ามทำสำเนา implementation สองชุด ย้ายผู้ใช้ภายในให้ครบแล้วจึงลบตัวเชื่อมที่พิสูจน์ได้ว่าไม่มีใครใช้ คงเส้นทางที่เป็น public contract

#### 0.3 Frontend · แยกหน้าจอ การจัดการสถานะ และการเรียก API

```text
web/
  main.tsx                   bootstrap และ mount เท่านั้น
  app/                       App, LibraryShell และการเริ่ม session
  features/
    bookmarks/               BookmarkList, BookmarkCard, EditDialog, BulkBar
    folders/                 FolderTree และตัวเลือกหมวด
    search/                  SearchBar และตัวกรอง
    dashboard/               Dashboard
    settings/                Settings, Import และ Export
  components/ui/             ส่วนแสดงผลที่ใช้ข้าม feature
  services/                  API client และ Telegram WebApp adapter
  styles/                    CSS และ theme เดิม
shared/                      Type, validation และ URL rules ที่ใช้ร่วมจริง
```

- เริ่มย้าย Dashboard กับ component ที่รับ props ก่อน จากนั้นแยก BookmarkCard, List, EditDialog, FolderTree และ Settings โดยคง DOM, CSS order, class, key, focus, aria และข้อความเดิม ย้าย state และ effect เป็น hooks หลังมี test ครอบคลุม ตรวจไม่ให้เกิด mount ซ้ำหรือ state หายโดยไม่ตั้งใจ
- เก็บ query, page, selection และ editing ไว้ที่เจ้าของ state เดียว แยก hooks เฉพาะที่มีหน้าที่ชัดเจน คง debounce, cancellation ที่มีอยู่, session reload, theme event, dynamic import และ Open Link เดิม ห้ามเพิ่ม state library หรือเปลี่ยน UI ใน Phase 0
- shared/ ต้องไม่มี dependency บน Hono, D1, React, window หรือ Telegram runtime ห้าม web import api หรือ api import web หลีกเลี่ยง barrel exports ที่ทำให้เกิดวงจร ใช้ import type เมื่อเหมาะสม
- คงตำแหน่ง tests เดิมถ้าไม่มีเหตุผลให้ย้าย เพราะ package.json ใช้ glob tests/_.test.ts และ tests/_.test.mjs หากจำเป็นต้องย้าย ให้แก้ discovery และพิสูจน์รายการ test ครบทั้ง Node และ Playwright

#### 0.4 เกณฑ์ผ่านและแผนย้อนกลับ

| ขอบเขต               | ตรวจเทียบก่อนและหลังด้วยข้อมูลจำลองเดียวกัน                                                                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| REST และ session     | method/path, status, JSON shape, headers, cookie, owner, origin, login/reload/revoke และการปฏิเสธสิทธิ์เดิม ปรับเฉพาะค่าเวลาหรือ token สุ่มในการเปรียบเทียบ              |
| Bot และงานเบื้องหลัง | ข้อความ ปุ่ม callback_data, pending edit, update ซ้ำ, job retry, cron ซ้อน, AI ปิดแล้วไม่มี provider call และ timeout ไม่ยิงซ้ำ                                          |
| D1                   | ไม่มี migration หรือการเปลี่ยน schema ใน Phase 0 เทียบจำนวนแถว ความสัมพันธ์ ค่าและ version หลังทำรายการชุดเดียวกัน รวม soft delete, restore, rollback และ import/export  |
| Mini App             | เปิดผ่าน Telegram จำลอง, ค้นหา, เปลี่ยนหน้า, แก้ไข, เลือกหลายรายการ, drag/drop, keyboard, เปิดลิงก์และหมด session เทียบภาพเดิมก่อนเริ่ม Phase C                          |
| คุณภาพโค้ด           | ตรวจ import ที่หายและวงจรใหม่ ไม่เพิ่ม any หรือ suppress เพื่อกลบข้อผิดพลาด ไม่มี dependency runtime ใหม่ ไม่มีคำขอหรือ D1 query เพิ่มจากการย้ายโค้ด อธิบายผลต่าง bundle |

- หลังย้ายแต่ละส่วนให้รัน typecheck และ tests ที่เกี่ยวข้อง ตรวจ diff, import และจำนวน test เมื่อจบ Phase 0 รันชุดเต็มตามหัวข้อ 4 อีกครั้ง ต้องไม่มี regression ใหม่หรือ test หาย ระบุผลต่างและหลักฐานจริง ห้ามใช้เพียง build ผ่านเป็นข้อสรุป
- หากพฤติกรรมเปลี่ยนโดยไม่ตั้งใจ ให้แก้หรือย้อนเฉพาะส่วนที่ Codex ทำในขั้นนั้นตามตารางย้ายไฟล์ ตรวจซ้ำก่อนทำต่อ ห้ามใช้ git reset --hard, clean, restore ทั้ง repo หรือทับงานก่อนหน้า
- อัปเดต docs/guidelines/architecture.md เมื่อมีไฟล์นี้ รวมถึงคู่มือและ links ที่ได้รับผลกระทบ บันทึก path ใหม่ของ A–D ใน progress แล้วอ้างตามฟังก์ชันที่ย้าย ห้ามสร้าง component ซ้ำใน Phase C ให้ปรับหน้าตาต่อจากของที่แยกไว้แล้ว
- เมื่อผ่านให้หยุดรออนุมัติตาม 0.G2 ก่อนเริ่ม A1 (ยกเว้นรอบปัจจุบันที่เจ้าของอนุมัติให้ทำ 0+A ต่อเนื่องแล้ว) จำกัด Phase 0 เฉพาะการจัดขอบเขตที่จำเป็น หากพบงานเสริมที่ไม่เกี่ยวกับ A–D ให้ลง backlog เพื่อไม่ให้การแก้ export ล่าช้า

### Phase A · P0 ความครบถ้วนของข้อมูลและ P1 ความถูกต้องของสถานะ

**A1 • P0 • Export ของบอตอ่านข้อมูลคนละเวลา** — api/jobs.ts 41–73, api/bookmarks.ts 310–349, web/settings.tsx 66–85

- งาน export อ่านหน้าเพื่อกำหนด cursor แล้ว document อ่านใหม่แยก JSON/CSV ข้อมูลจึงเลื่อนได้ ปัญหานี้เกิดได้แม้ URL ไม่ซ้ำ การเก็บเพียง max(id) ไม่ป้องกันแก้ไข ลบ หรือย้ายหมวดระหว่างทาง
- สร้าง export run ต่อ owner ผูก high-water id และ revision ของข้อมูลที่ส่งออก ใช้ keyset id DESC, id <= upper, id < before อ่าน 11 ส่ง 10 เก็บ next จากรายการที่ 10 เมื่อมีรายการที่ 11 เท่านั้น สร้าง JSON และ CSV จากรายการที่ materialize ครั้งเดียวต่อ part และใช้ซ้ำขณะ retry จำกัดขนาดและล้าง payload หลังสิ้นสุด
- ถ้าไม่ใช้ snapshot เต็ม ให้ตรวจ revision ก่อนและหลังทุก part และก่อนปิด run ครอบคลุม bookmark, tag relation, path และ purge ด้วย trigger ที่ทดสอบแล้ว หากเปลี่ยนให้แจ้งว่า “ชุดสำรองไม่สมบูรณ์ กรุณาส่งออกใหม่” ห้ามแจ้งสำเร็จหรือรวมคนละ run ส่ง manifest ปิดชุดเมื่อส่งครบเท่านั้น มี run id, part count, item count และ checksum ต่อ part ห้ามส่งไฟล์ว่างท้ายชุด แยก failed/unknown ห้ามส่งซ้ำเองเมื่อไม่ทราบผล ใช้กฎเดียวกันกับ Mini App
- JSON v1 คือข้อมูล bookmark และ path ไม่มี reminders, feeds, settings, opens, expiry ครบชุด ห้ามใช้เป็น backup ฐานเต็ม คงอ่าน v1 เดิมและป้องกันสูตรใน CSV ห้ามเขียน secret/session ลง export
- ผ่านเมื่อกรณี 0/1/9/10/11/20/21, insert/edit/purge/เปลี่ยน parent ระหว่าง part, timeout/429 และ resume คืนชุดเดิมครบหรือแสดง incomplete ชัดเจน ตรวจ URL, path, note, tags, flags, timestamps, summary และ deleted_at รายแถว ไม่พึ่ง count อย่างเดียว

**A2 • P1 • Bulk สำเร็จบางส่วน** — web/main.tsx 196–218, api/routes.ts PATCH bookmarks, api/bookmarks.ts 380–476

- เพิ่ม POST /api/bookmarks/bulk รับ {items:[{id,version}],patch} จำกัด 1–10 id ไม่ซ้ำ อนุญาตเฉพาะย้ายหมวด อ่านแล้ว ถังขยะ กู้คืน ตรวจ owner, folder, สถานะ และ version ของทุกแถวในเงื่อนไข SQL เดียว ใช้ CTE + json_each พร้อม guard นับครบก่อน UPDATE ... RETURNING ตรวจแผนและทดสอบจริงว่า guard ไม่ถูกประเมินซ้ำระหว่างอัปเดต หากใช้ batch ต้องทำให้ล้มทั้งชุดเมื่อ guard ไม่ผ่าน การพบ changes=0 หลัง batch อย่างเดียวไม่ rollback
- ส่ง 409 เมื่อขัดแย้งพร้อมให้โหลดใหม่และคงการเลือกที่ยังใช้ได้ ผ่านเมื่อ stale ตำแหน่งแรก/กลาง/ท้ายทำให้เปลี่ยน 0 แถว สำเร็จครบ N แถว version เพิ่มครั้งเดียว คำขอเดียวต่อการกระทำ ไม่มีการเขียนข้ามเจ้าของ

**A3 • P1 • สถานะ manual กว้างเกินจริง** — web/main.tsx 583–595, api/bookmarks.ts 390–428, api/jobs.ts 16–35, api/ai.ts 342–363

- ส่งเฉพาะ diff ที่ normalize แล้ว ข้าม PATCH ว่าง ตรวจฝั่ง server ซ้ำ ใช้ค่าที่ trim จริง แยกการล็อกชื่อและหมวดออกจากการแก้แท็กหรือโน้ต งาน metadata ที่กลับช้าต้องเคารพการแก้มือทีละฟิลด์ ห้ามทับข้อมูลเดิมของผู้ใช้
- ผ่านเมื่อแก้ note อย่างเดียวแล้วยังได้ชื่อจาก metadata แก้หมวดเองแล้วชื่อยัง enrich ได้ หมวดไม่ถูกทับ แท็กเดิมไม่หายและ UI แจ้งเมื่อชนเพดาน 20 แท็ก

**A4 • P1 • Pagination และสถานะบอต** — api/bookmarks.ts 71–106, api/bot.ts 62–112, 134–150, 212–225, web/main.tsx 561–579

- เพิ่ม listPage คืน {items,nextCursor,hasMore} แบบ opt-in รักษา array เดิมสำหรับ caller เก่า แยก random และ export ทดสอบทั้งสอง API เก็บ cursor stack สำหรับย้อนกลับ รีเซ็ตเมื่อ filter เปลี่ยน โหลดหน้าก่อนถ้าลบรายการสุดท้าย
- ตอนนี้ page, pending edit และ consent ใช้ settings.conversation ช่องเดียว เปิด /list ที่มี 10 แถวระหว่างรอ note อาจแทนที่ edit ให้แยก pagination ref และ consent ออกจาก edit ผูก owner, purpose, expiry, version/epoch และ consume ครั้งเดียวเมื่อเหมาะสม ทดสอบสองเมนูสลับกัน, หมดอายุ, /cancel, ข้อความนำหน้าลิงก์เทียบกับ URL นำหน้า, caption และ retry ตาม tests/retry.test.ts

**A5 • P1 • ความน่าเชื่อถือของ AI และข้อมูลส่วนตัว** — api/ai.ts 26–116, 190–364, api/jobs.ts 74–99, api/bot.ts 159–174, wrangler.jsonc

- ในไฟล์ config ที่ตรวจ AI_PROVIDER=none, งบ 0, allowlist ว่าง ไม่พบ AI_LIVE=true จึงอย่าคาดว่ามีสรุปอัตโนมัติ ไม่ทราบค่าจริงบนระบบ อย่าเปิดเอง ค่า price ในโค้ดมีวันหมดอายุ 2027-01-27 ห้ามถือเป็นราคาปัจจุบัน
- ปัจจุบันตรวจสิทธิ์ก่อน dispatch แต่หลังรอ provider ยังเขียน suggestion และอาจส่งการ์ดเมื่อปิด AI หรือเปลี่ยน version แล้ว ตรวจ owner, enabled, auto, epoch, provider, bookmark version และ deleted_at ซ้ำแบบ conditional write และก่อนส่งทั้ง cache hit/miss ผูกปุ่มกับ suggestion ref เฉพาะ ป้องกันการยอมรับผลใหม่จากปุ่มเก่า ล้างหรือ invalidate เมื่อปิด แยกการบันทึกต้นทุนจริงจากสิทธิ์เผยผล ห้ามคืน budget หรือยิงซ้ำเมื่อผลคิดเงินไม่แน่ชัด
- แทน status.includes ด้วย typed state ให้ทั้ง bot และ Mini App เรียก service เดียว ไม่ส่งโน้ต URL หรือ HTML ดิบให้ provider รักษา schema validation, store:false, งบรายวัน/เดือน/สะสม และ cache ทดสอบ deferred mock ปิดระหว่างรอ แก้ bookmark ระหว่างรอ เปลี่ยน provider และงบพอครั้งเดียวพร้อมกันสองคำขอ

### Phase B · P1 ออกแบบ Telegram ใหม่

**B1 • การ์ดสรุป** — api/bot.ts 31–61 และ api/telegram.ts ปัจจุบันส่ง URL เต็มต่อชื่อ หมวด แท็ก โน้ต และ 9 ปุ่ม โดย transport มี sendMessage, sendDocument และ answerCallbackQuery ไม่มี edit message

```text
บันทึกแล้ว · #14                          ยังไม่อ่าน
Claude สำหรับรีวิวโค้ด
facebook.com · Development
#Claude  #Review
ลองกับ stored procedure สัปดาห์หน้า

[ เปิดต้นฉบับ ] [ ☆ โปรด ]
[ อ่านแล้ว     ] [ ••• เพิ่มเติม ]
```

- ข้อมูลตัวอย่างสมมติ ใช้ชื่อที่ผู้ใช้ตั้งก่อน ถ้าเหลือเพียง host แสดง host ครั้งเดียว พร้อมทางลัดตั้งชื่อ แสดงโน้ตสั้นไม่ซ้ำชื่อ/หมวดหลัง trim และยุบช่องว่าง ซ่อนเฉพาะการแสดงผล ไม่แก้ข้อมูลจริง ถ้าไม่มีโน้ตจึงใช้ summary พร้อมป้าย “จากข้อมูลหน้าเว็บ” แสดงแท็ก 3 ตัวแล้ว +N
- เมนูเพิ่มเติมมี เตือน, หมวด, แท็ก, โน้ต, เปลี่ยนชื่อ, AI เมื่อพร้อม, ลบพร้อมยืนยัน และย้อนกลับ ถ้าอยู่ในถังขยะให้แสดงกู้คืนและลบถาวรแยกขั้นตอน ลิงก์ซ้ำในถังขยะให้บอกสถานะ ไม่แสดงว่าบันทึกใหม่
- เพิ่ม message_id ใน type และ transport สำหรับ editMessageText/editMessageReplyMarkup ตอบ callback ก่อนงานช้า ใช้ plain text + ปุ่ม URL ที่ผ่าน validation คงปิด preview ไม่ echo query ลับ ปุ่ม URL ยังมี URL จริงจึงอย่าอ้างว่าปกปิดได้ทั้งหมด อัปเดตการ์ดเดิมเมื่อทำได้ กรณีแก้ไม่ได้แน่ชัดค่อยส่งใหม่หนึ่งครั้ง หาก timeout ไม่เขียนซ้ำ ไม่ยิงซ้ำแบบไม่จำกัด ใช้ callback เดิมได้ในช่วงเปลี่ยนผ่าน
- ผ่านเมื่อแตะโปรด/อ่านแล้วไม่เพิ่มข้อความในกรณีปกติ 4 ปุ่มหลักเท่านั้น รองรับชื่อไทยยาว emoji ไม่มีข้อมูล ลิงก์ซ้ำ ปุ่มเก่า และ 429 ตรวจ callback_data เป็น UTF-8 ไม่เกิน 64 bytes ตัดข้อความโดยไม่ผ่าอักขระ ตรวจ transport ด้วย mock รวมผลตอบกลับล่าช้า

### Phase C · P1 Mini App แบบ Modern Minimal

**C1 • หน้าหลักเน้นค้นหา** — แยก LibraryApp ใน web/main.tsx เป็น LibraryShell, SearchBar, ViewFilters, BookmarkList, BookmarkCard, EditSheet, BulkBar และ hooks สำหรับ query/mutation ใช้ client เดิม รักษา CSP ใน web/index.html ธีม Telegram และ keyboard / แยก settings และ dashboard โหลดเมื่อเปิด

```text
มือถือ 390 × 844
MindCache                          ค้นใหม่ ↻
[ ค้นชื่อ โน้ต แท็ก หรือสรุป…             ]
[ทั้งหมด] [ยังไม่อ่าน] [โปรด] [หมวด ▾]
ล่าสุด                                  ☷  ▦
┌────────────────────────────────────┐
│ G  github.com · Development      ☆ │
│    SQL Server Index Guide          │
│    เก็บไว้ดูตอนปรับ query          │
│    #MSSQL  #Backend       เปิด ↗   │
└────────────────────────────────────┘
   คลัง        หมวด       ＋       ตั้งค่า

Desktop ≥ 1024
Sidebar 232px    Search + Filters                เพิ่มลิงก์
คลัง / Inbox     ล่าสุด  ·  Grid / List         รายละเอียด
โปรด / ยังไม่อ่าน  การ์ด 2–3 คอลัมน์             เมื่อเลือก
หมวด / แท็ก      เลื่อนเฉพาะพื้นที่รายการ         ปิดด้วย Esc
ภาพรวม / ถังขยะ / ตั้งค่า
```

- เปลี่ยน “ค้นใหม่” เป็น icon refresh พร้อม aria-label โหลดใหม่ในงานจริง มือถือใช้ List เริ่มต้น เปิดรายละเอียดด้วยชื่อ เปิดเว็บด้วยปุ่มแยก แตะดาวได้ทันที เลือกหลายรายการผ่านปุ่มเลือก ไม่พึ่ง drag หรือ long press เก็บ layout preference เท่านั้น ห้าม persist bearer, initData หรือคำค้นส่วนตัว
- สีที่เสนอ Light พื้น #F7F8FA ผิว #FFFFFF ข้อความ #17202A รอง #526070 accent #086653 และ Dark พื้น #101618 ผิว #192226 ข้อความ #F1F5F4 รอง #B0BEC1 accent #76DEC3 ใช้เขียวเดิมเป็นฐาน ดาวสีอำพัน เส้นบาง เงาเฉพาะ sheet ระยะ 4/8/12/16/24 px มุม 14 px ฟอนต์ระบบรองรับไทย ชื่อ 17/25 เนื้อหา 16/24 metadata 14/21 หลีกเลี่ยงรูปภายนอก ใช้อักษรโดเมนหรือไอคอนในเครื่อง
- หน้าจอเล็กใช้ bottom sheet มีปุ่มบันทึกเหนือคีย์บอร์ด รองรับ safe area, Telegram BackButton เมื่อใช้ได้, Esc, focus trap/restore, reduced motion, focus visible, เป้ากด 44×44 px และ contrast ตัวอักษรปกติ ≥4.5:1 สถานะไม่ใช้สีอย่างเดียว
- ต้องมี empty library พร้อมเพิ่มลิงก์, no results พร้อมล้างตัวกรอง, loading, offline/retry, session หมดอายุ, conflict ที่ยังเห็น draft, undo หลังย้ายลงถังขยะ รักษาหน้าและตำแหน่ง scroll หลังปิดรายละเอียด
- ผ่านเมื่อ Playwright ตรวจ 320, 390, 430, 768, 1366 px ทั้งสองธีม มีรูป fixture ไทยยาวและ URL ยาว ไม่ล้นแนวนอน ไม่มีปุ่มถูกบัง เปิดต้นฉบับหรือกดโปรดใน 1 tap จากรายการ และเลื่อนไปหน้าแก้ไขได้ด้วย keyboard

### Phase D · P2 Smart Features และประสิทธิภาพ

**D1 • Quick Capture** เพิ่ม POST /api/bookmarks ภายใต้ session เดิม รับ {url,note?,tags?,folder_id?} ตรวจขนาดและ owner ใช้ normalize/canonical และ insert ร่วมกัน แยก capture จาก import และ Telegram update_id ให้ชัด เพราะ insert ปัจจุบันใช้ update เป็นตัวกำหนด source และ metadata job ด้วย คืน 201 added หรือ 200 duplicate/trashed พร้อม id และ version ไม่เปิดคืนเอง ไม่เขียนทับโน้ต กดซ้ำต้องมีแถวเดียว

สำหรับ iPhone ให้คง Share → Telegram เป็นทางหลัก หากต้องการส่งตรงให้ทำ adapter POST /capture/v1 หลัง feature flag ปิดเริ่มต้น แยก middleware จาก REST session และ webhook ใช้ credential เฉพาะอุปกรณ์ที่เพิกถอนได้ เก็บ hash ฝั่ง server ผูก owner และสิทธิ์สร้างเท่านั้น header เท่านั้น ห้ามฝัง bot token หรือใช้ initData แทน จำกัดขนาด อัตรา และ idempotency ผูก key กับ payload คืนเพียงสถานะและ receipt ไม่ส่งข้อมูลเดิมกลับ ห้ามลดข้อกำหนด Origin ของ Mini App ทดสอบด้วย credential ปลอม มีคู่มือ Shortcut ภาษาไทยและการปิดสิทธิ์

**D2 • ค้นและเชื่อมโยงโดยไม่ใช้ AI** เพิ่มการค้น summary แบบ opt-in รวมกับ title, tag, note, URL รักษา substring ภาษาไทยและ wildcard เป็นอักขระจริง จัดลำดับ exact title/tag → prefix → substring แล้ว id DESC ใช้ cursor ที่รวม rank เมื่อจัดอันดับ จำกัด q 200 และคืน 10 รายการ เพิ่ม related 3 รายการจากแท็กเดียวกันและหมวดเดียวกัน ใช้ index by_tag และ folder_items ตัดตัวเองและถังขยะ จำกัด candidate ต่อแหล่งก่อนให้คะแนน แสดงเหตุผล “แท็กเดียวกัน #MSSQL” และไม่แสดงเมื่อไม่มีหลักฐาน

**D3 • Rediscovery** แสดง “กลับมาอ่าน” 1–3 รายการค้างอ่านเกิน 7 วันเมื่อเรียกดู ใช้ unread index และเวลาไทย ไม่ส่งแจ้งเตือนซ้ำกับ digest ไม่ถือการเปิดว่าอ่านแล้ว ให้ซ่อนส่วนนี้ได้ ทดสอบข้อมูลไม่มีแท็ก รายการถูกลบ ระยะ 7 วันพอดีและวันข้ามเดือน

**D4 • Performance และงานเบื้องหลัง**

- web/main.tsx 143–191 โหลด folders, tags, stats ทุก revision และเรียก bookmarks แม้อยู่หน้า stats/settings เปลี่ยนเป็นโหลดตาม view, invalidate ตาม mutation, AbortController ตัดคำค้นเก่า คง live guard อย่าแสดงผลเก่าภายใต้คำค้นใหม่ที่โหลดล้มเหลว แยกข้อผิดพลาดแต่ละ panel ใช้ Map ทำ tree/path แทน find/filter ซ้ำ
- api/bookmarks.ts มี instr(lower(...)), correlated tags, OFFSET, random() และ backup ดึงทุก folder ต่อหน้า ตรวจ EXPLAIN QUERY PLAN กับ fixture 100/1k/10k และจำนวนแถวอ่านจริงเมื่อมีสิทธิ์ แยกกรณีไม่มีผลลัพธ์กับแท็กยอดนิยม อย่าอ้างว่า index ธรรมดาแก้ substring ได้ ใช้ keyset, ดึง ancestor เฉพาะชุด, จำกัดการสุ่ม และแบ่งไฟล์ export เว็บก่อนชนข้อจำกัด import 16,000,000 bytes
- web/settings.tsx 28–65 แบ่งตามจำนวนและความลึก แต่ api/routes.ts จำกัด 131072 bytes ให้แบ่งตาม UTF-8 ของ JSON ทั้ง envelope ด้วย ตรึงขอบเขตชุด preview/commit ให้ตรงกัน เมื่อ TTL หมดให้ preview ส่วนที่เหลือใหม่และยืนยันก่อนเขียน ทดสอบภาษาไทยเต็มเพดานและ resume หลัง reload
- api/feeds.ts 49,73–157 เก็บสูงสุด 20 entries ก่อนบันทึก ETag จึงอาจพลาดรายการถ้าฟีดเปลี่ยนเร็ว ให้ระบุ partial และแสดงข้อจำกัด ห้ามอ้างว่าตามเก็บครบ ทดสอบ 21+ และ 304 รักษา dedupe, DTD rejection, cron ที่มี lease, 429, unknown รวมถึงหยุด automation ระหว่างทำงาน
- api/index.ts งาน scheduled เรียก cron ก่อน drain ถ้า cron throw งานค้างอาจไม่ได้ถูกดึงรอบนั้น แยกผลแต่ละงาน เก็บเฉพาะชนิดข้อผิดพลาดและตัวนับ ห้าม log URL, header, note, payload, initData ให้ตรวจย้อนหลังได้เมื่อ waitUntil ล้ม
- ประเมินจำนวนแถวสะสม jobs, processed_updates, delivery_log, opens, feed_items และ cache ก่อนกำหนด retention ห้ามลบประวัติเก่าหรือ ledger งบอัตโนมัติในงานนี้ รายงาน dry-run และผลต่อ replay/dedupe เท่านั้น
- ผ่านเมื่อเปิดหน้าคลังไม่เรียก stats ที่ไม่ใช้ พิมพ์รวดเร็วแสดงเฉพาะคำสุดท้าย หน้าตั้งค่าไม่ดึงรายการลับหลัง มีตารางก่อน/หลังของ requests, query plan, ระยะเวลาค่ากลางและ p95 พร้อมจำนวนรอบและสภาพแวดล้อม ห้ามตีความ local time เป็น Worker CPU

### Phase E · P3 เอกสารประเมินเท่านั้น

Ask MindCache รุ่นแรกเสนอผลค้นพร้อมชื่อ เหตุผล และลิงก์ต้นฉบับ คืน “ยังไม่พบข้อมูล” เมื่อไม่มีหลักฐาน เปรียบเทียบกับ semantic/RAG ด้วยชุดคำถามไทย 30 ข้อที่เจ้าของกำหนดคำตอบ วัด Recall@5, เวลา, ค่าฝังข้อมูลครั้งแรก/เพิ่ม/ลบ, การถอนความยินยอม และความครบถ้วนของแหล่งอ้างอิง ห้ามส่งโน้ตส่วนตัวออกนอกระบบโดยอาศัย consent เดิม เลื่อน Knowledge Graph, thumbnails ภายนอก, OCR และเก็บรูป/PDF จนมีนโยบายพื้นที่ สิทธิ์ และการลบ ห้ามติดตั้ง vector store หรือเพิ่มแพ็กเกจเสียเงินในรอบนี้

## 3. Migration และความปลอดภัย

เลขไฟล์ต่อไปนี้เป็นข้อเสนอ ตรวจเลขว่างก่อนสร้าง ห้ามแก้ 0001–0003 ย้อนหลัง ใช้ expand แบบเพิ่มเท่านั้น รองรับโค้ดเก่าระหว่าง rollout

| ลำดับ        | Schema ที่เสนอและการตรวจ                                                                                                                                                                                                                                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0005_export  | library_revision(owner_id PK,rev), export_runs(owner_id,run_id,rev,upper_id,status,expires, PK(owner_id,run_id)), export_parts(owner_id,run_id,part_no,cursor,payload,checksum,status, PK(owner_id,run_id,part_no)) ใช้ FK และ index expiry ป้องกัน part ซ้ำ เก็บ payload เท่าที่ต้องใช้และกำหนด TTL ตรวจ trigger revision กับทุกทางเขียนรวม Cron |
| 0006_state   | เพิ่ม title_locked, folder_locked INTEGER NOT NULL DEFAULT 0 และ migration ให้แถว source=manual เดิมคงล็อกทั้งสองอย่างระมัดระวัง เคารพ source=ai เดิมระหว่าง enrich ใช้ตาราง bot_contexts(owner_id,purpose,ref,payload,expires, PK(owner_id,purpose,ref)) และ index expiry คงการอ่าน state เดิมจนหมด TTL                                          |
| ลำดับถัดไปสำหรับ capture | ถ้าทำ adapter เพิ่ม capture_devices(owner_id,device_id,token_hash UNIQUE,revoked_at,expires) และ capture_receipts(owner_id,device_id,key_hash,request_hash,status,expires) unique ต่อ owner/device/key ไม่มี plaintext token ไม่มี URL ใน receipt                                                                                                 |
| เพิ่ม index  | ทำเฉพาะเมื่อมี query plan รองรับ วัด write amplification จาก revision trigger และ index ก่อนเลือกใช้                                                                                                                                                                                                                                              |

1. สร้างฐานจำลองสะอาดและอีกฐานผ่าน 0001–0003 พร้อมข้อมูลเก่า รวม manual/ai/rule, deep paths, Unicode, duplicate, trash, reminders, feeds, jobs, suggestions, sessions และ usage คัดลอกไฟล์ local เป็น backup ที่ทดสอบกู้ได้ก่อน upgrade ทดสอบกรณี migration หยุดกลางทาง
2. ย้ายบน D1 local เท่านั้น ตรวจ schema, foreign_key_check, integrity_check เมื่อ engine รองรับ เปรียบเทียบจำนวนและค่าเดิมตาม ID ทุกตาราง รวม owner, canonical, version, relation, งบและกำหนดเตือน ห้าม recanonicalize ทั้งฐาน ตรวจ apply ซ้ำผ่าน migration runner แล้วต้องไม่มี migration ค้าง
3. ทดสอบ rollback ด้วยการปิด feature flag และรันโค้ดเดิมบน schema ใหม่กับ fixture ตรวจว่าของเก่ายังอ่านเขียนได้ ถ้า state ใหม่ไม่สอดคล้องให้ใช้ forward fix เก็บฐานเดิม ห้าม DROP หรือนำ backup เก่าทับข้อมูลจริง สำหรับอนาคตให้เจ้าของสำรอง SQL เต็มและซ้อม restore แยกก่อนอนุญาต production
4. คงการตรวจ webhook secret ก่อนอ่าน body, owner จากทั้ง chat และ sender, initData ที่ตรวจฝั่ง server, อายุ 5 นาทีสำหรับ login ใหม่, proof สำหรับ reload โดยไม่ต่ออายุ session 30 นาที, revoke, same-origin, no-store, CSP และ query bind ใช้ข้อมูลปลอมทดสอบ wrong owner, stale version, missing secret, replay, expiry, malformed body และ API ใหม่ทุกเส้นทาง
5. เก็บ URL ได้แยกจากการ fetch ใช้ exact HTTPS allowlist เดิม ตรวจ redirect ทุก hop, DNS, MIME, timeout และขนาด ไม่ขยาย allowlist อัตโนมัติ การตรวจ DNS แยกจาก fetch ไม่รับรองปลายทางสุดท้ายทุกกรณี ให้ข้ามเป้าหมายที่ยืนยันไม่ได้ คงปิด fetch เมื่อ config ว่าง ใช้ fixture เท่านั้น ตรวจ URL ลับไม่ปรากฏใน log/analytics หรือ AI

## 4. Free Tier และการตรวจรับรวม

ยึดค่าที่ตรวจจากเอกสารในรอบนี้เป็นกรอบและทวนก่อนนำไปใช้จริง [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) ระบุ Free 500 MB ต่อฐาน และ 1,000 queries ต่อ invocation โดย batch นับหนึ่งครั้งสำหรับขีดจำกัดนี้ [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) ระบุอ่าน 5 ล้านแถวและเขียน 100,000 แถวต่อวัน จำนวนแถวที่ใช้ยังต้องนับแม้ทำ batch ตรวจ [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) และ [Telegram Bot API](https://core.telegram.org/bots/api#editmessagetext) อีกครั้งก่อน implement

- ประมาณโหลดต่อวันจาก 288 รอบ Cron × ต้นทุน idle/active + จำนวน capture/search/export/import × ต้นทุนแต่ละ flow รวม retry, indexes, trigger และ storage ชั่วคราว คำนวณทั้งวันปกติและ import 10k จำกัดงาน optional ตามงบที่เหลือ หากประเมินไม่ได้ให้ปิดงานเสริม รายงานค่าไม่ทราบตามจริง ห้ามอัปเกรดอัตโนมัติ
- ค่าเริ่มต้น AI_PROVIDER=none, ALLOW_OPENAI=false, งบ 0, AI_LIVE ไม่เปิด, FETCH_ALLOWLIST ว่าง ไม่มี paid queue, external telemetry หรือ provider สำรอง ทดสอบ outbound spy เป็นศูนย์สำหรับ AI/fetch เมื่อปิด ไม่รับประกันใช้งานไม่จำกัด

### คำสั่งตรวจในสำเนา local ที่แยกจากข้อมูลจริง

ใช้รุ่นตาม .node-version และ packageManager ตรวจ scripts และ lockfile ที่ HEAD อีกครั้งก่อนรัน ใช้ config สำหรับ local ที่ไม่มี remote binding และใช้ mock เท่านั้น

```bash
git status --short
git rev-parse HEAD
pnpm install --frozen-lockfile
pnpm exec wrangler d1 migrations apply mindcache-db --local
pnpm check
pnpm build
pnpm test:e2e
git diff --check
```

build เดิมมี Wrangler dry-run ให้ตรวจว่าเป็น dry-run เท่านั้น เมื่อพร้อมเปิด pnpm exec wrangler dev --local --ip 127.0.0.1 --port 8799 แล้วรัน pnpm smoke -- http://127.0.0.1:8799 ในอีก terminal ห้ามรัน bot:register, bot:pause หรือคำสั่ง remote

### Definition of Done

- [ ] Phase 0 มีตารางย้ายไฟล์ Backend/Frontend ผลเปรียบเทียบก่อนและหลัง และผลตรวจตาม 0.4 ครบ ไม่มี regression ใหม่

- [ ] มีผลทดสอบก่อนและหลัง A1–A5 พร้อมไฟล์และบรรทัด อธิบายข้อแตกต่างจาก SHA อ้างอิง
- [ ] ผ่าน fresh install, legacy migration, downgrade compatibility, export round trip และจำลองข้อผิดพลาดระหว่าง batch
- [ ] ผ่าน tests เดิมและกรณีใหม่ของแต่ละ phase อัปเดต locator ตามการใช้งานจริง ห้ามลบ assertion เพื่อให้ผ่าน
- [ ] มีภาพก่อน/หลัง Bot จาก payload จำลองและ Mini App จาก Playwright ระบุชัดว่า Telegram จริงบน iPhone และ Desktop ยังต้องตรวจภายหลัง
- [ ] แนบผล performance และ budget แบบวัดจริงแยกจากประมาณการ ไม่มี secret ใน diff, fixture, screenshot หรือ log
- [ ] ส่งสรุปภาษาไทย ระบุข้อที่ยังไม่ผ่าน ความเสี่ยงค้าง และรายการที่ต้องอนุญาตแยกก่อนใช้งานจริง

## ดัชนีหลักฐานตาม commit

- [api/jobs.ts L41–73](https://github.com/aumnitipath/mindcache/blob/1d8412ee716e4f76d48bf8677208e2d92babd655/api/jobs.ts#L41-L73)
- [api/bookmarks.ts L310–349](https://github.com/aumnitipath/mindcache/blob/1d8412ee716e4f76d48bf8677208e2d92babd655/api/bookmarks.ts#L310-L349)
- [web/main.tsx L196–218](https://github.com/aumnitipath/mindcache/blob/1d8412ee716e4f76d48bf8677208e2d92babd655/web/main.tsx#L196-L218)
- [web/main.tsx L583–595](https://github.com/aumnitipath/mindcache/blob/1d8412ee716e4f76d48bf8677208e2d92babd655/web/main.tsx#L583-L595)
- [api/bookmarks.ts L421–428](https://github.com/aumnitipath/mindcache/blob/1d8412ee716e4f76d48bf8677208e2d92babd655/api/bookmarks.ts#L421-L428)
- [api/bot.ts L31–85](https://github.com/aumnitipath/mindcache/blob/1d8412ee716e4f76d48bf8677208e2d92babd655/api/bot.ts#L31-L85)
- [api/telegram.ts L19–61](https://github.com/aumnitipath/mindcache/blob/1d8412ee716e4f76d48bf8677208e2d92babd655/api/telegram.ts#L19-L61)
- [api/ai.ts L275–340](https://github.com/aumnitipath/mindcache/blob/1d8412ee716e4f76d48bf8677208e2d92babd655/api/ai.ts#L275-L340)
- [api/auth.ts L12–59](https://github.com/aumnitipath/mindcache/blob/1d8412ee716e4f76d48bf8677208e2d92babd655/api/auth.ts#L12-L59)
- [api/routes.ts L24–83](https://github.com/aumnitipath/mindcache/blob/1d8412ee716e4f76d48bf8677208e2d92babd655/api/routes.ts#L24-L83)
- [api/automation.ts L465–515](https://github.com/aumnitipath/mindcache/blob/1d8412ee716e4f76d48bf8677208e2d92babd655/api/automation.ts#L465-L515)
- [api/feeds.ts L73–130](https://github.com/aumnitipath/mindcache/blob/1d8412ee716e4f76d48bf8677208e2d92babd655/api/feeds.ts#L73-L130)
- [web/settings.tsx L28–85](https://github.com/aumnitipath/mindcache/blob/1d8412ee716e4f76d48bf8677208e2d92babd655/web/settings.tsx#L28-L85)
- [tests/retry.test.ts L1–65](https://github.com/aumnitipath/mindcache/blob/1d8412ee716e4f76d48bf8677208e2d92babd655/tests/retry.test.ts#L1-L65)
- [tests/app.spec.ts L79–183](https://github.com/aumnitipath/mindcache/blob/1d8412ee716e4f76d48bf8677208e2d92babd655/tests/app.spec.ts#L79-L183)
