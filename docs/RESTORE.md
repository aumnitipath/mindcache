# สำรองและกู้คืน

## ไฟล์บุ๊กมาร์ก

Mini App ตรวจ checksum ทุกส่วนและ manifest ก่อนให้ดาวน์โหลด JSON v1 ไฟล์เดียวชื่อ mindcache.json ถ้าเกิน 16,000,000 ไบต์รวม manifest จะมีปุ่มแยก เช่น mindcache-1-of-2.json และ mindcache-2-of-2.json ให้กดให้ครบ เก็บแต่ละรอบแยกโฟลเดอร์ ตรวจว่า manifest.run ตรงกันทุกไฟล์ และยอด items รวมตรงกับ manifest.items ของทั้งรอบ หากแม้แต่ส่วนเดียวรวม manifest แล้วเกินเพดาน ให้ใช้ /export ในบอต

ส่ง /export ในแชตเจ้าของ เก็บ JSON เวอร์ชัน 1 ทุกส่วนและ CSV ในที่เข้ารหัส JSON เก็บ URL ต้นฉบับ ชื่อ หมวดซ้อน โน้ต แท็ก สรุป สถานะโปรด อ่านแล้ว เวลาและถังขยะ CSV ใช้เปิดดูในตารางและป้องกันสูตร ข้อมูล session, secret, งบ, งานเตือน และฟีดอยู่นอกชุดบุ๊กมาร์ก

1. เปิด Mini App จากเมนู เลือกตั้งค่า แล้วเลือกไฟล์ JSON ทีละส่วน หรือไฟล์ HTML จาก Chrome Bookmark Manager ขนาดไม่เกิน 16 MB
2. ตรวจยอดใหม่ ซ้ำ ผิดรูปแบบ และหมวดที่ preview ก่อนยืนยัน ระบบ merge ตาม canonical URL เก็บข้อมูลเดิมเมื่อซ้ำ รวมรายการที่อยู่ในถังขยะ การนำเข้าไม่เรียก metadata หรือ AI
3. หากสะดุด ให้กดทำต่อในหน้าเดิม ผลตรวจแต่ละชุดมีอายุครึ่งหนึ่งของเวลาเซสชันที่เหลือ เช่น เหลือ 10 นาที ผลตรวจจะใช้ได้ 5 นาที หากกดยืนยันหลังผลตรวจหมดอายุแต่เซสชันยังใช้ได้ ระบบจะตรวจเฉพาะชุดที่เหลือ ให้ตรวจยอดและยืนยันอีกครั้ง
4. หากเซสชันหมดอายุ ให้เปิด Mini App จาก Telegram อีกครั้ง หากปิดหน้าหรือเข้าใหม่ ให้ไปที่ตั้งค่าแล้วเลือกไฟล์เดิม ระบบจะข้ามรายการที่บันทึกแล้ว ตรวจยอดก่อนยืนยัน จากนั้นตรวจ /stats, /tags, /folder, /trash และสุ่มดู URL กับโน้ตภาษาไทย

## สำรองทั้ง D1 ก่อนเปลี่ยน schema

หลังได้รับอนุญาตให้เข้าถึง remote ให้ตรวจบัญชีและชื่อฐาน แล้วทำสำเนา SQL นอก Git ไฟล์นี้มีข้อมูลส่วนตัวและ session hash ควรเก็บเข้ารหัส

```bash
mkdir -p "$HOME/MindCache-backups"
chmod 700 "$HOME/MindCache-backups"
pnpm exec wrangler d1 export mindcache-db --remote --output="$HOME/MindCache-backups/mindcache-$(date +%Y%m%d-%H%M%S).sql"
```

ทดลองนำเข้าในฐาน local เปล่าแยกจากพื้นที่พัฒนาและ remote เปลี่ยนชื่อไฟล์ให้ตรงกับสำเนา ใช้โฟลเดอร์ใหม่ทุกครั้ง

```bash
RESTORE_DIR=$(mktemp -d)
pnpm exec wrangler d1 execute mindcache-db --local --persist-to "$RESTORE_DIR" --file="$HOME/MindCache-backups/mindcache-YYYYMMDD-HHMMSS.sql"
pnpm exec wrangler d1 execute mindcache-db --local --persist-to "$RESTORE_DIR" --command="SELECT (SELECT count(*) FROM bookmarks) AS bookmarks, (SELECT count(*) FROM tags) AS tags, (SELECT count(*) FROM folders) AS folders"
pnpm exec wrangler d1 execute mindcache-db --local --persist-to "$RESTORE_DIR" --command="PRAGMA foreign_key_check"
```

