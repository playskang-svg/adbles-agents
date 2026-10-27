## 대기

- [ ] Threads API 토큰 발급 (ego-browser, 데스크톱 모드에서 처리)
  - Meta 개발자 앱 생성 → Threads 사용 사례 추가(권한: threads_basic, threads_content_publish)
  - @specialyjounsai 를 앱의 Threads 테스터로 등록하고 수락
  - 장기 토큰 발급 → .env 의 THREADS_TOKEN 에 저장 (토큰 값은 저장소·로그에 남기지 않는다)
  - 로그인·2단계 인증·수락 확인 화면은 사용자가 직접 처리
- [ ] Threads 토큰 60일 갱신 일정 등록 (만료 전 갱신, 안 하면 게시가 조용히 멈춘다)
- [ ] 유입 도메인 확인: pinda.kr 인지 pina.kr 인지 (현재 에이전트·설정은 pinda.kr)

## 완료
