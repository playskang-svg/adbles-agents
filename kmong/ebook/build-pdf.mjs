#!/usr/bin/env node
// 전자책 원고(manuscript/*.md) → dist/book.html → dist/<책제목>.pdf
//
//   node kmong/ebook/build-pdf.mjs            # PDF까지
//   node kmong/ebook/build-pdf.mjs --html     # HTML만 (PDF 없이 확인)
//
// 마크다운 변환은 pandoc 이 있으면 pandoc, 없으면 내장 변환기를 쓴다.
// PDF 는 Playwright 의 Chromium 으로 찍는다 (npm i -D playwright 또는 npx playwright install chromium).
// 한글 글꼴: Google Fonts 의 Noto Sans KR 을 링크한다. 오프라인이면 시스템 글꼴(Apple SD Gothic Neo·맑은 고딕)로 대체된다.

import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const SRC = join(here, 'manuscript')
const DIST = join(here, 'dist')
const htmlOnly = process.argv.includes('--html')

const files = readdirSync(SRC).filter(f => f.endsWith('.md')).sort()
if (!files.length) { console.error('manuscript/ 에 .md 가 없습니다'); process.exit(1) }

// ---------- 메타 (outline.md 첫 줄 제목, 없으면 00-intro 첫 줄)
function firstHeading(text) {
  const m = text.match(/^#\s+(.+)$/m)
  return m ? m[1].trim() : ''
}
const outlinePath = join(here, 'outline.md')
const introPath = join(SRC, files.find(f => f.startsWith('00-')) || files[0])
// 제목·부제는 00-intro.md 첫 줄(# 제목)과 그다음 문단에서 가져온다
const introText = readFileSync(introPath, 'utf8')
const title = firstHeading(introText) || firstHeading(existsSync(outlinePath) ? readFileSync(outlinePath, 'utf8') : '').replace(/\s*—\s*기획 목차$/, '') || '전자책'

// ---------- 마크다운 → HTML
function hasPandoc() {
  const r = spawnSync('pandoc', ['--version'], { encoding: 'utf8' })
  return r.status === 0
}
const usePandoc = hasPandoc()

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
function inline(s) {
  s = escapeHtml(s)
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>')
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  s = s.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
  return s
}
// 내장 변환기 — 제목·문단·목록·인용·코드·표·구분선만. 원고가 쓰는 범위에 맞춘다.
function miniMarkdown(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n')
  const out = []
  let i = 0
  const flushPara = buf => { if (buf.length) out.push(`<p>${inline(buf.join(' '))}</p>`) }
  let para = []
  while (i < lines.length) {
    const line = lines[i]
    if (/^```/.test(line)) {
      flushPara(para); para = []
      const lang = line.slice(3).trim()
      const code = []
      i++
      while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++])
      i++
      out.push(`<pre><code${lang ? ` class="lang-${escapeHtml(lang)}"` : ''}>${escapeHtml(code.join('\n'))}</code></pre>`)
      continue
    }
    const h = line.match(/^(#{1,6})\s+(.+)$/)
    if (h) { flushPara(para); para = []; const n = h[1].length; out.push(`<h${n}>${inline(h[2])}</h${n}>`); i++; continue }
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) { flushPara(para); para = []; out.push('<hr>'); i++; continue }
    if (/^\s*>/.test(line)) {
      flushPara(para); para = []
      const q = []
      while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ''))
      out.push(`<blockquote>${miniMarkdown(q.join('\n'))}</blockquote>`)
      continue
    }
    if (/^\s*[-*+]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      flushPara(para); para = []
      const ordered = /^\s*\d+[.)]\s+/.test(line)
      const items = []
      while (i < lines.length && (/^\s*[-*+]\s+/.test(lines[i]) || /^\s*\d+[.)]\s+/.test(lines[i]))) {
        let item = lines[i].replace(/^\s*([-*+]|\d+[.)])\s+/, '')
        i++
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) item += ' ' + lines[i++].trim()
        items.push(`<li>${inline(item)}</li>`)
      }
      out.push(`<${ordered ? 'ol' : 'ul'}>${items.join('')}</${ordered ? 'ol' : 'ul'}>`)
      continue
    }
    if (/^\s*\|/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      flushPara(para); para = []
      const rows = []
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++])
      const cells = r => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => inline(c.trim()))
      const head = cells(rows[0])
      const body = rows.slice(2).map(cells)
      out.push(`<table><thead><tr>${head.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${body.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`)
      continue
    }
    if (!line.trim()) { flushPara(para); para = []; i++; continue }
    para.push(line.trim()); i++
  }
  flushPara(para)
  return out.join('\n')
}
function toHtml(md) {
  if (usePandoc) {
    const r = spawnSync('pandoc', ['-f', 'markdown', '-t', 'html5', '--no-highlight'], { input: md, encoding: 'utf8' })
    if (r.status === 0) return r.stdout
  }
  return miniMarkdown(md)
}

// ---------- 조립
const chapters = files.map(f => {
  const md = readFileSync(join(SRC, f), 'utf8')
  const isFront = f.startsWith('00-')
  return `<section class="chapter${isFront ? ' front' : ''}" id="${f.replace(/\.md$/, '')}">${toHtml(md)}</section>`
})

const css = `
@page { size: A4; margin: 22mm 20mm 24mm 20mm; }
:root { --ink: #1f1d1a; --muted: #6b655c; --rule: #d9d3c7; --accent: #2f5d50; --paper: #fffdf8; }
html { font-size: 11pt; }
body { margin: 0; color: var(--ink); background: var(--paper); font-family: "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", sans-serif; line-height: 1.75; word-break: keep-all; overflow-wrap: anywhere; }
.cover { height: 240mm; display: flex; flex-direction: column; justify-content: center; page-break-after: always; }
.cover .kicker { color: var(--accent); letter-spacing: .12em; font-size: 9pt; text-transform: uppercase; }
.cover h1 { font-size: 26pt; line-height: 1.3; margin: .4em 0 .3em; text-wrap: balance; }
.cover .sub { font-size: 12.5pt; color: var(--muted); margin: 0 0 2em; }
.cover .meta { border-top: 1px solid var(--rule); padding-top: 1em; color: var(--muted); font-size: 9.5pt; }
.chapter { page-break-before: always; }
.chapter.front { page-break-before: auto; }
h1 { font-size: 18pt; line-height: 1.35; margin: 0 0 1.2em; padding-bottom: .4em; border-bottom: 2px solid var(--accent); text-wrap: balance; }
h2 { font-size: 13pt; margin: 2em 0 .6em; color: var(--accent); }
h3 { font-size: 11.5pt; margin: 1.6em 0 .4em; }
p { margin: 0 0 .9em; text-align: justify; }
ul, ol { padding-left: 1.4em; margin: 0 0 .9em; }
li { margin: .2em 0; }
blockquote { margin: 1em 0; padding: .6em 1em; border-left: 3px solid var(--rule); color: var(--muted); background: #f6f2ea; }
pre { background: #f3efe6; border: 1px solid var(--rule); padding: .8em 1em; font-size: 9pt; line-height: 1.5; overflow-wrap: anywhere; white-space: pre-wrap; border-radius: 4px; }
code { font-family: "JetBrains Mono", "SF Mono", Menlo, Consolas, monospace; font-size: .92em; }
p code, li code { background: #f3efe6; padding: .05em .3em; border-radius: 3px; }
table { border-collapse: collapse; width: 100%; margin: 1em 0; font-size: 9.5pt; }
th, td { border: 1px solid var(--rule); padding: .4em .6em; text-align: left; vertical-align: top; }
th { background: #f3efe6; }
hr { border: 0; border-top: 1px solid var(--rule); margin: 1.6em 0; }
a { color: var(--accent); text-decoration: none; }
.footer-note { font-size: 8.5pt; color: var(--muted); }
`

const html = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700&display=swap">
<style>${css}</style></head>
<body>
<section class="cover">
  <div class="kicker">adbles · field notes</div>
  <h1>${escapeHtml(title)}</h1>
  <p class="sub">${escapeHtml(subtitleOf())}</p>
  <div class="meta">이 PDF 는 구매자 1인 열람용입니다. 재배포·재판매·무단 전재를 금합니다.<br>원고 빌드: ${new Date().toISOString().slice(0, 10)}</div>
</section>
${chapters.join('\n')}
</body></html>`

function subtitleOf() {
  const lines = introText.split('\n').map(l => l.trim())
  const h = lines.findIndex(l => /^#\s+/.test(l))
  const sub = lines.slice(h + 1).find(l => l && !l.startsWith('#'))
  return sub || ''
}

mkdirSync(DIST, { recursive: true })
const htmlPath = join(DIST, 'book.html')
writeFileSync(htmlPath, html)
console.log(`HTML → ${htmlPath} (${files.length}개 파일, 변환기: ${usePandoc ? 'pandoc' : '내장'})`)

if (htmlOnly) process.exit(0)

const safeName = title.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_').slice(0, 60) || 'book'
const pdfPath = join(DIST, `${safeName}.pdf`)
try {
  let pw
  try { pw = await import('playwright') } catch {
    // 저장소에 설치돼 있지 않으면 전역 설치본을 쓴다 (npm i -g playwright)
    const { createRequire } = await import('node:module')
    const globalRoot = spawnSync('npm', ['root', '-g'], { encoding: 'utf8' }).stdout.trim()
    pw = createRequire(join(globalRoot, 'noop.js'))('playwright')
  }
  const { chromium } = pw
  const browser = await chromium.launch()
  const page = await browser.newPage()
  await page.goto('file://' + htmlPath, { waitUntil: 'networkidle' })
  await page.pdf({
    path: pdfPath, format: 'A4', printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: '<div></div>',
    footerTemplate: `<div style="width:100%;text-align:center;font-size:8px;color:#6b655c;font-family:sans-serif">${escapeHtml(title)} · <span class="pageNumber"></span> / <span class="totalPages"></span></div>`,
    margin: { top: '22mm', right: '20mm', bottom: '24mm', left: '20mm' },
  })
  await browser.close()
  console.log(`PDF → ${pdfPath}`)
} catch (e) {
  console.error('PDF 생성 실패 (playwright 가 없거나 브라우저 미설치). HTML 은 만들어졌습니다.\n', e.message)
  process.exit(2)
}
