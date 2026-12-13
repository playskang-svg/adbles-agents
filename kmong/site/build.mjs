#!/usr/bin/env node
// kmong/services.json → kmong/site/index.html (단일 파일, 외부 의존 없음)
//                      → kmong/site/index.artifact.html (claude.ai 아티팩트용 — doctype/head 없는 조각)
//
//   node kmong/site/build.mjs
//
// 데이터 모양은 kmong/services.json 을 본다. 이 파일은 표현만 담당한다.

import { readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const data = JSON.parse(readFileSync(join(here, '..', 'services.json'), 'utf8'))

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const won = n => {
  if (n == null || isNaN(n)) return ''
  if (n >= 10000) {
    const man = n / 10000
    return (Number.isInteger(man) ? man : man.toFixed(1).replace(/\.0$/, '')) + '만원'
  }
  return n.toLocaleString('ko-KR') + '원'
}
const CATS = ['전체', '전자책', '노션템플릿', '리서치대행', '업무자동화', '소개페이지·웹']
const catKey = c => ({ '전자책': 'ebook', '노션템플릿': 'notion', '리서치대행': 'research', '업무자동화': 'automation', '소개페이지·웹': 'web' }[c] || 'etc')
const stepKey = s => ({ '진입': 'entry', '중간': 'mid', '고가': 'high' }[s] || 'mid')

const { seller, groups, services, faq = [], process: steps = [] } = data
const byNo = Object.fromEntries(services.map(s => [s.no, s]))
const profile = seller.kmong_profile_url || '#'

// ---------- 조각들
const factsStrip = seller.facts.map(f => `
  <div class="fact">
    <div class="fact-v">${esc(f.value)}<span class="fact-u">${esc(f.unit || '')}</span></div>
    <div class="fact-l">${esc(f.label)}</div>
  </div>`).join('')

const proofBlocks = (seller.proof || []).map(p => `
  <article class="proof">
    <h3>${esc(p.title)}</h3>
    <p>${esc(p.body)}</p>
    ${p.pipeline ? `<ol class="pipe">${p.pipeline.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
    ${p.source ? `<div class="src">근거 · ${esc(p.source)}</div>` : ''}
  </article>`).join('')

const groupCards = groups.map(g => {
  const members = g.members.map(n => byNo[n]).filter(Boolean)
  const lane = step => members.filter(m => m.ladder_step === step)
  const laneHtml = (step, label) => `
    <div class="lane lane-${stepKey(step)}">
      <div class="lane-h">${label}</div>
      ${lane(step).map(m => `<a class="lane-item" href="#s${m.no}">${esc(m.name)}<span class="lane-price">${m.price_from ? won(m.price_from) + '~' : ''}</span></a>`).join('') || '<div class="lane-empty">—</div>'}
    </div>`
  return `
  <article class="group">
    <header>
      <h3>${esc(g.name)}</h3>
      <p>${esc(g.bundle_pitch)}</p>
    </header>
    <div class="lanes">
      ${laneHtml('진입', '진입 · 1~5만')}
      ${laneHtml('중간', '중간 · 10~30만')}
      ${laneHtml('고가', '고가 · 45만 이상')}
    </div>
  </article>`
}).join('')

const tierTable = s => {
  const t = s.prices
  if (!t) return `<p class="tiers-text">${esc(s.price_tiers)}</p>`
  const row = (k, label) => t[k] ? `<tr><th>${label}</th><td class="num">${won(t[k].price)}</td><td class="num">${esc(t[k].days)}일</td><td class="num">${esc(t[k].revisions)}회</td><td>${esc(t[k].includes || '')}</td></tr>` : ''
  return `<div class="tbl-wrap"><table class="tiers">
    <thead><tr><th>구성</th><th>가격</th><th>작업일</th><th>수정</th><th>포함</th></tr></thead>
    <tbody>${row('standard', 'STANDARD')}${row('deluxe', 'DELUXE')}${row('premium', 'PREMIUM')}</tbody>
  </table></div>`
}

const serviceCards = services.map(s => `
  <article class="svc" id="s${s.no}" data-cat="${esc(s.category)}">
    <div class="svc-top">
      <span class="svc-no">${String(s.no).padStart(2, '0')}</span>
      <span class="chip chip-${catKey(s.category)}">${esc(s.category)}</span>
      <span class="chip chip-step-${stepKey(s.ladder_step)}">${esc(s.ladder_step)}</span>
      <span class="svc-price">${s.price_from ? won(s.price_from) + '부터' : ''}</span>
    </div>
    <h3>${esc(s.name)}</h3>
    <p class="svc-hook">${esc(s.hook)}</p>
    <dl class="svc-meta">
      <div><dt>누구에게</dt><dd>${esc(s.target_buyer)}</dd></div>
      <div><dt>무엇을</dt><dd>${esc(s.offer)}</dd></div>
    </dl>
    <details>
      <summary>구성과 가격 보기</summary>
      ${tierTable(s)}
      <p class="svc-why"><strong>이 가게가 하는 이유</strong> ${esc(s.why_this_seller)}</p>
      ${s.upsell_to ? `<p class="svc-next">다음 단계 · ${esc(s.upsell_to)}</p>` : ''}
    </details>
    <a class="btn btn-sm" href="${esc(s.kmong_url || profile)}" target="_blank" rel="noopener">크몽에서 문의</a>
  </article>`).join('')

const stepsHtml = steps.map((st, i) => `
  <li>
    <div class="step-n">${i + 1}</div>
    <div><h3>${esc(st.title)}</h3><p>${esc(st.body)}</p></div>
  </li>`).join('')

const faqHtml = faq.map(f => `
  <details class="faq">
    <summary>${esc(f.q)}</summary>
    <p>${esc(f.a)}</p>
  </details>`).join('')

const tabs = CATS.map((c, i) => `<button class="tab${i === 0 ? ' on' : ''}" data-cat="${esc(c)}" type="button" id="tab-${catKey(c) === 'etc' ? 'all' : catKey(c)}">${esc(c)}<span class="tab-n">${c === '전체' ? services.length : services.filter(s => s.category === c).length}</span></button>`).join('')

// ---------- 스타일
const css = `
/* 배치 개념: 물류 운행표(dispatch board). 상단 사실 띠 → 패키지 레일 → 서비스 보드. 숫자는 모노스페이스. */
:root{
  --paper:#f5f6f3; --card:#ffffff; --ink:#16211c; --ink-2:#55655d; --rule:#d7ddd8;
  --green:#0f5a3d; --green-ink:#ffffff; --green-soft:#e2eee7; --amber:#b9771a; --amber-soft:#f6ecd9;
  --chip-ebook:#e7eaf7; --chip-notion:#e9e3f3; --chip-research:#e2eef0; --chip-automation:#e8f0e4; --chip-web:#f3e8e3;
  --display:"Hahmlet","Noto Serif KR",serif; --body:"IBM Plex Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif; --mono:"IBM Plex Mono",ui-monospace,Menlo,monospace;
  --maxw:1080px;
}
@media (prefers-color-scheme: dark){ :root:not([data-theme="light"]){
  --paper:#0f1512; --card:#161d19; --ink:#e7ece8; --ink-2:#9fada5; --rule:#2a352f;
  --green:#5fc496; --green-ink:#0b1a13; --green-soft:#15281f; --amber:#e0a94f; --amber-soft:#2d2415;
  --chip-ebook:#22283d; --chip-notion:#2a2338; --chip-research:#1d3034; --chip-automation:#1f2f22; --chip-web:#35271f;
  color-scheme:dark } }
:root[data-theme="dark"]{
  --paper:#0f1512; --card:#161d19; --ink:#e7ece8; --ink-2:#9fada5; --rule:#2a352f;
  --green:#5fc496; --green-ink:#0b1a13; --green-soft:#15281f; --amber:#e0a94f; --amber-soft:#2d2415;
  --chip-ebook:#22283d; --chip-notion:#2a2338; --chip-research:#1d3034; --chip-automation:#1f2f22; --chip-web:#35271f;
  color-scheme:dark }
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font-family:var(--body);font-size:16px;line-height:1.7;word-break:keep-all;overflow-wrap:anywhere}
body::before{content:"";position:fixed;inset:0 0 auto;height:env(safe-area-inset-top,0px);z-index:10;background:var(--paper)}
.wrap{max-width:var(--maxw);margin:0 auto;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px))}
a{color:inherit}
h1,h2,h3{font-family:var(--display);line-height:1.3;text-wrap:balance;margin:0}
h2{font-size:clamp(1.4rem,2.6vw,1.9rem);margin-bottom:.5rem}
.sec{padding-block:3.2rem}
.sec + .sec{border-top:1px solid var(--rule)}
.lead{color:var(--ink-2);max-width:62ch;margin:0 0 1.6rem}
.eyebrow{font-family:var(--mono);font-size:.78rem;letter-spacing:.08em;color:var(--green);text-transform:uppercase;margin-bottom:.4rem}

