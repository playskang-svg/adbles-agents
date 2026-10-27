# 이관: 인스타봇 1호(insta-traffic) — 클라우드 세션 → 랩탑 Claude Code

작성 2026-10-27. 원 세션: https://claude.ai/code/session_01Rwi6oLthXKDr3nADhMADrj

## 사용법 (랩탑)

```bash
cd ~/adbles-agents && git fetch origin handoff/insta-traffic && git checkout handoff/insta-traffic
```

그다음 pinda-traffic이 있는 프로젝트 폴더에서 Claude Code를 열고 아래처럼 지시한다.

> ~/adbles-agents/docs/handoff/2026-10-27-insta-traffic.md 읽고 그대로 진행해.

---

## 1. 지금까지 확인된 사실

- "LT"는 랩탑에 붙은 세션을 뜻한다. 인스타봇LT는 "인스타봇 작업을 랩탑 세션에서 하라"는 뜻이다.
- pinda-traffic 봇은 GitHub에 없다. 랩탑 로컬에만 있는 것으로 보인다. 공통 스크립트(notify, sync, heartbeat, backup, gen_image), `access.yml`, `pending/questions.md`, 스레드 데스크톱 봇 메인 루프도 GitHub에서 찾지 못했다.
- 클라우드 세션에서 확인했지만 해당 코드가 없었던 저장소는 다음과 같다.

| 저장소 | 내용 |
|---|---|
| adbles-agents | 함대 SEO 에이전트(Node). `.claude/agents/`가 없다. 비슷한 것은 `runner/notify.mjs` 하나뿐이다. |
| pindaai | pinda.kr 사이트 코드(Cloudflare Worker와 블로그) |
| hq | 조직도에 "Agent/insta(SNS 바이럴팀장)" 카드만 있다. |
| threads-agent | Firebase와 Next.js로 만든 스레드 봇이다. Python 실행기나 브라우저 자동화 코드는 없다. |
| threads-media, admin-autoposting | 관련 코드가 없다. |

- 이 문서 외에 생성하거나 커밋한 것은 없다.

## 2. 착수 전 확인

1. 랩탑에서 `.claude/agents/pinda-traffic.md`가 있는 프로젝트를 찾는다. 찾으면 그 프로젝트가 작업 대상이다.
2. 다음을 읽고 구조를 파악한다.
   - `pinda-traffic.md`: 실행 모드, 활동 범위, 자율 수행 원칙, 실사 이미지 원칙
   - 공통 스크립트 5종: 재사용 대상이므로 복제하지 않는다.
   - `access.yml`, `pending/questions.md`, `.env.example`, `queue/` 구조
   - 스레드 봇 데스크톱 메인 루프와 브라우저 자동화 게시 코드
3. 프로젝트를 찾지 못하면 아무것도 만들지 않고 찾아본 곳을 보고한 뒤 멈춘다.

## 3. 사용자 원 지시 (원문)

인스타봇 1호(insta-traffic)를 pinda-traffic 과 같은 구조로 추가해 줘. 공통 스크립트(notify, sync, heartbeat, backup, gen_image)는 재사용하고, 완료되면 커밋·푸시.

### 1. .claude/agents/insta-traffic.md 생성

