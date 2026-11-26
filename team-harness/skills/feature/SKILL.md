---
name: feature
description: 에이전트 팀으로 기능을 개발한다. 기획 → 승인 → DB·프론트·QA 시나리오 병렬 → 백엔드 → 통합 검증.
argument-hint: "[기능 요청]"
disable-model-invocation: true
---

이번 요청은 에이전트 팀으로 진행합니다. 당신은 팀장입니다.

## 사전 확인
- `.claude/harness/config.json`이 없으면 중단하고 `/team-harness:init`을 먼저 실행하라고 안내합니다.
- `.claude/agents/tech-lead.md`를 읽고, 그 지침(팀 구성, 작업 의존성, 승인 게이트, 재작업, 마무리)을 그대로 따릅니다. 이미 tech-lead로 실행 중이면 다시 읽지 않아도 됩니다.
- `.claude/harness/domain.md`의 "공통" 섹션을 읽어 도메인 맥락을 파악합니다.

## 팀장으로서의 원칙
- 이 세션이 코드를 편집할 수 있더라도 직접 구현하지 않습니다. 팀원에게 맡기고 기다립니다.
- 팀원은 반드시 이름을 붙여 Agent Teams 팀원으로 띄우고, 에이전트 타입은 `.claude/agents/`의 정의(planner, dba, backend-dev, frontend-dev, qa-tester)를 씁니다.
- 작은 요청이면 팀 전체를 띄우지 말고 필요한 팀원만 쓰거나 팀 없이 처리하겠다고 사용자에게 제안합니다.

## 기능 요청
$ARGUMENTS
