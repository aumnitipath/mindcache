# AI แบบเลือกเปิด

## จุดประสงค์

ให้บันทึกและค้นหาได้แม้ไม่มี provider หรือหมดงบ

## ปัจจุบัน

[ค่าใน repo](../../wrangler.jsonc) ตั้ง AI_PROVIDER เป็น none จำกัด AI_DAILY_CALLS ที่ 20 และงบ OpenAI ทั้งสองแบบเป็นศูนย์ ค่าจริงบนระบบไม่ได้ตรวจ [ai.ts](../../api/ai.ts) รองรับ cloudflare ผ่าน AI binding และ openai ผ่าน Responses API โดยตรวจ model ตาม provider, AI_LIVE และ LOCAL_ONLY ฝั่ง OpenAI ตรวจ ALLOW_OPENAI, key, ช่วงเวลาราคา, วันหยุดใช้ และเพดานงบด้วย

- [บอต](../../api/bot.ts) ขอการยืนยันเปิดผ่าน ref, provider, TTL และ epoch การเปิด auto เป็นอีกขั้น ปิดหรือเปลี่ยน provider จะเพิ่ม epoch ปิด auto และยกเลิกงาน AI ที่ pending
- ส่งเฉพาะ public_title สูงสุด 160 และ description สูงสุด 320 ตัวอักษร กรองรูปแบบเสี่ยง มอง metadata เป็นข้อมูลที่ไม่น่าเชื่อถือ สั่งให้ไม่ทำตามข้อความใน input และใช้ store:false กับ OpenAI
- ตรวจ ai_cache ตาม owner และ hash ของ input, provider, model, promptVersion หากพลาด cache จะจอง ai_usage ด้วย INSERT เดียวตรวจ request_id, สิทธิ์, จำนวนรายวันตามเวลาไทย และงบ OpenAI รายเดือนกับตลอดอายุ คิดเพดานก่อนส่งในหน่วย USD × 10⁹
- ตรวจ JSON รวม category, tags และ summary_th ทั้งผลใหม่และ cache เก็บ suggestions พร้อม version ฝั่ง OpenAI ใช้ abort 12 วินาที ส่วนการรอ provider จำกัด 13 วินาที การหมดเวลารอไม่ได้รับประกันว่า provider หยุดคิดเงิน

## ข้อกำหนด

ให้ AI ปิดโดยปริยายเสมอ ตรวจ consent และงบก่อนส่ง เมื่อไม่พร้อม ผลผิดรูปหรือ timeout ให้ใช้ข้อมูลเดิมและแจ้งเหตุแบบปลอดภัย ตรวจชื่อ model ราคาและวันหมดอายุกับเอกสารทางการก่อนอนุมัติใช้งานแต่ละครั้ง

## ข้อเสนอแนะ

เป้าหมาย V2 คือเช็ก owner, provider, epoch, auto และ version อีกครั้งหลังรอผลก่อนเขียนหรือแจ้งผู้ใช้ ปัจจุบันยังมีช่องว่างระหว่าง dispatch กับเขียน suggestion ใช้ mock ที่หน่วงผลเพื่อพิสูจน์

## ข้อห้าม

ห้ามเปิด AI เอง ส่ง URL จริง โน้ต HTML หรือ secret ให้ provider เชื่อคำสั่งจากหน้าเว็บ หรือคืนงบเมื่อยังไม่รู้ผลเรียกจริง

## ตรวจรับ

- [ ] ตรวจปิด AI แล้วใช้งานหลักได้
- [ ] จำลอง cache hit, prompt injection, งบเหลือหนึ่งครั้งแต่ส่งพร้อมกัน และข้ามเดือน
- [ ] ตรวจ [consent](../../tests/consent.test.ts) และ [AI](../../tests/ai.test.ts) ด้วย mock เท่านั้น
