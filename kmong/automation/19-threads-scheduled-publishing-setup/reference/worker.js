// 스레드 예약 발행 Worker — 구매자 Cloudflare 계정에 배포하는 참고 구현.
//
// 판매자가 운영 중인 Worker(초안을 GitHub 저장소 큐에 두고 시트로 검수)를 구매자용으로 줄였다.
// 구매자용은 구글시트 '검수' 탭 한 장이 큐다. 저장소에는 코드만 있고 글은 시트에만 있다.
//
//   검수대기 → (사람이 승인) → 예약됨 → 게시됨 / 실패
//            → (사람이 보류) → 보류            예약됨에서 보류로 바꾸면 예약 취소
//
// 실행 일정(wrangler.jsonc 의 crons)
//   */5 * * * *   시트를 읽어 승인 글에 예약 시각을 배정하고, 시각이 지난 글 1개를 게시한다
//   0 18 * * *    매일 03:00 KST Threads 장기 토큰(60일)을 갱신해 KV 에 저장한다
//
// 시트 '검수' 탭 11열 (1행은 머리글, 2행부터 글 1편 = 1행)
//   A id · B 상태 · C 주제 · D 후킹 · E 본문 · F 링크 · G 이미지 · H 예약시각 · I 게시시각 · J 결과 · K 메모
//   사람이 쓰는 칸: A, B(승인/보류만), C~G.  Worker 가 쓰는 칸: B(예약됨/게시됨/실패), H~K.
//
// 비밀값은 코드에 넣지 않는다. GitHub 저장소 시크릿 → 배포 워크플로가 Worker 시크릿으로 넣는다.
//   THREADS_TOKEN       구매자가 발급한 Threads 장기 토큰 (첫 갱신 뒤에는 KV 의 갱신본을 쓴다. 시크릿을 바꾸면 새 값이 우선)
//   GOOGLE_SA_KEY       시트 편집자로 공유한 서비스 계정 JSON 키
//   TELEGRAM_BOT_TOKEN  선택. 실패 알림
//   TELEGRAM_CHAT_ID    선택. 알림 받을 대화방 번호

const TH = 'https://graph.threads.net/v1.0';
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const REFRESH_CRON = '0 18 * * *';
const MAX_CHARS = 500; // Threads 글자 수 한도. 넘는 글은 승인해도 예약하지 않고 메모를 남긴다

export default {
  async scheduled(event, env) {
    const cfg = config(env);
    try {
      if (event.cron === REFRESH_CRON) await refreshToken(env);
      else if (cfg.paused) console.log('PAUSED=true — 이번 실행은 건너뜀');
      else await run(env, cfg);
    } catch (e) {
      await notify(env, `[스레드 Worker] ${e.message}`);
      throw e; // Cloudflare 대시보드 로그에 실패로 남긴다
    }
  },
};

// 설정값은 wrangler.jsonc 의 vars 에서 읽는다. 바꾸면 다시 배포한다
export function config(env) {
  const num = (v, d) => (v === undefined || v === '' ? d : Number(v));
  return {
    tab: env.SHEET_TAB || '검수',
    intervals: String(env.INTERVALS || '33,72,69').split(',').map(Number).filter((n) => n > 0),
    start: num(env.WINDOW_START, 7), // KST 시. 이 시각 전에는 예약하지 않는다
    end: num(env.WINDOW_END, 24), // KST 시. 이 시각부터는 다음 날 start 로 넘긴다
    dailyCap: num(env.DAILY_CAP, 0), // 하루 게시 상한. 0 이면 상한 없음
    linkEvery: num(env.LINK_EVERY, 0), // 3 이면 링크 글은 연속 3편 중 1편까지. 0 이면 규칙 없음
    banned: String(env.BANNED_WORDS || '').split(',').map((s) => s.trim()).filter(Boolean),
    paused: env.PAUSED === 'true', // 킬스위치
  };
}

