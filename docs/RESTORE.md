# สำรองและกู้คืน

## ไฟล์บุ๊กมาร์ก

ส่ง /export ในแชตเจ้าของ เก็บ JSON เวอร์ชัน 1 ทุกส่วนและ CSV ในที่เข้ารหัส JSON เก็บ URL ต้นฉบับ ชื่อ หมวดซ้อน โน้ต แท็ก สรุป สถานะโปรด อ่านแล้ว เวลาและถังขยะ CSV ใช้เปิดดูในตารางและป้องกันสูตร ข้อมูล session, secret, งบ, งานเตือน และฟีดอยู่นอกชุดบุ๊กมาร์ก

1. เปิด Mini App จากเมนู เลือกตั้งค่า แล้วเลือกไฟล์ JSON ทีละส่วน หรือไฟล์ HTML จาก Chrome Bookmark Manager ขนาดไม่เกิน 16 MB
2. ตรวจยอดใหม่ ซ้ำ ผิดรูปแบบ และหมวดที่ preview ก่อนยืนยัน ระบบ merge ตาม canonical URL เก็บข้อมูลเดิมเมื่อซ้ำ รวมรายการที่อยู่ในถังขยะ การนำเข้าไม่เรียก metadata หรือ AI
3. หากสะดุด ให้กดทำต่อในหน้าเดิม หากปิดหน้าไปแล้วหรือ preview เกิน 30 นาที ให้เลือกไฟล์เดิมอีกครั้ง ระบบตรวจสิ่งที่นำเข้าแล้วและข้ามรายการซ้ำ ตรวจ /stats, /tags, /folder, /trash และสุ่ม URL กับโน้ตภาษาไทยหลังนำเข้า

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
