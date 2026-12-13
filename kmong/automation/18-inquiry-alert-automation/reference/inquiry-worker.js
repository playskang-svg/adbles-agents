// 홈페이지 문의 수신 Worker — 구매자 저장소의 worker/src/index.js 로 넣는다.
//
// 흐름
//   방문자 폼 제출(POST /inquiry)
//     → 출처(Origin) 확인 · 허니팟 · 길이 제한
//     → Cloudflare Turnstile 서버 검증(siteverify)
//     → 구글시트 '문의' 탭에 한 줄 추가 (서비스 계정)
//     → 텔레그램으로 즉시 알림, 선택 시 이메일(구글 Apps Script 웹앱)
//     → 일반 폼이면 감사 페이지로 303 이동, fetch 로 보냈으면 JSON 응답
//
// 판매자 저장소의 스레드 게시 Worker(worker/src/sheets.js)가 쓰는 '서비스 계정 JWT 로 시트에 쓰기'를
// 문의 수신용으로 옮겼다. 그 Worker 처럼 시트가 실패해도 알림은 보낸다. 반대도 같다.
// 외부 패키지 없음. Workers 무료 플랜에서 돈다(접수 1건당 바깥 요청 3~5개: Turnstile·구글 토큰(1시간 재사용)·시트·텔레그램·메일).
//
// 개인정보: 문의 내용은 구매자 시트와 구매자 텔레그램(또는 메일)으로만 간다.
// 이 Worker 는 문의 내용을 저장하지 않고 console 에도 찍지 않는다. 판매자는 어디에서도 받지 않는다.
//
// ── 시크릿 (GitHub Secrets 에 구매자가 넣고, inquiry.yml 배포 단계가 Worker 로 옮긴다)
//   GOOGLE_SA_KEY        서비스 계정 JSON 키 전체. 시트를 이 계정 이메일에 '편집자'로 공유해 둔다
//   SHEET_ID             구글시트 ID (주소의 /d/ 와 /edit 사이)
//   TURNSTILE_SECRET     Turnstile 비밀 키
//   TELEGRAM_BOT_TOKEN   텔레그램 봇 토큰 (이메일만 쓰면 비워 둔다)
//   TELEGRAM_CHAT_ID     알림 받을 대화방 번호
//   MAIL_HOOK_URL        선택. sheet-script.gs 의 doPost 웹앱 주소
//   MAIL_HOOK_TOKEN      선택. 웹앱과 맞춰 둔 임의 문자열
//
// ── 변수 (wrangler.jsonc 의 vars)
//   ALLOWED_ORIGINS  폼이 있는 사이트 주소. 쉼표로 여러 개 (PREMIUM 은 2개)
//   THANKS_URL       접수 완료 후 보낼 주소
//   ERROR_URL        접수 실패 시 보낼 주소 (전화번호를 적어 두는 페이지)
//   MASK_CONTACT     "true" 면 알림에 연락처 가운데를 가린다(010-****-5678). 시트에는 그대로 적는다
//   EXTRA_FIELDS     선택. 폼에 더 받는 칸 "area:지역,date:희망일" 형식. '내용' 칸 아래에 붙여 적는다
//
// ── wrangler.jsonc 예시
//   {
//     "name": "inquiry-worker",
//     "main": "src/index.js",
//     "compatibility_date": "2026-09-01",
//     "workers_dev": true,
//     "vars": {
//       "ALLOWED_ORIGINS": "https://example.co.kr,https://www.example.co.kr",
//       "THANKS_URL": "https://example.co.kr/thanks.html",
//       "ERROR_URL": "https://example.co.kr/sorry.html",
//       "MASK_CONTACT": "true",
//       "EXTRA_FIELDS": "area:지역"
//     }
//   }
//
// ── 폼 HTML 예시 (사이트의 기존 폼은 action 주소와 name 만 맞추면 된다)
//   <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>
//   <form method="post" action="https://inquiry-worker.<계정>.workers.dev/inquiry">
//     <input name="name" maxlength="40" required>
//     <input name="contact" maxlength="60" required placeholder="휴대폰 또는 이메일">
//     <input name="area" maxlength="40">
//     <textarea name="message" maxlength="2000" required></textarea>
//     <input name="website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px">  <!-- 허니팟 -->
//     <input type="hidden" name="page" value="">  <!-- 폼이 있던 경로. 아래 한 줄이 채운다 -->
//     <label><input type="checkbox" name="consent" value="y" required> 개인정보 수집·이용에 동의합니다</label>
//     <div class="cf-turnstile" data-sitekey="<Turnstile 사이트 키>"></div>
//     <button>문의 보내기</button>
//   </form>
//   <script>document.querySelectorAll('input[name=page]').forEach((i) => { i.value = location.pathname; });</script>
//
//   page 칸을 따로 받는 이유: 브라우저 기본 정책(strict-origin-when-cross-origin)은 다른 도메인(workers.dev)으로
//   보내는 요청의 Referer 에서 경로를 지우고 'https://example.co.kr/' 만 보낸다. Referer 만 믿으면 G열이 늘 '/' 가 된다.