async function run(env, cfg) {
  const sheet = await readSheet(env, cfg.tab);
  const cells = [];
  const kv = env.THREADS_KV;

  // 1) 직전 실행에서 게시는 됐는데 시트 기록이 빠진 행을 먼저 바로잡는다(중복 게시 방지)
  for (const r of sheet.rows) {
    if (r.status !== '예약됨') continue;
    const done = await kv.get(`posted:${r.id}`, 'json');
    if (done) {
      cells.push([r.n, 'B', '게시됨'], [r.n, 'I', done.at], [r.n, 'J', done.threadId]);
      r.status = '게시됨';
    }
  }

  // 2) 보류로 바뀐 예약 글은 예약 취소. 게시 대상은 '예약됨'뿐이라 보류로 바꾸는 순간 나가지 않는다.
  //    여기서는 J열에 '예약 취소'를 적고, 이미지가 R2 에 있으면 지운다(안 쓸 이미지를 공개 위치에 두지 않는다)
  for (const r of sheet.rows) {
    // 이미 게시된 행(I열 있음)을 나중에 보류로 바꿔도 게시 ID·이미지는 건드리지 않는다
    if (r.status !== '보류' || !r.H || r.I || r.J === '예약 취소') continue;
    cells.push([r.n, 'J', '예약 취소']);
    r.J = '예약 취소';
    const key = r2Key(env, r.G);
    if (key && env.MEDIA) await env.MEDIA.delete(key);
  }

  // 3) 승인 글에 예약 시각 배정
  const idx0 = Number((await kv.get('interval_index')) ?? 0) || 0;
  let idx = idx0;
  const booked = sheet.rows.filter((r) => /^(예약됨|게시됨)$/.test(r.status) && Date.parse(r.H));
  let base = Math.max(Date.now(), ...booked.map((r) => Date.parse(r.H)));
  for (const r of sheet.rows) {
    if (r.status !== '승인') continue;
    const problem = check(r, cfg, booked);
    if (problem) {
      // 규칙에 걸리면 승인 상태로 둔 채 메모만 남긴다. 고치거나 조건이 풀리면 다음 실행에서 예약된다
      if (r.K !== problem) cells.push([r.n, 'K', problem]);
      continue;
    }
    base = placeWithCap(base, cfg.intervals[idx % cfg.intervals.length], cfg, booked);
    idx += 1;
    const at = kst(base);
    // 다시 승인한 행(실패·예약 취소 뒤)은 지난 게시시각·결과를 비운다
    cells.push([r.n, 'B', '예약됨'], [r.n, 'H', at], [r.n, 'I', ''], [r.n, 'J', ''], [r.n, 'K', '']);
    Object.assign(r, { I: '', J: '' });
    Object.assign(r, { status: '예약됨', H: at });
    booked.push(r);
  }
  // KV 무료 플랜은 하루 쓰기 1,000회라, 간격 위치가 바뀐 실행에서만 쓴다
  if (idx !== idx0) await kv.put('interval_index', String(idx % cfg.intervals.length));
  await writeCells(env, sheet, cfg.tab, cells.splice(0));

  // 4) 시각이 지난 예약 글 중 가장 이른 1개만 게시한다.
  //    장애 뒤 밀린 글이 한꺼번에 나가 간격이 무너지지 않게 하려는 것. 나머지는 5분 뒤 다음 실행에서
  const now = Date.now();
  const due = sheet.rows
    .filter((r) => r.status === '예약됨' && Date.parse(r.H) <= now)
    .sort((a, b) => Date.parse(a.H) - Date.parse(b.H))[0];
  if (!due) return;
  try {
    const threadId = await publish(env, due);
    const at = kst();
    await kv.put(`posted:${due.id}`, JSON.stringify({ at, threadId }), { expirationTtl: 60 * 86400 });
    cells.push([due.n, 'B', '게시됨'], [due.n, 'I', at], [due.n, 'J', threadId]);
  } catch (e) {
    cells.push([due.n, 'B', '실패'], [due.n, 'J', e.message.slice(0, 200)]);
    await notify(env, `[스레드 Worker] 게시 실패 ${due.id}: ${e.message}`);
  }
  await writeCells(env, sheet, cfg.tab, cells);
}

