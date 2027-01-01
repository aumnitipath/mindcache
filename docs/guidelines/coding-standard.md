# มาตรฐานโค้ด

## จุดประสงค์

ให้ข้อมูลข้าม Worker และ browser ได้โดยใช้กฎเดียวกัน

## ปัจจุบัน

[tsconfig](../../tsconfig.json) เปิด strict, noUnusedLocals และ noUnusedParameters ใช้ ES2023, ESNext และ Bundler ส่วน [package.json](../../package.json) ระบุ pnpm 10.34.3 และ Biome lint ระดับ warn ขึ้นไปสำหรับ api, web, shared, tests และ scripts ไม่พบไฟล์กำหนด Biome เพิ่มใน root และ script นี้ไม่ได้สั่ง format

ดู [validation](../../shared/validation.ts), [ชนิดข้อมูล](../../shared/bookmarks.ts) และ [URL](../../shared/url.ts) ฟังก์ชันใช้ camelCase เช่น `positive` ชนิดและ component ใช้ PascalCase เช่น `Row` ส่วน field ที่ผูกกับฐานคง snake_case เช่น `original_url`

## ข้อกำหนด

รับค่าภายนอกเป็น unknown แล้วตรวจชนิดและช่วงก่อนใช้ เช่น `positive(Number(page ?? 1))` ใช้ `valid` และ `Invalid` สำหรับข้อมูลผิดที่คาดได้ แยก failure ของระบบออกจาก validation ใช้ async/await และรอผลเขียนที่มีผลต่อ response

## ข้อเสนอแนะ

วาง helper ในโมดูลที่เป็นเจ้าของก่อน ย้ายเข้า shared เมื่อมีผู้ใช้ร่วมจริง ใช้ type-only import ตามไฟล์ข้างเคียง ตรวจ dependency ที่มีและผลต่อ bundle ก่อนเสนอเพิ่ม ใช้ pnpm จาก root

## ข้อห้าม

ห้ามใช้ any หรือ cast เพื่อข้าม validation กลืนข้อผิดพลาดโดยไร้เหตุผล หรือสร้างชั้น wrapper ที่มีหน้าที่เพียงส่งต่อ

## ตรวจรับ

- [ ] ตรวจ pnpm lint และ pnpm typecheck
- [ ] ทดสอบ input ผิดชนิด ค่าว่าง และขอบเขตกับผู้เรียกทั้งสองฝั่ง