const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const TAB = '문의';
// 시트 열: A 접수번호 · B 접수시각 · C 사이트 · D 이름 · E 연락처 · F 내용 · G 페이지 · H 상태 · I 첫응답시각 · J 메모
const LIMITS = { name: 40, contact: 60, message: 2000, extra: 100 };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('origin') ?? '';
    const allowed = list(env.ALLOWED_ORIGINS);
    const cors = allowed.includes(origin) ? { 'access-control-allow-origin': origin, vary: 'origin' } : {};

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...cors, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type' } });
    }
    if (url.pathname !== '/inquiry' || request.method !== 'POST') return new Response('not found', { status: 404 });
    if (!allowed.includes(origin)) return reply(request, env, 403, '허용되지 않은 사이트에서 보낸 요청입니다', cors);

    let form;
    try {
      form = await request.formData();
    } catch {
      return reply(request, env, 400, '폼 형식이 아닙니다', cors);
    }

    // 허니팟 칸이 채워져 있으면 봇. 성공처럼 응답하고 아무 데도 적지 않는다
    if (text(form.get('website'))) return reply(request, env, 200, 'ok', cors);

    const input = {
      name: text(form.get('name')).slice(0, LIMITS.name),
      contact: text(form.get('contact')).slice(0, LIMITS.contact),
      message: text(form.get('message'), true).slice(0, LIMITS.message),
      consent: text(form.get('consent')),
    };
    const extras = parseExtras(env.EXTRA_FIELDS)
      .map(([key, label]) => [label, text(form.get(key)).slice(0, LIMITS.extra)])
      .filter(([, v]) => v);

    const problem = validate(input);
    if (problem) return reply(request, env, 422, problem, cors);

    const ip = request.headers.get('cf-connecting-ip') ?? '';
    const human = await verifyTurnstile(env, text(form.get('cf-turnstile-response')), ip);
    if (!human) return reply(request, env, 403, '스팸 차단 확인에 실패했습니다. 새로고침 뒤 다시 보내 주세요', cors);

    const now = new Date();
    const record = {
      id: receiptId(now),
      at: kst(now),
      site: new URL(origin).host,
      page: pagePath(text(form.get('page')), request.headers.get('referer'), origin),
      name: input.name,
      contact: input.contact,
      message: extras.length ? `${input.message}\n\n${extras.map(([l, v]) => `${l}: ${v}`).join('\n')}` : input.message,
    };

    // 시트 먼저 적고 알림을 보낸다. 시트가 실패해도 알림은 끝까지 가고, 알림 첫 줄에
    // [시트 기록 실패]를 붙여 손으로 옮겨 적게 한다(문의 내용이 사라지지 않게)
    const sheetError = await appendRow(env, record).then(() => null, (e) => e);
    const prefix = sheetError ? `[시트 기록 실패] ${sheetError.message}` : null;
    const [tg, mail] = await Promise.allSettled([sendTelegram(env, record, prefix), sendMail(env, record, prefix)]);
    const alertOk = (tg.status === 'fulfilled' && tg.value) || (mail.status === 'fulfilled' && mail.value);

    if (sheetError && !alertOk) return reply(request, env, 502, '접수 중 오류가 났습니다. 잠시 뒤 다시 보내시거나 전화로 문의해 주세요', cors);
    return reply(request, env, 200, 'ok', cors, record.id);
  },
};