/* 헤더 */
.hdr{position:sticky;top:env(safe-area-inset-top,0px);z-index:9;background:var(--paper);border-bottom:1px solid var(--rule)}
.hdr .wrap{display:flex;align-items:center;justify-content:space-between;gap:1rem;min-height:56px}
.brand{font-family:var(--display);font-weight:700;font-size:1.05rem;text-decoration:none}
.nav{display:flex;gap:1rem;font-size:.9rem}
.nav a{text-decoration:none;color:var(--ink-2)}
.nav a:hover{color:var(--ink)}
@media (max-width:720px){.nav{display:none}}
.btn{display:inline-block;background:var(--green);color:var(--green-ink);text-decoration:none;font-weight:600;padding:.6rem 1rem;border-radius:6px;font-size:.92rem;border:1px solid transparent}
.btn:hover{filter:brightness(1.05)}
.btn:focus-visible,.tab:focus-visible,summary:focus-visible{outline:2px solid var(--amber);outline-offset:2px}
.btn-sm{padding:.45rem .8rem;font-size:.85rem}
.btn-ghost{background:transparent;color:var(--ink);border-color:var(--rule)}

/* 히어로 */
.hero{padding-block:3.6rem 2.6rem}
.hero h1{font-size:clamp(1.75rem,4.2vw,2.9rem);font-weight:700;max-width:22ch;margin-bottom:1rem}
.hero .lead{font-size:1.05rem}
.hero-cta{display:flex;gap:.6rem;flex-wrap:wrap;margin-bottom:2.4rem}
.facts{display:grid;grid-template-columns:repeat(5,1fr);gap:0;border:1px solid var(--rule);border-radius:8px;overflow:hidden;background:var(--card)}
.fact{padding:.9rem 1rem;border-right:1px solid var(--rule);border-bottom:1px solid var(--rule);min-width:0}
.fact-v{font-family:var(--mono);font-size:1.6rem;font-weight:500;font-variant-numeric:tabular-nums;color:var(--green);line-height:1.1}
.fact-u{font-size:.85rem;margin-left:.15rem;color:var(--ink-2)}
@media (max-width:860px){.facts{grid-template-columns:repeat(2,1fr)}.fact:last-child{grid-column:1/-1}}
.fact-l{font-size:.82rem;color:var(--ink-2);margin-top:.25rem}

