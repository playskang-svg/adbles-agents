#!/usr/bin/env node
/**
 * titlegen — goldkey가 발굴한 황금키워드로 고CTR SEO 제목을 빚는다.
 *
 * 미션:
 * 1. 앞부분(20~25자 이내): 타깃 검색어를 자연스럽게 배치 (모바일 검색 잘림 방지, 1위 노출)
 * 2. 뒷부분: 독자의 실제 망설임, 비용 불안, 숨겨진 함정, 구체적 조건(숫자/시간/인원)으로 클릭 유도
 * 3. 사이트 페르소나와 조화: 과장 어그로("완벽정리", "총정리", "꿀팁", "BEST 5") 철저 배제
 * 4. postgen과 연계: 최적의 제목 후보 3~5개를 각도별로 제시하고 postgen 집필 플랜에 전달
 *
 * 사용법:
 *   node scripts/titlegen.mjs generate --site <약칭> [--kw "키워드"] [--top 5] [--save]
 *   node scripts/titlegen.mjs test     --site <약칭> --kw "키워드"
 *   node scripts/titlegen.mjs list     --site <약칭>
 */

import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const AGENT_DIR = join(ROOT, "..");
const RANKCHECK = join(AGENT_DIR, "rankcheck");
const GOLDKEY = join(AGENT_DIR, "goldkey");
const DATA_DIR = join(ROOT, "data");

const argv = process.argv.slice(2);
const cmd = argv[0];
const arg = (n, d = null) => {
  const i = argv.indexOf(`--${n}`);
  return i === -1 ? d : (argv[i + 1] ?? true);
};
const die = (m) => { console.error(m); process.exit(1); };
const expand = (p) => p.replace(/^~/, homedir());

/**
 * 금지된 껍데기 단어 (마스터 지침 §3 및 postgen 기준)
 */
const BANNED_WORDS = ["완벽정리", "총정리", "BEST 5", "BEST", "꿀팁", "필수", "이것만 알면", "대공개", "모르면 손해"];

/**
 * 사이트 정보 해석
 */
function resolveSite(key) {
  if (!key) die("--site 를 지정해야 합니다. (예: --site 이사팁스 또는 --site 일본여행)");
  const rcPath = join(RANKCHECK, "sites.json");
  if (!existsSync(rcPath)) die(`rankcheck sites.json 을 찾을 수 없습니다: ${rcPath}`);
  const rc = JSON.parse(readFileSync(rcPath, "utf8"));
  const norm = (s) => String(s).replace(/\s/g, "").toLowerCase();
  for (const [k, v] of Object.entries(rc.sites)) {
    if (k === key || norm(v.domain) === norm(key) || v.aliases?.some((a) => norm(a) === norm(key))) {
      const dir = expand(v.dir);
      return { key: k, ...v, dir, exists: existsSync(dir) };
    }
  }
  die(`모르는 사이트: "${key}"\n등록된 사이트: ${Object.entries(rc.sites).map(([k, v]) => `${k}(${v.aliases?.join("/")})`).join(", ")}`);
}

/**
 * 키워드 및 사이트 특성에 맞춘 제목 생성 엔진
 */