// 승인 글을 예약하기 전 확인. 문제가 있으면 메모 문구를, 없으면 null 을 돌려준다
export function check(r, cfg, booked) {
  const text = postText(r);
  if (!r.id) return 'A열 id 없음';
  if (!text) return 'E열 본문 없음';
  if ([...text].length > MAX_CHARS) return `본문 ${[...text].length}자 — ${MAX_CHARS}자 이하로 줄여 주세요`;
  const hit = cfg.banned.find((w) => text.includes(w));
  if (hit) return `금지 표현 "${hit}" 포함`;
  if (cfg.linkEvery > 1 && hasLink(r)) {
    const recent = [...booked].sort((a, b) => Date.parse(a.H) - Date.parse(b.H)).slice(-(cfg.linkEvery - 1));
    if (recent.some(hasLink)) return `링크 규칙: 링크 없는 글 ${cfg.linkEvery - 1}편 뒤에 예약됩니다`;
  }
  return null;
}

const hasLink = (r) => !!r.F && r.F !== 'false';

// 실제로 올라가는 문구: E열 본문. F열 링크가 본문에 없으면 마지막 줄에 붙인다
export function postText(r) {
  const body = (r.E || '').trim();
  return hasLink(r) && !body.includes(r.F) ? `${body}\n${r.F}` : body;
}

// 직전 시각 + 간격(분). 게시 시간대(start~end KST) 밖이면 다음 시간대 시작으로 민다
export function nextSlot(base, minutes, start = 7, end = 24) {
  const t = base + minutes * 60e3;
  const k = new Date(t + 9 * 3600e3); // KST 를 UTC 필드로 다룬다
  const h = k.getUTCHours();
  if (h >= start && h < end) return t;
  if (h >= end) k.setUTCDate(k.getUTCDate() + 1);
  k.setUTCHours(start, 0, 0, 0);
  return k.getTime() - 9 * 3600e3;
}

// 하루 상한이 찬 날이면 다음 날 시작 시각으로 넘긴다
export function placeWithCap(base, minutes, cfg, booked) {
  let t = nextSlot(base, minutes, cfg.start, cfg.end);
  if (!cfg.dailyCap) return t;
  for (let guard = 0; guard < 31; guard++) {
    const day = kst(t).slice(0, 10);
    const n = booked.filter((r) => String(r.H).slice(0, 10) === day).length;
    if (n < cfg.dailyCap) return t;
    const k = new Date(t + 9 * 3600e3);
    k.setUTCDate(k.getUTCDate() + 1);
    k.setUTCHours(cfg.start, 0, 0, 0);
    t = k.getTime() - 9 * 3600e3;
  }
  throw new Error('하루 상한 설정을 확인해 주세요(31일 안에 빈자리가 없음)');
}

// 시트에 적는 시각 표기. 예: 2026-10-28T07:00+09:00
export const kst = (t = Date.now()) => new Date(t + 9 * 3600e3).toISOString().slice(0, 16) + '+09:00';

// ---- Threads ----

async function publish(env, r) {
  const token = await getToken(env);
  if (!token) throw new Error('Threads 토큰 없음');
  const params = { media_type: 'TEXT', text: postText(r), access_token: token };
  const img = imageUrl(env, r.G);
  if (img) Object.assign(params, { media_type: 'IMAGE', image_url: img });
  const { id: creation } = await threads(`${TH}/me/threads`, params);
  if (img) await waitReady(creation, token);
  return (await threads(`${TH}/me/threads_publish`, { creation_id: creation, access_token: token })).id;
}

