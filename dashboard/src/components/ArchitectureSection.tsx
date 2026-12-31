import {
  ArrowRight,
  Bot,
  CalendarRange,
  CheckCircle2,
  CloudUpload,
  Code2,
  Database,
  FileSpreadsheet,
  LayoutDashboard,
  Lightbulb,
  Settings,
  ShieldCheck,
  Sparkles,
  Workflow,
} from 'lucide-react';
import type { SettingsStandard } from '../types/catalog';

interface ArchitectureSectionProps {
  settingsStandard: SettingsStandard;
}

const SUBAGENTS = [
  {
    id: 'catalog-planner',
    name: 'SubAgent 1: Catalog & Roadmap Planner',
    role: 'วางแผนปฏิทินรายเดือน & สเปกมาตรฐาน',
    color: 'from-blue-600 to-indigo-600',
    badgeBg: 'bg-blue-50 text-blue-700 ring-blue-200',
    icon: CalendarRange,
    responsibilities: [
      'ออกแบบแผนปล่อยเว็บแอพสัปดาห์ละ 1 ระบบใน catalog.json',
      'กำหนดรายชื่อชีตและคีย์ตั้งค่าเฉพาะของแต่ละแอพให้สอดคล้องกัน',
      'ตรวจสอบ Schema ความถูกต้องก่อนส่งต่อให้ทีมพัฒนา',
    ],
  },
  {
    id: 'gas-architect',
    name: 'SubAgent 2: Google Apps Script Architect',
    role: 'สร้างระบบหลังบ้าน & Auto-Create Sheets',
    color: 'from-emerald-600 to-teal-600',
    badgeBg: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    icon: Code2,
    responsibilities: [
      'พัฒนา Code.gs, SettingsManager.gs และ Index.html ด้วยมาตรฐานเดียวกัน',
      'สร้างชีตและหัวตารางอัตโนมัติ (createIfMissing) โดยไม่ทับข้อมูลเดิมของครู',
      'รันชุดทดสอบอัตโนมัติ (test:gas) เพื่อตรวจคุณภาพก่อนปล่อย',
    ],
  },
  {
    id: 'dashboard-ui-builder',
    name: 'SubAgent 3: Frontend & Dashboard Builder',
    role: 'พัฒนาแดชบอร์ดหลักและ UI สำหรับครู',
    color: 'from-violet-600 to-purple-600',
    badgeBg: 'bg-violet-50 text-violet-700 ring-violet-200',
    icon: LayoutDashboard,
    responsibilities: [
      'แสดง KPI ความคืบหน้า ปฏิทินแผนรายเดือน และคลังเว็บแอพแจกครู',
      'รองรับการซิงค์ข้อมูลสดจาก Master Google Sheet ผ่าน JSON API',
      'ออกแบบ UI ภาษาไทยที่ใช้งานง่ายทั้งมือถือ แท็บเล็ต และคอมพิวเตอร์',
    ],
  },
  {
    id: 'drive-automation-agent',
    name: 'SubAgent 4: Google Drive & Sync Automation',
    role: 'ซิงค์ Drive, สร้าง Master Sheet & ลิงก์ /copy',
    color: 'from-amber-500 to-orange-600',
    badgeBg: 'bg-amber-50 text-amber-800 ring-amber-200',
    icon: CloudUpload,
    responsibilities: [
      'จัดระเบียบโฟลเดอร์รายเดือนและรายสัปดาห์บน Google Drive อัตโนมัติ',
      'อัปโหลดไฟล์และสร้างลิงก์ทำสำเนา /copy สำหรับแจกครูทันที',
      'อัปเดต Master Sheet และ catalog.json ให้อัตโนมัติทุกสัปดาห์',
    ],
  },
  {
    id: 'gas-qa-auditor',
    name: 'SubAgent 5: GAS Deployability QA Auditor',
    role: 'ทีม QA ตรวจสอบความพร้อม Deploy 6 ด่าน',
    color: 'from-teal-600 to-cyan-600',
    badgeBg: 'bg-teal-50 text-teal-800 ring-teal-200',
    icon: ShieldCheck,
    responsibilities: [
      'ด่าน 1–3: Contract Audit (HTML ↔ Code.gs), Date Serialization Trap Check และ V8 Manifest',
      'ด่าน 4–5: Cold-Start Copy Test (ชีตว่าง) และ Full Browser E2E GAS Bridge (Playwright Chromium)',
      'ด่าน 6: Drive & Bound-Script Release Readiness Gate ก่อนปล่อยลิงก์ /copy ให้คุณครู',
    ],
  },
  {
    id: 'idea-strategist',
    name: 'SubAgent 6: AI Product Strategist & Ideation Director',
    role: 'คิดค้น ออกแบบ ให้คะแนน & จัดคิวไอเดียใหม่ต่อเนื่อง',
    color: 'from-rose-600 to-fuchsia-600',
    badgeBg: 'bg-rose-50 text-rose-800 ring-rose-200',
    icon: Lightbulb,
    responsibilities: [
      'วิเคราะห์ปัญหาหน้างานจริงของครูไทย (Pain Point) และออกแบบสเปกเว็บแอพใหม่ใน idea-bank.json',
      'ให้คะแนนจัดลำดับความสำคัญ (ผลกระทบ 40% + ความต้องการ 35% + ความเหมาะสม GAS 25%)',
      'ดึงไอเดียคะแนนสูงสุดเข้าคิวผลิต (npm run ideate:next) เพื่อให้ปล่อยแอพได้ต่อเนื่องสัปดาห์ละ 2 ระบบ',
    ],
  },
];

