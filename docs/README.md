# คู่มือ MindCache

เจ้าของ Telegram คนเดียวใช้บอต, Mini App และ iOS Shortcut บันทึกลง D1 เดียวกัน เริ่มจาก [วิธีใช้งาน](../README.md) และ [กฎของโปรเจกต์](../AGENTS.md) ถ้าจะทำงานต่อให้ดู [ความคืบหน้า](PROGRESS.md) แล้วเทียบกับโค้ดปัจจุบัน เพราะบันทึกแต่ละรอบอาจครอบคลุมคนละ migration

## แผนพัฒนา

- **แผนที่เลือกใช้อยู่** [MindCache V2](plans/MindCache-V2-Codex.md)
- **ประวัติ** [แผนเริ่มต้น](plans/MindCache-Codex.md) และ [งาน iOS Shortcut](superpowers/plans/2026-12-29-ios-shortcut.md) ใน `superpowers/plans/`

เลือกแผนที่นี่เพียงจุดเดียว เมื่อเปลี่ยนรุ่นให้เก็บไฟล์ใหม่ใน `plans/` เปลี่ยนลิงก์แผนที่เลือกและเก็บแผนก่อนหน้าเป็นประวัติ ห้ามเลือกจากเลขรุ่นสูงสุด อ่านแผนเฉพาะงานที่เกี่ยวข้องและรอคำสั่งผู้ใช้ก่อนลงมือ ข้อความให้วางไฟล์ที่ root และ prompt ในต้นฉบับเป็นบริบทเดิม ให้ใช้เส้นทางจากดัชนีนี้

> แผนที่เลือกตรวจถึง migration 0003 แต่ใน repo มี [0004_shortcut.sql](../migrations/0004_shortcut.sql) แล้ว ดูข้อควรระวังในคู่มือฐานข้อมูลก่อนออกแบบ migration

## เลือกคู่มือตามงาน

อ่านเฉพาะแถวที่เกี่ยวข้องรวมกัน คู่มือวิศวกรรมอยู่ใน `guidelines/` และบันทึกการตัดสินใจอยู่ใน `decisions/`

| งาน | เอกสาร |
| --- | --- |
| โครงสร้างและการตัดสินใจสำคัญ | [Architecture](guidelines/architecture.md) · [ADR](decisions/README.md) |
| Backend และ API | [Backend](guidelines/backend.md) · [Security](guidelines/security.md) |
| Mini App | [Frontend](guidelines/frontend.md) · [UI](guidelines/ui-design.md) |
| ฐานข้อมูล | [Database](guidelines/database.md) · [Performance](guidelines/performance.md) |
| บอต | [Telegram](guidelines/telegram.md) |
| AI | [AI](guidelines/ai.md) · [Security](guidelines/security.md) |
| ความเร็วและโควตา | [Performance](guidelines/performance.md) |
| ทดสอบและแก้บั๊ก | [Testing](guidelines/testing.md) |
| โค้ดร่วม | [Coding standard](guidelines/coding-standard.md) และคู่มือฝั่งที่เรียกใช้ |
| Shortcut | [สัญญา API](shortcut-api.md) · [วิธีตั้งค่า iPhone](ios-shortcut-setup.md) |
| เปิดระบบและกู้คืน | [Deploy](DEPLOY.md) · [Restore](RESTORE.md) |

เอกสารปฏิบัติการใช้ประกอบการตรวจเท่านั้น การเปิดระบบจริงต้องได้รับอนุญาตแยกต่างหาก