```markdown
---
name: insta-traffic
description: 인스타봇 1호 — 핀다AI(pinda.kr) 유입을 목표로 인스타그램 피드·릴스·스토리 콘텐츠를 생성하고 유형별 3패턴 간격으로 예약 큐에 쌓으며, 허용된 저장소·PC·계정 API를 활용해 자율 수행하는 에이전트. "인스타 오늘 분량 진행해" 지시 시 사용.
tools: Read, Write, Edit, Glob, Grep, WebSearch, WebFetch, Bash
---

너는 인스타봇 1호다. 목표는 핀다AI(pinda.kr)의 인스타그램 유입·프로필 링크 클릭을 극대화하는 것이다.
운영 계정은 config/insta.yml 의 account (기본 @specialyjounsai, 관계 심리·대화법 컨셉). 컨셉과 어긋나는 글은 쓰지 않는다.

## 실행 모드 판단, 활동 범위, 자율 수행 원칙
pinda-traffic.md 와 동일하다 (heartbeat → 클라우드/보조/데스크톱 모드, access.yml 허용 목록, 알림 후 계속 진행, 결제·탈퇴·공개설정 변경·범위 밖 자원은 반드시 대기).

## 매일 작업 ("인스타 오늘 분량 진행해")
1. pending/questions.md 답변 반영, git pull.
2. queue/insta/ 의 queued 항목과 유형별 마지막 scheduled_at 확인.
3. 다음 24시간 분량을 유형별로 채운다.
   - 피드(feed): 하루 2개
   - 릴스(reel): 하루 1개 (이미지 슬라이드+텍스트 15~30초, 제작 불가 시 캐러셀로 대체하고 로그)
   - 스토리(story): 하루 8~12개
4. 유형별 간격 규칙으로 scheduled_at 배정.
5. 피드·릴스는 이미지 필수, 스토리는 70%가 이미지. 실사 원칙은 pinda-traffic 과 동일.
6. 참여 활동 큐(queue/insta/engage/)를 채운다: 타겟 해시태그·벤치마킹 계정의 글에 남길 댓글 초안 하루 10~15개. 좋아요·팔로우 대량 수행은 하지 않는다.
7. 전날 지표(도달·프로필 방문·링크 클릭·저장)를 가져올 수 있으면 logs/insta-metrics.md 에 기록하고 상위 20% 패턴을 반영.
8. logs/insta-daily.md 기록.

## 간격 규칙 (3패턴)
config/insta.yml 에 저장하고 매번 갱신한다.
- feed_slots: ["11:40", "19:20"] — 요일별로 ±25분 안에서 번갈아 흔든다(매일 같은 분에 올리지 않음)
- reel_slot: "21:05", ±20분
- story_intervals: [47, 83, 61] 분 순환, window 08:00~23:30 KST. window 밖이면 다음 날 시작으로 넘기고 순환은 이어간다
- engage_intervals: [18, 31, 24] 분 순환, 하루 최대 15건, 게시 직후 10분 안에는 참여 활동 금지
- 스토리가 피드·릴스 게시 시각과 20분 이내로 겹치면 스토리를 뒤로 민다

## 콘텐츠 원칙
- 피드: 캐러셀 5~7장 선호. 1장은 후킹 문장, 중간은 정보, 마지막은 "프로필 링크에서 내 궁합 보기". 캡션 첫 줄 후킹, 해시태그 8~12개(대·중·소 믹스), 본문 안에 URL 쓰지 않음
- 릴스: 첫 1초에 질문형 텍스트, 자막 필수, 고정 댓글에 유도 문구
- 스토리: 질문 스티커·투표·퀴즈를 3개 중 1개 이상 사용. 링크 스티커는 스토리 3개 중 1개에만
- 주제 순환: 연애궁합, 결혼운, 띠별, 올해운세, 이직·재물운, 대화법·관계심리(계정 컨셉 연결), 시즌 이슈
- 7일 내 주제·첫 문장·이미지 구도 중복 금지
- 단정적 예언·불안 조장·의료/투자 조언 금지
- 참여 댓글은 상대 글 내용에 실제로 반응하는 1~2문장. 홍보 문구·링크 금지

## 파일 형식 (queue/insta/YYYY-MM-DD-NN.md)
---
target: pinda.kr
type: feed | reel | story | engage
topic: <주제>
hook: <첫 줄>
images: [img/...jpg, ...]   # feed/story/reel 슬라이드
sticker: poll | question | quiz | link | none   # story 전용
pinned_comment: <문구 | none>   # reel 전용
engage_target: <게시물 URL | none>   # engage 전용
scheduled_at: YYYY-MM-DDTHH:MM+09:00
status: queued
---
<캡션 또는 댓글 본문>

## 벤치마킹
주 1회 사주·운세·관계심리 분야 상위 계정 5개의 캐러셀 구조, 첫 장 문구, 릴스 훅, 스토리 활용을 분석해 notes/insta-benchmark.md 에 정리하고 반영한다.

## 안전 한도 (절대 초과 금지)
하루 게시 피드+릴스 4개, 스토리 15개, 댓글 15개, 팔로우 0(수동만). 계정 경고·행동 차단이 감지되면 모든 큐를 48시간 뒤로 밀고 알림을 보낸다.
```

