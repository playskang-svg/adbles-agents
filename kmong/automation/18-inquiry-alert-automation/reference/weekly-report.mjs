#!/usr/bin/env node
/**
 * 문의 주간 집계 — 구매자 저장소의 scripts/weekly-report.mjs 로 넣는다. inquiry.yml 이 실행한다.
 *
 * 하는 일
 *   매주 월요일 07:40 KST: '문의' 탭에서 지난주(월 00:00 ~ 일 24:00 KST) 접수분을 세어
 *     '주간집계' 탭에 사이트별 한 줄을 추가하고, 텔레그램으로 요약 한 통을 보낸다.
 *     세는 것: 접수 건수, 스팸 제외 건수, 상태별 건수, 첫 응답까지 걸린 시간(중앙값·최대),
 *     24시간 넘게 첫 응답이 없던 건수, 지금도 '신규'로 남은 건의 접수번호.
 *   --monthly (PREMIUM, 매월 1일): 지난달 같은 집계를 '월리포트' 탭에 다시 쓰고,
 *     그 탭을 PDF 로 내려받아 reports/YYYY-MM.pdf 로 저장한 뒤 텔레그램으로 파일을 보낸다.
 *
 * 판매자 저장소의 fleet-report(매일 롤업 → 기록 커밋 → 이슈 갱신)와 같은 뼈대를 문의 시트에 맞췄다.
 * 외부 패키지 없음(Node 22 내장 fetch·crypto).
 *
 * 개인정보: 집계 결과에는 건수·시간·접수번호만 들어간다. 이름·연락처·내용은 텔레그램 요약과 PDF 에 넣지 않는다.
 *
 * 환경변수 (GitHub Secrets)
 *   GOOGLE_SA_KEY, SHEET_ID                 필수
 *   TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID    선택. 없으면 시트에만 적는다
 *
 * 명령
 *   node scripts/weekly-report.mjs              # 주간 집계
 *   node scripts/weekly-report.mjs --monthly    # 월 리포트(PDF)
 *   node scripts/weekly-report.mjs --dry-run    # 시트·텔레그램에 쓰지 않고 화면에만 출력
 */

import { createSign } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const DRY = argv.includes('--dry-run');
const MONTHLY = argv.includes('--monthly');
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const SHEET_ID = process.env.SHEET_ID;
const H = 3600_000;
const KST = 9 * H;

// ── 구글 인증 (서비스 계정 JWT). PDF 내보내기에 drive.readonly 가 필요하다

async function googleToken() {
  const key = JSON.parse(process.env.GOOGLE_SA_KEY);
  const now = Math.floor(Date.now() / 1000);
  const b64url = (s) => Buffer.from(s).toString('base64url');
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify({
    iss: key.client_email,
    scope: 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.readonly',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }))}`;
  const sig = createSign('RSA-SHA256').update(unsigned).sign(key.private_key, 'base64url');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` }),
  });
  const json = await res.json();
  if (!json.access_token) throw new Error(`구글 인증 실패 ${res.status}`);
  return json.access_token;
}

let TOKEN;
async function gapi(path, init = {}) {
  TOKEN ??= await googleToken();
  const res = await fetch(`${SHEETS}/${SHEET_ID}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
  });
  if (!res.ok) throw new Error(`시트 ${res.status} ${path}`);
  return res.json();
}

// ── 기간 (모두 KST 기준으로 계산하고 UTC 밀리초로 들고 다닌다)

// 시각 칸은 두 모양으로 온다. Worker·Apps Script 가 글자로 적은 '2026-10-28 10:12:05', 또는 구매자가 손으로 고쳐
// 날짜 값이 된 칸(시트 일련번호, 시트 시간대 = KST 기준 1899-12-30 부터의 일수). 둘 다 받는다
function parseKst(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.round((v - 25569) * 24 * H) - KST;
  const m = String(v ?? '').trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
  return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)) - KST : NaN;
}
const fmtKst = (ms) => new Date(ms + KST).toISOString().slice(0, 10);

