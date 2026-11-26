---
name: init
description: 현재 프로젝트에 team-harness(에이전트 팀 + 품질 게이트)를 설치한다. 프로젝트 구조를 감지해 설정·에이전트·도메인 가이드를 만든다.
argument-hint: "[--domain generic|shop] [--backend 폴더] [--frontend 폴더] [--lead-default] [--force]"
disable-model-invocation: true
---

프로젝트에 team-harness를 설치합니다.
스크립트 파일을 미리 열어 보거나 검색하지 말고 아래 명령을 바로 실행합니다. 필요한 정보는 실행 결과에 모두 나옵니다.

1. 프로젝트 루트에서 설치 스크립트를 실행합니다.

   ```
   node "${CLAUDE_SKILL_DIR}/../../scripts/init.mjs" $ARGUMENTS
   ```

   옵션 의미: `--domain` 도메인 팩(기본 generic, 쇼핑몰은 shop), `--backend`/`--frontend` 감지 대신 폴더 직접 지정, `--lead-default` 이 프로젝트의 기본 에이전트를 팀장으로, `--force` 기존 설정·에이전트 덮어쓰기.

2. 출력의 [감지] 결과를 표로 정리해 보여주고 맞는지 사용자에게 확인받습니다. 백엔드·프론트 폴더가 틀렸으면 `--backend`/`--frontend`와 `--force`를 붙여 다시 실행하자고 제안합니다(에이전트 파일까지 함께 맞춰집니다). 그 밖의 항목은 `.claude/harness/config.json`의 어느 키를 고치면 되는지 알려주고, 보호 파일이라 사용자에게 맡깁니다.

3. 출력의 [다음 단계]를 그대로 안내합니다. `!` 경고가 있으면 가장 먼저 알립니다.

4. 설정 변경은 새 세션에서 확실히 적용되므로 Claude Code를 다시 열고 `/team-harness:doctor`를 실행하라고 안내합니다.
