# API บันทึกจาก iOS Shortcut

เรียก `POST /api/shortcut/save` ที่ HTTPS origin ตรงกับ `PUBLIC_BASE_URL` สำหรับ Shortcuts โดยตรง ไม่มี Origin ของเบราว์เซอร์ ไม่มีคุกกี้หรือ session ของ Mini App ที่ใช้แทนสิทธิ์นี้ได้ ข้อยกเว้น HTTP ในเครื่องมีเฉพาะ localhost และ 127.0.0.1 เมื่อ `LOCAL_ONLY=true`

```http
POST /api/shortcut/save HTTP/1.1
Authorization: Bearer <SHORTCUT_ACCESS_TOKEN>
Content-Type: application/json

{"content":"อ่านคืนนี้ 🍋\nhttps://example.org/page #ไทย","source":"ios_shortcut"}
```

JSON มีสองคีย์เท่านั้น `source` ต้องเป็น `ios_shortcut` และ `content` เป็นสตริงที่มีเนื้อหา ความยาวสูงสุด 4,096 หน่วย UTF-16 รวมช่องว่าง โดย JSON ทั้งก้อนต้องไม่เกิน 16 KiB UTF-8 ไม่รับ NUL, surrogate เดี่ยว, ค่าแบบ Shortcut Token หรือฟิลด์เพิ่มเติม เช่น `user_id` ใช้ลิงก์ HTTP(S) สูงสุดห้าลิงก์ ความยาวลิงก์ละไม่เกิน 2,048 หน่วย ไม่รับ URL ที่ฝัง username หรือ password ข้อความที่ไม่มี HTTP(S) เก็บเป็นข้อความธรรมดา

## คำตอบ

```json
{
  "success": true,
  "data": {"id":"1","type":"url","status":"saved"},
  "message":"Saved to MindCache"
}
```

- HTTP 200 พร้อม `success=true` และ `data.id` เป็นสตริง `type` เป็น `url` หรือ `text` ตรวจ `status` เสมอ ค่า `saved` หมายถึงมีการบันทึกใหม่ ส่วน `already_saved` ใช้ ID เดิมและข้อความ `Already saved to MindCache`
- หลายลิงก์อาจมี `items` เป็นอาร์เรย์รูปแบบเดียวกับ `data` เรียงตามลิงก์ที่ส่ง `data` ชี้รายการใหม่ตัวแรก ถ้าซ้ำทั้งหมดจะชี้ตัวแรกของผลลัพธ์ ข้อมูลไม่ผ่านการตรวจแม้เพียงลิงก์เดียวจะถูกปฏิเสธก่อนเขียนบุ๊กมาร์ก
- การตรวจซ้ำใช้ owner และ canonical URL เช่นเดียวกับ Telegram รวมรายการที่อยู่ในถังขยะ ยังคง URL ที่บันทึกครั้งแรกและข้อมูลที่แก้เองไว้ การแชร์หลายลิงก์เก็บต้นฉบับทั้งชุดในแต่ละรายการใหม่ หากทุกลิงก์ซ้ำแต่มีข้อความหรือแท็กใหม่ต่างจากต้นฉบับ ระบบเก็บทั้งชุดเป็น `text` ใน Inbox แยกจากลิงก์เดิม ส่งซ้ำได้โดยไม่เพิ่มแถวอีก
- ข้อความล้วนใช้คีย์ `text:` ตามด้วย SHA-256 ของ `text:` ต่อกับข้อความตัดช่องว่างหัวท้าย แยกจาก URL และเก็บ `original_content` ครบตามที่รับมา ข้อความไม่เกิน 1,500 หน่วยยังปรากฏในโน้ตที่แก้ได้ ส่วนข้อความยาวอ่านได้จาก “ข้อความต้นฉบับจาก iPhone” การแก้โน้ตไม่เปลี่ยนต้นฉบับ
- คำตอบมี `Cache-Control: no-store` ข้อผิดพลาดของตัวจัดการมีรูปแบบ `{"success":false,"message":"Invalid or expired Shortcut token"}` หากไม่มี JSON หรือไม่ได้รับคำตอบ ให้ถือว่ายังยืนยันผลไม่ได้ ห้ามแสดงว่าบันทึกแล้ว

| HTTP | สาเหตุ |
| --- | --- |
| 400 | JSON, source, เนื้อหา หรือ URL ไม่ถูกต้อง |
| 401 | ไม่มี Token, ผิด, หมดอายุ, ถูกยกเลิก หรือไม่ตรงเจ้าของ |
| 403 | โฮสต์หรือโปรโตคอลไม่ตรง หรือมี Origin / cross-site |
| 413 | อ่าน Body ไม่สำเร็จหรือเกิน 16 KiB |
| 415 | ต้องใช้ application/json |
| 429 | เกินขีดจำกัด ให้รอตาม `Retry-After` หน่วยวินาที |
| 503 | ระบบปิด การตั้งค่าไม่ครบ หรือจัดเก็บไม่สำเร็จ |

