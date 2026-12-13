# 경쟁 사이트 분석 보고서 — 샘플

질의: '누수탐지 비용'(질의 A), '누수탐지 방법 원인 아랫집 누수 해결 과정'(질의 B)
가상 구매자: 충청권에서 누수탐지·배관 보수를 하는 1인 업체, 홈페이지 새로 만들기 전. 접수 4번 답 "숨고는 꼭 보고 싶음"
조회: 2026-10-28 13:48~14:02 KST. 이후 사이트가 바뀐 부분은 반영하지 않습니다.
납품 형식: STANDARD(5곳). 표 원본은 `sample-table.csv`(20항목 × 5곳 = 100행)와 `sample-pages.csv`(샘플 글 측정 80행)입니다. 글 측정이 80행인 것은 soomgo.com의 원문을 받지 않아서이고, 빠진 20행은 7장 미확인 목록에 적었습니다.

이 샘플은 판매자가 맛보기용으로 직접 조사했습니다. 실제 납품에서는 질의별 순서를 네이버 통합검색 PC 첫 화면과 구글 첫 화면으로 정하는데, 이 샘플은 판매자 작업 환경의 웹 검색 도구 결과 순서를 썼습니다. 그래서 아래 '검색 결과 순번'은 네이버 순위가 아닙니다. 그 밖의 모든 값은 각 사이트에서 직접 받은 robots.txt, sitemap, HTML에서 센 값입니다.

## 1. 한 장 요약

| 항목 | miso.kr | glasswallet.com | soomgo.com | bokduckbbang.com | weolbu.com |
|---|---|---|---|---|---|
| 유형 | 생활서비스 중개 + 안내 글 | 비용 계산기 + 가이드 | 전문가 중개 | 부동산 직거래 앱 매거진 | 부동산 교육 커뮤니티 |
| sitemap 페이지 수 | 561,963 | 2,605 | 미확인 | 1,476 | 44,835 |
| 최근 30일 lastmod | 540,024 | 미확인(lastmod 없음) | 미확인 | 322 | 2,041 |
| 구조 | 지역 100 × 주제 5,050 | 계산기 255 → 세부 가이드 | 시도·시군 × 서비스(검색 결과 기준) | 평면 + 분류 6 | 게시판 분류 59 |
| 제목 평균 | 24.2자 | 52.5자 | 미확인 | 55.5자 | 32.0자 |
| 글당 본문 내부 링크 | 11.0 | 13.5 | 미확인 | 9.8 | 15.8 |
| 글당 외부 출처 | 0 | 1.9 | 미확인 | 0 | 1.6 |
| 현장 실사 사진 | 없음 | 없음 | 미확인 | 없음 | 회원 업로드(판정 안 함) |
| 애드센스 코드 | 0/20 | 20/20 | 미확인 | 0/20 | 0/20 |
| FAQPage 구조화 데이터 | 0/20 | 20/20 | 미확인 | 20/20 | 0/20 |
| 게시일 표기 | 0/20 | 10/20 | 미확인 | 20/20 | 20/20 |

표에서 구매자 판단에 바로 쓰이는 관찰을 먼저 적습니다.

이 샘플의 검색 도구 결과 앞쪽에는 누수탐지 업체의 자체 홈페이지가 한 곳도 없었습니다. 업체는 당근·숨고 같은 플랫폼 프로필로만 나왔고, 분석한 5곳은 중개 플랫폼 2곳, 계산기 사이트 1곳, 다른 업종 매거진 1곳, 커뮤니티 1곳입니다. 새 업체 홈페이지는 이 유형들과 같은 검색 결과 화면에 놓이게 됩니다. 네이버 순서로 다시 맞추면 구성이 달라질 수 있습니다.

원문을 받은 업체·정보형 사이트 3곳(miso, glasswallet, bokduckbbang)의 누수 글에는 현장 실사 사진이 없었고, 이미지는 아이콘·로고·이모지였습니다. weolbu는 회원이 올린 사진이라 판정하지 않았습니다. 현장 사진을 가진 업체라면 채울 수 있는 칸입니다.