function generateTitleCandidates(keyword, siteKey, meta = {}) {
  const kw = keyword.trim();
  const candidates = [];

  // 도메인/사이트별 특성 맞춤 패턴 정의
  if (siteKey === "isatips") {
    // 이사·생활수리·인테리어 사이트 (이사준비백서)
    if (/도어락|번호키|열쇠|게이트맨|unicor|milre|도어록/i.test(kw)) {
      candidates.push({
        title: `${kw}, 셀프 교체 vs 기사 방문 비용·소요시간 비교`,
        type: "선택비교",
        hook: "자가 교체와 전문 기사 출장비 실익 비교",
        desc: "혼자 할 수 있는지 기사를 불러야 하는지 망설이는 독자 타깃"
      });
      candidates.push({
        title: `${kw}, 무타공 설치와 타공 규격 차이로 추가금 막는 법`,
        type: "손실회피",
        hook: "현장 추가금 및 문 손상 방지",
        desc: "전월세 원상복구 및 추가 시공비 걱정 해결"
      });
      candidates.push({
        title: `${kw}, 당일 교체 전 문 두께·백셋 규격 확인 3단계`,
        type: "구체조건",
        hook: "규격 불일치로 반품·출장비 낭비 방지",
        desc: "문 규격을 몰라 주문을 망설이는 상황 해결"
      });
      candidates.push({
        title: `${kw}, 건전지 방전 시 9V 비상 전원과 고장 판정 기준`,
        type: "질문해결",
        hook: "문 안 열릴 때 당황스러운 비상 상황 해결",
        desc: "즉각적인 대처법과 단순 방전 여부 판별"
      });
    } else if (/수전|싱크대|씽크대|세면대|싱크볼|배관|샤워/i.test(kw)) {
      candidates.push({
        title: `${kw}, 누수 없이 혼자 교체하는 공구와 몽키스패너 요령`,
        type: "구체조건",
        hook: "누수 불안 해소 및 필수 공구 안내",
        desc: "셀프 교체 중 물 샐까 봐 두려워하는 독자 타깃"
      });
      candidates.push({
        title: `${kw}, 오래된 아파트 호환 규격과 출장 교체 실견적`,
        type: "선택비교",
        hook: "아파트 노후도에 따른 호환성 및 실비용",
        desc: "우리 집 싱크대에 맞는지 의문 해결"
      });
      candidates.push({
        title: `${kw}, 싼 제품 샀다가 테프론 테이프 감다 후회하는 이유`,
        type: "조건반전",
        hook: "초보자가 겪는 체결 불량과 부품 내구성 함정",
        desc: "실패 없는 부속품 선택 팁"
      });
      candidates.push({
        title: `${kw}, 부속품 교체할 때 계량기 밸브 잠그는 순서`,
        type: "질문해결",
        hook: "작업 시작 전 안전 절차",
        desc: "초보자도 따라 할 수 있는 안전 가이드"
      });
    } else if (/이사|용달|사다리차|포장|보관|도배|청소/i.test(kw)) {
      candidates.push({
        title: `${kw}, 평수·층수별 실제 견적 차이와 사다리차 필수 기준`,
        type: "구체조건",
        hook: "평수/층수별 구체적 비용 분기점",
        desc: "사다리차를 꼭 불러야 하는지 엘리베이터로 되는지 고민 해결"
      });
      candidates.push({
        title: `${kw}, 견적서에 이 항목 빠지면 당일 현장 추가금 붙습니다`,
        type: "손실회피",
        hook: "당일 바가지 요금과 계약 외 추가금 예방",
        desc: "계약서 특약에 반드시 넣어야 할 핵심 체크리스트"
      });
      candidates.push({
        title: `${kw}, 1톤 용달과 반포장 사이 짐 양으로 선택하는 법`,
        type: "선택비교",
        hook: "용달 vs 반포장 경계선에서의 갈등 해결",
        desc: "내 짐 양에 맞는 가장 합리적인 옵션 제시"
      });
      candidates.push({
        title: `${kw}, 파손·분실 발생 시 현장에서 바로 보상받는 절차`,
        type: "질문해결",
        hook: "가전/가구 손상 시 분쟁 예방",
        desc: "피해 발생 시 입증 책임과 즉시 조치법"
      });
      candidates.push({
        title: `${kw}, 무조건 최저가 골랐다가 이삿날 계약 취소당하는 구조`,
        type: "조건반전",
        hook: "최저가 업체의 노쇼/웃돈 요구 메커니즘 폭로",
        desc: "적정 가격대와 안전한 관허 업체 선별법"
      });
    } else if (/방충망|중문|창호|문틀|자바라/i.test(kw)) {
      candidates.push({
        title: `${kw}, 틀 통째 교체 vs 망만 갈기 비용·수명 비교`,
        type: "선택비교",
        hook: "틀 교체와 망 교체의 가격 차이와 내구성",
        desc: "굳이 틀까지 바꿔야 하는지 망설이는 독자 타깃"
      });
      candidates.push({
        title: `${kw}, 미세방충망 바람 안 통한다는 오해와 실측 통기성`,
        type: "조건반전",
        hook: "미세망 설치 후 답답할까 걱정하는 마음 해소",
        desc: "소재별(알루미늄 vs 모노필라멘트) 장단점 실측 비교"
      });
      candidates.push({
        title: `${kw}, 24평 아파트 창문 개수별 시공 견적과 교체 시간`,
        type: "구체조건",
        hook: "시간과 구체적 평수별 총 시공비",
        desc: "업체 견적 전 대략적인 예산 기준 수립"
      });
      candidates.push({
        title: `${kw}, 가스켓 헐거움과 틈새 벌레 유입 막는 점검법`,
        type: "손실회피",
        hook: "교체 후에도 벌레가 들어오는 원인 차단",
        desc: "물구멍 스티커와 풍지판 점검 요령"
      });
    } else if (/변기|양변기|줄눈|실리콘|타일/i.test(kw)) {
      candidates.push({
        title: `${kw}, 원피스 vs 치마형 투피스 청소·물내림 실사용 비교`,
        type: "선택비교",
        hook: "모델별 물내림 수압과 청소 편의성 차이",
        desc: "예쁜 것과 실용적인 것 사이에서의 고민 해결"
      });
      candidates.push({
        title: `${kw}, 철거·폐기물 처리비 포함된 실제 시공 견적 기준`,
        type: "손실회피",
        hook: "도기 가격 외에 숨겨진 철거비/시공비 공개",
        desc: "제품값만 보고 샀다가 기사 인건비에 놀라는 일 방지"
      });
      candidates.push({
        title: `${kw}, 정심 플랜지 결합 불량으로 악취 올라올 때 해결법`,
        type: "질문해결",
        hook: "시공 후 냄새 나는 하자 예방",
        desc: "냄새 원인과 백시멘트 재시공 체크포인트"
      });
      candidates.push({
        title: `${kw}, 곰팡이 안 생기는 실리콘 종류와 건조 시간 지키기`,
        type: "구체조건",
        hook: "바이오 실리콘 규격과 물 닿는 시간",
        desc: "시공 후 바로 샤워해도 되는지 궁금증 해결"
      });
    } else {
      // 일반 생활/설비 키워드
      candidates.push({
        title: `${kw}, 자가 수리 vs 전문 기사 비용·소요시간 비교`,
        type: "선택비교",
        hook: "직접 할지 업체를 부를지 분기점 제시",
        desc: "난이도와 예상 비용에 따른 합리적 선택"
      });
      candidates.push({
        title: `${kw}, 초보자가 흔히 저지르는 실수 3가지와 예방법`,
        type: "손실회피",
        hook: "부품 손상 및 추가 출장비 방지",
        desc: "작업 전 주의사항 안내"
      });
      candidates.push({
        title: `${kw}, 아파트 관리사무소 무료 지원 범위와 출장비 기준`,
        type: "조건반전",
        hook: "관리실에서 해주는 것과 개인 부담 구역 구분",
        desc: "출장비 아끼는 꿀정보 제공"
      });
      candidates.push({
        title: `${kw}, 규격 안 맞아 헛걸음하지 않는 사전 측정법`,
        type: "구체조건",
        hook: "사이즈 오측정 방지",
        desc: "부품 구매 전 줄자 재는 위치 안내"
      });
    }
  } else if (siteKey === "japan") {
    // 일본여행 사이트 (japan.noluga.com)
    if (/숙소|호텔|료칸|민박|게하/i.test(kw)) {
      candidates.push({
        title: `${kw}, 밤 11시 공항 도착 후 대중교통과 체크인 동선`,
        type: "구체조건",
        hook: "심야 도착자의 이동 및 체크인 불안 해소",
        desc: "막차 끊길까 봐 걱정하는 여행자 타깃"
      });
      candidates.push({
        title: `${kw}, 역 도보 5분 3인 침대 나오는 가성비 객실 조건`,
        type: "구체조건",
        hook: "3인 이상 가족/친구 여행의 좁은 방 문제 해결",
        desc: "트윈+간이침대 vs 트리플룸 실제 크기 비교"
      });
      candidates.push({
        title: `${kw}, 난바와 우메다 일정별 최적 동선과 숙소 선택법`,
        type: "선택비교",
        hook: "어느 지역에 숙소를 잡을지 고민하는 독자 타깃",
        desc: "교토/고베 이동 여부에 따른 위치 선정"
      });
      candidates.push({
        title: `${kw}, 빈 방이 보여도 취소 불가 특가 조심해야 하는 이유`,
        type: "손실회피",
        hook: "환불 규정 및 도시세·입욕세 추가금 함정",
        desc: "예약 전 현장 추가 결제 요금 안내"
      });
      candidates.push({
        title: `${kw}, 온천 대욕장 딸린 시내 호텔 실이용 후기와 팁`,
        type: "질문해결",
        hook: "도심 속 무료 온천 시설 이용 만족도",
        desc: "료칸 갈 시간 없을 때 대체 숙소 선택"
      });
    } else if (/esim|유심|포켓와이파이|로밍/i.test(kw)) {
      candidates.push({
        title: `${kw}, 3박4일 몇 GB 사야 구글맵·인스타 안 끊길까?`,
        type: "질문해결",
        hook: "데이터 용량 선택 고민 대변",
        desc: "실제 소모량 기준 최적 플랜 제시"
      });
      candidates.push({
        title: `${kw}, 현지 공항 도착 후 등록 오류 피하는 설정 순서`,
        type: "손실회피",
        hook: "인터넷 안 터지는 낭패 사전 차단",
        desc: "한국 출국 전/도착 후 단계별 활성화 방법"
      });
      candidates.push({
        title: `${kw}, 혼자 여행 vs 3인 가족 가성비와 속도 실측 비교`,
        type: "선택비교",
        hook: "인원수별 가장 저렴하고 빠른 통신 수단",
        desc: "eSIM과 포켓와이파이 손익분기점"
      });
    } else {
      candidates.push({
        title: `${kw}, 초행자도 헤매지 않는 시간대별 추천 동선`,
        type: "구체조건",
        hook: "시간 낭비 없는 효율적 일정 구성",
        desc: "체류 시간별 최적 코스"
      });
      candidates.push({
        title: `${kw}, 현장 구매보다 30% 아끼는 사전 예약 팁`,
        type: "손실회피",
        hook: "비용 절감과 대기시간 단축",
        desc: "현장 매표소 줄 서지 않는 방법"
      });
      candidates.push({
        title: `${kw}, 후기만 믿고 갔다가 실망하지 않는 체크포인트`,
        type: "조건반전",
        hook: "광고성 리뷰 거르고 진짜 정보 선별",
        desc: "실제 방문객들이 아쉬워한 지점 분석"
      });
    }
  } else if (siteKey === "chonan") {
    // 천안놀러가 / 천안 동남구 로컬 포털
    candidates.push({
      title: `${kw}, 3대 OTA 실시간 가격비교와 주차 편한 곳`,
      type: "손실회피",
      hook: "여기어때·야놀자·아고다 가격비교와 주차 걱정 해결",
      desc: "가격 거품 빼고 주차 스트레스 없는 숙소 선정"
    });
    candidates.push({
      title: `${kw}, 터미널 도보 5분 출장·가족 숙박 최적 조건`,
      type: "구체조건",
      hook: "도보 접근성과 조용하고 쾌적한 객실 환경",
      desc: "출장객과 가족 단위 방문객 니즈 충족"
    });
    candidates.push({
      title: `${kw}, 신부동 먹자골목 vs 천안역 역세권 어디가 맞을까?`,
      type: "선택비교",
      hook: "위치 선택의 갈등 정면 해결",
      desc: "식사/유흥 위주 vs 기차 이동 편의 위주 비교"
    });
    candidates.push({
      title: `${kw}, 금요일 현장 결제보다 3만원 아끼는 예약 요령`,
      type: "조건반전",
      hook: "주말 바가지 요금 방지 및 쿠폰 적용법",
      desc: "당일 빈방 찾다 낭패 보지 않는 사전 예약 팁"
    });
  } else if (siteKey === "vpn") {
    // VPN 가이드
    candidates.push({
      title: `${kw}, 넷플릭스 4K 버퍼링 없이 우회되는 국가 서버와 속도`,
      type: "구체조건",
      hook: "고화질 스트리밍 속도와 국가별 차단 우회 실측",
      desc: "화질 저하 없이 시청하고 싶은 유저 니즈"
    });
    candidates.push({
      title: `${kw}, 무료 쓰다가 개인정보 유출되는 구조와 안전한 대안`,
      type: "손실회피",
      hook: "무료 VPN의 보안 위험과 로그 기록 실태",
      desc: "안전하면서도 환불 가능한 유료 서비스 가이드"
    });
    candidates.push({
      title: `${kw}, 3대 유료 서비스 속도·동시접속 비교와 30일 환불 팁`,
      type: "선택비교",
      hook: "가격 대비 속도 및 조건 없는 전액 환불 요령",
      desc: "선택 고민 해결 및 무료 체험 팁"
    });
  } else {
    // 기본 포털 및 범용
    candidates.push({
      title: `${kw}, 신청 조건과 기한 놓치면 감액되는 규정 정리`,
      type: "손실회피",
      hook: "지원금 감액 및 탈락 방지",
      desc: "필수 자격 요건과 마감일 준수"
    });
    candidates.push({
      title: `${kw}, 정기 vs 반기 신청 어느 쪽이 총액에서 유리할까?`,
      type: "선택비교",
      hook: "신청 방식에 따른 지급 시기와 실지급액 비교",
      desc: "상황별 가장 유리한 신청 루트"
    });
    candidates.push({
      title: `${kw}, 2026년 바뀐 기준과 소득 요건 모의계산`,
      type: "구체조건",
      hook: "최신 제도 변경사항과 자격 판정",
      desc: "내가 대상자인지 즉시 확인"
    });
  }

  // 생성된 후보 검증 및 점수 매기기
  return candidates.map((c) => {
    const frontIdx = c.title.indexOf(kw);
    const frontValid = frontIdx !== -1 && frontIdx <= 25;
    const len = c.title.length;
    const hasBanned = BANNED_WORDS.some((b) => c.title.includes(b));

    // 점수 계산 (100점 만점)
    let score = 90;
    if (frontIdx === 0) score += 5; // 키워드가 맨 앞에 오면 가점
    if (len >= 32 && len <= 48) score += 5; // 모바일 가독 최적 길이
    if (!frontValid) score -= 25; // 25자 초과 시 큰 감점
    if (hasBanned) score -= 40; // 금지 단어 포함 시 감점

    return {
      ...c,
      keyword: kw,
      siteKey,
      frontIdx,
      frontValid,
      length: len,
      score,
      badge: score >= 95 ? "★ BEST 추천" : (c.type === "손실회피" ? "클릭률(CTR) 특화" : "SEO 노출 특화")
    };
  }).sort((a, b) => b.score - a.score);
}

