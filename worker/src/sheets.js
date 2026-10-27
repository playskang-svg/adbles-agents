// 검수 시트(Google Sheets) 읽기·쓰기 — 서비스 계정(GOOGLE_SA_KEY) JWT 로 인증한다
import { bytesToB64 } from './queue.js';

const API = 'https://sheets.googleapis.com/v4/spreadsheets';
const TAB = '검수';
const b64url = (bytes) => bytesToB64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function accessToken(env) {
  const key = JSON.parse(env.GOOGLE_SA_KEY);
  const now = Math.floor(Date.now() / 1000);
  const enc = (o) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const unsigned = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({
    iss: key.client_email,
    scope: 'https://www.googleapis.com/auth/spreadsheets',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })}`;
  const der = Uint8Array.from(atob(key.private_key.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0));
  const pk = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pk, new TextEncoder().encode(unsigned)));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(sig)}` }),
  });
  const json = await res.json().catch(() => ({}));
  if (!json.access_token) throw new Error(`구글 인증 실패 ${res.status} ${json.error ?? ''}`.trim());
  return json.access_token;
}

async function call(env, tok, path, init = {}) {
  const res = await fetch(`${API}/${env.SHEET_ID}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json' },
  });
  if (!res.ok) throw new Error(`시트 ${res.status} ${init.method ?? 'GET'} ${path}`);
  return res.json();
}

// 시트 전체를 읽어 id → 행 번호로 찾을 수 있게 돌려준다
export async function readSheet(env) {
  const tok = await accessToken(env);
  const r = await call(env, tok, `/values/${encodeURIComponent(`${TAB}!A2:K`)}`);
  const rows = (r.values ?? []).map((cells, i) => ({ n: i + 2, id: cells[0], status: cells[1], cells })).filter((x) => x.id);
  return { tok, rows, byId: new Map(rows.map((x) => [x.id, x])) };
}

export const appendRows = (env, sheet, values) =>
  call(env, sheet.tok, `/values/${encodeURIComponent(`${TAB}!A:K`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
    method: 'POST',
    body: JSON.stringify({ values }),
  });

// cells: [[행번호, 열문자, 값], ...] 을 한 번에 쓴다
export async function updateCells(env, sheet, cells) {
  if (!cells.length) return;
  await call(env, sheet.tok, '/values:batchUpdate', {
    method: 'POST',
    body: JSON.stringify({ valueInputOption: 'RAW', data: cells.map(([n, col, v]) => ({ range: `${TAB}!${col}${n}`, values: [[v]] })) }),
  });
}