비용 질의에서 처음 나온 miso.kr은 '누수-탐지-전문-공사-비용' 주제 1개를 지역 100곳에 같은 경로로 반복합니다. 페이지 수로 넓히는 구조라 1인 업체가 옮길 대상으로 보지 않았습니다(5장).

## 2. 분석 대상 고르기와 제외

| 순번 | 도메인 | 처리 | 사유 | 확인 URL |
|---|---|---|---|---|
| 질의 A 1 | miso.kr | 분석 | robots.txt 200, 전체 허용 | https://miso.kr/robots.txt |
| 질의 A 2 | glasswallet.com | 분석 | robots.txt 200, 전체 허용 | https://glasswallet.com/robots.txt |
| 질의 A 3 | soomgo.com | 남김(미확인 다수) | robots.txt가 403이라 규칙을 읽지 못해 원문을 받지 않았습니다. 구매자가 꼭 보고 싶다고 한 사이트라 검색 결과 표시값만 남겼습니다 | https://soomgo.com/robots.txt |
| 질의 A 4 | daangn.com | 제외 | robots.txt가 AI 에이전트 사용자 에이전트에 /kr/local-profile/ 등 일부를 빼고 전부 Disallow | https://www.daangn.com/robots.txt |
| 질의 A 5 | teamblind.com | 제외 | robots.txt가 ClaudeBot·anthropic-ai에 Disallow / | https://www.teamblind.com/robots.txt |
| 질의 B 2 | weolbu.com | 대체 1 | 질의 B 결과에서 처음 나온 새 도메인. 누수 경험담 글 1편이 결과에 나옴 | https://weolbu.com/robots.txt |
| 질의 B 7 | bokduckbbang.com | 대체 2 | 질의 B 결과에서 두 번째로 나온 새 도메인 | https://bokduckbbang.com/robots.txt |

실제 납품에서는 이 목록을 1일차에 먼저 보내고, 구매자가 바꾸고 싶은 곳이 있으면 2일차 전에 바꿉니다.

## 3. 사이트별 구조

### miso.kr

sitemap 색인 1개 아래 하위 파일 14개, URL 561,963개입니다. 그중 505,000개가 `/blog/thread/{지역}/{주제}` 형식이고, 지역 100곳과 주제 5,050개가 정확히 곱해진 수입니다. 하위 파일 11개의 이름이 `ai-articles/{n}.xml`입니다. 누수 주제는 '누수-탐지-전문-공사-비용' 1개이고 지역 100곳에 같은 슬러그로 있습니다.

샘플 20편은 모두 같은 서비스 메뉴 11개(가사도우미, 사무실 청소, 이사 등)로 링크하고, 글에서 다른 글로 가는 링크는 0개, 외부 출처 링크도 0개였습니다. 이미지 9개는 전부 서비스 아이콘입니다. 구조화 데이터는 BlogPosting을 쓰고 작성자는 '미소 콘텐츠팀'인데, 게시일 표기는 20편 모두 없었습니다. lastmod는 540,024개가 최근 30일 안이지만 이는 갱신 시각이라 발행 수로 읽지 않습니다.

### glasswallet.com

URL 2,605개, 계산기 255개가 허브이고 그 아래 세부 가이드 1,323개가 붙습니다. 누수 계산기 아래에는 탐지비용, 아파트 천장 누수, 화장실 누수 공사비, 보험 처리, 업체 선택 체크리스트 5개가 있고 서로 카드로 연결됩니다. 지역 페이지는 없습니다.

샘플 20편 제목은 평균 52.5자이고 모두 ' | 유리지갑 (Glasswallet)' 꼬리표가 붙습니다. 숫자가 든 제목 14편, 물음표 11편입니다. 외부 출처는 글당 1.9개로 law.go.kr, moel.go.kr 같은 공공 출처가 많았습니다. 20편 모두 애드센스 코드와 FAQPage·BreadcrumbList 구조화 데이터가 있습니다. sitemap에 lastmod가 없어 최근 30일 갱신 수는 미확인입니다.

### soomgo.com