function lastWeek(now = Date.now()) {
  const k = new Date(now + KST);
  const dow = (k.getUTCDay() + 6) % 7; // 월=0
  const thisMon = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate() - dow) - KST;
  return { from: thisMon - 7 * 24 * H, to: thisMon, label: `${fmtKst(thisMon - 7 * 24 * H)}~${fmtKst(thisMon - 1)}` };
}

function lastMonth(now = Date.now()) {
  const k = new Date(now + KST);
  const to = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), 1) - KST;
  const from = Date.UTC(k.getUTCFullYear(), k.getUTCMonth() - 1, 1) - KST;
  return { from, to, label: fmtKst(from).slice(0, 7) };
}

// ── 집계

const STATUS_ORDER = ['신규', '연락함', '견적 보냄', '계약', '종료', '스팸'];

function summarize(rows, period, now = Date.now()) {
  const inRange = rows.filter((r) => r.at >= period.from && r.at < period.to);
  const sites = [...new Set(inRange.map((r) => r.site))].sort();
  return sites.map((site) => {
    const list = inRange.filter((r) => r.site === site);
    const real = list.filter((r) => r.status !== '스팸');
    const waits = real.filter((r) => Number.isFinite(r.first)).map((r) => (r.first - r.at) / H).sort((a, b) => a - b);
    const late = real.filter((r) => (Number.isFinite(r.first) ? r.first - r.at : now - r.at) > 24 * H).length;
    const byStatus = Object.fromEntries(STATUS_ORDER.map((s) => [s, list.filter((r) => (r.status || '신규') === s).length]));
    return {
      site,
      total: list.length,
      real: real.length,
      byStatus,
      medianH: waits.length ? round1(median(waits)) : null,
      maxH: waits.length ? round1(waits.at(-1)) : null,
      late,
      open: real.filter((r) => (r.status || '신규') === '신규').map((r) => r.id),
    };
  });
}

const round1 = (n) => Math.round(n * 10) / 10;
// 정렬된 배열의 중앙값. 짝수 개면 가운데 두 값의 평균
const median = (a) => (a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2);
const hours = (n) => (n == null ? '-' : n < 1 ? `${Math.round(n * 60)}분` : `${n}시간`);

function toRows(label, stats) {
  return stats.map((s) => [
    label, s.site, s.total, s.real, ...STATUS_ORDER.map((k) => s.byStatus[k]),
    s.medianH ?? '', s.maxH ?? '', s.late, s.open.join(' '),
  ]);
}
const HEAD = ['기간', '사이트', '접수', '스팸 제외', ...STATUS_ORDER, '첫응답 중앙값(시간)', '첫응답 최대(시간)', '24시간 넘김', '아직 신규(접수번호)'];

function message(title, label, stats) {
  if (!stats.length) return `${title} ${label}\n접수 0건`;
  return [`${title} ${label}`, ...stats.map((s) => [
    '',
    `${s.site}: 접수 ${s.total}건(스팸 제외 ${s.real}건)`,
    `첫 응답 중앙값 ${hours(s.medianH)} · 최대 ${hours(s.maxH)} · 24시간 넘김 ${s.late}건`,
    s.open.length ? `아직 신규 ${s.open.length}건: ${s.open.slice(0, 10).join(', ')}` : '아직 신규 0건',
  ].join('\n'))].join('\n');
}

// ── 텔레그램

