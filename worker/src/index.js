// 핀다·스레드1호 게시 Worker — @specialyjounsai 계정의 GitHub 큐(queue/pinda)를 검수 시트와 맞추고, 승인된 글만 게시한다.
//   draft  → 이미지를 R2 로 옮기고 시트에 검수대기로 올린 뒤 review
//   review → 시트에서 승인되면 문구 반영 + 예약 시각 배정(33→72→69분) 후 queued, 보류면 rejected
//   queued → 시각이 되면 Threads 에 발행하고 posted/failed 를 파일과 시트(발행됨/실패)에 적는다
// 큐는 GraphQL 한 번으로 읽고, 한 실행의 변경은 커밋 하나로 묶는다 — 무료 플랜 실행당 서브요청 50개 한도 때문
import { parse, isDue, setFields, setBody, nextSlot, sheetRow, kstNow, bytesToB64 } from './queue.js';
import { readSheet, appendRows, updateCells } from './sheets.js';

const GH = 'https://api.github.com';
const TH = 'https://graph.threads.net/v1.0';
const MEDIA_REPO = 'playskang-svg/threads-media';
const REFRESH_CRON = '0 18 * * *'; // 매일 03:00 KST
const INTERVALS = [33, 72, 69]; // config/pinda.yml 의 intervals 와 같게 유지
const DRAFTS_PER_RUN = 20; // 초안이 한꺼번에 몰려도 한 실행의 요청 수를 묶어 둔다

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
  const q = await loadQueue(env);
  if (!q.files.length) return;
  // 시트 오류(공유 해제 등)가 나도 이미 승인된 글의 발행은 계속한다
  const sheet = env.GOOGLE_SA_KEY && env.SHEET_ID ? await readSheet(env).catch((e) => (console.error(e.message), null)) : null;
  if (sheet) {
    const changes = [];
    const cells = [];
    const drafts = await pushDrafts(env, q, sheet, changes);
    await applyReview(env, q, sheet, changes, cells);
    if (changes.length) await commitBatch(env, q, changes, `chore(pinda): 검수 동기화 (초안 ${drafts}건)`);
    await updateCells(env, sheet, cells);
  }
  await postDue(env, q, sheet);
}

// 큐 폴더의 .md 전체와 브랜치 head 를 한 번에 읽는다
async function loadQueue(env) {
  const [owner, name] = env.QUEUE_REPO.split('/');
  const branch = env.QUEUE_BRANCH;
  const res = await gh(env, '/graphql', {
    method: 'POST',
    body: JSON.stringify({
      query: `query($owner:String!,$name:String!,$expr:String!,$ref:String!){repository(owner:$owner,name:$name){
        ref(qualifiedName:$ref){target{oid ... on Commit{tree{oid}}}}
        object(expression:$expr){... on Tree{entries{name type object{... on Blob{text}}}}}}}`,
      variables: { owner, name, expr: `${branch}:queue/pinda`, ref: `refs/heads/${branch}` },
    }),
  });
  const { data, errors } = await res.json();
  if (errors?.length) throw new Error(`GitHub GraphQL ${errors[0].message}`);
  const repo = data.repository;
  const files = [];
  for (const e of repo.object?.entries ?? []) {
    if (e.type !== 'blob' || !e.name.endsWith('.md') || e.object?.text == null) continue;
    const parsed = parse(e.object.text);
    if (parsed) files.push({ path: `queue/pinda/${e.name}`, id: e.name.slice(0, -3), text: e.object.text, ...parsed });
  }
  return { files, head: { oid: repo.ref.target.oid, tree: repo.ref.target.tree.oid } };
}