## สิทธิ์และการจัดเก็บ

- ใช้ [คำสั่งเจ้าของในแชตส่วนตัว](ios-shortcut-setup.md) หลังผ่านการตรวจ webhook, chat ID และ sender ID ตรงกับ `OWNER_TELEGRAM_ID` โครงการนี้ยังรองรับเจ้าของคนเดียว Token ใช้บันทึกได้อย่างเดียว ผู้ถืออาจตรวจได้ว่าลิงก์ที่ตนส่งเคยมีในคลังหรือไม่ จึงต้องเก็บเป็นความลับ
- `/shortcut_token` สุ่ม 32 ไบต์ด้วย Web Crypto เติม `mcsc_` และแปลงส่วนสุ่มเป็นเลขฐานสิบหก เก็บ SHA-256 ของค่าทั้งชุดใน `shortcut_tokens` ขอบเขต `shortcut:save` อายุ 90 วัน การออกใหม่ยกเลิกตัวเก่าใน batch เดียวกัน มีดัชนีจำกัดหนึ่งตัวที่ยังไม่เพิกถอนต่อเจ้าของและ scope เก็บเวลาเป็นมิลลิวินาที UTC ใช้ `/shortcut_revoke` เมื่อเลิกใช้ ไม่ต้องสร้าง Worker secret เพิ่ม
- ตรวจสิทธิ์และนับโควตาด้วย SQL ที่ bind ค่า ตรวจสิทธิ์ซ้ำใน batch ที่เขียนจริงเพื่อกันการยกเลิกระหว่างอัปโหลด ไม่พิมพ์ Header หรือ Token ใน log ไม่ส่งกลับใน JSON หลีกเลี่ยง curl -v, shell tracing และการเก็บ request dump
- Migration `0004_shortcut.sql` เพิ่มตารางสิทธิ์และสองคอลัมน์ nullable บน `bookmarks` โดย `capture_source=ios_shortcut` ใช้ระบุทางเข้า ส่วน `source` เดิมยังใช้ควบคุมกฎจัดหมวดหมู่ ข้อมูลเก่าไม่เปลี่ยน ข้อความใช้ `original_url` เป็นสตริงว่าง จึงไม่มีปุ่มเปิดเว็บหรือการตรวจลิงก์
- การจำแนกใช้โค้ดเดิมใน Worker หากเปิด `FETCH_ALLOWLIST` จะสร้างงาน metadata ของ URL ใหม่ในคิวเดิมเมื่อไม่ได้ทดสอบแบบ local งานผ่านการตรวจ HTTPS, allowlist, ชื่อโฮสต์, DNS, URL เสี่ยงและ redirect ไม่เกินสองครั้ง ขนาด 128 KiB และเวลา 4 วินาที ตาม [ข้อจำกัดการดึงเว็บ](DEPLOY.md) งานประมวลผลภายหลัง ไม่ขวางการตอบกลับ การส่ง URL ที่มีข้อมูลส่วนตัวจะยังเก็บต้นฉบับไว้ในคลังและไฟล์ส่งออก
- การประมวลผล AI อัตโนมัติยังต้องผ่านการยินยอม การตั้งค่า provider, `AI_LIVE` และงบเดิม ใช้เฉพาะ metadata สาธารณะที่ผ่านการกรอง ไม่ส่งเนื้อหาส่วนตัวจาก Shortcut ไปเป็น prompt ค่าเริ่มต้น `AI_PROVIDER=none` และ `ALLOW_OPENAI=false` การดึงเว็บหรือ AI ล้มเหลวไม่ย้อนการบันทึก Cron ทำงานหนึ่งงานต่อรอบ 5 นาที และบอตช่วยประมวลผลเมื่อมี update คิวอาจรอหลายรอบ

<a id="curl-local"></a>
## ทดสอบด้วย cURL ในเครื่อง

เปิด Terminal สองหน้าที่ root โปรเจกต์บน Mac ติดตั้งด้วย `pnpm install --frozen-lockfile` และรัน `pnpm build` ก่อน ใช้เฉพาะฐานชั่วคราวและค่าจำลอง ปิด shell tracing และอย่าใส่ Token จริง ขั้นตอนนี้สร้างสิทธิ์จำลองอายุ 30 นาทีแทน Telegram เพื่อทดสอบ API โดยตรง เทสต์อัตโนมัติครอบคลุมการออกและยกเลิกผ่านบอต

**Terminal A** รันบล็อกนี้ ยืนยันเฉพาะเมื่อ Wrangler แสดง local คัดลอกบรรทัด `TEST_DIR=...` ที่แสดงท้ายสุดไปวางใน Terminal B คง Terminal A ไว้

