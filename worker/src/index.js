// 핀다 스레드 게시 Worker — GitHub 큐(queue/pinda)에서 도래한 글을 Threads API 로 게시하고 결과를 커밋한다.
// PC 가 꺼져 있어도 Cloudflare 에서 돈다. 글 작성은 pinda-traffic 에이전트, 게시는 이 Worker 가 맡는다.
import { parse, isDue, setFields, kstNow, bytesToB64, b64encode, b64decode } from './queue.js';

const GH = 'https://api.github.com';
const TH = 'https://graph.threads.net/v1.0';
const MEDIA_REPO = 'playskang-svg/threads-media';
const REFRESH_CRON = '0 18 * * *'; // 매일 03:00 KST

export default {
  async scheduled(event, env) {
    try {
      if (event.cron === REFRESH_CRON) await refreshToken(env);
      else await postDue(env);
    } catch (e) {
      await notify(env, `[핀다 Worker] ${e.message}`);
      throw e;
    }
  },
};

async function postDue(env) {
  const { QUEUE_REPO: repo, QUEUE_BRANCH: ref } = env;
  const res = await gh(env, `/repos/${repo}/contents/queue/pinda?ref=${ref}`, {}, [404]);
  if (!res.ok) return; // 큐 폴더가 아직 없다
  const list = await res.json();
  if (!Array.isArray(list)) return;
  const now = Date.now();
  const due = [];
  // shortcut: 실행마다 큐 파일을 모두 읽는다(무료 플랜 서브요청 50개 한도). 큐가 40개를 넘으면 posted 글을 보관 폴더로 옮길 것
  for (const f of list) {
    if (f.type !== 'file' || !f.name.endsWith('.md')) continue;
    const text = b64decode((await (await gh(env, `/repos/${repo}/contents/${f.path}?ref=${ref}`)).json()).content);
    const q = parse(text);
    if (q && isDue(q.meta, now)) due.push({ path: f.path, ...q });
  }
  if (!due.length) return;

  // 장애 뒤 밀린 글이 한꺼번에 나가 간격 규칙이 깨지지 않도록 실행당 1개(가장 이른 글)만 게시
  due.sort((a, b) => Date.parse(a.meta.scheduled_at) - Date.parse(b.meta.scheduled_at));
  const p = due[0];
  let fields;
  try {
    fields = { status: 'posted', posted_at: kstNow(), thread_id: await publish(env, p) };
  } catch (e) {
    fields = { status: 'failed', failed_reason: e.message };
    await notify(env, `[핀다 Worker] 게시 실패 ${p.path}: ${e.message}`);
  }
  await commitFields(env, p.path, fields);
}

// 게시 결과 기록. 사이에 다른 쪽이 파일을 바꿨으면 최신본을 다시 받아 한 번 더 시도한다 — 기록이 빠지면 같은 글이 또 게시된다
async function commitFields(env, path, fields) {
  const { QUEUE_REPO: repo, QUEUE_BRANCH: ref } = env;
  for (let i = 0; i < 2; i++) {
    const file = await (await gh(env, `/repos/${repo}/contents/${path}?ref=${ref}`)).json();
    const res = await gh(env, `/repos/${repo}/contents/${path}`, {
      method: 'PUT',
      body: JSON.stringify({
        message: `chore(pinda): ${fields.status} ${path}`,
        content: b64encode(setFields(b64decode(file.content), fields)),
        sha: file.sha,
        branch: ref,
      }),
    }, [409, 422]);
    if (res.ok) return;
  }
  throw new Error(`게시 결과 커밋 실패(중복 게시 위험): ${path} ${JSON.stringify(fields)}`);
}

async function publish(env, p) {
  const token = await getToken(env);
  if (!token) throw new Error('Threads 토큰 없음');
  const user = env.THREADS_USER_ID || 'me';
  const params = { media_type: 'TEXT', text: p.body, access_token: token };
  const img = p.meta.image;
  if (img && img !== 'none') Object.assign(params, { media_type: 'IMAGE', image_url: await hostImage(env, p.path, img) });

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
