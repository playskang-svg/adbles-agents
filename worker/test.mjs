// node worker/test.mjs — 큐 파싱·갱신 자체 점검
import assert from 'node:assert/strict';
import { parse, isDue, setFields, setBody, nextSlot, sheetRow, kstNow, b64encode, b64decode } from './src/queue.js';

const post = `---
target: pinda.kr
topic: 연애궁합
hook: 첫 줄
link: false
image: none
scheduled_at: 2026-10-27T12:00+09:00
status: queued
---
본문 첫 줄
pinda.kr
`;

const q = parse(post);
assert.equal(q.meta.status, 'queued');
assert.equal(q.meta.scheduled_at, '2026-10-27T12:00+09:00'); // 값 안의 ':' 를 자르지 않는다
assert.equal(q.body, '본문 첫 줄\npinda.kr');
assert.equal(parse('front matter 없음'), null);

const due = Date.parse('2026-10-27T03:00:00Z'); // = 12:00 KST
assert.ok(isDue(q.meta, due));
assert.ok(!isDue(q.meta, due - 1));
assert.ok(!isDue({ ...q.meta, status: 'posted' }, due));

const done = setFields(post, { status: 'posted', posted_at: '2026-10-27T12:01+09:00', failed_reason: '줄\n바꿈 $& 그대로' });
const d = parse(done);
assert.equal(d.meta.status, 'posted');
assert.equal(d.meta.posted_at, '2026-10-27T12:01+09:00');
assert.equal(d.meta.failed_reason, '줄 바꿈 $& 그대로');
assert.equal(d.body, q.body);
assert.equal((done.match(/^status:/gm) || []).length, 1);

const crlf = parse(setFields(post.replace(/\n/g, '\r\n'), { status: 'failed' }));
assert.equal(crlf.meta.status, 'failed');

assert.equal(kstNow(Date.parse('2026-10-27T15:30:00Z')), '2026-10-28T00:30+09:00');
assert.equal(b64decode(b64encode(post)), post);

// 본문 교체: front matter 유지
const nb = parse(setBody(post, '고친 본문\n둘째 줄'));
assert.equal(nb.body, '고친 본문\n둘째 줄');
assert.equal(nb.meta.status, 'queued');
assert.equal(parse(setBody(post.replace(/\n/g, '\r\n'), '새 본문')).body, '새 본문');

// 예약 간격: 낮에는 그대로 더하고, KST 00:00~06:59 에 걸리면 07:00 으로
const kst = (s) => Date.parse(`${s}+09:00`);
assert.equal(nextSlot(kst('2026-10-27T12:00'), 33), kst('2026-10-27T12:33'));
assert.equal(nextSlot(kst('2026-10-27T23:40'), 33), kst('2026-10-28T07:00'));
assert.equal(nextSlot(kst('2026-10-27T23:00'), 69), kst('2026-10-28T07:00'));
assert.equal(nextSlot(kst('2026-10-28T06:30'), 33), kst('2026-10-28T07:03'));

const row = sheetRow('2026-10-27-01', q);
assert.deepEqual(row.slice(0, 7), ['2026-10-27-01', '검수대기', '연애궁합', '첫 줄', q.body, 'false', 'none']);
assert.equal(row.length, 11);

console.log('ok');