```bash
export WRANGLER_SEND_METRICS=false
TEST_DIR=$(mktemp -d)
TOKEN="mcsc_$(openssl rand -hex 32)"
DIGEST=$(printf '%s' "$TOKEN" | shasum -a 256 | cut -d' ' -f1)
pnpm exec wrangler d1 migrations apply mindcache-db --local --persist-to "$TEST_DIR"
pnpm exec wrangler d1 execute mindcache-db --local --persist-to "$TEST_DIR" \
  --command="INSERT INTO shortcut_tokens(user_id,token_hash,scope,created_at,expires_at) VALUES('123','$DIGEST','shortcut:save',unixepoch()*1000,(unixepoch()+1800)*1000)"
printf 'TEST_DIR=%s\n' "$TEST_DIR"
```

**Terminal B** หลังตั้ง `TEST_DIR` เป็นเส้นทางเดียวกันแล้ว เปิด Worker จำลอง รอให้ขึ้น Ready ที่ 127.0.0.1:8799 ตรวจว่าไม่มี Worker ตัวอื่นใช้พอร์ตนี้

```bash
WRANGLER_SEND_METRICS=false pnpm exec wrangler dev --local --persist-to "$TEST_DIR" \
  --ip 127.0.0.1 --port 8799 --var LOCAL_ONLY:true --var OWNER_TELEGRAM_ID:123 \
  --var TELEGRAM_BOT_TOKEN:fixture --var WEBHOOK_SECRET:fixture \
  --var PUBLIC_BASE_URL:http://127.0.0.1:8799 --var SHORTCUT_DISABLED:false \
  --var AI_PROVIDER:none --var ALLOW_OPENAI:false
```

**กลับมาที่ Terminal A** ส่งค่าผ่าน stdin ของ curl โดยไม่ใส่ Token ใน URL หรือรายการอาร์กิวเมนต์

```bash
URL=http://127.0.0.1:8799/api/shortcut/save
for n in 1 2; do
  printf 'Authorization: Bearer %s\n' "$TOKEN" | curl -sS -H @- \
    -H 'Content-Type: application/json' \
    --data '{"content":"อ่านคืนนี้ 🍋\nhttps://example.org/page","source":"ios_shortcut"}' \
    -w '\nHTTP %{http_code}\n' "$URL"
done
curl -sS -H 'Content-Type: application/json' --data '{}' -w '\nHTTP %{http_code}\n' "$URL"
unset TOKEN DIGEST
```

คาดว่าจะได้ 200 `saved`, 200 `already_saved` กับ ID เดิม และ 401 สำหรับคำขอสุดท้ายที่ไม่มี Token กด `x` ที่ Terminal B เพื่อหยุด Worker เก็บข้อมูลจำลองแยกใน `TEST_DIR` เท่านั้น ห้ามเปลี่ยนเป็น `--remote`

## ผลต่อ Free Tier โดยประมาณ

- หนึ่งการแชร์ใช้หนึ่ง HTTP request ถึง Worker มีตัวจำกัด `SHORTCUT_LIMITER` ก่อนเข้า D1 ประมาณ 60 ครั้งต่อนาทีต่อ IP ต่อจุดให้บริการ ตรวจ `namespace_id` ให้ไม่ชนกับ Worker อื่นในบัญชี การจำกัดนี้เป็นแบบประมาณการตาม [Cloudflare Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
- D1 จำกัดซ้ำ 20 ครั้งในหน้าต่าง 60 วินาทีต่อ Token แบบ atomic รวมคำขอซ้ำและ Body ที่ผิดหลังผ่านสิทธิ์ Token รูปแบบผิดถูกปฏิเสธก่อน D1 ส่วนค่าที่รูปแบบถูกแต่ไม่ตรงจะมีการค้นหาสิทธิ์
- สมมติแชร์ URL ใหม่วันละ 100 ครั้ง ไม่มีแท็ก หมวดมีแล้วและปิดการดึงเว็บ จะมี 100 requests และประมาณ 300 การเขียนแถวหลัก ประกอบด้วยการนับสิทธิ์ เพิ่มบุ๊กมาร์ก และเพิ่มข้อมูลต้นฉบับ หากเปิด metadata เพิ่มอีกประมาณ 100 งาน ยังไม่รวมดัชนี แถวระบบ การอ่าน งานเบื้องหลัง การส่งซ้ำ และการใช้เดิมของบอต ข้อความหลายลิงก์อาจใช้พื้นที่มากขึ้นตามจำนวนลิงก์
- เทียบกับ Workers Free 100,000 requests ต่อวัน และ D1 Free อ่าน 5 ล้านแถว เขียน 100,000 แถวต่อวัน โดยดัชนีมีผลต่อยอดเขียนจริง ตรวจยอดรวมบัญชี CPU และพื้นที่ใน Dashboard หลังได้รับอนุญาตให้เปิดใช้งาน ค่าข้างต้นเป็นประมาณการ ยังไม่ได้วัดกับระบบจริง ดู [Workers Limits](https://developers.cloudflare.com/workers/platform/limits/) และ [D1 Pricing](https://developers.cloudflare.com/d1/platform/pricing/)
