# pinda-threads-poster

`queue/pinda/` 에서 `status: queued` 이고 `scheduled_at` 이 지난 글을 Threads 에 게시하는 Cloudflare Worker.
PC 와 무관하게 5분마다 돌며, 실행당 가장 이른 글 1개만 게시한다(밀린 글이 한꺼번에 나가지 않게).

- 성공: `status: posted`, `posted_at`, `thread_id` 를 기록해 커밋
- 실패: `status: failed`, `failed_reason` 을 기록해 커밋하고 `NOTIFY_WEBHOOK` 으로 알림
- 이미지: `image` 가 `none` 이 아니면 공개 저장소 `threads-media/pinda/` 에 올려 그 URL 로 게시
- 토큰: 매일 03:00 KST 에 갱신해 KV 에 저장(60일 만료 방지)

## 배포

```
cd worker
wrangler kv namespace create THREADS_KV     # 나온 id 를 wrangler.jsonc 에 넣는다
wrangler secret put GITHUB_TOKEN            # adbles-agents·threads-media 의 Contents 읽기/쓰기 권한
wrangler secret put THREADS_TOKEN           # Threads 장기 토큰
wrangler secret put NOTIFY_WEBHOOK          # 선택
wrangler deploy
```

큐는 `QUEUE_BRANCH`(기본 `main`) 를 읽는다. 테스트: `npm test`, 로컬 cron 실행: `wrangler dev --test-scheduled`.