/**
 * CLI 명령: generate
 */
function cmdGenerate() {
  const site = resolveSite(arg("site"));
  const singleKw = arg("kw");
  const topN = Number(arg("top", 5));
  const save = arg("save", false);

  console.log(`\n======================================================`);
  console.log(`🎯 titlegen — 고CTR SEO 제목 생성 에이전트`);
  console.log(`대상 사이트: ${site.aliases?.[0] ?? site.key} (https://${site.domain})`);
  console.log(`======================================================\n`);

  let targetKeywords = [];

  if (singleKw) {
    targetKeywords = [{ keyword: String(singleKw).trim(), grade: "직접지정", why: "사용자 직접 입력" }];
  } else {
    // goldkey 최신 결과에서 상위 키워드 가져오기
    const goldkeyDir = join(GOLDKEY, "data", site.key);
    if (!existsSync(goldkeyDir)) {
      die(`goldkey 결과가 없습니다. 먼저 goldkey를 실행하거나 --kw 옵션으로 키워드를 전달하세요.\n  경로: ${goldkeyDir}`);
    }
    const goldenFiles = readdirSync(goldkeyDir).filter((f) => f.startsWith("golden-")).sort();
    if (!goldenFiles.length) {
      die(`goldkey 황금키워드 파일이 없습니다 (${goldkeyDir}). 먼저 goldkey를 실행하세요.`);
    }
    const latestFile = goldenFiles.at(-1);
    const goldData = JSON.parse(readFileSync(join(goldkeyDir, latestFile), "utf8"));
    const rows = goldData.rows || [];
    targetKeywords = rows
      .filter((r) => r.grade === "1위가능" || r.grade === "상위가능")
      .slice(0, topN);

    console.log(`📊 goldkey 최신 데이터 (${latestFile}) 에서 상위 ${targetKeywords.length}개 키워드를 분석합니다.\n`);
  }

  const results = [];

  for (const item of targetKeywords) {
    const candidates = generateTitleCandidates(item.keyword, site.key, item);
    results.push({
      keyword: item.keyword,
      volume: item.volume,
      grade: item.grade,
      candidates
    });

    console.log(`──────────────────────────────────────────────────────`);
    console.log(`📌 키워드: [${item.keyword}]  (등급: ${item.grade || "N/A"}${item.volume ? `, 월 ${item.volume}회` : ""})`);
    console.log(`──────────────────────────────────────────────────────`);

    candidates.forEach((cand, idx) => {
      console.log(`\n ${idx + 1}. [${cand.badge}] (${cand.type}) — ${cand.score}점 / ${cand.length}자`);
      console.log(`    제목: ${cand.title}`);
      console.log(`    후킹: ${cand.hook}`);
      console.log(`    의도: ${cand.desc}`);
    });
    console.log();
  }

  if (save) {
    const outSiteDir = join(DATA_DIR, site.key);
    mkdirSync(outSiteDir, { recursive: true });
    const today = new Date().toISOString().slice(0, 10);
    const outFile = join(outSiteDir, `titles-${today}.json`);
    writeFileSync(outFile, JSON.stringify({ site: site.key, generatedAt: new Date().toISOString(), results }, null, 2));
    console.log(`💾 생성 결과가 저장되었습니다: ${outFile}\n`);
  }

  console.log(`\n💡 [postgen 연동 안내]`);
  console.log(`마음에 드는 제목을 선택하신 후 아래와 같이 postgen을 호출하세요:`);
  console.log(`  node ~/dev/Agent/postgen/scripts/plan.mjs dup --site ${site.aliases?.[0] ?? site.key} --kw "${results[0]?.keyword}"`);
  console.log(`  (이후 선택된 제목으로 ${site.aliases?.[0] ?? site.key} 글 작성을 진행합니다)\n`);
}

