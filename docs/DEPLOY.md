# เปิดใช้ MindCache บน Mac

คำสั่งส่วนบัญชีและ remote ใช้เมื่อเจ้าของอนุญาตเท่านั้น เริ่มที่ [การตรวจในเครื่อง](../README.md) และใช้ Chrome สำหรับ E2E

## เตรียมบอตและเจ้าของ

1. สร้างบอตใหม่ด้วย /newbot ที่ [BotFather](https://t.me/BotFather) เก็บ token ใน password manager แล้วกด Start ในแชตส่วนตัว เปิด Workers Free และตั้ง workers.dev ที่ [Cloudflare](https://dash.cloudflare.com/)
2. รันที่ root ของโปรเจกต์ เปิด .dev.vars ด้วย editor ใส่ TELEGRAM_BOT_TOKEN กับ WEBHOOK_SECRET ที่สุ่มจากคำสั่งสุดท้าย เก็บ LOCAL_ONLY=true ไว้ ไฟล์นี้ใช้กับเครื่องตัวเอง ห้ามส่งค่าให้บุคคลอื่นหรือใส่ใน VITE_*

```bash
pnpm install --frozen-lockfile
cp -n .dev.vars.example .dev.vars
chmod 600 .dev.vars
git check-ignore .dev.vars
openssl rand -hex 32
```

3. รัน `pnpm bot:owner` ส่งรหัสใช้ครั้งเดียวให้บอตใน 3 นาที นำเลขที่ได้ใส่ OWNER_TELEGRAM_ID ใน .dev.vars สคริปต์หยุดเมื่อบอตมี webhook แล้ว
4. ตรวจบัญชีก่อนสร้างฐาน หากมีฐานเดิมให้เลือกใช้และทำ [สำรอง](RESTORE.md) ก่อนเปลี่ยน schema

```bash
pnpm exec wrangler login
pnpm exec wrangler whoami
pnpm exec wrangler d1 create mindcache-db
```

ใส่ UUID จริงแทนเลขศูนย์ใน database_id ของ wrangler.jsonc ใช้ binding DB หนึ่งตัว ชื่อ mindcache-db เก็บ migrations_dir, assets, vars และ Cron ไว้ ตรวจ `pnpm build` ก่อนใช้ Static Assets ครั้งแรก

## ตรวจในเครื่อง

```bash
pnpm build
pnpm exec wrangler d1 migrations apply mindcache-db --local
pnpm check
pnpm test:e2e
pnpm exec wrangler deploy --dry-run
```

## ขึ้นระบบจริงเมื่อได้รับอนุญาต

ตรวจ migrations และบัญชีอีกครั้ง ค่า AI_PROVIDER ต้องเป็น none และ ALLOW_OPENAI เป็นสตริง false งบทั้งสองเป็นสตริง 0 ใช้ prompt ของ Wrangler ป้อน secret ทีละตัว

```bash
pnpm exec wrangler d1 migrations apply mindcache-db --remote
pnpm exec wrangler deploy
pnpm exec wrangler secret put TELEGRAM_BOT_TOKEN
pnpm exec wrangler secret put WEBHOOK_SECRET
pnpm exec wrangler secret put OWNER_TELEGRAM_ID
```

นำ origin HTTPS ที่ได้ เช่น https://mindcache.YOUR-SUBDOMAIN.workers.dev ใส่ PUBLIC_BASE_URL ใน .dev.vars และ vars ของ wrangler.jsonc ตัด / ท้ายออก แทน YOUR-SUBDOMAIN ด้วยของจริง ตรวจว่า secret ทั้งสามตรงกันก่อนเปิด webhook

```bash
pnpm exec wrangler deploy
pnpm smoke -- https://mindcache.YOUR-SUBDOMAIN.workers.dev
pnpm bot:register
pnpm bot:status
```

smoke ตรวจ health, /app/, API และ webhook ที่ขาดสิทธิ์ ส่วน register จะหยุดเมื่อ webhook ชี้ที่อื่น ตั้งเฉพาะ message กับ callback_query เก็บ pending updates ตั้งรายการคำสั่งและปุ่มเมนูไป /app/ หากตั้งเองใช้ /setmenubutton ใน BotFather เมื่อจะหยุดให้ใช้ `pnpm bot:pause` แล้วพิมพ์ username ยืนยัน การหยุด webhook ยังมีงาน Cron ให้ปิด /automation off และ /ai off ก่อนหากต้องการหยุดงานเหล่านี้ด้วย

## ความเป็นส่วนตัวและรอบงาน

- FETCH_ALLOWLIST เป็นรายชื่อ host สาธารณะที่เชื่อถือได้ คั่นด้วย comma เช่น github.com ต้องตรงทุกตัวอักษร ใช้ HTTPS port 443 ตรวจ DNS สาธารณะและ redirect ทุกครั้ง สูงสุดสองครั้ง ภายใน 4 วินาทีและ 128 KiB ตรวจ MIME ปฏิเสธ URL เสี่ยงและ IP literal การตรวจ DNS ล่วงหน้าทำงานร่วมกับการบล็อกปลายทางภายในโดย global fetch ของ Worker ที่ขึ้นระบบแล้ว Local ตั้ง LOCAL_ONLY=true เพื่อข้ามการดึงเว็บ [Cloudflare Fetch](https://developers.cloudflare.com/workers/runtime-apis/fetch/) หรือใช้ `*` เพื่ออ่านทุกเว็บสาธารณะ มีผลกับ metadata, RSS และการตรวจลิงก์
- Cron ทุก 5 นาที UTC ใช้เวลาไทยในการกำหนดวัน เลือกเตือน 3 รายการ, ฟีด 1 รายการต่อรอบ ตรวจแต่ละฟีดทุกชั่วโมง สูงสุด 20 entry รอบแรกเก็บ baseline มี backoff สูงสุด 3 ครั้งสำหรับงานที่ลองซ้ำได้ สถานะ unknown หมายถึงยังยืนยันการส่งไม่ได้ ให้ตรวจแชตก่อนสั่งซ้ำ Telegram อาจส่งซ้ำหรือขาดได้
- หลังเปิดใช้งาน วัด CPU จริงและจำนวนแถว D1 ใน Dashboard ก่อนเพิ่ม batch เป้าหมาย Free คือ 100,000 คำขอ/วัน, CPU 10 ms ต่อ HTTP request, ฐาน 500 MB, อ่าน 5 ล้านและเขียน 100,000 แถว/วัน ตรวจข้อจำกัดล่าสุดที่ [Workers](https://developers.cloudflare.com/workers/platform/limits/) และ [D1](https://developers.cloudflare.com/d1/platform/limits/)
- Mini App ตรวจลายเซ็นและอายุไม่เกิน 5 นาที เก็บ bearer ในหน่วยความจำ 30 นาที การ reload ใช้ cookie HttpOnly และข้อมูลเดิมหมุน bearer โดยยึดเวลาหมดอายุเดิม หากเจอ 401 ให้เปิดจากปุ่มในแชตใหม่ [Telegram Mini Apps](https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app)

## เปิด AI แยกต่างหากหลังได้รับอนุญาต

ระบบทำงานได้ด้วยกฎในเครื่อง ตั้งค่าทุกตัวใน vars เป็นสตริง ปิด /ai off ก่อนเปลี่ยน provider ข้อมูลที่ส่งมีเพียงชื่อและคำอธิบายสาธารณะคัดกรองแล้ว เลือก host ที่ไม่มีข้อมูลส่วนตัว ผลเป็นคำแนะนำจาก metadata ต้องกดยอมรับก่อนใช้

1. **Workers AI** ใช้บัญชี Free เท่านั้น ตรวจ [ราคาและโควตารวม](https://developers.cloudflare.com/workers-ai/platform/pricing/) กับ [SEA-LION](https://developers.cloudflare.com/workers-ai/models/gemma-sea-lion-v4-27b-it/) ก่อนเปิด เพิ่ม `"ai":{"binding":"AI"}` ที่ root ตั้ง AI_PROVIDER เป็น cloudflare, AI_MODEL เป็น @cf/aisingapore/gemma-sea-lion-v4-27b-it, AI_DAILY_CALLS เป็น 20, ALLOW_OPENAI เป็น false เมื่อโควตาหมดใช้กฎต่อ
2. **OpenAI** ตรวจสิทธิ์ใช้เครดิตในองค์กร วันหมดอายุ และยอดจริงจาก [Billing](https://platform.openai.com/settings/organization/billing/overview) กับ [Usage](https://platform.openai.com/usage) สร้าง project และ key จำกัดสิทธิ์ ตั้งวงเงินและปิด auto-recharge ในบัญชีส่วนตัวหากต้องการ ห้ามใช้ key ส่วนกลางโดยพลการ รัน `pnpm exec wrangler secret put OPENAI_API_KEY` ผ่าน prompt ตั้ง AI_PROVIDER เป็น openai, ALLOW_OPENAI เป็น true, AI_MODEL เป็น gpt-5.6-luna, AI_DAILY_CALLS เป็น 20 ตัวอย่าง OPENAI_MONTHLY_CAP_USD เป็น 0.50 และ OPENAI_TOTAL_CAP_USD เป็น 2 ตั้ง OPENAI_STOP_AT รูป YYYY-MM-DDTHH:mm:ssZ ก่อนเครดิตหมดอย่างน้อย 7 วัน หากยังไม่ทราบให้ปิดไว้
3. ตาราง price ใน api/ai.ts ทบทวน 2026-12-27 หมดอายุ 2027-01-27 เวลา UTC คิด 200 และ 1200 นาโนดอลลาร์ต่อ input และ output token ตามลำดับ ตรวจ [ราคาโมเดล](https://developers.openai.com/api/docs/models/gpt-5.6-luna) ก่อนแก้วันทบทวนและทดสอบใหม่ คำขอใช้ Responses API, store=false และจำกัด output 512 tokens [การเก็บข้อมูล](https://developers.openai.com/api/docs/guides/your-data)
4. สำหรับทั้งสองทาง ตั้ง FETCH_ALLOWLIST เฉพาะ host สาธารณะ รัน `pnpm build` และ `pnpm exec wrangler deploy` หลังได้รับอนุญาต จากนั้น `pnpm exec wrangler secret put AI_LIVE` ใส่ true เฉพาะระบบจริง แยกค่านี้ออกจาก .dev.vars และไฟล์ทดสอบ ตรวจ /ai status แล้ว /ai on อ่านขอบเขตและกดปุ่มยืนยัน ส่งลิงก์ใหม่ กดแนะนำด้วย AI แล้วรับหรือทิ้ง เปิด /ai auto on เมื่อพร้อม
5. /ai auto off หยุดงานอัตโนมัติ /ai off ปิดทั้งคู่และยกเลิกคิว ตรวจ /ai status ยอดเป็นประมาณการในแอปรวมงบที่จองค้าง คำขอที่ออกไปแล้วอาจมีค่าใช้จ่าย การปิดระดับระบบให้ลบ AI_LIVE ด้วย `pnpm exec wrangler secret delete AI_LIVE` คืนค่า vars เริ่มต้น เอา ai binding ออกแล้ว deploy ใหม่ หากเลิกใช้ OpenAI ให้ revoke key เฉพาะโปรเจกต์และรัน `pnpm exec wrangler secret delete OPENAI_API_KEY`

## ตรวจรับหลังเปิดจริง

- ส่ง /start และลิงก์เดิมสองครั้ง ตรวจ /search กดโปรดแล้วเปิดแอปจากเมนูบน iPhone, Mac และ Desktop ทดสอบบัญชีอื่นและ URL ตรง
- ตรวจ /ai status ปิด ส่ง /export และตรวจไฟล์ ตั้งเตือนอีก 10 นาที ตรวจ Telegram, Cron และ /automation status หากเงียบให้ตรวจ bot:status, owner และ secret ถ้าหน้าเปล่าให้ตรวจ assets ที่ /app/
- ตรวจจำนวนคำขอ CPU แถว D1 และการส่งจริง งานนี้ต้องใช้ระบบที่เปิดใช้งานแล้ว

<a id="ios-shortcut"></a>
## เพิ่ม iOS Shortcut ให้ Worker เดิม

ใช้กับระบบที่มีฐาน `mindcache-db` และบอตอยู่แล้ว ไม่ต้องสร้างฐานใหม่ ไม่ต้องเปลี่ยนค่า secrets สามตัวเดิม และอย่าเก็บ Shortcut Token ในไฟล์โครงการ ตรวจ `PUBLIC_BASE_URL` ให้ตรง HTTPS origin ของ Worker ไม่มี / ต่อท้าย ตรวจว่า `SHORTCUT_LIMITER` ใช้เลข namespace ที่ไม่ซ้ำกับงานอื่นในบัญชี ค่าในไฟล์คือ `61471` ทบทวน [การจำกัดคำขอ](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) ก่อนเปิดจริง

### ก่อนขอเปิดระบบ

1. รัน [ชุดตรวจในเครื่อง](../README.md) ให้ผ่าน รวมถึง `pnpm exec wrangler d1 migrations apply mindcache-db --local` และ [การตรวจ cURL](shortcut-api.md#curl-local) ค่า `LOCAL_ONLY=true` ใช้เฉพาะในเครื่อง
2. ตรวจ migration `0004_shortcut.sql` ซึ่งเพิ่มสองคอลัมน์ที่ยอมให้เป็น NULL ตาราง Token และดัชนี ตรวจว่า `AI_PROVIDER=none`, `ALLOW_OPENAI=false`, `FETCH_ALLOWLIST` ว่างและไม่มีการเปิด AI จริง
3. ตรวจว่า `SHORTCUT_DISABLED` เป็นสตริง `"false"` ใน `wrangler.jsonc` เมื่อต้องการเปิดรับข้อมูล หากต้องการลงรุ่นอ่านข้อมูลก่อนให้ตั้งเป็น `"true"` แล้วเปิดอีกครั้งหลังตรวจพร้อม

### หลังได้รับอนุญาตให้เปลี่ยน Production เท่านั้น

ยืนยันบัญชีและ DB binding ให้ตรงก่อน สร้างและตรวจ [สำเนา D1](RESTORE.md) นอก Git ก่อน apply ต้องเห็นรายการ migration ที่คาดไว้เท่านั้น หากฐานอยู่ที่ 0003 จะเหลือเพียง 0004 เมื่อ migration สำเร็จจึงลง Worker พร้อม assets ให้ใช้โค้ดรุ่นเดียวกันทั้งสองส่วน

```bash
pnpm exec wrangler whoami
pnpm exec wrangler d1 migrations list mindcache-db --remote
pnpm exec wrangler d1 migrations apply mindcache-db --remote
pnpm build
pnpm exec wrangler deploy
pnpm smoke -- https://mindcache.aumnitipath.workers.dev
```

`smoke` ตรวจ health, assets และการปฏิเสธคำขอที่ไม่มีสิทธิ์ การพิมพ์คำสั่งตรงใช้ได้แม้ยังไม่อัปเดตเมนู ทดสอบบันทึกจริงบน iPhone หลังได้รับอนุญาตให้เขียนข้อมูลจริงเท่านั้น ดู [คู่มือตั้งค่า](ios-shortcut-setup.md)

**ระวังเมื่ออัปเดตเมนูบอตเดิม** คำสั่ง `pnpm bot:register` ตั้ง webhook ซ้ำด้วย `WEBHOOK_SECRET` จาก `.dev.vars` หากต้องการเพิ่มเฉพาะคำสั่ง ให้ใช้ `setMyCommands` โดยรักษาคำสั่งเดิม แล้วตรวจด้วย `getMyCommands` และ `pnpm bot:status` ใช้ `pnpm bot:register` เฉพาะเมื่อได้รับอนุญาตให้ตั้ง webhook และยืนยันแล้วว่าบอตกับ secret ตรงกับ Worker หาก Worker ตอบ 403 เมื่อใช้ secret ในเครื่อง ให้คง webhook เดิมไว้จนกว่าจะตรวจสอบค่าได้

### ปิดและย้อนกลับโดยรักษาข้อมูล

1. กรณี Token รั่ว ใช้ `/shortcut_revoke` จากแชตเจ้าของ การปิดรับข้อมูลชั่วคราวอย่างเดียวไม่ทำให้ Token เดิมหมดอายุ
2. หากต้องปิดทั้งฟีเจอร์ หลังได้รับอนุญาตให้แก้ `SHORTCUT_DISABLED` เป็น `"true"` ใน `wrangler.jsonc` ของรุ่นที่อ่านรายการข้อความได้ รัน `pnpm build` แล้ว `pnpm exec wrangler deploy` ตรวจว่า POST ถูกปิดด้วย 503 สำหรับไคลเอนต์ที่ถูกต้อง ยังอ่านรายการและใช้ `/shortcut_revoke` ได้ หากจำเป็นให้เพิกถอนก่อนเปิดใหม่
3. คง migration 0004 และข้อมูลไว้ ไม่ลบคอลัมน์หรือตาราง รุ่นก่อนรองรับข้อความอาจเปิด Mini App ไม่ได้เมื่อพบ `original_url=""` หากมีข้อความแล้ว ให้ใช้รุ่นที่อ่านได้พร้อมปิดฟีเจอร์และแก้ไปข้างหน้า หากยังไม่เคยเก็บข้อความ ให้ตรวจความเข้ากันได้ของรุ่นที่จะย้อนกลับและค่าที่ใช้งานก่อนเปลี่ยน Worker การย้อน Worker ไม่ย้อน D1
4. เมื่อตรวจและอนุมัติให้เปิดใหม่แล้ว ตั้ง `SHORTCUT_DISABLED` เป็น `"false"` ลง Worker และตรวจเมนูอีกครั้ง ออก Token ใหม่หากเคยยกเลิกหรือสงสัยว่ารั่ว

## CI/CD และ checklist ก่อนเปิดระบบ

ขั้นตอน CLI ข้างต้นเป็นคู่มือสำหรับงานที่ได้รับอนุมัติแยกตามเป้าหมาย ห้ามใช้ข้าม gate ด้านล่าง การมีไฟล์ workflow ไม่ให้สิทธิ์เปิดระบบหรือย้ายฐาน

| เหตุการณ์ | ผล |
| --- | --- |
| push ไป feat/**, fix/**, refactor/**, docs/**, ci/** หรือ develop | [CI](../.github/workflows/ci.yml) อย่างเดียว |
| PR เข้า develop/main หรือสั่ง CI เอง | ตรวจ merge candidate หรือ ref ที่เลือก ไม่มี Cloudflare secrets |
| push เข้า main | ตรวจ SHA หลัง merge แล้วจึงเรียก [deploy](../.github/workflows/deploy-production.yml) ผ่าน needs เท่านั้น เมื่อเปิด gate |
| สั่ง [migration](../.github/workflows/migrate-production.yml) แยก | เฉพาะ protected main และชุดที่อนุมัติ ห้ามรันอัตโนมัติ |

Required check คือ **MindCache verification** บน Ubuntu มาตรฐาน 20 นาที ใช้ .node-version และ packageManager พร้อม cache pnpm และ frozen lock ตรวจ append-only เทียบฐานเมื่อมี SHA ทดสอบ [release guards](../.github/release.test.mjs) รัน pnpm check รวม isolated Miniflare upgrade/recovery และ pnpm test:e2e ซึ่งรัน pnpm build ก่อน Chrome ทั้งสอง viewport ใช้ mock ทั้งหมด เมื่อชุดตรวจล้มเหลวเก็บภาพ library.png จากข้อมูลจำลองหากสร้างแล้ว 2 วัน ภาพนี้บันทึกที่ขั้นตรวจคลัง อาจไม่ตรงกับจุดที่ล้มเหลว ยกเลิกงานตรวจเก่าของ event/ref เดียวกันนอก main แยก push จาก PR เพราะตรวจคนละ revision

### เจ้าของตั้งค่าภายหลังเท่านั้น

- [ ] ตรวจสิทธิ์จริงใน GitHub และ audit Workers Builds, webhooks, Apps, workflow เดิมทุกสาขาและช่องทาง deploy อื่น ปิดเส้นทางที่ข้าม approval ก่อน push หากตรวจไม่ได้ให้หยุด
- [ ] ป้องกัน develop และ main ด้วย ruleset หรือ branch protection บังคับ PR, up-to-date และ MindCache verification จาก GitHub Actions, resolve conversations, ปิด force push, deletion และ bypass รวม admin จำกัด direct push ปิด squash/rebase และใช้ Merge Commit ไม่บังคับ linear history หรือ approving review จากคนที่สองเมื่อมีผู้ดูแลคนเดียว ตรวจ diff ของ .github และ lockfile ทุกครั้งก่อน merge
- [ ] ตั้ง GITHUB_TOKEN read-only อนุญาต Actions ที่ตรวจแล้วและตรึง SHA ห้ามให้ fork เข้าถึง secrets ห้ามใช้ pull_request_target กับโค้ดภายนอก ห้ามเปลี่ยนชื่อ required check โดยไม่ย้ายกฎก่อน
- [ ] สร้าง environments ชื่อ production และ production-migration จำกัดเฉพาะ branch main ห้าม tags เลือก required reviewer ของ migration ให้เจ้าของกดอนุมัติได้ รวมกรณีเป็นผู้ dispatch เอง จำกัดผู้เปลี่ยน variables และป้องกัน bypass หากบังคับการอนุมัติหรือแยก secrets ไม่ได้ให้ปิดระบบอัตโนมัติไว้
- [ ] ใช้ environment secrets เฉพาะ CLOUDFLARE_ACCOUNT_ID และ CLOUDFLARE_API_TOKEN แยก token ต่อ environment เฉพาะ account เป้าหมาย production ใช้ Workers Scripts Edit และสิทธิ์อ่าน D1 ledger ต่ำสุดที่รองรับ production-migration ใช้ D1 Edit เท่านั้น ตรวจสิทธิ์จริงกับบัญชีก่อนใช้งาน หากอ่าน ledger ไม่ได้ให้หยุด ห้ามเพิ่มสิทธิ์เกินอนุมัติ ห้ามเก็บที่ repository หรือส่ง secrets ของบอตเข้า CI
- [ ] ปล่อย repository variables MINDCACHE_AUTO_DEPLOY และ MINDCACHE_MIGRATION_SHA ว่าง ระบุ APPROVED_DEVELOP_SHA ของ source ที่ตรวจแล้วใน environment ที่ได้รับอนุมัติเท่านั้น

### ลำดับ release

1. หลังรวม Phase 0–D ครบ ตรวจอิสระและ final verification ผ่าน รวม review CI/CD, แผน recovery และ migration safety ตรึง develop SHA ขอ APPROVE RELEASE PR และอนุมัติ merge คนละขั้น เฉพาะเมื่อเจ้าของสั่ง APPROVE AUTO DEPLOY จึงเปิด MINDCACHE_AUTO_DEPLOY เป็น approved หลังทบทวนการเปลี่ยน gate ห้ามใช้การมี secret แทนการอนุมัติ
2. [Release checks](../.github/release.mjs) ตรวจ protected main ล่าสุด, PR จาก develop ใน repo เดียว, merge SHA, parent ที่สองและ tree ต้องตรงกับ source ที่อนุมัติ สร้างใหม่จาก SHA ที่ CI ผ่าน ไม่มีการรับ artifact จาก PR ตรวจ target, ชื่อ secrets ของ Worker, AI ปิดและ fetch allowlist ว่าง ตรวจลำดับ d1_migrations ทั้งหมด ถ้าฐานไม่พร้อม สถานะไม่ทราบ หรือมีรายการค้าง ให้หยุดก่อน deploy
3. หากต้องขยาย schema ให้ขออนุมัติ backup แยก ซ้อม restore บนสำเนา ตรวจทั้ง Worker เก่ากับ schema ใหม่และ Worker ใหม่หลัง upgrade ตรวจคิวที่ค้างและช่วงหยุดเขียน ตรวจ SQL ทุกไฟล์และผล CI ของ main SHA เดียวกัน ชื่อใน ledger ไม่พิสูจน์เนื้อหา SQL เดิม ห้ามแก้ไฟล์เก่า การเปลี่ยนที่ย้อนกลับไม่ได้ต้องแจ้งก่อนขออนุมัติ
4. เมื่ออนุมัติ migration โดยระบุฐานและไฟล์แล้ว ตั้ง MINDCACHE_MIGRATION_SHA เป็น main SHA เต็ม ตั้ง RECOVERY_VERIFIED_SHA ให้ตรงกันเฉพาะเมื่อมีหลักฐานสำรองและซ้อม recovery ใน production-migration กำหนด APPROVED_MIGRATIONS เป็นรายชื่อไฟล์ค้างเรียงจริงคั่นด้วยจุลภาคไม่มีช่องว่าง สั่ง workflow จาก main ให้ sha และ files ตรงกัน ยืนยัน MIGRATE mindcache-db ให้เจ้าของตรวจและกดอนุมัติ environment แยก ตรวจผล ledger หลัง apply แล้วล้างตัวแปรอนุมัติ migration ทันที แม้ล้มเหลว หากทำได้บางส่วนให้ตรวจผลและขออนุมัติชุดที่เหลือใหม่
5. หลัง expand สำเร็จ หาก release ติด migration ให้ตรวจสิทธิ์และ SHA อีกครั้งก่อน rerun งาน push main เดิมแบบเต็ม ห้ามใช้ manual CI แทน Deploy และ migration ใช้กลุ่ม mindcache-production ร่วมกัน ไม่ยกเลิกงานที่รันอยู่ ตรวจงาน pending ที่อาจถูกแทนที่ก่อนเริ่มใหม่ ห้าม merge แทรกขณะปล่อยรุ่น
6. ตรวจ summary ของ SHA, job status และ Worker version ตรวจ /healthz, /app/ และการปฏิเสธ API/webhook โดยไม่มีสิทธิ์ ตรวจ config จริงและ error rate ตามสิทธิ์หลัง deploy หากล้มเหลวหรือไม่ทราบ version ให้หยุด release แจ้งเจ้าของและทำตาม [คู่มือกู้คืน](RESTORE.md) ห้ามเขียนข้อมูลเพื่อ smoke โดยพลการ รอรุ่นเก่าหมดและอนุมัติแยกก่อน contract ใน migration ใหม่

[Branch protection](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) และ [environment reviewers](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments) รองรับ public repository บน Free ตรวจอีกครั้งเมื่อ visibility หรือ plan เปลี่ยน [Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions) ใช้ standard public runners ไม่ใช้ larger runners จำกัด artifact และ cache ตามโควตา หลีกเลี่ยงงานซ้ำ [Workers Free](https://developers.cloudflare.com/workers/platform/limits/) จำกัด 100,000 requests/วัน และ [D1 Free](https://developers.cloudflare.com/d1/platform/pricing/) อ่าน 5 ล้านแถว เขียน 100,000 แถวต่อวัน เก็บ 5 GB ตรวจยอดจริงรวม index และ migration ก่อนปล่อยรุ่น