// G열: 비움/none = 글만, https 주소 = 그대로, 파일 이름 = R2 공개 주소(MEDIA_BASE)로 바꾼다
export function imageUrl(env, g) {
  const v = (g || '').trim();
  if (!v || v === 'none') return null;
  if (/^https:\/\//.test(v)) return v;
  if (!env.MEDIA_BASE) throw new Error(`이미지 "${v}": MEDIA_BASE 설정 없음`);
  return `${env.MEDIA_BASE}/${encodeURIComponent(v)}`;
}

const r2Key = (env, g) => {
  const v = (g || '').trim();
  if (!v || v === 'none') return null;
  if (env.MEDIA_BASE && v.startsWith(`${env.MEDIA_BASE}/`)) return decodeURIComponent(v.slice(env.MEDIA_BASE.length + 1));
  return /^https?:/.test(v) ? null : v;
};

async function threads(url, params) {
  const res = await fetch(url, { method: 'POST', body: new URLSearchParams(params) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(`Threads ${res.status} ${json.error?.message ?? ''}`.trim());
  return json;
}

// 이미지 컨테이너는 처리가 끝난(FINISHED) 뒤에만 게시할 수 있다. 5초 간격 최대 12번
async function waitReady(id, token) {
  for (let i = 0; i < 12; i++) {
    const r = await (await fetch(`${TH}/${id}?fields=status,error_message&access_token=${encodeURIComponent(token)}`)).json();
    if (r.status === 'FINISHED') return;
    if (r.status === 'ERROR' || r.status === 'EXPIRED') throw new Error(`이미지 처리 실패: ${r.error_message ?? r.status}`);
    await new Promise((s) => setTimeout(s, 5000));
  }
  throw new Error('이미지 처리 시간 초과');
}

// 갱신본은 KV 에 { seed, token } 으로 둔다. seed 는 시크릿 THREADS_TOKEN 의 해시다.
// 구매자가 토큰을 새로 발급해 시크릿을 바꾸면 seed 가 달라지므로, 옛 갱신본 대신 새 시크릿을 쓴다
const seedOf = async (s) =>
  b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s || '')))).slice(0, 16);

async function getToken(env) {
  const rec = await env.THREADS_KV.get('token', 'json').catch(() => null);
  if (rec?.token && rec.seed === (await seedOf(env.THREADS_TOKEN))) return rec.token;
  return env.THREADS_TOKEN;
}

async function refreshToken(env) {
  const old = await getToken(env);
  if (!old) throw new Error('Threads 토큰 없음 — 저장소 시크릿 THREADS_TOKEN 을 확인해 주세요');
  const res = await fetch(`https://graph.threads.net/refresh_access_token?grant_type=th_refresh_token&access_token=${encodeURIComponent(old)}`);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) throw new Error(`토큰 갱신 실패 ${res.status} ${json.error?.message ?? ''}`.trim());
  await env.THREADS_KV.put('token', JSON.stringify({ seed: await seedOf(env.THREADS_TOKEN), token: json.access_token }));
}

// ---- 구글시트 (서비스 계정 JWT) ----

const b64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const b64url = (bytes) => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function googleToken(env) {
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

async function sheetCall(env, tok, path, init = {}) {
  const res = await fetch(`${SHEETS}/${env.SHEET_ID}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json' },
  });
  if (!res.ok) throw new Error(`시트 ${res.status} ${init.method ?? 'GET'} — 공유(편집자)와 탭 이름을 확인해 주세요`);
  return res.json();
}

const COLS = 'ABCDEFGHIJK'.split('');

// 시트 전체를 읽는다. 행마다 n(시트 행 번호), id, status 와 A~K 값을 갖는다
export async function readSheet(env, tab) {
  const tok = await googleToken(env);
  const r = await sheetCall(env, tok, `/values/${encodeURIComponent(`${tab}!A2:K`)}`);
  const rows = (r.values ?? []).map((cells, i) => {
    const row = { n: i + 2 };
    COLS.forEach((c, j) => (row[c] = (cells[j] ?? '').trim()));
    return { ...row, id: row.A, status: row.B };
  }).filter((x) => x.id);
  return { tok, rows };
}

// cells: [[행 번호, 열 문자, 값], ...] 를 요청 한 번으로 쓴다
async function writeCells(env, sheet, tab, cells) {
  if (!cells.length) return;
  await sheetCall(env, sheet.tok, '/values:batchUpdate', {
    method: 'POST',
    body: JSON.stringify({ valueInputOption: 'RAW', data: cells.map(([n, col, v]) => ({ range: `${tab}!${col}${n}`, values: [[v]] })) }),
  });
}

// ---- 알림 (선택) ----

async function notify(env, text) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
  await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text }),
  }).catch(() => {});
}
