// 큐 파일(front matter) 파싱·갱신과 base64 변환 — Worker 와 test.mjs 가 함께 쓴다

export function parse(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return null;
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { meta, body: m[2].trim() };
}

export const isDue = (meta, now) => meta.status === 'queued' && Date.parse(meta.scheduled_at) <= now;

// 있는 키는 값을 바꾸고, 없는 키는 front matter 끝에 붙인다
export function setFields(text, fields) {
  const end = text.indexOf('\n---', 3);
  let head = text.slice(0, end);
  for (const [k, v] of Object.entries(fields)) {
    const re = new RegExp(`^${k}:.*$`, 'm');
    const line = `${k}: ${String(v).replace(/\r?\n/g, ' ')}`;
    head = re.test(head) ? head.replace(re, () => line) : `${head}\n${line}`;
  }
  return head + text.slice(end);
}

// front matter 는 두고 본문만 바꾼다
export const setBody = (text, body) =>
  text.replace(/^(---\r?\n[\s\S]*?\r?\n---)(\r?\n)?[\s\S]*$/, (_, head) => `${head}\n${body.trim()}\n`);

// 직전 글 시각(base) + 간격(분). KST 00:00~06:59 에 걸리면 그날 07:00 으로 민다
export function nextSlot(base, minutes) {
  const t = base + minutes * 60e3;
  const k = new Date(t + 9 * 3600e3);
  if (k.getUTCHours() >= 7) return t;
  k.setUTCHours(7, 0, 0, 0);
  return k.getTime() - 9 * 3600e3;
}

// 검수 시트 한 줄: id 상태 주제 후킹 본문 링크 이미지 예약시각 게시시각 결과 메모
export const sheetRow = (id, { meta, body }) =>
  [id, '검수대기', meta.topic ?? '', meta.hook ?? '', body, meta.link ?? 'false', meta.image ?? 'none', '', '', '', ''];

// 큐의 scheduled_at 과 같은 KST 표기
export const kstNow = (now = Date.now()) => new Date(now + 9 * 3600e3).toISOString().slice(0, 16) + '+09:00';

export function bytesToB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export const b64encode = (s) => bytesToB64(new TextEncoder().encode(s));
export const b64decode = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0)));
