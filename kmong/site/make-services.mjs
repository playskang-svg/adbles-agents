#!/usr/bin/env node
// services.final.json(확정 20개) + site/seller.json(판매자 블록) + site/prices.json(리스팅 확정 가격)
//   → kmong/services.json (사이트·리스팅이 보는 정본)
//
//   node kmong/site/make-services.mjs && node kmong/site/build.mjs

import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const kmong = join(here, '..')
const final = JSON.parse(readFileSync(join(kmong, 'services.final.json'), 'utf8'))
const seller = JSON.parse(readFileSync(join(here, 'seller.json'), 'utf8'))
const pricesPath = join(here, 'prices.json')
const prices = existsSync(pricesPath) ? JSON.parse(readFileSync(pricesPath, 'utf8')) : {}

// price_tiers 문자열에서 STANDARD 금액만 뽑는 예비 파서 (prices.json 이 없을 때)
function parseFrom(text) {
  const m = String(text).match(/STANDARD\s*([\d,]+)/)
  return m ? Number(m[1].replace(/,/g, '')) : null
}

const services = final.services.map(s => {
  const p = prices[s.no]
  const out = {
    no: s.no,
    slug: s.slug,
    name: p?.title || s.name,
    category: s.category,
    kmong_category_path: s.kmong_category_path.replace(/&gt;/g, '>'),
    package_group: s.package_group,
    ladder_step: s.ladder_step,
    target_buyer: s.target_buyer,
    pain: s.pain,
    offer: s.offer,
    // 공개 페이지에는 저장소 경로를 적은 문장을 빼고 싣는다
    why_this_seller: s.why_this_seller.split(/(?<=[.다])\s+/).filter(x => !/kmong\//.test(x)).join(' '),
    price_tiers: s.price_tiers,
    upsell_to: s.upsell_to,
    hook: p?.one_liner || s.hook,
    listing: `listings/${s.slug}.md`,
    kmong_url: null,
  }
  if (p?.prices) out.prices = p.prices
  out.price_from = p?.prices?.standard?.price ?? parseFrom(s.price_tiers)
  return out
})

const groups = final.package_groups.map(g => ({ name: g.name, members: g.members, bundle_pitch: seller.group_pitches?.[g.name] || g.bundle_pitch }))
const { faq, process: steps, group_pitches, ...sellerRest } = seller
const data = { _note: '생성물 — make-services.mjs 가 만든다. 원본은 services.final.json · site/seller.json · site/prices.json', seller: sellerRest, groups, services, faq, process: steps }
writeFileSync(join(kmong, 'services.json'), JSON.stringify(data, null, 2) + '\n')
console.log(`services.json — ${services.length}개 (가격 확정 ${Object.keys(prices).length}개)`)
