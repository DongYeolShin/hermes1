---
name: doctor
description: team-harness 설치 상태(폴더 구조, 에이전트, Agent Teams, 개발 DB 접속 정보와 클라이언트, hook 동작)를 점검한다.
disable-model-invocation: true
---

team-harness 설치 상태를 점검합니다.
스크립트 파일을 미리 열어 보거나 검색하지 말고 아래 명령을 바로 실행합니다. 필요한 정보는 실행 결과에 모두 나옵니다.

1. 실행합니다.

   ```
   node "${CLAUDE_SKILL_DIR}/../../scripts/doctor.mjs"
   ```

2. ✗ 항목은 → 뒤의 해결 방법과 함께 우선순위대로 정리해 알려줍니다. `!` 항목은 경고로 덧붙입니다.
3. 보호 파일(`.claude/harness/**`, `.claude/settings*.json`, `.claude/agents/**`)을 고쳐야 하는 해결책이면 직접 고치지 말고 무엇을 바꿀지 구체적으로 제안합니다.
4. 모두 ✓이면 `/team-harness:feature <요청>`으로 시작할 수 있다고 알려줍니다.
