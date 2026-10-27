// 핀다·스레드1호 게시 Worker — @specialyjounsai 계정의 GitHub 큐(queue/pinda)를 검수 시트와 맞추고, 승인된 글만 게시한다.
//   draft  → 시트에 검수대기로 올리고 review 로 바꾼다
//   review → 시트에서 승인되면 문구 반영 + 예약 시각 배정(33→72→69분) 후 queued, 보류면 rejected
//   queued → 시각이 되면 Threads 에 게시하고 posted/failed 를 파일과 시트에 적는다
// PC 가 꺼져 있어도 Cloudflare 에서 돈다.
import { parse, isDue, setFields, setBody, nextSlot, sheetRow, kstNow, bytesToB64, b64encode, b64decode } from './queue.js';
import { readSheet, appendRows, updateCells } from './sheets.js';

const GH = 'https://api.github.com';
const TH = 'https://graph.threads.net/v1.0';
const MEDIA_REPO = 'playskang-svg/threads-media';
const REFRESH_CRON = '0 18 * * *'; // 매일 03:00 KST
const INTERVALS = [33, 72, 69]; // config/pinda.yml 의 intervals 와 같게 유지

export default {
  async scheduled(event, env) {
    try {
      if (event.cron === REFRESH_CRON) await refreshToken(env);
      else await run(env);
    } catch (e) {
      await notify(env, `[핀다 Worker] ${e.message}`);
      throw e;
    }
  },
};

async function run(env) {
  const files = await loadQueue(env);
  if (!files.length) return;
  // 시트 연결 전(키·시트 ID 없음)에는 검수 단계를 건너뛰고 기존 queued 글만 게시한다
  // 시트 오류(공유 해제 등)가 나도 이미 승인된 글의 게시는 계속한다
  const sheet = env.GOOGLE_SA_KEY && env.SHEET_ID ? await readSheet(env).catch((e) => (console.error(e.message), null)) : null;
  if (sheet) {
    await pushDrafts(env, files, sheet);
    await applyReview(env, files, sheet);
  }
  await postDue(env, files, sheet);
}

// shortcut: 실행마다 큐 파일을 모두 읽는다(무료 플랜 서브요청 50개 한도). 큐가 30개를 넘으면 posted·rejected 글을 보관 폴더로 옮길 것
async function loadQueue(env) {
  const { QUEUE_REPO: repo, QUEUE_BRANCH: ref } = env;
  const res = await gh(env, `/repos/${repo}/contents/queue/pinda?ref=${ref}`, {}, [404]);
  if (!res.ok) return []; // 큐 폴더가 아직 없다
  const list = await res.json();
  const files = [];
  for (const f of Array.isArray(list) ? list : []) {
    if (f.type !== 'file' || !f.name.endsWith('.md')) continue;
    const q = parse(b64decode((await (await gh(env, `/repos/${repo}/contents/${f.path}?ref=${ref}`)).json()).content));
    if (q) files.push({ path: f.path, id: f.name.slice(0, -3), ...q });
  }
  return files;
}

async function pushDrafts(env, files, sheet) {
  const drafts = files.filter((f) => f.meta.status === 'draft');
  // 이미지는 R2 로 옮겨 공개 URL 로 바꾼다 — 시트 미리보기와 Threads 게시가 같은 주소를 쓴다
  for (const f of drafts) f.meta.image = await moveImageToR2(env, f);
  const fresh = drafts.filter((f) => !sheet.byId.has(f.id)); // 이미 시트에 있으면(지난 실행에서 커밋만 실패) 상태만 고친다
  if (fresh.length) await appendRows(env, sheet, fresh.map((f) => sheetRow(f.id, f)));
  for (const f of drafts) await commitFile(env, f.path, (t) => setFields(t, { status: 'review', image: f.meta.image ?? 'none' }), 'review');
}