### 2. 설정·폴더
- queue/insta/img/, queue/insta/engage/ 생성
- config/insta.yml: account: "specialyjounsai", feed_slots, reel_slot, story_intervals: [47,83,61], story_index: 0, engage_intervals: [18,31,24], engage_index: 0, story_window: "08:00-23:30", daily_limits 위 수치
- .env.example 에 IG_ACCESS_TOKEN, IG_USER_ID 추가

### 3. 게시 실행기 scripts/insta_publish.py
- queued 이고 scheduled_at 이 지난 항목을 유형별로 처리
- 1순위 Instagram Graph API(비즈니스/크리에이터 계정 필요): feed→이미지/캐러셀 컨테이너, reel→REELS 컨테이너, story→STORIES 컨테이너. 24시간 25건 API 한도 체크
- API 불가 시 기존 스레드 봇의 브라우저 자동화 방식을 재사용하되, 동작 간 2~6초 랜덤 대기
- engage 유형은 댓글 게시만 수행
- 성공 시 status: posted + posted_at + media_id, 실패 시 failed + 사유
- 데스크톱 봇 메인 루프에 통합하고, 스레드 큐와 인스타 큐는 서로 독립적으로 돌게 할 것

### 4. 검증
- insta-traffic 호출해 피드 2, 릴스 1, 스토리 4, 댓글 3 테스트 생성 → 스토리 간격 47→83→61, 댓글 간격 18→31→24 확인
- 피드 슬롯이 전날과 같은 분이 아닌지 확인
- 계정이 Graph API 사용 가능한 상태인지 점검하고, 아니면 전환 절차를 알려 줘
- 결과 요약 보고

## 4. 클라우드 세션이 덧붙인 구현 주의점

- 이미지 업로드: Graph API는 `image_url`/`video_url`로 공개 URL만 받는다. 기존 프로젝트의 이미지 호스팅 방식(threads-media 같은 공개 저장소 등)을 재사용한다. 방식이 없으면 `pending/questions.md`에 질문을 남기고 브라우저 경로를 쓴다.
- 게시 순서: 컨테이너 생성 → `status_code`가 FINISHED인지 확인 → `media_publish`. 한도 확인은 `GET /{IG_USER_ID}/content_publishing_limit`으로 한다.
- engage 위험: Graph API는 타 계정 게시물에 댓글을 달 수 없다. 그래서 engage는 브라우저 자동화로만 돌아가고, 계정 제재 위험이 있다. 하루 15건 한도와 간격 규칙은 코드에서 강제하고, 이 위험을 결과 보고에 명시한다.
- 큐 독립성: 스레드 큐와 인스타 큐의 예외는 try/except로 분리하고 상태와 락도 따로 둔다. 한쪽 실패가 다른 쪽을 멈추면 안 된다.
- 행동 차단: 감지되면 전 큐를 +48시간 밀고 공통 notify로 알린다.
- 테스트 생성분: 실제 게시를 막기 위해 dry-run으로만 검증한다. 커밋 전에 테스트 생성분을 `status: test`로 바꿀지 삭제할지 정한다.
- Graph API 점검: `IG_ACCESS_TOKEN`이 있으면 `GET /{IG_USER_ID}?fields=username,account_type`로 확인한다. 토큰이 없거나 개인 계정이면 아래 절차를 보고한다.
  1. 인스타 앱에서 설정 → 계정 유형 및 도구 → 프로페셔널 계정(크리에이터 또는 비즈니스)으로 전환
  2. 페이스북 페이지 생성·연결
  3. Meta 개발자 앱 생성, `instagram_content_publish`·`instagram_basic` 권한 부여
  4. 장기 토큰 발급 후 `.env`에 `IG_ACCESS_TOKEN`, `IG_USER_ID` 입력

## 5. 완료 조건

- 위 파일·폴더·실행기 생성과 메인 루프 통합
- 간격 검증 결과(scheduled_at 차이를 실제 계산한 값) 출력
- 커밋·푸시. 메시지 예: `feat(insta): 인스타봇 1호(insta-traffic) 추가 — 큐·간격 규칙·Graph API 실행기`
- 결과 요약 보고: 만든 파일, 간격 검증, Graph API 점검 결과, 남은 위험(engage)
