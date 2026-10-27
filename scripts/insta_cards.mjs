#!/usr/bin/env node
// 인스타 카드뉴스 렌더러 — spec.json 의 문구를 1080x1350(피드)·1080x1920(스토리·릴스) JPEG 로 그리고, 릴스는 mp4 로 잇는다.
// 사용법: node scripts/insta_cards.mjs queue/insta/img/<id>/spec.json
// spec: { id, format: "feed"|"story"|"reel", theme, slides: [{ kicker?, title, lines?: [], cta? }] }
//   **굵게** 는 강조색으로 칠한다. 결과: <spec 폴더>/01.jpg … (+ reel.mp4)
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';

// 전역 설치(NODE_PATH)된 playwright 도 찾도록 require 로 불러온다
const { chromium } = createRequire(import.meta.url)('playwright');

const THEMES = {
  cream: { bg: '#F6F0E6', ink: '#1E1A16', sub: '#6B6157', accent: '#D9482B', card: '#FFFFFF' },
  night: { bg: '#141B2D', ink: '#F4EFE6', sub: '#A9B0C2', accent: '#F2C14E', card: '#1E2740' },
  blush: { bg: '#F9E3E1', ink: '#3A1420', sub: '#8A5A63', accent: '#C2185B', card: '#FFF6F5' },
  sage: { bg: '#E3EBDD', ink: '#1F2D22', sub: '#5E6E60', accent: '#2E7D4F', card: '#F5F8F2' },
  lilac: { bg: '#E9E3F5', ink: '#24163D', sub: '#6E6187', accent: '#6A3FC7', card: '#F8F5FD' },
};
const SIZE = { feed: [1080, 1350], story: [1080, 1920], reel: [1080, 1920] };

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');

function html(spec, slide, i, n) {
  const t = THEMES[spec.theme] ?? THEMES.cream;
  const [w, h] = SIZE[spec.format];
  const tall = h > 1400;
  const cover = i === 0;
  const last = i === n - 1;
  return `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.css">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{width:${w}px;height:${h}px;background:${t.bg};color:${t.ink};font-family:Pretendard,sans-serif;word-break:keep-all;overflow:hidden}
.wrap{position:absolute;inset:${tall ? '200px 84px 220px' : '84px'};display:flex;flex-direction:column}
.top{display:flex;justify-content:space-between;font-size:30px;font-weight:600;color:${t.sub};letter-spacing:-.5px}
.main{flex:1;display:flex;flex-direction:column;justify-content:center}
.kicker{display:inline-block;align-self:flex-start;background:${t.accent};color:${t.bg};font-size:34px;font-weight:800;padding:12px 26px;border-radius:999px;margin-bottom:${cover ? 44 : 36}px}
.title{font-size:${cover ? (tall ? 116 : 106) : 84}px;font-weight:900;line-height:1.22;letter-spacing:-3px}
.title b,.lines b{color:${t.accent}}
.lines{margin-top:52px;display:flex;flex-direction:column;gap:26px}
.line{background:${t.card};border-radius:28px;padding:34px 40px;font-size:48px;font-weight:600;line-height:1.42;letter-spacing:-1px;box-shadow:0 6px 0 rgba(0,0,0,.06)}
.cta{margin-top:56px;background:${t.ink};color:${t.bg};border-radius:32px;padding:38px 40px;font-size:46px;font-weight:800;line-height:1.35}
.cta small{display:block;font-size:32px;font-weight:600;opacity:.75;margin-top:12px}
.bottom{display:flex;justify-content:space-between;align-items:center;font-size:30px;font-weight:700;color:${t.sub}}
.swipe{color:${t.accent}}
.bar{position:absolute;left:0;right:0;bottom:0;height:14px;background:${t.accent};width:${Math.round(((i + 1) / n) * 100)}%}
</style></head><body><div class="wrap">
<div class="top"><span>@specialyjounsai</span><span>${n > 1 ? `${i + 1} / ${n}` : ''}</span></div>
<div class="main">
${slide.kicker ? `<div class="kicker">${rich(slide.kicker)}</div>` : ''}
<div class="title">${rich(slide.title)}</div>
${slide.lines?.length ? `<div class="lines">${slide.lines.map((l) => `<div class="line">${rich(l)}</div>`).join('')}</div>` : ''}
${slide.cta ? `<div class="cta">${rich(slide.cta)}<small>저장해두고 필요할 때 다시 보기</small></div>` : ''}
</div>
<div class="bottom"><span>관계 · 궁합 노트</span><span class="swipe">${cover && n > 1 ? '넘겨서 보기 →' : last && n > 1 ? '저장 🔖' : ''}</span></div>
</div><div class="bar"></div></body></html>`;
}

const specPath = process.argv[2];
if (!specPath) {
  console.error('사용법: node scripts/insta_cards.mjs <spec.json>');
  process.exit(1);
}
const spec = JSON.parse(readFileSync(specPath, 'utf8'));
const dir = dirname(specPath);
const [w, h] = SIZE[spec.format];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: w, height: h } });
const files = [];
for (const [i, slide] of spec.slides.entries()) {
  await page.setContent(html(spec, slide, i, spec.slides.length), { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  const file = join(dir, `${String(i + 1).padStart(2, '0')}.jpg`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 85 });
  files.push(file);
}
await browser.close();

if (spec.format === 'reel') {
  // 장당 4초, 0.5초 크로스페이드, 무음 오디오 트랙 포함(H.264/AAC, 9:16)
  const per = 4, fade = 0.5;
  const inputs = files.flatMap((f) => ['-loop', '1', '-t', String(per), '-i', f]);
  let chain = '', prev = '[0:v]';
  for (let i = 1; i < files.length; i++) {
    chain += `${prev}[${i}:v]xfade=transition=fade:duration=${fade}:offset=${(per - fade) * i}[v${i}];`;
    prev = `[v${i}]`;
  }
  const total = per * files.length - fade * (files.length - 1);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-f', 'lavfi', '-t', String(total), '-i', 'anullsrc=r=44100:cl=stereo',
    '-filter_complex', `${chain}${prev}format=yuv420p,fps=30[out]`, '-map', '[out]', '-map', `${files.length}:a`,
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '21', '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', join(dir, 'reel.mp4')]);
  files.push(join(dir, 'reel.mp4'));
}
console.log(files.join('\n'));
