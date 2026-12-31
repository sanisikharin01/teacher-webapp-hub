#!/usr/bin/env node
/**
 * google_oauth.mjs — Shared zero-dependency Google OAuth2 + Drive REST helper for KruHub.
 *
 * Supports:
 *  - Refresh-token OAuth2 exchange (`GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`,
 *    `GOOGLE_OAUTH_REFRESH_TOKEN`) or direct `GOOGLE_ACCESS_TOKEN`.
 *  - Overridable API base URLs (`GOOGLE_OAUTH_BASE_URL`, `GOOGLE_DRIVE_API_BASE`) for unit tests.
 *  - Drive REST helpers: list folder, create folder, multipart upload/update (with .xlsx -> Google
 *    Sheets conversion), share anyone viewer, and verify public viewer permission.
 *  - CLI `--auth-help` printing exact 1-time Google OAuth2 & Apps Script API setup steps.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);

export const GOOGLE_FOLDER_MIME = 'application/vnd.google-apps.folder';
export const GOOGLE_SHEET_MIME = 'application/vnd.google-apps.spreadsheet';

const REQUIRED_SCOPES = [
  'https://www.googleapis.com/auth/script.projects',
  'https://www.googleapis.com/auth/script.deployments',
  'https://www.googleapis.com/auth/drive',
];

let cachedTokenState = {
  accessToken: '',
  expiresAt: 0,
  cacheKey: '',
};

export function clearGoogleTokenCache() {
  cachedTokenState = { accessToken: '', expiresAt: 0, cacheKey: '' };
}

export function parseClaspRcCredentials(rawJson) {
  if (!rawJson || !String(rawJson).trim()) return null;
  try {
    const parsed = JSON.parse(String(rawJson));
    // @google/clasp v3: { tokens: { default: { client_id, client_secret, refresh_token } } }
    const v3Default = parsed?.tokens?.default || (parsed?.tokens ? Object.values(parsed.tokens)[0] : null);
    if (v3Default?.client_id && v3Default?.client_secret && v3Default?.refresh_token) {
      return {
        clientId: String(v3Default.client_id).trim(),
        clientSecret: String(v3Default.client_secret).trim(),
        refreshToken: String(v3Default.refresh_token).trim(),
      };
    }
    // @google/clasp v2: { token: { refresh_token }, oauth2ClientSettings: { clientId, clientSecret } }
    if (
      parsed?.oauth2ClientSettings?.clientId &&
      parsed?.oauth2ClientSettings?.clientSecret &&
      parsed?.token?.refresh_token
    ) {
      return {
        clientId: String(parsed.oauth2ClientSettings.clientId).trim(),
        clientSecret: String(parsed.oauth2ClientSettings.clientSecret).trim(),
        refreshToken: String(parsed.token.refresh_token).trim(),
      };
    }
    // Direct flat authorized_user JSON: { client_id, client_secret, refresh_token }
    if (parsed?.client_id && parsed?.client_secret && parsed?.refresh_token) {
      return {
        clientId: String(parsed.client_id).trim(),
        clientSecret: String(parsed.client_secret).trim(),
        refreshToken: String(parsed.refresh_token).trim(),
      };
    }
  } catch {
    return null;
  }
  return null;
}

function resolveOAuthCredentials(env = process.env) {
  const clientId = String(env.GOOGLE_OAUTH_CLIENT_ID || '').trim();
  const clientSecret = String(env.GOOGLE_OAUTH_CLIENT_SECRET || '').trim();
  const refreshToken = String(env.GOOGLE_OAUTH_REFRESH_TOKEN || '').trim();
  if (clientId && clientSecret && refreshToken) {
    return { clientId, clientSecret, refreshToken };
  }
  return parseClaspRcCredentials(env.CLASPRC_JSON);
}

export function hasGoogleOAuthEnv(env = process.env) {
  if (env.GOOGLE_ACCESS_TOKEN && String(env.GOOGLE_ACCESS_TOKEN).trim()) {
    return true;
  }
  return Boolean(resolveOAuthCredentials(env));
}

export async function getGoogleAccessToken({ forceRefresh = false, env = process.env } = {}) {
  const directToken = env.GOOGLE_ACCESS_TOKEN ? String(env.GOOGLE_ACCESS_TOKEN).trim() : '';
  if (directToken && !forceRefresh) {
    return directToken;
  }

  const creds = resolveOAuthCredentials(env);
  const clientId = creds?.clientId || '';
  const clientSecret = creds?.clientSecret || '';
  const refreshToken = creds?.refreshToken || '';
  const oauthBase = String(env.GOOGLE_OAUTH_BASE_URL || 'https://oauth2.googleapis.com').replace(
    /\/+$/,
    ''
  );

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(
      'Missing Google OAuth2 credentials. Set CLASPRC_JSON (from `npx @google/clasp login`) OR GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, and GOOGLE_OAUTH_REFRESH_TOKEN. Run `node scripts/google_oauth.mjs --auth-help` for setup instructions.'
    );
  }

  const cacheKey = `${oauthBase}|${clientId}|${refreshToken.slice(0, 12)}`;
  if (
    !forceRefresh &&
    cachedTokenState.accessToken &&
    cachedTokenState.cacheKey === cacheKey &&
    cachedTokenState.expiresAt > Date.now() + 60_000
  ) {
    return cachedTokenState.accessToken;
  }

  const formBody = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const resp = await fetch(`${oauthBase}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formBody.toString(),
  });

  const rawText = await resp.text();
  let data = null;
  try {
    data = JSON.parse(rawText);
  } catch {
    data = null;
  }

  if (!resp.ok || !data || !data.access_token) {
    const errDetail = data?.error_description || data?.error || rawText.slice(0, 300);
    throw new Error(`Google OAuth2 token exchange failed (HTTP ${resp.status}): ${errDetail}`);
  }

  const expiresInSec = Number(data.expires_in) || 3500;
  cachedTokenState = {
    accessToken: data.access_token,
    expiresAt: Date.now() + expiresInSec * 1000,
    cacheKey,
  };

  return cachedTokenState.accessToken;
}

function getDriveBase(env = process.env) {
  return String(env.GOOGLE_DRIVE_API_BASE || 'https://www.googleapis.com').replace(/\/+$/, '');
}

async function resolveToken(accessToken, env) {
  return accessToken || getGoogleAccessToken({ env });
}

function detectSourceMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case '.json':
      return 'application/json';
    case '.html':
    case '.htm':
      return 'text/html';
    case '.md':
      return 'text/markdown';
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.gs':
    case '.js':
    case '.mjs':
    case '.txt':
    default:
      return 'text/plain';
  }
}

async function parseJsonResponse(resp, label) {
  const text = await resp.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = null;
  }
  if (!resp.ok) {
    const msg = data?.error?.message || text.slice(0, 400);
    throw new Error(`${label} failed (HTTP ${resp.status}): ${msg}`);
  }
  return data ?? {};
}

export async function driveListFolder(folderId, { accessToken, env = process.env } = {}) {
  const token = await resolveToken(accessToken, env);
  const base = getDriveBase(env);
  const files = [];
  let pageToken = '';

  do {
    const params = new URLSearchParams({
      q: `'${folderId.replace(/'/g, "\\'")}' in parents and trashed = false`,
      fields: 'nextPageToken,files(id,name,mimeType)',
      pageSize: '1000',
    });
    if (pageToken) params.set('pageToken', pageToken);

    const resp = await fetch(`${base}/drive/v3/files?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await parseJsonResponse(resp, `driveListFolder(${folderId})`);
    if (Array.isArray(data.files)) files.push(...data.files);
    pageToken = data.nextPageToken || '';
  } while (pageToken);

  return files;
}

export function isCrossAppOwnership403(err) {
  const msg = String(err?.message || err || '');
  return /HTTP\s*403/i.test(msg) && /has not granted the app|write access to the file/i.test(msg);
}

export async function driveCreateFolder(parentId, name, { accessToken, env = process.env } = {}) {
  const token = await resolveToken(accessToken, env);
  const base = getDriveBase(env);
  const metadata = {
    name,
    mimeType: GOOGLE_FOLDER_MIME,
  };
  if (parentId && parentId !== 'root') {
    metadata.parents = [parentId];
  }
  const resp = await fetch(`${base}/drive/v3/files?fields=id,name,mimeType`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json; charset=utf-8',
    },
    body: JSON.stringify(metadata),
  });
  return parseJsonResponse(resp, `driveCreateFolder(${name})`);
}

export async function driveUploadOrUpdateFile({
  parentId,
  existingFileId = '',
  localPath,
  targetName,
  targetMimeType = null,
  sourceMimeType = null,
  accessToken,
  env = process.env,
}) {
  if (!fs.existsSync(localPath)) {
    throw new Error(`Local file not found: ${localPath}`);
  }
  const token = await resolveToken(accessToken, env);
  const base = getDriveBase(env);

  const fileBytes = fs.readFileSync(localPath);
  const contentMime = sourceMimeType || detectSourceMimeType(localPath);
  const metadata = { name: targetName };
  if (targetMimeType) metadata.mimeType = targetMimeType;
  if (!existingFileId && parentId) metadata.parents = [parentId];

  const boundary = `kruhub_boundary_${Date.now()}_${Math.random().toString(16).slice(2, 10)}`;
  const part1 = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
      metadata
    )}\r\n`,
    'utf8'
  );
  const part2Header = Buffer.from(
    `--${boundary}\r\nContent-Type: ${contentMime}\r\n\r\n`,
    'utf8'
  );
  const closing = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  const bodyBuffer = Buffer.concat([part1, part2Header, fileBytes, closing]);

  const url = existingFileId
    ? `${base}/upload/drive/v3/files/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id,name,mimeType`
    : `${base}/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType`;

  const resp = await fetch(url, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
      'Content-Length': String(bodyBuffer.length),
    },
    body: bodyBuffer,
  });

  return parseJsonResponse(
    resp,
    `${existingFileId ? 'driveUpdateFile' : 'driveUploadFile'}(${targetName})`
  );
}

export async function driveShareAnyoneViewer(fileId, { accessToken, env = process.env } = {}) {
  const token = await resolveToken(accessToken, env);
  const base = getDriveBase(env);
  const resp = await fetch(
    `${base}/drive/v3/files/${encodeURIComponent(fileId)}/permissions?fields=id,type,role`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify({
        role: 'reader',
        type: 'anyone',
      }),
    }
  );
  return parseJsonResponse(resp, `driveShareAnyoneViewer(${fileId})`);
}

export async function driveCheckPublicViewer(fileId, { accessToken, env = process.env } = {}) {
  const token = await resolveToken(accessToken, env);
  const base = getDriveBase(env);
  const resp = await fetch(
    `${base}/drive/v3/files/${encodeURIComponent(fileId)}/permissions?fields=permissions(id,type,role)`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  const data = await parseJsonResponse(resp, `driveCheckPublicViewer(${fileId})`);
  const permissions = Array.isArray(data.permissions) ? data.permissions : [];
  const isPublicViewer = permissions.some(
    (p) =>
      p.type === 'anyone' &&
      (p.role === 'reader' || p.role === 'commenter' || p.role === 'writer')
  );
  return { isPublicViewer, permissions };
}

export function printAuthHelp() {
  console.log(`
========================================================================
🔐 KruHub Zero-Touch Google OAuth2 + Apps Script API — 1-Time Setup Guide
========================================================================

1. Enable Google Apps Script API on your Google Account:
   👉 https://script.google.com/home/usersettings
   Toggle "Google Apps Script API" -> ON

2. Enable APIs in Google Cloud Console (https://console.cloud.google.com/):
   - Google Drive API
   - Google Apps Script API

3. Create an OAuth 2.0 Client ID (Desktop App or Web App with OAuth Playground redirect):
   Required OAuth Scopes:
${REQUIRED_SCOPES.map((s) => `     • ${s}`).join('\n')}

4. Generate a Refresh Token (e.g. via https://developers.google.com/oauthplayground
   using your own Client ID & Client Secret, checking "Use your own OAuth credentials").

5. Add these GitHub Actions Repository Secrets (Settings -> Secrets and variables -> Actions):
   - GOOGLE_OAUTH_CLIENT_ID
   - GOOGLE_OAUTH_CLIENT_SECRET
   - GOOGLE_OAUTH_REFRESH_TOKEN
   - GEMINI_API_KEY              (for AI Auto-Builder: scripts/ai_build_next_app.mjs)
   - CLOUDFLARE_API_TOKEN        (for Cloudflare Pages live deploy)
   - CLOUDFLARE_ACCOUNT_ID       (for Cloudflare Pages live deploy)
   Optional Release Notification Secrets:
   - TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID
   - LINE_CHANNEL_ACCESS_TOKEN & LINE_USER_ID
   - RELEASE_WEBHOOK_URL

6. Verify locally:
   $ GOOGLE_OAUTH_CLIENT_ID=... GOOGLE_OAUTH_CLIENT_SECRET=... GOOGLE_OAUTH_REFRESH_TOKEN=... \\
     node scripts/bind_gas_to_sheet.mjs --dry-run
========================================================================
`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  if (process.argv.includes('--auth-help') || process.argv.includes('--help')) {
    printAuthHelp();
  } else {
    console.log(
      hasGoogleOAuthEnv()
        ? '✅ Google OAuth2 environment variables detected.'
        : 'ℹ️  Google OAuth2 env vars not configured. Run with --auth-help for 1-time setup.'
    );
  }
}