robots.txt가 403이었습니다. 규칙을 읽을 수 없는 사이트는 원문을 받지 않는다는 원칙에 따라, 구매자가 요청한 이 사이트는 검색 결과에 보인 URL 11개와 요약문만 썼습니다. 경로는 `/a.{시도-시군}/{서비스}`, `/local-recommend/{지역}/{서비스}`, `/portfolio/detail/{ID}` 세 갈래이고, 검색 결과 요약문에 '숨고 내에서 거래되는 누수 탐지 평균 비용은 건당 360,000원'처럼 거래 평균가 문구가 보였습니다. 01·02·03·09·11·17 여섯 항목만 채웠고 나머지 14항목은 미확인입니다.

### bokduckbbang.com

부동산 직거래 앱의 매거진입니다. URL 1,476개 중 글 1,423개가 `/blog/{제목 전체 슬러그}/` 평면 구조이고, 분류 6개는 경로가 아니라 `?category=` 쿼리로 나뉩니다. 누수 글은 세입자 책임 범위를 다루며, 목차 앵커 20개 안팎과 FAQ 3문항이 들어 있습니다.

제목이 평균 55.5자로 길어 20편 중 16편이 title에서 '…'로 잘려 있습니다. 본문 외부 링크는 0개이고 민법 조항명은 링크 없이 적었습니다. 앱 '안심점검 시작' 버튼이 본문 중간, 끝, 하단 고정 세 곳에 있습니다. 게시일은 20편 모두 표기되어 있고(2026-06-07~2026-10-14), 최근 30일 lastmod는 322개입니다.

### weolbu.com

부동산 교육 회사의 회원 커뮤니티로, 누수 글은 회원 경험담 1편입니다. 질의를 두고 겨루는 상대일 뿐 업종 경쟁자는 아닙니다. URL 44,835개 중 커뮤니티 글이 44,643개, 게시판 분류는 59개입니다. 상단 메뉴는 스크립트로 그려져 HTML에서 확인하지 못했습니다.

글당 본문 내부 링크 15.8개는 대부분 작성자 프로필·팔로우 링크이고, 상단 배너가 자사 강의 상품으로 연결됩니다. 애드센스 코드는 없고 리타게팅 태그(criteo)가 20편 모두에 있습니다. 회원 글이라 이미지 실사 여부는 판정하지 않았습니다.

## 4. 항목별로 다시 보기

| 항목 | 관찰 |
|---|---|
| 페이지 수 | 2,605~561,963으로 편차가 216배입니다. 이 표만으로는 페이지 수를 맞춰야 할 근거가 나오지 않습니다 |
| 허브 구조 | glasswallet의 '계산기 1개 → 세부 5개'가 누수 업체 홈페이지 크기에 가장 가깝습니다 |
| 지역 구조 | miso(지역 100 반복), soomgo(시도·시군 경로) 두 곳이 지역을 URL에 넣습니다 |
| 외부 출처 | 측정한 4곳 중 2곳만 본문 외부 링크가 있고(glasswallet 1.9, weolbu 1.6), 공공 출처를 단 곳은 glasswallet 1곳입니다 |
| FAQ | 2곳이 FAQPage 구조화 데이터를 20편 모두에 씁니다 |
| 게시일 | 2곳은 20편 모두, 1곳은 10편, 1곳은 0편 표기합니다 |
| 실사 사진 | 업체·정보형 3곳의 누수 글에 현장 사진이 없습니다. 커뮤니티 1곳은 회원 업로드라 판정하지 않았습니다 |
| 전환 장치 | 4곳 모두 자사 서비스(예약, 앱, 강의, 계산 버튼)로 연결합니다. 업체 상담 연결은 플랫폼 몫입니다 |

## 5. 구매자 사이트에 옮길 것과 옮기지 않을 것

