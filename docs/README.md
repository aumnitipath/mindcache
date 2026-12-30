# คู่มือ MindCache

ติดตามผลแต่ละระยะและหลักฐานที่ [V2 Progress](V2-PROGRESS.md)

เจ้าของ Telegram คนเดียวใช้บอต, Mini App และ iOS Shortcut บันทึกลง D1 เดียวกัน เริ่มจาก [วิธีใช้งาน](../README.md) และ [กฎของโปรเจกต์](../AGENTS.md) ถ้าจะทำงานต่อให้ดู [ความคืบหน้า](PROGRESS.md) แล้วเทียบกับโค้ดปัจจุบัน เพราะบันทึกแต่ละรอบอาจครอบคลุมคนละ migration

## แผนพัฒนา

- **แผนที่เลือกใช้อยู่** [MindCache V2](plans/MindCache-V2-Codex.md)
- **ประวัติ** [แผนเริ่มต้น](plans/MindCache-Codex.md) และ [งาน iOS Shortcut](superpowers/plans/2026-12-29-ios-shortcut.md) ใน `superpowers/plans/`

เลือกแผนที่นี่เพียงจุดเดียว เมื่อเปลี่ยนรุ่นให้เก็บไฟล์ใหม่ใน `plans/` เปลี่ยนลิงก์แผนที่เลือกและเก็บแผนก่อนหน้าเป็นประวัติ ห้ามเลือกจากเลขรุ่นสูงสุด อ่านแผนเฉพาะงานที่เกี่ยวข้องและรอคำสั่งผู้ใช้ก่อนลงมือ ข้อความให้วางไฟล์ที่ root และ prompt ในต้นฉบับเป็นบริบทเดิม ให้ใช้เส้นทางจากดัชนีนี้

> ทุก START ทำครบจน READY FOR HUMAN REVIEW หรือ BLOCKED แล้วหยุด สร้าง local atomic commits และตรวจ HEAD เมื่อผ่านเกณฑ์ การ push/PR, merge และการเริ่ม phase ถัดไปต้องได้รับอนุมัติแยก ตัวเลข migration ในผลตรวจเก่าอ้างถึงช่วงก่อน Shortcut ให้ตรวจไฟล์จริงและคู่มือฐานข้อมูลประกอบ

## เลือกคู่มือตามงาน

อ่านเฉพาะแถวที่เกี่ยวข้องรวมกัน คู่มือวิศวกรรมอยู่ใน `guidelines/` และบันทึกการตัดสินใจอยู่ใน `decisions/`

| งาน | เอกสาร |
| --- | --- |
| เริ่มงาน ตรวจรับ และ Git | [Git workflow](guidelines/git-workflow.md) · [ผลตรวจ V2](V2-PROGRESS.md) |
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
