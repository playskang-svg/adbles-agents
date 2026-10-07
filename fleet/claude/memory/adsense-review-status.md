---
name: adsense-review-status
description: 애드센스 심사 준비 점검(2026-09-28)과 사이트별 PR·배포·승인 결과 기록
metadata:
  type: project
---

게시자 ID `pub-4030620718116834`. 2026-09-28 점검 시점에 4곳 모두 라이브에서 소유확인 메타 태그와 ads.txt가 정상이었다. 승인·반려 결과는 아직 없다(나오면 사유와 함께 이 파일에 추가).

| 사이트 | PR | 상태 |
|---|---|---|
| nutrifit.kr | playskang-svg/nutrifit#21 | 2026-10-07 머지, 같은 날 라이브 배포 확인(없는 주소 404, 개인정보처리방침 adssettings 링크, 의학 고지 문구, 글로벌 칼럼 탭 제거) |
| tipspedia.kr | playskang-svg/tipspedia#8 | 초안, 미머지 |
| gajun.kr | playskang-svg/gajun-onesearch#21 | 초안, 미머지 |
| adbles.com | psaksg-debug/teogisa#47 | 초안, 미머지 |

심사 신청 전 남은 일(2026-09-28 기준):
- nutrifit.kr, gajun.kr: 문의 메일 contact@ 도메인에 MX 레코드가 없어 메일을 받지 못한다.
- gajun.kr: 65편 중 60편이 본문 1,500자 미만, 7편은 430~530자.
- adbles.com: 조코딩 영상 재구성 부트캠프 15편, 1,500자 미만 11편, /health 허브(제외 주제), www가 apex로 리다이렉트되지 않음.
- tipspedia.kr: 결함이 가장 적다. 4곳 중 먼저 신청할 곳.

관련: [[record-confirmed-facts-to-memory]] [[rejected-topics-personal-rehab-health]]
