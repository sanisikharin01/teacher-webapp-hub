# คลังเว็บแอพแจกครู (Teacher Web App Factory & Hub)

โครงการพัฒนาเว็บแอพพลิเคชันทางการศึกษาแจกฟรีสำหรับคุณครู **สัปดาห์ละ 1 เว็บแอพ** โดยใช้โครงสร้างมาตรฐาน **Google Sheets + Google Apps Script** (มีฟังก์ชันสร้างชีตและหัวตารางอัตโนมัติ + ชีต `ตั้งค่า` กลาง) พร้อมปฏิทินแผนการพัฒนารายเดือน ระบบแบ่งงาน SubAgent และหน้าแดชบอร์ดหลัก

## โครงสร้างโปรเจกต์

- `data/` — ไฟล์ข้อมูลกลาง `catalog.json` (ปฏิทิน 12 สัปดาห์ Q1 2570) และ `settings-standard.json` (สเปกชีต `ตั้งค่า` มาตรฐาน 9 คีย์)
- `templates/gas-core/` — Core Apps Script Engine (`CoreSetup.gs`, `SettingsService.gs`, `Code.gs`, `Index.html`) สำหรับสร้างชีต/หัวตารางอัตโนมัติและอ่านค่าจากชีต `ตั้งค่า`
- `templates/master-control/` — สคริปต์ `MasterAutomation.gs` สำหรับ Google Sheet หลักบน Google Drive (Time-driven Trigger ทุกวันจันทร์ + JSON API Feed)
- `apps/` — ซอร์สโค้ดและสเปกของเว็บแอพแจกครูรายสัปดาห์ (เริ่มต้นด้วย `2027-01/W01-student-attendance` ระบบเช็คชื่อนักเรียนและสรุปสถิติการมาเรียน)
- `dashboard/` — เว็บแดชบอร์ดหลัก (Vite + React + TypeScript + Tailwind CSS) แสดงสถิติ KPI, ปฏิทินแผนรายเดือน, คลังเว็บแอพ และปุ่มลิงก์ `/copy` ไปทำสำเนา Google Sheet
- `scripts/` — ระบบ CLI Automation (`generate_xlsx.py`, `scaffold_weekly_app.mjs`, `sync_to_gdrive.mjs`, `validate_catalog.mjs`)
- `tests/` — ชุดทดสอบอัตโนมัติ (`test_gas_core.mjs`)
- `.github/workflows/weekly-automation.yml` — GitHub Actions อัตโนมัติทุกวันจันทร์ 07:00 น. (ICT)

## คำสั่งใช้งานหลัก

```bash
# ตรวจสอบความสมบูรณ์ของ Catalog และรัน Unit Tests ของ Google Apps Script Core
npm test

# สร้างโครงสร้างเว็บแอพสัปดาห์ใหม่จาก Template อัตโนมัติ
npm run scaffold -- APP-2027-02

# ซิงค์โฟลเดอร์ Google Drive "คลังเว็บแอพ" + สร้าง Google Sheet จริง + อัปเดตลิงก์ /copy
npm run sync:drive

# บิลด์เว็บแดชบอร์ดหลักสำหรับ Deploy
npm run dashboard:build
```

## Google Drive หลักของโครงการ

- โฟลเดอร์ **คลังเว็บแอพ**: `https://drive.google.com/drive/folders/1bfm-3Av_DmQmlX58plwtCOU5iahgk5mq`