/**
 * CLI 명령: test
 */
function cmdTest() {
  const site = resolveSite(arg("site"));
  const kw = arg("kw");
  if (!kw) die("--kw 옵션으로 테스트할 키워드를 입력하세요. 예: --kw \"싱크대수전교체\"");

  console.log(`\n🔍 titlegen 단일 키워드 테스트: "${kw}" (${site.aliases?.[0] ?? site.key})\n`);
  const candidates = generateTitleCandidates(kw, site.key);

  candidates.forEach((cand, idx) => {
    console.log(`${idx + 1}. [${cand.type}] ${cand.title} (${cand.length}자, 점수: ${cand.score}점)`);
    console.log(`   앞단 키워드 배치: ${cand.frontValid ? "통과 (25자 이내)" : "⚠ 25자 초과"}`);
    console.log(`   후킹 포인트: ${cand.hook}`);
    console.log();
  });
}

/**
 * CLI 명령: list
 */
function cmdList() {
  const site = resolveSite(arg("site"));
  const outSiteDir = join(DATA_DIR, site.key);
  if (!existsSync(outSiteDir)) {
    console.log(`아직 저장된 제목 데이터가 없습니다 (${outSiteDir}).`);
    return;
  }
  const files = readdirSync(outSiteDir).filter((f) => f.startsWith("titles-")).sort();
  if (!files.length) {
    console.log(`저장된 제목 파일이 없습니다.`);
    return;
  }
  console.log(`📁 ${site.aliases?.[0] ?? site.key} 저장된 제목 목록:`);
  files.forEach((f) => console.log(` - ${f}`));
}

// 라우터
switch (cmd) {
  case "generate":
  case "gen":
    cmdGenerate();
    break;
  case "test":
    cmdTest();
    break;
  case "list":
    cmdList();
    break;
  default:
    console.log(`
사용법:
  node scripts/titlegen.mjs generate --site <약칭> [--kw <키워드>] [--top 5] [--save]
  node scripts/titlegen.mjs test     --site <약칭> --kw <키워드>
  node scripts/titlegen.mjs list     --site <약칭>

예시:
  node scripts/titlegen.mjs generate --site 이사팁스 --top 3
  node scripts/titlegen.mjs generate --site 일본여행 --kw "후쿠오카 가성비 숙소"
  node scripts/titlegen.mjs test     --site 천안 --kw "소노벨 천안 숙소"
`);
    process.exit(0);
}