// ── 입력 정리

const list = (s) => (s ?? '').split(',').map((x) => x.trim()).filter(Boolean);

// 문자열만 받고 앞뒤 공백을 지운다. 여러 줄이 아닌 칸은 줄바꿈을 공백으로 바꾼다
function text(v, multiline = false) {
  if (typeof v !== 'string') return '';
  const s = v.replace(/\r\n?/g, '\n').trim();
  return multiline ? s.replace(/\n{3,}/g, '\n\n') : s.replace(/\s+/g, ' ');
}

const parseExtras = (s) => list(s).map((pair) => pair.split(':').map((x) => x.trim())).filter(([k, l]) => k && l);

function validate(i) {
  if (!i.name) return '이름을 적어 주세요';
  if (!i.message) return '문의 내용을 적어 주세요';
  if (i.consent !== 'y') return '개인정보 수집·이용 동의가 필요합니다';
  const digits = i.contact.replace(/\D/g, '');
  const isPhone = /^0\d{8,10}$/.test(digits) && !/[a-z@]/i.test(i.contact);
  const isMail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(i.contact);
  if (!isPhone && !isMail) return '연락처는 휴대폰 번호 또는 이메일로 적어 주세요';
  return null;
}

// 폼의 page 칸(경로)을 먼저 쓰고, 없으면 Referer 에서 경로를 꺼낸다. 다른 사이트 주소나 이상한 값은 버린다
function pagePath(field, referer, origin) {
  if (/^\/[^\s]{0,199}$/.test(field)) return decodeSafe(field);
  try {
    const u = new URL(referer);
    return u.origin === origin ? decodeSafe(u.pathname) : '';
  } catch {
    return '';
  }
}

// /%EC%88%98%EC%9B%90 → /수원 (시트에서 읽히게). 깨진 인코딩이면 원문 그대로
function decodeSafe(p) {
  try {
    return decodeURIComponent(p);
  } catch {
    return p;
  }
}

// ── 응답: fetch(JSON 요청)는 JSON, 일반 폼 전송은 감사·실패 페이지로 이동

function reply(request, env, status, message, cors, id = null) {
  const wantsJson = (request.headers.get('accept') ?? '').includes('application/json');
  if (wantsJson) {
    return new Response(JSON.stringify({ ok: status === 200, message, id }), {
      status,
      headers: { ...cors, 'content-type': 'application/json; charset=utf-8' },
    });
  }
  const to = status === 200 ? env.THANKS_URL : env.ERROR_URL;
  if (to) {
    const u = new URL(to);
    if (status !== 200) u.searchParams.set('reason', String(status));
    return Response.redirect(u.toString(), 303);
  }
  return new Response(message, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
}

// ── Turnstile 서버 검증. 토큰은 한 번만 쓸 수 있고 발급 후 300초 안에 확인해야 한다

async function verifyTurnstile(env, token, ip) {
  if (!token) return false;
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, ...(ip ? { remoteip: ip } : {}) }),
  });
  const json = await res.json().catch(() => ({}));
  return json.success === true;
}

// ── 구글시트

let cachedToken = null; // 같은 Worker 인스턴스가 살아 있는 동안 토큰을 재사용한다(1시간 유효)