async function pushDrafts(env, q, sheet, changes) {
  const drafts = q.files.filter((f) => f.meta.status === 'draft').slice(0, DRAFTS_PER_RUN);
  // 이미지는 R2 로 옮겨 공개 URL 로 바꾼다 — 시트 미리보기와 Threads 발행이 같은 주소를 쓴다
  for (const f of drafts) f.meta.image = await moveImageToR2(env, f, changes);
  const fresh = drafts.filter((f) => !sheet.byId.has(f.id)); // 이미 시트에 있으면(지난 실행에서 커밋만 실패) 상태만 고친다
  if (fresh.length) await appendRows(env, sheet, fresh.map((f) => sheetRow(f.id, f)));
  for (const f of drafts) changes.push(edit(f, (t) => setFields(t, { status: 'review', image: f.meta.image ?? 'none' })));
  return drafts.length;
}

// 큐 저장소의 img/ 파일을 R2(review-media)에 올리고 저장소에서는 지운다. R2 가 없거나 이미 URL 이면 그대로 둔다
async function moveImageToR2(env, f, changes) {
  const img = f.meta.image;
  if (!env.MEDIA || !env.MEDIA_BASE || !img || img === 'none' || /^https?:/.test(img)) return img;
  const src = f.path.replace(/[^/]+$/, '') + img;
  const raw = await gh(env, `/repos/${env.QUEUE_REPO}/contents/${src}?ref=${env.QUEUE_BRANCH}`, { headers: { accept: 'application/vnd.github.raw' } }, [404]);
  if (!raw.ok) return 'none'; // 파일이 없으면 이미지 없이 검수
  const ext = (img.match(/\.\w+$/) ?? ['.jpg'])[0];
  const key = `pinda/${f.id}-${crypto.randomUUID().slice(0, 8)}${ext}`; // 추측 못 하는 이름 — 승인 전 이미지도 주소만 알면 열리기 때문
  await env.MEDIA.put(key, await raw.arrayBuffer(), { httpMetadata: { contentType: ext === '.png' ? 'image/png' : 'image/jpeg' } });
  changes.push({ path: src, content: null });
  return `${env.MEDIA_BASE}/${key}`;
}

const r2Key = (env, url) => (env.MEDIA_BASE && url?.startsWith(`${env.MEDIA_BASE}/`) ? url.slice(env.MEDIA_BASE.length + 1) : null);

async function applyReview(env, q, sheet, changes, cells) {
  const byId = new Map(q.files.map((f) => [f.id, f]));
  let base = Math.max(Date.now(), ...q.files.filter((f) => /^(queued|posted)$/.test(f.meta.status)).map((f) => Date.parse(f.meta.scheduled_at) || 0));
  let idx = Number((await env.THREADS_KV?.get('interval_index')) ?? 0) || 0;
  for (const row of sheet.rows) {
    const f = byId.get(row.id);
    if (f?.meta.status === 'queued') {
      if (row.status === '보류') { // 예약 취소
        changes.push(edit(f, (t) => setFields(t, { status: 'rejected' })));
        f.meta.status = 'rejected';
        const key = r2Key(env, f.meta.image);
        if (key) await env.MEDIA.delete(key);
      } else if (row.status !== '예약됨') {
        cells.push([row.n, 'B', '예약됨'], [row.n, 'H', f.meta.scheduled_at]); // 시트 표시가 어긋났으면 큐 상태로 바로잡는다
      }
      continue;
    }
    if (!f || f.meta.status !== 'review') continue;
    if (row.status === '승인') {
      const [, , topic, hook, body, link, image] = row.cells;
      base = nextSlot(base, INTERVALS[idx % INTERVALS.length]);
      idx += 1;
      const at = kstNow(base);
      const fields = { topic: topic ?? f.meta.topic, hook: hook ?? f.meta.hook, link: link || 'false', image: image || 'none', scheduled_at: at, status: 'queued' };
      changes.push(edit(f, (t) => setBody(setFields(t, fields), body || f.body)));
      Object.assign(f.meta, fields); // 같은 실행의 발행 판단에도 반영
      cells.push([row.n, 'B', '예약됨'], [row.n, 'H', at]);
    } else if (row.status === '보류') {
      changes.push(edit(f, (t) => setFields(t, { status: 'rejected' })));
      const key = r2Key(env, f.meta.image);
      if (key) await env.MEDIA.delete(key); // 발행 안 할 이미지는 공개 위치에 남기지 않는다
    }
  }
  await env.THREADS_KV?.put('interval_index', String(idx % INTERVALS.length));
}