/* 근거 */
.proofs{display:grid;grid-template-columns:repeat(2,1fr);gap:1rem}
@media (max-width:720px){.proofs{grid-template-columns:1fr}}
.proof{background:var(--card);border:1px solid var(--rule);border-radius:8px;padding:1.2rem;min-width:0}
.proof h3{font-size:1.08rem;margin-bottom:.5rem}
.proof p{margin:0 0 .8rem;color:var(--ink-2);font-size:.95rem}
.pipe{list-style:none;padding:0;margin:0 0 .8rem;font-family:var(--mono);font-size:.8rem;display:flex;flex-wrap:wrap;gap:.3rem}
.pipe li{background:var(--green-soft);color:var(--ink);padding:.15rem .5rem;border-radius:4px}
.pipe li + li::before{content:"→ ";color:var(--ink-2)}
.src{font-family:var(--mono);font-size:.74rem;color:var(--ink-2)}

/* 패키지 레일 */
.groups{display:grid;gap:1rem}
.group{background:var(--card);border:1px solid var(--rule);border-radius:8px;padding:1.2rem;min-width:0}
.group header h3{font-size:1.12rem}
.group header p{margin:.3rem 0 1rem;color:var(--ink-2);font-size:.95rem}
.lanes{display:grid;grid-template-columns:repeat(3,1fr);gap:.6rem}
@media (max-width:720px){.lanes{grid-template-columns:1fr}}
.lane{border:1px dashed var(--rule);border-radius:6px;padding:.6rem;min-width:0}
.lane-h{font-family:var(--mono);font-size:.72rem;letter-spacing:.06em;color:var(--ink-2);margin-bottom:.4rem}
.lane-high .lane-h{color:var(--amber)}
.lane-item{display:flex;justify-content:space-between;gap:.5rem;text-decoration:none;font-size:.9rem;padding:.3rem 0;border-top:1px solid var(--rule)}
.lane-item:first-of-type{border-top:0}
.lane-item:hover{color:var(--green)}
.lane-price{font-family:var(--mono);font-size:.78rem;color:var(--ink-2);white-space:nowrap}
.lane-empty{color:var(--ink-2);font-size:.85rem}