옮길 것
1. 공종 1개를 허브로 두고 세부 페이지 4~6개를 붙이는 구조. glasswallet 누수 계산기의 탐지비용·천장·화장실·보험·업체 선택 구성은 누수 업체가 실제로 받는 질문과 겹칩니다. 다만 계산기를 만들 필요는 없고, 비용 안내 페이지 1장에 견적 항목표를 두면 됩니다.
2. 글마다 현장 실사 사진. 업체·정보형 3곳에 모두 없던 칸입니다. 고객 동의를 받은 전후 사진만 쓰고, 위치 정보는 지운 뒤 올립니다.
3. 공공 출처 1~2개. 누수 책임 범위를 다룰 때 법령 원문 링크(law.go.kr)를 다는 방식은 glasswallet에서 확인됩니다. 법률 판단은 단정하지 않고 확인 경로로만 씁니다.
4. FAQ 3~5문항과 FAQPage 구조화 데이터, 게시일·수정일 표기.
5. 제목은 30~40자 안에서 지역 + 공종 + 상황. bokduckbbang은 제목이 길어 사이트가 title 끝을 '…'로 잘라 둔 글이 20편 중 16편이었습니다.

옮기지 않을 것
1. 같은 주제를 지역 수만큼 반복하는 구조(miso 505,000개). 1인 업체가 실제로 출장 가는 지역만, 그 지역 현장 사례가 있을 때 페이지를 만듭니다.
2. 글에서 다른 글로 가는 링크가 없는 구조. 같은 공종의 세부 페이지끼리는 서로 연결합니다.
3. 페이지 수 경쟁. 표의 페이지 수는 따라갈 목표가 아닙니다.

이 문장들은 관찰한 구조를 구매자 사이트에 옮길지 정리한 것이고, 다른 사이트의 품질이나 적법성을 평가한 것이 아닙니다. 검색 순위나 문의 수가 늘어난다고 약속하지 않습니다.

## 6. 질의 참고값

| 질의 | PC 월간 검색량 | 모바일 월간 검색량 | 비고 |
|---|---|---|---|
| 누수탐지 비용 | 샘플 — 수치는 납품 시 네이버 검색광고 조회값 | 샘플 — 수치는 납품 시 네이버 검색광고 조회값 | 20항목에는 들어가지 않는 참고 칸 |
| 누수탐지 방법 원인 아랫집 누수 해결 과정 | 샘플 — 수치는 납품 시 네이버 검색광고 조회값 | 샘플 — 수치는 납품 시 네이버 검색광고 조회값 | 긴 문장형 질의라 조회값이 없을 수 있음 |

## 7. 미확인 목록

| 사이트 | 항목 | 이유 |
|---|---|---|
| soomgo.com | 04~08, 10, 12~16, 18~20 (14항목), 샘플 글 측정 20행 | robots.txt 403. 원문 미수집 |
| glasswallet.com | 08 최근 30일 갱신 수 | sitemap에 lastmod 없음 |
| miso.kr | 04 상단 메뉴 | HTML에 header·nav 링크 없음(스크립트 렌더링). 본문 영역 서비스 메뉴로 대신 적음 |
| weolbu.com | 04 상단 메뉴 | 같은 이유 |
| weolbu.com | 15 실사 사진 판정 | 회원 업로드라 글마다 다름 |
| miso.kr | 14 본문 글자 수 | 본문 영역에 서비스 메뉴 문구가 섞여 참고값 |

## 8. 조회 방법

- 판매자 조사용 사용자 에이전트(조사 목적 표기)로 요청했고, 요청 간격은 2초입니다.
- 순서: robots.txt → sitemap 색인 → 하위 sitemap(miso 14개, glasswallet 1개, bokduckbbang 1개, weolbu 4개) → 홈 → 샘플 글.
- 샘플 글: 사이트당 20편, 검색 결과에 나온 페이지를 먼저 넣고 나머지는 sitemap 글 URL에서 시드 20261028로 무작위 추출. 4곳 80편 모두 200 응답.
- 본문 영역: article, 없으면 main. 내부 링크에서 # 앵커는 뺐습니다. 본문 글자 수는 같은 영역에서 script·style을 빼고 공백을 제외해 셌습니다.
- 대표 글 2편(각 사이트 누수 글)은 화면을 눈으로 보고 이미지 종류를 판정했습니다.
- 조사 집계는 판매자 스크립트가, 4·5장 문장 초안은 AI가 쓰고 사람이 표와 한 줄씩 대조해 고쳤습니다.

## 9. 이해관계와 하지 않은 것