async function googleToken(env) {
  if (cachedToken && cachedToken.exp > Date.now() + 60_000) return cachedToken.value;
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
  if (!json.access_token) throw new Error(`구글 인증 실패 ${res.status}`);
  cachedToken = { value: json.access_token, exp: Date.now() + (json.expires_in ?? 3600) * 1000 };
  return cachedToken.value;
}

async function appendRow(env, r) {
  const tok = await googleToken(env);
  // RAW: 입력값을 해석하지 않고 글자 그대로 적는다. '=' 로 시작하는 문의도 수식이 되지 않고, 010 앞의 0도 지워지지 않는다
  // OVERWRITE: 마지막 행 아래의 빈 행에 적는다. setup 이 미리 깔아 둔 상태 드롭다운·글자 서식이 그 행에 이미 있어서다
  //            (INSERT_ROWS 로 새 행을 끼워 넣으면 드롭다운이 없는 행이 생길 수 있다)
  const range = encodeURIComponent(`${TAB}!A:J`);
  const res = await fetch(`${SHEETS}/${env.SHEET_ID}/values/${range}:append?valueInputOption=RAW&insertDataOption=OVERWRITE`, {
    method: 'POST',
    headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json' },
    body: JSON.stringify({ values: [[r.id, r.at, r.site, r.name, r.contact, r.message, r.page, '신규', '', '']] }),
  });
  if (!res.ok) throw new Error(`시트 ${res.status}`);
}

// ── 알림

function maskContact(c) {
  if (c.includes('@')) return c.replace(/^(.{2}).*(@.*)$/, '$1***$2');
  const d = c.replace(/\D/g, '');
  return d.length >= 10 ? `${d.slice(0, 3)}-****-${d.slice(-4)}` : '****';
}

function alertText(env, r) {
  const contact = env.MASK_CONTACT === 'true' ? maskContact(r.contact) : r.contact;
  const body = r.message.length > 600 ? `${r.message.slice(0, 600)}…(시트에 전문)` : r.message;
  return [`[새 문의] ${r.site}${r.page}`, `${r.at} · ${r.id}`, `${r.name} · ${contact}`, '', body].join('\n');
}

// 텔레그램을 설정하지 않았으면 false(알림 안 함), 실패하면 예외
async function sendTelegram(env, r, prefix) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return false;
  const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    // parse_mode 를 쓰지 않는다. 방문자가 적은 글자가 서식으로 해석되지 않게
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: prefix ? `${prefix}\n${alertText(env, r)}` : alertText(env, r), disable_web_page_preview: true }),
  });
  if (!res.ok) throw new Error(`텔레그램 ${res.status}`);
  return true;
}

// 이메일은 구매자 구글 계정의 Apps Script 웹앱(sheet-script.gs doPost)이 보낸다
async function sendMail(env, r, prefix) {
  if (!env.MAIL_HOOK_URL) return false;
  const res = await fetch(env.MAIL_HOOK_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      token: env.MAIL_HOOK_TOKEN,
      subject: `${prefix ? '[시트 기록 실패] ' : ''}[새 문의] ${r.site} ${r.name}`,
      body: prefix ? `${prefix}\n${alertText(env, r)}` : alertText(env, r),
    }),
    redirect: 'follow',
  });
  // Apps Script 웹앱은 늘 HTTP 200 을 돌려주므로 본문의 code 로 판정한다
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.code !== 200) throw new Error(`메일 ${json.code ?? res.status}`);
  return true;
}

// ── 시각·번호

// 시트에는 한국 시각 문자열로 적는다: 2026-10-28 10:12:05
function kst(d) {
  return new Date(d.getTime() + 9 * 3600_000).toISOString().replace('T', ' ').slice(0, 19);
}

// 접수번호: 20261028-1012-7f3a (날짜-시분-무작위 4자). 전화로 문의 번호를 말할 때 쓴다
function receiptId(d) {
  const s = kst(d);
  return `${s.slice(0, 10).replace(/-/g, '')}-${s.slice(11, 16).replace(':', '')}-${crypto.randomUUID().slice(0, 4)}`;
}

function b64url(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