const PIPELINE_STEPS = [
  {
    step: '01',
    title: 'Ideate & Promote คิวผลิต',
    cmd: 'npm run ideate:next',
    desc: 'SubAgent #6 คิดค้น ให้คะแนน และดันไอเดียคะแนนสูงสุดเข้าสู่รอบปล่อยวันจันทร์ & พฤหัสบดี',
  },
  {
    step: '02',
    title: 'Build GAS + UI มาตรฐาน',
    cmd: 'Code.gs + Index.html',
    desc: 'สร้างระบบหลังบ้าน Apps Script, ชีตสร้างอัตโนมัติพร้อมชีต "ตั้งค่า" กลาง และหน้าเว็บครู',
  },
  {
    step: '03',
    title: 'QA 6 ด่าน + Browser E2E',
    cmd: 'npm test && npm run qa:gas',
    desc: 'ตรวจ Contract, Date Trap, V8 Manifest, Cold-Start Copy และ Playwright E2E ก่อนปล่อย',
  },
  {
    step: '04',
    title: 'Capture + Drive Sync + Deploy',
    cmd: 'npm run auto:run',
    desc: 'แคปภาพตัวอย่างจริง 4 หน้าจอ ซิงค์ขึ้น Google Drive ออกลิงก์ /copy และ Deploy อัตโนมัติ',
  },
];