판매자는 집수리 정보 사이트(suriwiki.com)를 운영합니다. 두 질의 결과에 판매자 사이트는 나오지 않았고, 나왔다면 분석 대상에서 뺐을 것입니다. 로그인 영역, robots.txt가 막은 경로, 봇 확인 화면은 보지 않았습니다. 다른 업체의 상호·전화번호·주소·리뷰는 수집하지 않았고, 커뮤니티 닉네임은 표에서 [작성자]로 가렸습니다.

## 10. 출처 링크

아래 목록은 이 보고서의 값을 다시 확인할 수 있는 주소입니다. robots.txt 7개, sitemap 23개, 홈 4개, 샘플 글 80편, 검색 결과 URL 3개, 합계 117개입니다.

### robots.txt (7)

1. https://miso.kr/robots.txt
2. https://glasswallet.com/robots.txt
3. https://soomgo.com/robots.txt
4. https://bokduckbbang.com/robots.txt
5. https://weolbu.com/robots.txt
6. https://www.daangn.com/robots.txt
7. https://www.teamblind.com/robots.txt

### sitemap (23)

8. https://miso.kr/sitemap.xml
9. https://miso.kr/sitemap/services.xml
10. https://miso.kr/sitemap/blog.xml
11. https://miso.kr/sitemap/partners.xml
12. https://miso.kr/sitemap/ai-articles/1.xml
13. https://miso.kr/sitemap/ai-articles/2.xml
14. https://miso.kr/sitemap/ai-articles/3.xml
15. https://miso.kr/sitemap/ai-articles/4.xml
16. https://miso.kr/sitemap/ai-articles/5.xml
17. https://miso.kr/sitemap/ai-articles/6.xml
18. https://miso.kr/sitemap/ai-articles/7.xml
19. https://miso.kr/sitemap/ai-articles/8.xml
20. https://miso.kr/sitemap/ai-articles/9.xml
21. https://miso.kr/sitemap/ai-articles/10.xml
22. https://miso.kr/sitemap/ai-articles/11.xml
23. https://glasswallet.com/sitemap-index.xml
24. https://glasswallet.com/sitemap-0.xml
25. https://bokduckbbang.com/sitemap.xml
26. https://weolbu.com/sitemap.xml
27. https://weolbu.com/sitemaps/default
28. https://weolbu.com/community/sitemap/categories-0.xml
29. https://weolbu.com/community/sitemap/1.xml
30. https://weolbu.com/product/sitemap/1.xml

### 홈 (4)

31. https://miso.kr/
32. https://glasswallet.com/
33. https://bokduckbbang.com/
34. https://weolbu.com/

### 샘플 글 (80)

