# pinda-threads-poster

@specialyjounsai 계정의 큐(`queue/pinda/`)를 검수 시트와 맞추고, 승인된 글만 Threads 에 게시하는 Cloudflare Worker. PC 와 무관하게 5분마다 돈다.

1. `status: draft` 글 → 시트 "핀다 스레드 검수"에 검수대기로 올리고 `review` 로 바꾼다
2. 시트에서 **승인** → 시트 문구를 반영하고 33→72→69분 간격(07:00~24:00 KST)으로 `scheduled_at` 배정, `queued`. **보류** → `rejected`
3. `queued` 글이 시각이 되면 실행당 1개 게시 → 파일과 시트에 게시됨/실패, 게시시각, thread_id(또는 사유) 기록

- 이미지: `image` 가 `none` 이 아니면 공개 저장소 `threads-media/pinda/` 에 올려 그 URL 로 게시
- 토큰: 매일 03:00 KST 에 갱신해 KV 에 저장(60일 만료 방지)
- 예약된 글을 시트에서 **보류**로 바꾸면 예약이 취소된다(rejected). 시트 상태가 큐와 어긋나면 다음 실행에서 바로잡는다
- 시트 오류가 나도 이미 승인된 글 게시는 계속한다

## 배포

```
cd worker
wrangler secret put GITHUB_TOKEN            # adbles-agents·threads-media 의 Contents 읽기/쓰기 권한
# Threads 장기 토큰은 KV(THREADS_KV)의 token 키에 들어 있다 (2026-10-27 발급, 앱 pinda-poster)
wrangler secret put GOOGLE_SA_KEY           # 서비스 계정 review-worker@adbles-review-sheets JSON 키 (시트에 편집자로 공유돼 있어야 함)
wrangler secret put NOTIFY_WEBHOOK          # 선택
wrangler deploy
```

큐는 `QUEUE_BRANCH`(기본 `main`) 를 읽는다. 테스트: `npm test`, 로컬 cron 실행: `wrangler dev --test-scheduled`.