/* 서비스 보드 */
.tabs{display:flex;gap:.4rem;flex-wrap:wrap;margin:0 0 1.2rem}
.tab{font:inherit;font-size:.86rem;padding:.4rem .75rem;border-radius:999px;border:1px solid var(--rule);background:var(--card);color:var(--ink-2);cursor:pointer}
.tab.on{background:var(--ink);color:var(--paper);border-color:var(--ink)}
.tab-n{font-family:var(--mono);font-size:.72rem;margin-left:.35rem;opacity:.8}
.board{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:1rem}
.svc{background:var(--card);border:1px solid var(--rule);border-radius:8px;padding:1.1rem 1.1rem 1rem;display:flex;flex-direction:column;gap:.55rem;min-width:0}
.svc[hidden]{display:none}
.svc-top{display:flex;align-items:center;gap:.4rem;flex-wrap:wrap;font-size:.78rem}
.svc-no{font-family:var(--mono);color:var(--ink-2)}
.svc-price{margin-left:auto;font-family:var(--mono);font-variant-numeric:tabular-nums;color:var(--green);font-weight:500}
.chip{padding:.1rem .5rem;border-radius:4px;font-size:.74rem;background:var(--green-soft)}
.chip-ebook{background:var(--chip-ebook)} .chip-notion{background:var(--chip-notion)} .chip-research{background:var(--chip-research)} .chip-automation{background:var(--chip-automation)} .chip-web{background:var(--chip-web)}
.chip-step-entry{background:transparent;border:1px solid var(--rule);color:var(--ink-2)}
.chip-step-mid{background:transparent;border:1px solid var(--green);color:var(--green)}
.chip-step-high{background:var(--amber-soft);color:var(--amber)}
.svc h3{font-size:1.05rem;font-family:var(--body);font-weight:600;line-height:1.45}
.svc-hook{margin:0;color:var(--ink-2);font-size:.93rem}
.svc-meta{margin:0;display:grid;gap:.3rem;font-size:.86rem}
.svc-meta div{display:grid;grid-template-columns:4.2rem 1fr;gap:.4rem}
.svc-meta dt{color:var(--ink-2);font-family:var(--mono);font-size:.74rem;padding-top:.15rem}
.svc-meta dd{margin:0}
.svc details{border-top:1px solid var(--rule);padding-top:.5rem;font-size:.88rem}
.svc summary{cursor:pointer;color:var(--green);font-weight:500;list-style:none}
.svc summary::-webkit-details-marker{display:none}
.svc summary::before{content:"+ "}
.svc details[open] summary::before{content:"− "}
.tbl-wrap{overflow-x:auto;margin:.6rem 0}
.tiers{border-collapse:collapse;width:100%;font-size:.8rem;min-width:420px}
.tiers th,.tiers td{border:1px solid var(--rule);padding:.35rem .5rem;text-align:left;vertical-align:top}
.tiers thead th{background:var(--green-soft);font-weight:600}
.tiers tbody th{font-family:var(--mono);font-size:.74rem;white-space:nowrap}
.tiers .num{font-family:var(--mono);font-variant-numeric:tabular-nums;white-space:nowrap}
.tiers-text{margin:.4rem 0;color:var(--ink-2)}
.svc-why,.svc-next{margin:.5rem 0 0;color:var(--ink-2)}
.svc .btn{align-self:flex-start;margin-top:.3rem}

