# Git workflow และสิทธิ์ดำเนินงาน

ใช้ร่วมกับ [กฎโปรเจกต์](../../AGENTS.md) และ [แผนที่เลือก](../README.md) เอกสารหรือ CI เพียงอย่างเดียวไม่ให้สิทธิ์ทำงาน

## ก่อนเริ่ม

- ใช้ main สำหรับ production และ develop สำหรับรวมงาน แตกสาขา feat/*, fix/*, refactor/*, docs/* หรือ ci/* จาก develop ล่าสุด หนึ่ง feature หรือ phase ต่อสาขา ใช้สาขาเดิมเมื่อแผนรวมงานหรือแบ่ง subphase
- ตรวจคำสั่งล่าสุด, progress, branch, HEAD, base, history, remote names และ diff ทั้ง staged, unstaged และ untracked แยกงานเดิม ห้าม reset, clean, discard, revert, stash อัตโนมัติ, force push, rewrite history หรือ direct commit/push เข้า main และ develop
- ยืนยัน PR ก่อนหน้า merge เข้า develop และ CI ผ่านจริงก่อนเริ่ม phase ใหม่ ต้องมีคำสั่งเริ่มชัดเจน sync แบบ fast-forward only เมื่อปลอดภัย หาก diverged, ตรวจไม่ได้หรือแยกงานไม่ได้ ให้หยุด BLOCKED ห้ามเปลี่ยน branch ระหว่าง agent ทำงาน

## ทุก START ทำครบวงจร

1. ตรวจเงื่อนไขข้างต้น สร้างหรือยืนยัน branch เก็บ baseline พัฒนาในขอบเขต เขียน regression test ให้เห็นบั๊กก่อนแก้
2. รัน [ชุดตรวจ](testing.md) รวม pnpm check, pnpm build แบบ dry-run, pnpm test:e2e ตาม flow, local smoke, D1 migration/recovery และ git diff --check ใช้ mock และข้อมูลสมมติ ห้ามใช้ production credentials
3. ตรึง base SHA, HEAD และรายการไฟล์พร้อม hash รวมไฟล์ใหม่ บันทึก staged/unstaged diff รอผลผู้ตรวจที่กำหนดในแผนครบ ห้ามแก้พร้อมกันหรือใช้ฐาน, port, temporary path หรือ build output ร่วมกัน ถ้าแยกไม่ได้ให้ตรวจทีละคน
4. Main ตรวจ findings กับ source จริง แก้เฉพาะที่ยืนยันและอยู่ในขอบเขต เพิ่ม regression ทดสอบใหม่ ตรึง candidate ใหม่และให้ตรวจซ้ำตามผลกระทบ จำกัดสองรอบ หลังจากนั้นถ้ายังติดให้ BLOCKED หยุดก่อนขยายงาน เปลี่ยน architecture, API, schema นอกแผน เพิ่ม dependency สำคัญ ค่าใช้จ่าย หรือเสี่ยงข้อมูล
5. ตรวจเต็มชุด อัปเดตคู่มือและ progress ระบุ phase, branch, base, HEAD, diff, acceptance, ผล agent, คำสั่งและ exit code, ความเสี่ยง, commits, PR URL, CI, merge SHA และ next action แยก PASSED, FAILED, BLOCKED, NOT RUN ห้ามอ้างผลที่ยังไม่ได้ตรวจ
6. ผ่านเกณฑ์แล้วทำ atomic commits ในเครื่อง ตรวจ candidate ที่ commit จริง ร่าง PR แล้วหยุด READY FOR HUMAN REVIEW หรือ BLOCKED ไม่ต้องรอ REVIEW CURRENT (ตรวจอย่างเดียว) หรือ FIX APPROVED FINDINGS (แก้เฉพาะที่อนุมัติ)

## Native agents

[Config](../../.codex/config.toml) จำกัดสอง sub-agents พร้อมกันและลึกหนึ่งชั้นบน V1 ห้าม agent ลูกเรียกซ้อนทุก backend เฉพาะ Main แก้ source/tests/workflow และ Git ได้ งานเล็กเลือกตามความเสี่ยง งานตามแผนใช้บทบาทที่แผนกำหนด

- [test-verifier](../../.codex/agents/test-verifier.toml) ตรวจ acceptance, regression, negative cases, assertion, CI, artifacts และรันชุดตรวจ เขียนได้เฉพาะผลทดสอบและ fixture ชั่วคราว
- [code-reviewer](../../.codex/agents/code-reviewer.toml) อ่าน diff และ callers อิสระ ตรวจ architecture, owner, auth, race, compatibility, data integrity, Free Tier, CI permissions, injection, secrets และ supply chain
- [release-reviewer](../../.codex/agents/release-reviewer.toml) ตรวจ final release หรือ migration เสี่ยงสูง ตรวจ PR ที่ merge, ผลข้ามระยะ, SHA, artifact, gates และ recovery ให้ verdict READY / CONDITIONAL / NOT READY / BLOCKED พร้อมหลักฐาน
- บทบาท review อ่านอย่างเดียว ใช้ read-only sandbox เมื่อรองรับ ห้ามขยายสิทธิ์ [Codex](https://developers.openai.com/codex/subagents/) สืบทอด sandbox ของ parent และ V2 ไม่บังคับ max_depth จึงต้องคุมการมอบงานด้วย ตรวจ trust ของ checkout และเปิด session ใหม่เมื่อ config เปลี่ยน ตรวจชื่อ role, model และ effort จาก runtime ก่อนใช้ หากตรวจไม่ได้ให้รายงานตรง ๆ ห้ามใช้ API เสียเงินแทน

## Quality gate และ local commits

ระบุ P0–P3 พร้อม file:line สาเหตุ หลักฐาน วิธีทำซ้ำ ผลกระทบ วิธีแก้และ test ที่ต้องมี ห้ามผ่านเมื่อมี P0/P1 ค้าง ผลตรวจไม่ครบหรือคนละ candidate, regression, migration เสี่ยง, test ถูกปิดหรือลด assertion โดยไม่มีเหตุผล, งานเกินขอบเขต, secret หรือไฟล์อื่นปะปน ระบุเหตุผลและผลกระทบ P2/P3 ที่เลื่อนให้เจ้าของพิจารณาก่อน PR

- เฉพาะ Main ทำ local commits อัตโนมัติได้หลังผ่านทุก gate บน feature branch ที่อนุมัติ เรียงตาม dependency ใช้ Conventional Commits แบบ `type(scope): description` เลือก feat, fix, refactor, test, perf, ci, chore หรือ docs หนึ่งการเปลี่ยนแปลงเชิงตรรกะต่อ commit รวม regression ที่เกี่ยวข้อง
- Stage เฉพาะไฟล์หรือ hunk ที่ตรวจแล้ว ห้าม git add . ห้ามรวม credentials, generated artifacts หรือไฟล์อื่น ตรวจ git diff --cached และ git diff --cached --check ทุกครั้ง ตรวจ build/test ตามผลกระทบใน snapshot แยก หากแยกแล้ว build พังหรือเสียงานให้หยุด
- ตรวจ log, diff กับ base, status, HEAD และความตรงกันของเนื้อหาที่ review กับ commit สุดท้าย รัน final verification บนสำเนาจาก HEAD บันทึก SHA สุดท้ายในรายงานส่งมอบ ห้าม rewrite เพื่อปิดบังผลล้มเหลว

## PR และ release

ก่อน remote write ตรวจ SHA, diff, หลักฐาน, Actions และ integrations ทุก trigger รวม Workers Builds ถ้าไม่ทราบผลหรือมีผลข้างเคียงนอกสิทธิ์ให้หยุด เมื่อ candidate เปลี่ยนต้องตรวจใหม่และขออนุมัติใหม่หาก scope หรือ risk เปลี่ยน

- APPROVE PR CURRENT อนุญาต push เฉพาะสาขาที่ตรวจแล้วและเปิด PR เข้า develop ไม่ commit ซ้ำ แจ้ง URL และ CI จริง PR ระบุ summary, scope, phase, architecture, fixes, atomic commits, tests, agent results, migration, security, performance, risks และ rollback
- หาก CI ล้ม ให้แยก infrastructure จาก code แก้เฉพาะสิ่งที่ยืนยันในขอบเขต ผ่าน regression, review และ verification แล้วสร้าง fix commit เพิ่ม ขออนุมัติก่อน push ใหม่ ห้ามลด gate
- เจ้าของอนุมัติ merge แยก ใช้ Merge Commit ทั้ง feature → develop และ develop → main รักษา atomic history ไม่ squash หรือ rebase โดยพลการ CHECK MERGE ตรวจ PR และ CI แล้วหยุด START ตรวจเองได้
- หลังรวมทุก phase ให้ตรวจอิสระและยืนยัน release candidate ตามแผน APPROVE RELEASE PR อนุญาตเฉพาะ PR จาก develop เข้า main ไม่อนุมัติ merge หรือ deployment เปิดอัตโนมัติเฉพาะเมื่อได้รับ APPROVE AUTO DEPLOY แยกและผ่าน [CI/CD และ checklist](../DEPLOY.md) การ migrate จริงใช้ manual approval แยก ตรวจ backup, compatibility และ [recovery](../RESTORE.md) ก่อนเสมอ