export function ArchitectureSection({ settingsStandard }: ArchitectureSectionProps) {
  return (
    <section
      id="section-architecture"
      aria-label="โครงสร้างมาตรฐานและระบบอัตโนมัติ"
      className="mx-auto max-w-7xl px-4 pt-16 pb-16 sm:px-6 lg:px-8"
    >
      {/* Header */}
      <div className="max-w-3xl">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white">
          <Workflow className="h-3.5 w-3.5 text-sky-400" />
          สถาปัตยกรรมโรงงานผลิตเว็บแอพแจกครู (2 Apps/Week Factory)
        </div>
        <h2 className="font-display mt-2.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          โครงสร้างมาตรฐาน Google Sheets &amp; ระบบ Automation
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
          ทุกเว็บแอพในโครงการ KruHub ถูกสร้างบนโครงสร้างมาตรฐานเดียวกัน เพื่อให้คุณครูคัดลอกไปใช้ได้ทันทีโดยไม่ต้องแก้โค้ด
          และให้ทีม AI 6 SubAgents ผลิตเว็บแอพคุณภาพสูงได้ต่อเนื่องสัปดาห์ละ 2 ระบบ (วันจันทร์ &amp; วันพฤหัสบดี)
        </p>
      </div>

      {/* 3 Pillars */}
      <div className="mt-7 grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
            <Database className="h-5 w-5" />
          </div>
          <h3 className="font-display mt-3.5 text-base font-bold text-slate-900">
            สร้างชีตและหัวตารางอัตโนมัติ
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            เมื่อครูเปิดใช้งานครั้งแรก ระบบจะตรวจและสร้างชีตพร้อมหัวตารางและคอลัมน์มาตรฐานให้ครบอัตโนมัติ
            และคงค่าเดิมไว้เสมอไม่เขียนทับข้อมูลที่ครูกรอกแล้ว
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
            <Settings className="h-5 w-5" />
          </div>
          <h3 className="font-display mt-3.5 text-base font-bold text-slate-900">
            ชีต "ตั้งค่า" กลาง (ปรับแต่งได้ไม่ต้องแก้โค้ด)
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            เปลี่ยนชื่อโรงเรียน โลโก้ สีธีม ปีการศึกษา ภาคเรียน และชื่อครูผู้รับผิดชอบได้ทันทีจากชีต{' '}
            <span className="font-semibold text-indigo-700">ตั้งค่า</span> หน้าเว็บแอพจะอัปเดตตามทันที
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <h3 className="font-display mt-3.5 text-base font-bold text-slate-900">
            แจกฟรีแบบ /copy ปลอดภัย 100%
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            ไม่มีค่าเช่าเซิร์ฟเวอร์ ข้อมูลนักเรียนและโรงเรียนทั้งหมดถูกเก็บไว้ใน Google Drive
            ของบัญชีคุณครูเองโดยตรง ควบคุมสิทธิ์การแชร์ได้อย่างอิสระ
          </p>
        </div>
      </div>

      {/* Standard "ตั้งค่า" Sheet Preview Table */}
      <div className="mt-8 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1E3A8A] text-white">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                ตัวอย่างโครงสร้างชีตมาตรฐาน: "{settingsStandard.sheetName}"
              </h3>
              <p className="text-xs text-slate-500">
                เวอร์ชัน {settingsStandard.version} • สร้างอัตโนมัติในทุกเว็บแอพ ({settingsStandard.fields.length}{' '}
                คีย์หลัก + คีย์เฉพาะของแต่ละแอพ)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 ring-1 ring-emerald-200">
              <CheckCircle2 className="h-3.5 w-3.5" />
              createIfMissing: true
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 font-semibold text-blue-700 ring-1 ring-blue-200">
              <Sparkles className="h-3.5 w-3.5" />
              preserveExistingValues: true
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead>
              <tr
                style={{
                  backgroundColor: settingsStandard.headerBg || '#1E3A8A',
                  color: settingsStandard.headerFontColor || '#FFFFFF',
                }}
              >
                <th className="px-4 py-3 font-mono text-xs font-bold tracking-wider uppercase">
                  key
                </th>
                <th className="px-4 py-3 text-xs font-bold">label (ชื่อรายการ)</th>
                <th className="px-4 py-3 text-xs font-bold">value (ค่าเริ่มต้น)</th>
                <th className="px-4 py-3 text-xs font-bold">description (คำอธิบาย)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {settingsStandard.fields.map((field) => (
                <tr key={field.key} className="transition-colors hover:bg-blue-50/35">
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <code className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-indigo-800">
                      {field.key}
                    </code>
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold text-slate-800">
                    {field.label}
                    {field.required && <span className="ml-1 text-rose-500">*</span>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate-700">
                    {field.type === 'color' ? (
                      <span className="inline-flex items-center gap-1.5 font-mono">
                        <span
                          className="h-3.5 w-3.5 rounded-full ring-1 ring-slate-300"
                          style={{ backgroundColor: field.defaultValue }}
                        />
                        {field.defaultValue}
                      </span>
                    ) : field.defaultValue ? (
                      <span className="rounded bg-slate-50 px-2 py-0.5 ring-1 ring-slate-200/80">
                        {field.defaultValue}
                      </span>
                    ) : (
                      <span className="italic text-slate-400">(เว้นว่างได้)</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-xs leading-relaxed text-slate-600">
                    {field.description}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 6 SubAgents Grid */}
      <div className="mt-10">
        <div className="flex items-center gap-2">
          <Bot className="h-5 w-5 text-blue-700" />
          <h3 className="font-display text-xl font-bold text-slate-900">
            ทีม SubAgents อัตโนมัติ 6 บทบาท
          </h3>
        </div>
        <p className="mt-1 text-sm text-slate-600">
          แบ่งหน้าที่ครบวงจรตั้งแต่คิดค้นไอเดีย วางแผนปฏิทิน เขียนโค้ด Apps Script สร้างหน้าเว็บหลัก ตรวจสอบ QA 6 ด่าน ไปจนถึงซิงค์ขึ้น Google Drive
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          {SUBAGENTS.map((agent, agentIdx) => {
            const Icon = agent.icon;
            const isFullWidthLast = SUBAGENTS.length % 2 === 1 && agentIdx === SUBAGENTS.length - 1;
            return (
              <div
                key={agent.id}
                className={`rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm transition-all hover:border-blue-200 hover:shadow-md ${
                  isFullWidthLast ? 'md:col-span-2' : ''
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${agent.color} text-white shadow-sm`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-display text-base font-bold text-slate-900">
                        {agent.name}
                      </h4>
                    </div>
                    <span
                      className={`mt-1 inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${agent.badgeBg}`}
                    >
                      {agent.role}
                    </span>
                  </div>
                </div>

                <ul className="mt-4 space-y-1.5 border-t border-slate-100 pt-3.5 text-xs leading-relaxed text-slate-600">
                  {agent.responsibilities.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>

      {/* Weekly Automation Pipeline */}
      <div className="mt-8 rounded-2xl border border-blue-200/80 bg-gradient-to-r from-[#1E3A8A] to-[#1D4ED8] p-6 text-white shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-bold text-white">
              สายพานอัตโนมัติเต็มรูปแบบ สัปดาห์ละ 2 แอพ (จันทร์ &amp; พฤหัสบดี —{' '}
              <code className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-sm text-amber-200">
                npm run auto:run
              </code>
              )
            </h3>
            <p className="mt-0.5 text-xs text-blue-100">
              ลูปผลิตอัตโนมัติ 4 ขั้นตอนครบวงจรตั้งแต่คิดค้นไอเดียจนถึงเผยแพร่ลิงก์ /copy และอัปเดตหน้าเว็บ KruHub
            </p>
          </div>
          <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-blue-50 ring-1 ring-white/25">
            GitHub Actions • Mon &amp; Thu Cron • Auto Deploy
          </span>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PIPELINE_STEPS.map((item, idx) => (
            <div
              key={item.step}
              className="relative rounded-xl bg-white/10 p-4 ring-1 ring-white/20 backdrop-blur-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-display text-xs font-bold text-sky-300">
                  STEP {item.step}
                </span>
                {idx < PIPELINE_STEPS.length - 1 && (
                  <ArrowRight className="hidden h-4 w-4 text-blue-200/70 lg:block" />
                )}
              </div>
              <h4 className="font-display mt-1.5 text-sm font-bold text-white">
                {item.title}
              </h4>
              <code className="mt-1.5 inline-block rounded bg-slate-950/35 px-2 py-0.5 font-mono text-[11px] text-amber-200">
                {item.cmd}
              </code>
              <p className="mt-2 text-xs leading-relaxed text-blue-100/90">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