ตรวจยอดและรายการสุ่มในเครื่องส่วนตัว เก็บหรือกำจัดสำเนาชั่วคราวตามนโยบายเจ้าของ หากต้องกู้จริง ให้ปิด /ai off, /automation off แล้วใช้ pnpm bot:pause หยุด Cron แยกใน Cloudflare หากมีงานเสี่ยง สำรองสถานะล่าสุดอีกครั้ง กู้ไปฐานใหม่ที่ว่าง ตรวจข้อมูลและ schema ก่อนเปลี่ยน DB binding ล้างสิทธิ์ session ที่กู้มาและตรวจงบ AI ก่อนเปิดใช้งาน

หากปัญหาอยู่ที่โค้ด ให้ย้อน Worker ใน Cloudflare Deployments เฉพาะรุ่นที่รองรับ schema และค่า AI ปัจจุบัน D1 มีประวัติแยกจาก Worker เลือก migration แก้ไปข้างหน้าเมื่อทำได้ ตรวจ secrets แล้วใช้ smoke, bot:register และ bot:status ตาม [คู่มือ](DEPLOY.md) ตรวจ pending updates และการเตือนค้างก่อนเปิด Cron ใหม่

## ข้อมูลจาก iOS Shortcut

JSON เวอร์ชัน 1 และ CSV เก็บ `capture_source` และ `original_content` ของรายการที่แชร์จาก iPhone ข้อความมี `original_url` ว่าง ใช้ข้อความต้นฉบับตัดช่องว่างหัวท้ายเพื่อตรวจซ้ำ การ merge คงแถวเดิมไว้ ตรวจข้อความไทยหลายบรรทัดและโน้ตที่แก้เองหลังนำเข้า ไฟล์อาจมี URL ส่วนตัวและข้อความก่อนแก้ไข ควรเข้ารหัสเหมือนสำเนา D1

ไฟล์บุ๊กมาร์กไม่รวมตารางสิทธิ์ ส่วนสำเนา SQL ทั้งฐานมีแฮช Shortcut Token และสถานะเพิกถอน ณ เวลาสำรอง การกู้สำเนาเก่าอาจทำให้สิทธิ์ที่เคยยกเลิกกลับมาใช้ได้ ให้ตั้ง `SHORTCUT_DISABLED="true"` ก่อนต่อ Worker กับฐานที่กู้ ตรวจ schema ให้ถึง 0004 แล้วใช้ `/shortcut_revoke` ในแชตเจ้าของก่อนเปิดรับอีกครั้ง ออกค่าใหม่เมื่อระบบพร้อม ดู [ขั้นตอนปิดและเปิดใหม่](DEPLOY.md#ios-shortcut)

## เมื่อ release หรือ smoke ล้มเหลว

หยุดประกาศ release แจ้งเจ้าของพร้อม run, SHA, Worker version, check ที่ล้มและผลตรวจที่ตัดข้อมูลลับออก หาก deploy เริ่มแล้วแต่ไม่ทราบ version ให้ถือว่าสถานะจริงยังไม่แน่นอน ตรวจสถานะก่อน retry ห้ามสั่งย้อนอัตโนมัติ

1. ตรวจ ledger จากผู้มีสิทธิ์ ตรวจคิว export/AI, locks, jobs, bindings, assets และ compatibility ของ Worker เป้าหมายกับ schema ที่มีอยู่ รวม write หลัง backup
2. หากเข้ากันได้ ขออนุมัติระบุ Worker และ version ID แน่นอน แล้วจึงใช้ Rollback ใน Cloudflare Workers ตรวจ version ที่ active และ smoke แบบอ่านอย่างเดียวตาม [release checklist](DEPLOY.md) บันทึกผลพร้อม SHA
3. การย้อน Worker ไม่ย้อน D1 ให้คงส่วนขยายที่เข้ากันได้ หากไม่ปลอดภัยให้แก้ไปข้างหน้า แยกการอนุมัติหยุดเขียน, กู้ข้อมูลหรือเปลี่ยน binding ตามเป้าหมาย ห้ามคืน backup ทับฐานที่รับข้อมูลใหม่หรือย้อน migration อัตโนมัติ