/* 진행 */
.steps{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:1rem}
.steps li{display:flex;gap:.8rem;min-width:0}
.step-n{font-family:var(--mono);font-size:1.4rem;color:var(--green);line-height:1;padding-top:.2rem;min-width:1.6rem}
.steps h3{font-family:var(--body);font-weight:600;font-size:1rem;margin-bottom:.25rem}
.steps p{margin:0;color:var(--ink-2);font-size:.92rem}

/* FAQ */
.faq{border-top:1px solid var(--rule);padding:.8rem 0}
.faq:last-of-type{border-bottom:1px solid var(--rule)}
.faq summary{cursor:pointer;font-weight:600;list-style:none;display:flex;justify-content:space-between;gap:1rem}
.faq summary::-webkit-details-marker{display:none}
.faq summary::after{content:"+";font-family:var(--mono);color:var(--green)}
.faq[open] summary::after{content:"−"}
.faq p{margin:.6rem 0 0;color:var(--ink-2);font-size:.95rem;max-width:70ch}

/* 푸터 */
.ftr{padding-block:2rem 3rem;color:var(--ink-2);font-size:.86rem}
.ftr .wrap{display:flex;flex-wrap:wrap;gap:.8rem 2rem;align-items:center;justify-content:space-between}
.notice{background:var(--amber-soft);color:var(--ink);border-radius:6px;padding:.7rem .9rem;font-size:.88rem}
@media (prefers-reduced-motion: no-preference){.svc,.group,.proof{transition:border-color .15s}}
.svc:hover,.group:hover{border-color:var(--green)}
`

const js = `
(function(){
  var tabs=document.querySelectorAll('.tab'),cards=document.querySelectorAll('.svc');
  function pick(cat){
    tabs.forEach(function(t){t.classList.toggle('on',t.dataset.cat===cat)});
    cards.forEach(function(c){c.hidden=!(cat==='전체'||c.dataset.cat===cat)});
    try{localStorage.setItem('kmong-tab',cat)}catch(e){}
  }
  tabs.forEach(function(t){t.addEventListener('click',function(){pick(t.dataset.cat)})});
  var saved=null;try{saved=localStorage.getItem('kmong-tab')}catch(e){}
  if(saved&&[].some.call(tabs,function(t){return t.dataset.cat===saved}))pick(saved);
  // 해시로 들어오면 해당 카드가 보이도록 전체 탭으로
  if(location.hash&&/^#s\\d+$/.test(location.hash)){pick('전체');var el=document.querySelector(location.hash);if(el){el.querySelector('details').open=true}}
})();
`

const bodyHtml = `
<header class="hdr">
  <div class="wrap">
    <a class="brand" href="#top">${esc(seller.name)}</a>
    <nav class="nav">
      <a href="#proof">근거</a><a href="#packages">패키지</a><a href="#services">서비스 ${services.length}</a><a href="#process">진행</a><a href="#faq">질문</a>
    </nav>
    <a class="btn btn-sm" href="${esc(profile)}" target="_blank" rel="noopener">크몽 프로필</a>
  </div>
</header>

<main id="top">
  <section class="hero">
    <div class="wrap">
      <div class="eyebrow">${esc(seller.eyebrow || '크몽 판매자 소개')}</div>
      <h1>${esc(seller.positioning)}</h1>
      <p class="lead">${esc(seller.sub)}</p>
      <div class="hero-cta">
        <a class="btn" href="#services">서비스 ${services.length}개 보기</a>
        <a class="btn btn-ghost" href="#packages">패키지로 보기</a>
      </div>
      <div class="facts">${factsStrip}</div>
    </div>
  </section>

  <section class="sec" id="proof">
    <div class="wrap">
      <div class="eyebrow">근거</div>
      <h2>직접 돌리고 있는 것들</h2>
      <p class="lead">${esc(seller.proof_lead || '여기 적힌 수치는 모두 운영 저장소에서 확인되는 것만 옮겼습니다.')}</p>
      <div class="proofs">${proofBlocks}</div>
    </div>
  </section>

  <section class="sec" id="packages">
    <div class="wrap">
      <div class="eyebrow">패키지</div>
      <h2>작게 시작해서 필요한 만큼 올라가는 구조</h2>
      <p class="lead">${esc(seller.packages_lead || '묶음마다 진입·중간·고가 세 칸이 있습니다. 처음 산 것이 다음 것을 결정합니다.')}</p>
      <div class="groups">${groupCards}</div>
    </div>
  </section>

  <section class="sec" id="services">
    <div class="wrap">
      <div class="eyebrow">서비스</div>
      <h2>크몽에 올린 ${services.length}개</h2>
      <p class="lead">${esc(seller.services_lead || '모든 작업 기간은 자료를 받은 날부터 셉니다. 가격·결제·메시지는 전부 크몽 안에서 합니다.')}</p>
      <div class="tabs" role="tablist">${tabs}</div>
      <div class="board">${serviceCards}</div>
    </div>
  </section>

  <section class="sec" id="process">
    <div class="wrap">
      <div class="eyebrow">진행</div>
      <h2>주문 뒤에 일어나는 일</h2>
      <ol class="steps">${stepsHtml}</ol>
    </div>
  </section>

  <section class="sec" id="faq">
    <div class="wrap">
      <div class="eyebrow">질문</div>
      <h2>자주 받는 질문</h2>
      ${faqHtml}
    </div>
  </section>
</main>

<footer class="ftr">
  <div class="wrap">
    <div>${esc(seller.name)} · 문의와 결제는 <a href="${esc(profile)}" target="_blank" rel="noopener">크몽 프로필</a>에서만 받습니다.</div>
    <div class="notice">${esc(seller.footer_notice || '수익을 보장하는 상품은 없습니다. 방법과 시스템을 팝니다.')}</div>
  </div>
</footer>
<script>${js}</script>
`

const head = `<title>${esc(seller.site_title || seller.name)}</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Hahmlet:wght@500;700&family=IBM+Plex+Sans+KR:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap">
<style>${css}</style>`

const fragment = `${head}\n${bodyHtml}`
const standalone = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="description" content="${esc(seller.sub)}">
${head}
</head>
<body>
${bodyHtml}
</body>
</html>`

writeFileSync(join(here, 'index.html'), standalone)
writeFileSync(join(here, 'index.artifact.html'), fragment)
console.log(`index.html (${(standalone.length / 1024).toFixed(0)} KB) · index.artifact.html — 서비스 ${services.length}개, 묶음 ${groups.length}개`)