35. https://miso.kr/blog/thread/세종/누수-탐지-전문-공사-비용
36. https://miso.kr/blog/thread/성동구/누수-탐지-전문-공사-비용
37. https://miso.kr/blog/thread/안산시/바리스타-레슨-후기
38. https://miso.kr/blog/thread/라벨-인쇄-업체-고르기-꿀팁
39. https://miso.kr/blog/thread/은평구/에어컨-배관-교체-후기
40. https://miso.kr/blog/thread/영천/투룸-50평대-진드기-방역-업체-비용
41. https://miso.kr/blog/thread/이천시/예물-후기
42. https://miso.kr/blog/thread/광진구/구축-25평-개미-방역-업체-비용
43. https://miso.kr/blog/thread/여수/구축-입주청소-업체-순위
44. https://miso.kr/blog/thread/군산/전문-출장-용접-시공-비용
45. https://miso.kr/blog/thread/동대문구/가정집-15평-벼룩-방역-업체-비용
46. https://miso.kr/blog/thread/칸반-보드-만들기-순서
47. https://miso.kr/blog/thread/부산/오피스텔-방충망-교체-후기
48. https://miso.kr/blog/thread/경주/호신술-개인-전문-강습-비용
49. https://miso.kr/blog/thread/매수인-협상-꿀팁
50. https://miso.kr/blog/thread/통영/전문-비서-양성-교육-비용
51. https://miso.kr/blog/thread/용인시/에어컨-설치-이전-철거-비용
52. https://miso.kr/blog/thread/아산/신축-10평-벌레-방역-업체-비용
53. https://miso.kr/blog/thread/사회복지사-1급-독학-꿀팁
54. https://miso.kr/blog/thread/댄스-공연-계약-주의사항
55. https://glasswallet.com/calculate/water-leak-repair-cost/leak-detection-cost
56. https://glasswallet.com/calculate/water-leak-repair-cost/apartment-ceiling-leak
57. https://glasswallet.com/calculate/milestone-age/gift-guide/
58. https://glasswallet.com/blog/gtq-certification-cost-guide/
59. https://glasswallet.com/calculate/waste-bag-cost/saving-tips/
60. https://glasswallet.com/blog/study-room-startup-cost-guide/
61. https://glasswallet.com/blog/clean-workplace-subsidy-guide/
62. https://glasswallet.com/blog/gimhae-airport-exchange-cost-guide/
63. https://glasswallet.com/blog/silver-one-don-price-guide/
64. https://glasswallet.com/calculate/oneday-car-insurance/
65. https://glasswallet.com/blog/disabled-medical-support-guide/
66. https://glasswallet.com/calculate/retirement-pension/db-vs-dc/
67. https://glasswallet.com/calculate/dividend-yield/reinvest/
68. https://glasswallet.com/blog/palisade-hybrid-cost-guide/
69. https://glasswallet.com/blog/overwork-death-workers-comp-guide/
70. https://glasswallet.com/blog/moving-in-registration-guide/
71. https://glasswallet.com/calculate/grave-mowing-cost/peak-season-booking/
72. https://glasswallet.com/blog/renault-korea-maintenance-cost-guide/
73. https://glasswallet.com/calculate/adsense-tax/vat-guide/
74. https://glasswallet.com/calculate/overtime-pay/extended-work/
75. https://bokduckbbang.com/blog/거주-중-발생한-누수로-아랫집에-피해가-생겼을-때-세입자-과실-유무-확인과-임대인-책임-범위-정리/
76. https://bokduckbbang.com/blog/부동산-직거래로-매매-계약을-진행할-때-계약금과-중도금을-매도인에게-직접-송금하기-불안할-때-사용하는-에스크로-서비스-활용법/
77. https://bokduckbbang.com/blog/신축-아파트-분양-전-학교-신설-및-배정-계획의-지연-우려를-관할-교육청의-지방교육재정-공시와-고시문으로-검증하는-방법/
78. https://bokduckbbang.com/blog/잔금일-당일-계좌이체와-열쇠-인수인계-체크리스트-2/
79. https://bokduckbbang.com/blog/건축물대장상-숙박시설로-분류된-생활형-숙박시설의-전입신고-제한-리스크와-임대차법-보호-범위-확인법/
80. https://bokduckbbang.com/blog/분양권-전매-제한과-절차-2/
81. https://bokduckbbang.com/blog/거주-중인-전셋집이-법원-경매로-넘어갔다는-통지서를-받았을-때-배당요구신청과-우선변제권-확보-순서/
82. https://bokduckbbang.com/blog/잔금-당일-매도인이-오지-않고-근저당-말소-서류만-전달했을-때-안전하게-진행하는-순서/
83. https://bokduckbbang.com/blog/다가구주택과-다세대주택-구분과-위험/
84. https://bokduckbbang.com/blog/근저당-채권최고액과-선순위-보증금의-합이-주택-가격의-임계점을-넘을-때-경매-낙찰가율을-대입해-보증금-회수-가능성-예측하는-법/
85. https://bokduckbbang.com/blog/임대차-계약-해지-통보-내용증명이-주소-불명이나-수취거절로-반송될-때-법원의-의사표시-공시송달-제도를-활용하는-절차/
86. https://bokduckbbang.com/blog/현관문에-가정용-보안-카메라나-스마트-초인종을-설치할-때-이웃집-사생활-침해-분쟁을-피하기-위한-각도-조절과-동의서-작성법/
87. https://bokduckbbang.com/blog/관리사무소가-없는-빌라나-단독주택을-직거래로-매매할-때-잔금일-당일-수도전기도시가스-요금-고지서를-기준으로-인수인계-정산안을-작성하는-방법/
88. https://bokduckbbang.com/blog/향후-우리-지역에-공급될-공공주택-분양-일정을-lh-청약플러스의-연간공급계획-메뉴를-통해-공식적으로-미리-확인하는-순서/
89. https://bokduckbbang.com/blog/내가-문의한-부동산과-매물을-가진-부동산이-다른-공동중개-상황에서-중개보수-청구-주체를-확인하고-매매나-임대차-조건-협상을-조율하는-요령/
90. https://bokduckbbang.com/blog/신생아-특례대출-신청-시-자산-심사-기준일과-부부-합산-자산-산정-시-주의할-감정평가액-반영-기준/
91. https://bokduckbbang.com/blog/구분소유적-공유관계에-있는-빌라-계약-시-등기부상-지분-표시와-실제-거주-호수의-일치를-증명하는-상호명의신탁-약정서-확인법/
92. https://bokduckbbang.com/blog/계약서-작성-후-임대인이나-임차인의-일방적인-변심으로-계약이-파기되었을-때-공인중개사-중개보수-지급-의무와-수수료-반환-여부-판단-기준/
93. https://bokduckbbang.com/blog/아파트-매수-후-셀프-소유권이전등기를-치를-때-은행에서-국민주택채권을-매입하고-할인-영수증을-챙기는-행정-절차/
94. https://bokduckbbang.com/blog/프리랜서-소득자가-주택담보대출을-신청하기-전-소득증빙자료가-부족할-때-건강보험료-납부액-기준의-추정-소득-산정-방식을-은행-지점에-문의하기-전-준비하는-요령/
95. https://weolbu.com/community/3548607
96. https://weolbu.com/community/3932906/플랫폼시티-vs-지정타-무엇이-진짜-힘인가호재룰루랄라7
97. https://weolbu.com/community/3955791/월부월배기초반-클라우드-웨이즈-서버-연결-문제-관련-질문드립니다
98. https://weolbu.com/community/3209689/지금이-적절한-매수-시기일까요
99. https://weolbu.com/community/4349196/물은-99도가-아니라-100도에서-끓습니다주니유니맘2
100. https://weolbu.com/community/1463258/애나킹-82-라즈베리-튜터님-투자-코칭-후기
101. https://weolbu.com/community/527728/따라만-하면-2억-벌-수-있다-수도권-부동산-확실하게-정복하는-5가지-기준
102. https://weolbu.com/community/4310136/wealth-building-tips
103. https://weolbu.com/community/236314/전세-1등으로-빼는-장모님에게-오늘도-투자와-인생을-배웁니다-진심을담아서
104. https://weolbu.com/community/3155674/걱정과-불안이-넘쳐나요-ㅜㅜㅜㅜ
105. https://weolbu.com/community/1985806/부동산-투자-전략을-어떻게-가야할지-너무-고민이됩니다
106. https://weolbu.com/community/3988544/각인
107. https://weolbu.com/community/3409853/겁도-없이-혼자-분위기-임장-다녀온-우당탕탕-후기
108. https://weolbu.com/community/1475513/빠른-길-찾아-단지임장-중이신가요-후바이
109. https://weolbu.com/community/3151866/이즈웰콩-지방-광역시에-투자한-1호기가-100-올랐습니다
110. https://weolbu.com/community/93125/10년-가까이-된-계속-청약통장-유지해야-할까요
111. https://weolbu.com/community/1203557/아디다스-울트라부스트-품절인데-대체-신발-아시는분
112. https://weolbu.com/community/2915198/지금-힘든-당신에게-쉼도-전략입니다-뽀오뇨
113. https://weolbu.com/community/3622727/애드센스-승인글-주제-및-이미지-문의-월부월백-기초반-왕초보도-월100-블로그-만드는-첫-시작
114. https://weolbu.com/community/3673748/예고-없이-찾아온-기회-지방-광역시-RR-물건에-투자했습니다-시드s

### 검색 결과 URL — soomgo.com 원문 미조회 (3)

115. https://soomgo.com/a.경북-경산시/누수-탐지
116. https://soomgo.com/local-recommend/인천-남동구/누수-탐지
117. https://soomgo.com/portfolio/detail/693765ced433e1afc3d9e52f

합계 117개. 샘플 글 80편의 측정값과 조회 시각은 `sample-pages.csv`에 있습니다.