// 큐 저장소의 img/ 파일을 R2(review-media)에 올리고 저장소에서는 지운다. R2 가 없거나 이미 URL 이면 그대로 둔다
async function moveImageToR2(env, f) {
  const img = f.meta.image;
  if (!env.MEDIA || !env.MEDIA_BASE || !img || img === 'none' || /^https?:/.test(img)) return img;
  const src = f.path.replace(/[^/]+$/, '') + img;
  const { QUEUE_REPO: repo, QUEUE_BRANCH: ref } = env;
  const raw = await gh(env, `/repos/${repo}/contents/${src}?ref=${ref}`, { headers: { accept: 'application/vnd.github.raw' } }, [404]);
  if (!raw.ok) return 'none'; // 파일이 없으면 이미지 없이 검수
  const ext = (img.match(/\.\w+$/) ?? ['.jpg'])[0];
  const key = `pinda/${f.id}-${crypto.randomUUID().slice(0, 8)}${ext}`; // 추측 못 하는 이름 — 승인 전 이미지도 주소만 알면 열리기 때문
  await env.MEDIA.put(key, await raw.arrayBuffer(), { httpMetadata: { contentType: ext === '.png' ? 'image/png' : 'image/jpeg' } });
  const meta = await (await gh(env, `/repos/${repo}/contents/${src}?ref=${ref}`)).json();
  await gh(env, `/repos/${repo}/contents/${src}`, { method: 'DELETE', body: JSON.stringify({ message: `chore(pinda): move ${src} to R2`, sha: meta.sha, branch: ref }) }, [404, 409, 422]);
  return `${env.MEDIA_BASE}/${key}`;
}

const r2Key = (env, url) => (env.MEDIA_BASE && url?.startsWith(`${env.MEDIA_BASE}/`) ? url.slice(env.MEDIA_BASE.length + 1) : null);

async function applyReview(env, files, sheet) {
  const byId = new Map(files.map((f) => [f.id, f]));
  let base = Math.max(Date.now(), ...files.filter((f) => /^(queued|posted)$/.test(f.meta.status)).map((f) => Date.parse(f.meta.scheduled_at) || 0));
  let idx = Number((await env.THREADS_KV?.get('interval_index')) ?? 0) || 0;
  const cells = [];
  for (const row of sheet.rows) {
    const f = byId.get(row.id);
    if (!f || f.meta.status !== 'review') continue;
    if (row.status === '승인') {
      const [, , topic, hook, body, link, image] = row.cells;
      base = nextSlot(base, INTERVALS[idx % INTERVALS.length]);
      idx += 1;
      const at = kstNow(base);
      await commitFile(env, f.path, (t) => setBody(setFields(t, {
        topic: topic ?? f.meta.topic, hook: hook ?? f.meta.hook, link: link || 'false', image: image || 'none', scheduled_at: at, status: 'queued',
      }), body || f.body), 'queued');
      cells.push([row.n, 'B', '예약됨'], [row.n, 'H', at]);
    } else if (row.status === '보류') {
      await commitFile(env, f.path, (t) => setFields(t, { status: 'rejected' }), 'rejected');
      const key = r2Key(env, f.meta.image);
      if (key) await env.MEDIA.delete(key); // 게시 안 할 이미지는 공개 위치에 남기지 않는다
    }
  }
  await env.THREADS_KV?.put('interval_index', String(idx % INTERVALS.length));
  await updateCells(env, sheet, cells);
}

async function postDue(env, files, sheet) {
  const now = Date.now();
  // 장애 뒤 밀린 글이 한꺼번에 나가 간격 규칙이 깨지지 않도록 실행당 1개(가장 이른 글)만 게시
  const p = files.filter((f) => isDue(f.meta, now)).sort((a, b) => Date.parse(a.meta.scheduled_at) - Date.parse(b.meta.scheduled_at))[0];
  if (!p) return;
  let fields;
  try {
    fields = { status: 'posted', posted_at: kstNow(), thread_id: await publish(env, p) };
  } catch (e) {
    fields = { status: 'failed', failed_reason: e.message };
    await notify(env, `[핀다 Worker] 게시 실패 ${p.path}: ${e.message}`);
  }
  await commitFile(env, p.path, (t) => setFields(t, fields), fields.status);
  const row = sheet?.byId.get(p.id);
  if (row) await updateCells(env, sheet, [
    [row.n, 'B', fields.status === 'posted' ? '게시됨' : '실패'],
    [row.n, 'I', fields.posted_at ?? ''],
    [row.n, 'J', fields.thread_id ?? fields.failed_reason],
  ]);
}

// 파일을 최신본 기준으로 고쳐 커밋한다. 사이에 다른 쪽이 바꿨으면 한 번 더 시도 — 기록이 빠지면 같은 글이 또 게시될 수 있다
async function commitFile(env, path, mutate, label) {
  const { QUEUE_REPO: repo, QUEUE_BRANCH: ref } = env;
  for (let i = 0; i < 2; i++) {
    const file = await (await gh(env, `/repos/${repo}/contents/${path}?ref=${ref}`)).json();
    const res = await gh(env, `/repos/${repo}/contents/${path}`, {
      method: 'PUT',
      body: JSON.stringify({ message: `chore(pinda): ${label} ${path}`, content: b64encode(mutate(b64decode(file.content))), sha: file.sha, branch: ref }),
    }, [409, 422]);
    if (res.ok) return;
  }
  throw new Error(`큐 커밋 실패(중복 게시 위험): ${path} → ${label}`);
}

