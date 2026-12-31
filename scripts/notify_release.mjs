#!/usr/bin/env node
/**
 * notify_release.mjs — Multi-channel Thai Release & Failure Notifier for KruHub.
 *
 * Supported channels (automatically enabled when corresponding env vars are set):
 *  - Telegram Bot API:      TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID (base: TELEGRAM_API_BASE)
 *  - LINE Messaging API:    LINE_CHANNEL_ACCESS_TOKEN + LINE_USER_ID (base: LINE_API_BASE)
 *  - Generic JSON Webhook:  RELEASE_WEBHOOK_URL (Discord / Slack / n8n / Make compatible)
 *
 * Usage:
 *   node scripts/notify_release.mjs [--app APP-2027-03] [--status success|failure] [--message "..."] [--dry-run] [--require-channel]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT_DIR = path.resolve(__dirname, '..');
const DEFAULT_DASHBOARD_URL = 'https://teacher-webapp-hub.pages.dev';

function parseArgs(argv) {
  const opts = {
    appId: '',
    status: 'success',
    message: '',
    dryRun: false,
    requireChannel: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--require-channel') opts.requireChannel = true;
    else if (a === '--app' && argv[i + 1]) opts.appId = argv[++i].trim();
    else if (a.startsWith('--app=')) opts.appId = a.split('=')[1].trim();
    else if (a === '--status' && argv[i + 1]) opts.status = argv[++i].trim().toLowerCase();
    else if (a.startsWith('--status=')) opts.status = a.split('=')[1].trim().toLowerCase();
    else if (a === '--message' && argv[i + 1]) opts.message = argv[++i];
    else if (a.startsWith('--message=')) opts.message = a.slice('--message='.length);
  }
  return opts;
}

function loadAppInfo(appId, env = process.env) {
  const rootDir = env.KRUHUB_ROOT_DIR ? path.resolve(env.KRUHUB_ROOT_DIR) : DEFAULT_ROOT_DIR;
  const catalogPath = env.KRUHUB_CATALOG_PATH
    ? path.resolve(env.KRUHUB_CATALOG_PATH)
    : path.join(rootDir, 'data', 'catalog.json');
  if (!fs.existsSync(catalogPath)) return { catalog: null, app: null };
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  let app = null;
  if (appId) {
    app = (catalog.apps || []).find((a) => a.id === appId) || null;
  } else {
    const completed = (catalog.apps || []).filter((a) => a.status === 'completed');
    app = completed[completed.length - 1] || null;
  }
  return { catalog, app };
}

export function buildThaiNotificationText({ app, status = 'success', customMessage = '', dashboardUrl = DEFAULT_DASHBOARD_URL }) {
  const isFailure = status === 'failure';
  const cleanDashUrl = dashboardUrl.replace(/\/+$/, '');

  if (isFailure) {
    const lines = [
      '🚨 KruHub Auto-Factory Alert — พบข้อผิดพลาดในรอบอัตโนมัติ',
      app ? `📦 เว็บแอพ: ${app.title} (${app.id} • ${app.week})` : '📦 เป้าหมาย: รอบพัฒนาอัตโนมัติ KruHub',
      customMessage ? `❌ รายละเอียด: ${customMessage}` : '❌ กรุณาตรวจสอบ Log ของ GitHub Actions / Auto Pipeline',
      `🌐 แดชบอร์ด: ${cleanDashUrl}`,
    ];
    return lines.join('\n');
  }

  const qaScore = app?.qa
    ? `${app.qa.gatesPassed ?? app.qa.codeGatesPassed ?? 5}/${app.qa.gatesTotal ?? 6} ด่าน (${app.qa.releaseState || app.qa.codeQaStatus})`
    : 'ผ่านการตรวจสอบมาตรฐาน KruHub';

  const demoLink = app?.demoUrl
    ? `${cleanDashUrl}/${app.demoUrl.replace(/^\.\//, '')}`
    : cleanDashUrl;

  const lines = [
    '🎉 KruHub คลังเว็บแอพแจกครูฟรี — อัปเดตและปล่อยเว็บแอพสำเร็จ!',
    app ? `📘 ชื่อแอพ: ${app.title}` : '📘 สถานะ: ระบบอัตโนมัติทำงานครบทุกขั้นตอน',
    app ? `🗓️ รหัส/รอบปล่อย: ${app.id} (${app.week} • ${app.releaseDay || ''} ${app.releaseDateTh || app.releaseDate})`.replace(/\s+/g, ' ') : '',
    `🛡️ ผลตรวจ QA: ${qaScore}`,
    app?.copyUrl ? `📋 ลิงก์คัดลอกไฟล์ (/copy): ${app.copyUrl}` : '',
    `🎮 ทดลองใช้งาน Demo: ${demoLink}`,
    `🌐 แดชบอร์ด KruHub: ${cleanDashUrl}`,
    customMessage ? `📝 หมายเหตุ: ${customMessage}` : '',
    '💙 แจกฟรีเพื่อการศึกษา โดย ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ (ห้ามนำไปซื้อ-ขาย)',
  ].filter(Boolean);

  return lines.join('\n');
}

export async function sendReleaseNotifications(opts = {}, env = process.env) {
  const dashboardUrl = env.KRUHUB_DASHBOARD_URL || DEFAULT_DASHBOARD_URL;
  const { app } = loadAppInfo(opts.appId, env);
  const text = buildThaiNotificationText({
    app,
    status: opts.status || 'success',
    customMessage: opts.message || '',
    dashboardUrl,
  });

  const hasTelegram = Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID);
  const hasLine = Boolean(env.LINE_CHANNEL_ACCESS_TOKEN && env.LINE_USER_ID);
  const hasWebhook = Boolean(env.RELEASE_WEBHOOK_URL);

  const configuredChannels = [
    ...(hasTelegram ? ['telegram'] : []),
    ...(hasLine ? ['line'] : []),
    ...(hasWebhook ? ['webhook'] : []),
  ];

  console.log('📣 KruHub Release Notification Preview:\n');
  console.log(text);
  console.log('');

  if (configuredChannels.length === 0) {
    console.log(
      'ℹ️  No notification channels configured (set TELEGRAM_BOT_TOKEN+TELEGRAM_CHAT_ID, LINE_CHANNEL_ACCESS_TOKEN+LINE_USER_ID, or RELEASE_WEBHOOK_URL).'
    );
    if (opts.requireChannel) {
      throw new Error('At least one notification channel is required (--require-channel).');
    }
    return { ok: true, sent: [], skipped: true, text };
  }

  if (opts.dryRun) {
    console.log(`🧪 [DRY-RUN] Would send to channel(s): ${configuredChannels.join(', ')}`);
    return { ok: true, sent: configuredChannels, dryRun: true, text };
  }

  const results = [];

  if (hasTelegram) {
    const tgBase = String(env.TELEGRAM_API_BASE || 'https://api.telegram.org').replace(/\/+$/, '');
    const tgUrl = `${tgBase}/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
    const resp = await fetch(tgUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        chat_id: env.TELEGRAM_CHAT_ID,
        text,
        disable_web_page_preview: false,
      }),
    });
    if (!resp.ok) {
      const errBody = await resp.text();
      throw new Error(`Telegram sendMessage failed (HTTP ${resp.status}): ${errBody.slice(0, 300)}`);
    }
    console.log('   ✅ Sent Telegram notification');
    results.push({ channel: 'telegram', ok: true });
  }

  if (hasLine) {
    const lineBase = String(env.LINE_API_BASE || 'https://api.line.me').replace(/\/+$/, '');
    const lineUrl = `${lineBase}/v2/bot/message/push`;
    const resp = await fetch(lineUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN}`,
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify({
        to: env.LINE_USER_ID,
        messages: [{ type: 'text', text }],
      }),
    });
    if (!resp.ok) {
      const errBody = await resp.text();
      throw new Error(`LINE push failed (HTTP ${resp.status}): ${errBody.slice(0, 300)}`);
    }
    console.log('   ✅ Sent LINE Messaging API push notification');
    results.push({ channel: 'line', ok: true });
  }

  if (hasWebhook) {
    const payload = {
      event: opts.status === 'failure' ? 'kruhub.release.failure' : 'kruhub.release.success',
      status: opts.status || 'success',
      project: 'KruHub',
      text,
      content: text,
      dashboardUrl,
      app: app
        ? {
            id: app.id,
            week: app.week,
            title: app.title,
            copyUrl: app.copyUrl || '',
            demoUrl: app.demoUrl || '',
            qa: app.qa || null,
          }
        : null,
      timestamp: new Date().toISOString(),
    };
    const resp = await fetch(env.RELEASE_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload),
    });
    if (!resp.ok) {
      const errBody = await resp.text();
      throw new Error(`Webhook POST failed (HTTP ${resp.status}): ${errBody.slice(0, 300)}`);
    }
    console.log('   ✅ Sent Webhook notification');
    results.push({ channel: 'webhook', ok: true });
  }

  return { ok: true, sent: results.map((r) => r.channel), skipped: false, text };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  try {
    await sendReleaseNotifications(opts, process.env);
  } catch (err) {
    console.error(`❌ notify_release failed: ${err.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}
