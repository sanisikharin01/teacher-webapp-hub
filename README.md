# KruHub — คลังเว็บแอพแจกครูฟรี (Teacher Web App Factory & Hub)

> **ผู้พัฒนาระบบ:** ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ  
> **ลิขสิทธิ์:** สงวนลิขสิทธิ์ © ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ — **แจกฟรีเพื่อการศึกษา ห้ามนำไปซื้อ-ขาย หรือจำหน่ายเชิงพาณิชย์โดยเด็ดขาด**

โรงงานผลิตเว็บแอพทางการศึกษาอัตโนมัติแจกฟรีสำหรับคุณครู **สัปดาห์ละ 2 เว็บแอพ (ทุกวันจันทร์ & วันพฤหัสบดี — 24 แอพ/ไตรมาส)** ด้วยโครงสร้างมาตรฐาน **Google Sheets + Google Apps Script** (สร้างชีตและหัวตารางอัตโนมัติ + ชีต `ตั้งค่า` กลาง 9 คีย์) ขับเคลื่อนด้วย **6 SubAgents อัตโนมัติ** พร้อมระบบตรวจรับความพร้อม Deploy 6 ด่าน (`qa:gas`), ห้องคิดค้นไอเดีย (`Idea Lab`), และเว็บแดชบอร์ดหลักบน Cloudflare Pages

## ทีม SubAgent อัตโนมัติ 6 บทบาท

1. **`curriculum-planner`** — วางแผนปฏิทินรายเดือน 2 แอพ/สัปดาห์ (จันทร์ & พฤหัสบดี) และจัดการ `data/catalog.json`
2. **`gas-architect`** — พัฒนา Core Apps Script (`CoreSetup.gs`, `SettingsService.gs`, `MasterAutomation.gs`) และเว็บแอพแจกครูรายสัปดาห์
3. **`dashboard-ui-builder`** — พัฒนาเว็บแดชบอร์ดหลัก **KruHub** (KPI, ปฏิทิน 2 แอพ/สัปดาห์, แกลเลอรีภาพจริง, Idea Lab, ป้าย QA)
4. **`automation-drive-ops`** — พัฒนา Master Pipeline (`auto:run`), Smart Incremental Google Drive Sync (Hash Cache), และ CI/CD จันทร์–พฤหัสบดี
5. **`gas-qa-auditor`** — ทีม QA ตรวจสอบความพร้อมก่อนครู Deploy จริง 6 ด่าน (Contract Audit, Date Serialization Trap, V8 Manifest, Cold-Start, Playwright E2E GAS Bridge, Drive Readiness)
6. **`idea-strategist`** — AI นักคิดออกแบบเว็บแอพใหม่ คิด วิเคราะห์ ให้คะแนน Impact/Demand/Feasibility และเติมคิวใน `data/idea-bank.json` อัตโนมัติ

## คำสั่ง Automation หลัก

```bash
# รัน Master Automation Pipeline ครบทั้ง 8 ขั้นตอนอัตโนมัติ (เพิ่ม --deploy เพื่อขึ้น Cloudflare Pages)
npm run auto:run -- --deploy

# ตรวจคลังไอเดีย / โปรโมตไอเดียคะแนนสูงสุดเข้าปฏิทินจันทร์-พฤหัสบดีถัดไปอัตโนมัติ
npm run ideate:next -- --check --sync
npm run ideate:next -- --promote 2

# สร้างโครงสร้างเว็บแอพสัปดาห์ใหม่จาก Template อัตโนมัติ
npm run scaffold -- APP-2027-03

# รันชุดทดสอบ Catalog + GAS Core Unit Tests (6/6)
npm test

# รันทีม QA ตรวจสอบความพร้อม Deploy 6 ด่าน + Browser E2E Bridge
npm run qa:gas

# จับภาพหน้าจอจริง (PNG 16:10) + คัดลอกหน้า Demo โต้ตอบได้อัตโนมัติ
npm run capture:previews

# ซิงค์โฟลเดอร์ Google Drive "คลังเว็บแอพ" แบบ Incremental Hash Cache
npm run sync:drive
```

## ลิงก์หลักของโครงการ

- **เว็บแดชบอร์ดหลัก KruHub (Live)**: https://teacher-webapp-hub.pages.dev
- **Google Drive หลัก (`คลังเว็บแอพ`)**: https://drive.google.com/drive/folders/1bfm-3Av_DmQmlX58plwtCOU5iahgk5mq