async function telegram(text) {
  const { TELEGRAM_BOT_TOKEN: t, TELEGRAM_CHAT_ID: chat } = process.env;
  if (!t || !chat || DRY) return;
  const res = await fetch(`https://api.telegram.org/bot${t}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, text }),
  });
  if (!res.ok) console.error(`텔레그램 ${res.status}`); // 알림 실패로 집계 기록까지 실패 처리하지 않는다
}

async function telegramFile(path, bytes, caption) {
  const { TELEGRAM_BOT_TOKEN: t, TELEGRAM_CHAT_ID: chat } = process.env;
  if (!t || !chat || DRY) return;
  const form = new FormData();
  form.set('chat_id', chat);
  form.set('caption', caption);
  form.set('document', new Blob([bytes], { type: 'application/pdf' }), path.split('/').pop());
  const res = await fetch(`https://api.telegram.org/bot${t}/sendDocument`, { method: 'POST', body: form });
  if (!res.ok) console.error(`텔레그램 파일 ${res.status}`);
}

// ── 실행

async function readInquiries() {
  // UNFORMATTED_VALUE + SERIAL_NUMBER: 시트 언어 설정에 따라 날짜 모양이 바뀌어도 같은 값으로 읽는다
  const r = await gapi(`/values/${encodeURIComponent('문의!A2:J')}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`);
  return (r.values ?? [])
    .map((c) => ({ id: String(c[0] ?? ''), at: parseKst(c[1]), site: String(c[2] || '-'), status: String(c[7] || '신규').trim(), first: parseKst(c[8]) }))
    .filter((r) => r.id && Number.isFinite(r.at));
}

async function ensureTab(title) {
  const meta = await gapi('?fields=sheets.properties(title,sheetId)');
  const found = meta.sheets.find((s) => s.properties.title === title);
  if (found) return found.properties.sheetId;
  const res = await gapi(':batchUpdate', { method: 'POST', body: JSON.stringify({ requests: [{ addSheet: { properties: { title } } }] }) });
  return res.replies[0].addSheet.properties.sheetId;
}

async function weekly() {
  const period = lastWeek();
  const stats = summarize(await readInquiries(), period);
  const rows = stats.length ? toRows(period.label, stats) : [[period.label, '-', 0]]; // 0건인 주도 기록을 남긴다
  console.log(message('[주간 문의]', period.label, stats));
  if (DRY) return;
  await ensureTab('주간집계');
  const existing = await gapi(`/values/${encodeURIComponent('주간집계!A1:A')}`);
  const values = (existing.values ?? []).length ? rows : [HEAD, ...rows];
  await gapi(`/values/${encodeURIComponent('주간집계!A:Q')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
    method: 'POST',
    body: JSON.stringify({ values }),
  });
  await telegram(message('[주간 문의]', period.label, stats));
}

async function monthly() {
  const period = lastMonth();
  const stats = summarize(await readInquiries(), period);
  console.log(message('[월간 문의]', period.label, stats));
  if (DRY) return;
  const gid = await ensureTab('월리포트');
  // 월리포트 탭은 매달 통째로 다시 쓴다. 지난달 PDF 는 reports/ 에 남아 있다
  await gapi(`/values/${encodeURIComponent('월리포트!A:Q')}:clear`, { method: 'POST', body: '{}' });
  await gapi(`/values/${encodeURIComponent('월리포트!A1')}?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [[`문의 월 리포트 ${period.label}`], [`생성 ${fmtKst(Date.now())} · 이름·연락처·내용은 넣지 않음`], [], HEAD, ...toRows(period.label, stats)] }),
  });
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=pdf&gid=${gid}&size=A4&portrait=false&fitw=true&gridlines=false&sheetnames=false&printtitle=false`;
  const res = await fetch(url, { headers: { authorization: `Bearer ${TOKEN}` } });
  if (!res.ok) throw new Error(`PDF 내보내기 ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const path = `reports/${period.label}.pdf`;
  mkdirSync('reports', { recursive: true });
  writeFileSync(path, bytes);
  await telegramFile(path, bytes, `문의 월 리포트 ${period.label}`);
}

export { summarize, lastWeek, lastMonth, parseKst }; // 시험용

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (!process.env.GOOGLE_SA_KEY || !SHEET_ID) {
    console.error('GOOGLE_SA_KEY·SHEET_ID 시크릿이 없습니다');
    process.exit(1);
  }
  (MONTHLY ? monthly() : weekly()).catch((e) => {
    console.error(e.message);
    process.exit(1); // 집계가 실패하면 실행을 빨간색으로 끝내 GitHub 실패 메일이 가게 한다
  });
}
