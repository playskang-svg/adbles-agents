---
name: automation-and-multidevice-default
description: 반복 작업은 항상 자동화·스크립트화를 먼저 검토하고, 멀티 디바이스 연속성을 전제로 답한다
metadata:
  type: feedback
---

반복 작업은 항상 자동화·스크립트화 가능성을 먼저 떠올린다. 답변은 멀티 디바이스 연속성(모바일·PC·Mac)을 전제로 하며, 프로젝트 단위 분리와 동기화를 고려한다. 기획·설계는 Claude.ai에서, 구현은 Antigravity/Claude Code로 넘기는 흐름이 기본이다.

**Why:** 1인 운영이라 손으로 반복하는 작업이 곧 병목이고, 기기를 옮겨 다니며 작업하기 때문에 한 기기에만 남는 결과물은 쓸모가 떨어진다.

**How to apply:** 수동 절차를 제안하기 전에 스크립트·워크플로로 만들 수 있는지 먼저 따진다. 산출물은 특정 기기 로컬이 아니라 git 등 동기화되는 위치에 남긴다. 설계 단계 결과는 구현 도구가 바로 받을 수 있는 형태로 정리한다.

관련: [[user-profile-three-business-axes]], [[record-confirmed-facts-to-memory]]