async function publish(env, p) {
  const token = await getToken(env);
  if (!token) throw new Error('Threads 토큰 없음');
  const user = env.THREADS_USER_ID || 'me';
  const params = { media_type: 'TEXT', text: p.body, access_token: token };
  const img = p.meta.image;
  if (img && img !== 'none') {
    // R2 공개 URL 은 그대로 쓰고, 예전 방식(큐 저장소 경로)만 threads-media 로 옮긴다
    Object.assign(params, { media_type: 'IMAGE', image_url: /^https?:/.test(img) ? img : await hostImage(env, p.path, img) });
  }

  const { id: creation } = await threads(`${TH}/${user}/threads`, params);
  if (params.media_type === 'IMAGE') await waitReady(creation, token);
  return (await threads(`${TH}/${user}/threads_publish`, { creation_id: creation, access_token: token })).id;
}

async function threads(url, params) {
  const res = await fetch(url, { method: 'POST', body: new URLSearchParams(params) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(`Threads ${res.status} ${json.error?.message ?? ''}`.trim());
  return json;
}

// 이미지 컨테이너는 처리 완료(FINISHED) 후에만 게시할 수 있다
async function waitReady(id, token) {
  for (let i = 0; i < 12; i++) {
    const r = await (await fetch(`${TH}/${id}?fields=status,error_message&access_token=${encodeURIComponent(token)}`)).json();
    if (r.status === 'FINISHED') return;
    if (r.status === 'ERROR' || r.status === 'EXPIRED') throw new Error(`이미지 처리 실패: ${r.error_message ?? r.status}`);
    await new Promise((s) => setTimeout(s, 5000));
  }
  throw new Error('이미지 처리 시간 초과');
}

// Threads 는 공개 URL 의 이미지만 받는다. 큐 저장소는 비공개라 공개 저장소 threads-media/pinda/ 에 올려 raw URL 을 쓴다
async function hostImage(env, queuePath, img) {
  const src = queuePath.replace(/[^/]+$/, '') + img; // queue/pinda/ + img/파일
  const name = `pinda/${img.split('/').pop()}`;
  const url = `https://raw.githubusercontent.com/${MEDIA_REPO}/main/${name}`;
  if ((await gh(env, `/repos/${MEDIA_REPO}/contents/${name}`, {}, [404])).ok) return url;

  const raw = await gh(env, `/repos/${env.QUEUE_REPO}/contents/${src}?ref=${env.QUEUE_BRANCH}`, {
    headers: { accept: 'application/vnd.github.raw' },
  }, [404]);
  if (!raw.ok) throw new Error(`이미지 파일 없음: ${src}`);
  const content = bytesToB64(new Uint8Array(await raw.arrayBuffer()));
  await gh(env, `/repos/${MEDIA_REPO}/contents/${name}`, { method: 'PUT', body: JSON.stringify({ message: `add ${name}`, content }) });
  return url;
}

// 장기 토큰(60일)을 매일 갱신해 KV 에 저장한다. KV 값이 없으면 시크릿 THREADS_TOKEN 을 쓴다
const getToken = async (env) => (await env.THREADS_KV?.get('token')) || env.THREADS_TOKEN;

async function refreshToken(env) {
  const res = await fetch(`https://graph.threads.net/refresh_access_token?grant_type=th_refresh_token&access_token=${encodeURIComponent(await getToken(env))}`);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) throw new Error(`토큰 갱신 실패 ${res.status} ${json.error?.message ?? ''}`.trim());
  await env.THREADS_KV.put('token', json.access_token);
}

// ok 가 아닌 응답은 예외. allow 에 든 상태 코드는 호출한 쪽이 직접 처리한다
async function gh(env, path, init = {}, allow = []) {
  const res = await fetch(`${GH}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${env.GITHUB_TOKEN}`,
      accept: 'application/vnd.github+json',
      'user-agent': 'pinda-threads-poster',
      ...init.headers,
    },
  });
  if (!res.ok && !allow.includes(res.status)) throw new Error(`GitHub ${res.status} ${init.method ?? 'GET'} ${path}`);
  return res;
}

async function notify(env, text) {
  if (!env.NOTIFY_WEBHOOK) return;
  await fetch(env.NOTIFY_WEBHOOK, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text, content: text }),
  }).catch(() => {});
}