async function postDue(env, q, sheet) {
  const now = Date.now();
  // 장애 뒤 밀린 글이 한꺼번에 나가 간격 규칙이 깨지지 않도록 실행당 1개(가장 이른 글)만 발행
  const p = q.files.filter((f) => isDue(f.meta, now)).sort((a, b) => Date.parse(a.meta.scheduled_at) - Date.parse(b.meta.scheduled_at))[0];
  if (!p) return;
  let fields;
  try {
    fields = { status: 'posted', posted_at: kstNow(), thread_id: await publish(env, p) };
  } catch (e) {
    fields = { status: 'failed', failed_reason: e.message };
    await notify(env, `[핀다 Worker] 발행 실패 ${p.path}: ${e.message}`);
  }
  await commitBatch(env, q, [edit(p, (t) => setFields(t, fields))], `chore(pinda): ${fields.status} ${p.path}`);
  const row = sheet?.byId.get(p.id);
  if (row) await updateCells(env, sheet, [
    [row.n, 'B', fields.status === 'posted' ? '발행됨' : '실패'],
    [row.n, 'I', fields.posted_at ?? ''],
    [row.n, 'J', fields.thread_id ?? fields.failed_reason],
  ]);
}

// 파일 하나의 새 내용. 같은 실행에서 여러 번 고치면 마지막 내용이 이어받는다
function edit(f, mutate) {
  f.text = mutate(f.text);
  return { path: f.path, content: f.text };
}

// 여러 파일 변경을 커밋 하나로 올린다(content: null 은 삭제). head 가 그사이 움직였으면 새 head 위에 한 번 더 시도
async function commitBatch(env, q, changes, message) {
  const latest = new Map(changes.map((c) => [c.path, c])); // 같은 경로는 마지막 변경만
  const repo = env.QUEUE_REPO;
  for (let i = 0; i < 2; i++) {
    const tree = await (await gh(env, `/repos/${repo}/git/trees`, {
      method: 'POST',
      body: JSON.stringify({
        base_tree: q.head.tree,
        tree: [...latest.values()].map((c) => ({ path: c.path, mode: '100644', type: 'blob', ...(c.content == null ? { sha: null } : { content: c.content }) })),
      }),
    })).json();
    const commit = await (await gh(env, `/repos/${repo}/git/commits`, {
      method: 'POST',
      body: JSON.stringify({ message, tree: tree.sha, parents: [q.head.oid] }),
    })).json();
    const res = await gh(env, `/repos/${repo}/git/refs/heads/${env.QUEUE_BRANCH}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) }, [422]);
    if (res.ok) {
      q.head = { oid: commit.sha, tree: tree.sha };
      return;
    }
    q.head = (await loadQueue(env)).head;
  }
  // 발행 직후 이 기록이 빠지면 같은 글이 또 발행될 수 있다
  throw new Error(`큐 커밋 실패: ${message}`);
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

// 이미지 컨테이너는 처리 완료(FINISHED) 후에만 발행할 수 있다
async function waitReady(id, token) {
  for (let i = 0; i < 12; i++) {
    const r = await (await fetch(`${TH}/${id}?fields=status,error_message&access_token=${encodeURIComponent(token)}`)).json();
    if (r.status === 'FINISHED') return;
    if (r.status === 'ERROR' || r.status === 'EXPIRED') throw new Error(`이미지 처리 실패: ${r.error_message ?? r.status}`);
    await new Promise((s) => setTimeout(s, 5000));
  }
  throw new Error('이미지 처리 시간 초과');
}

// 예전 방식: 큐 저장소 경로의 이미지를 공개 저장소 threads-media/pinda/ 에 올려 raw URL 을 쓴다
async function hostImage(env, queuePath, img) {
  const src = queuePath.replace(/[^/]+$/, '') + img;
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
