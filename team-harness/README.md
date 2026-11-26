# team-harness

역할별 에이전트 팀(팀장·기획자·DBA·백엔드·프론트·QA)과 Hooks 품질 게이트를 **어느 프로젝트에나 명령 하나로** 설치하는 Claude Code 플러그인입니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `/team-harness:init [--domain shop] [--lead-default] [--force]` | 프로젝트 구조를 감지해 설정·에이전트·도메인 가이드 설치 |
| `/team-harness:doctor` | 폴더·에이전트·Agent Teams·개발 DB·hook 동작 점검 |
| `/team-harness:feature <요청>` | 에이전트 팀으로 기능 개발 시작 |

## 구조

```
플러그인 (한 번 설치, 모든 프로젝트 공통)        프로젝트 (/team-harness:init 이 생성)
├── hooks/hooks.json  ← 게이트 등록              .claude/
├── scripts/          ← 게이트 로직              ├── harness/
│   guard-bash, guard-files, role-scope,         │   ├── config.json   경로·명령·역할·DB·규칙
│   db-guard, check-domain-rules,                │   ├── domain.md     도메인 지식 (팀원이 읽음)
│   quality-gate, task-gate, init, doctor        │   ├── db.mjs        개발 DB 진입점
├── templates/                                   │   └── state/        작업 기록 (gitignore)
│   ├── agents/   ← 역할 정의 원본               ├── agents/           역할 정의 (프로젝트별 수정 가능)
│   └── domains/  ← 도메인 팩 (generic, shop)    ├── settings.json     Agent Teams 활성화 (병합)
└── skills/       ← init, doctor, feature        └── settings.local.json  개발 DB 접속 정보 (직접 작성)
```

- 하네스 설정(`.claude/harness/config.json`)이 없는 프로젝트에서는 모든 hook이 아무것도 하지 않습니다. 플러그인을 켜 둬도 다른 프로젝트에 영향이 없습니다.
- 감지하는 것: 백엔드 폴더(backend/server/api/app/루트), Gradle/Maven, 프론트 폴더(frontend/client/web/ui/apps/web)와 스택, DB(PostgreSQL/Oracle/MySQL), Flyway 빌드 플러그인.

## 프론트 스택 프로필

package.json 의존성으로 스택을 고르고, 게이트 명령·코드 규칙·프론트 에이전트 지침을 스택에 맞춥니다.

| | Next.js | React |
|---|---|---|
| 린트 게이트 | lint 스크립트, 단 `next lint`면 `npx eslint .`로 대체(Next 16에서 제거됨) | lint 스크립트 또는 `npx eslint .` |
| 타입 게이트 | `npx next typegen && npx tsc --noEmit` (15.5+) | `npx tsc --noEmit` |
| 추가 코드 규칙 | `NEXT_PUBLIC_` 비밀 노출, 클라이언트 컴포넌트의 서버 env 사용 | - |
| 에이전트 지침 | Server/Client 경계, BFF는 얇게, httpOnly 쿠키, 캐시 전략, 서버 측 목 API | MSW 또는 클라이언트 레이어 목 |

스택 지침 원본은 `templates/frontend/<스택>.md`입니다. 새 스택(Vue 등)은 파일을 추가하고 init의 감지 조건에 한 줄 더하면 됩니다.

## 흐름

```
[기획] → [승인] ─┬─ [DB] dba ──────── [BE] backend ─┐
                 ├─ [FE] frontend (목 API) ─────────┼─ [FE] 실제 연동 ─┐
                 └─ [QA] 시나리오 ───────────────────┴──────────────────┴─ [QA] 통합 검증
```

## 게이트

| hook | 시점 | 내용 |
|---|---|---|
| guard-bash | Bash 실행 전 | force push, reset --hard, DROP/TRUNCATE, flyway clean, 산출물 외 재귀 삭제 등 차단 |
| db-guard | Bash 실행 전 | DB는 db.mjs로만, 마이그레이션·쓰기 SQL은 지정 역할만 |
| guard-files | 파일 수정 전 | 보호 파일, 커밋·적용된 마이그레이션, 비밀값 차단 |
| role-scope | 파일 수정 전 | 에이전트 타입별 수정 범위 |
| check-domain-rules | 파일 수정 후 | config의 domainRules 위반 피드백 |
| task-gate | 작업 완료 시 | [BE]/[FE] 작업은 테스트·검사 통과해야 완료 |
| quality-gate | 응답 종료 시 | 이번 턴에 바뀐 영역의 검사, 실패하면 종료 차단 |

## 도메인 팩 추가

`templates/domains/<이름>.md`(역할별 섹션: 공통/기획/DBA/백엔드/프론트/QA)와 선택적으로 `<이름>.rules.json`(domainRules, secretPatterns)을 추가하면 `--domain <이름>`으로 쓸 수 있습니다.

## 개발 DB 접속 정보 (.env 한 곳)

`<백엔드>/.env` 에 세 줄만 적으면 Spring Boot 앱과 하네스(db.mjs)가 같이 씁니다.

```
DB_URL=jdbc:postgresql://<서버>:5432/<DB명>
DB_USERNAME=<사용자>
DB_PASSWORD=<비밀번호>
```

- db.mjs 는 이 값으로 Flyway용(`FLYWAY_URL` 등)·psql용 주소를 자동으로 만듭니다(비밀번호 특수문자 자동 인코딩).
- Spring Boot 가 읽게 하려면 `application-local.yml` 에 `spring.config.import: optional:file:.env[.properties]` 를 넣습니다. 공통 `application.yml` 에 넣으면 테스트도 이 DB에 붙으니 피하세요.
- `.env` 는 하네스가 보호 파일로 막아 Claude가 쓰지 못합니다. `.env.example` 을 복사해 직접 채우세요.

## Flyway 빌드 플러그인 (개발 DB 연동 시)

Gradle 예시. 버전은 프로젝트의 Spring Boot가 관리하는 Flyway 버전에 맞추고, DB 모듈은 DB에 맞게 바꿉니다(`flyway-database-postgresql` / `flyway-database-oracle` / `flyway-mysql`).

```groovy
buildscript {
    dependencies { classpath "org.flywaydb:flyway-database-postgresql:<Flyway 버전>" }
}
plugins { id "org.flywaydb.flyway" version "<Flyway 버전>" }
flyway {
    url = System.getenv("FLYWAY_URL")          // db.mjs 가 .env 의 DB_URL 로 채워 줌
    user = System.getenv("FLYWAY_USER")
    password = System.getenv("FLYWAY_PASSWORD")
    locations = ["filesystem:src/main/resources/db/migration"]
    cleanDisabled = true
}
```

## 개발·테스트

```
node scripts/test-hooks.mjs          # 임시 프로젝트로 init + 모든 hook 검증
claude --plugin-dir ./team-harness   # 설치 없이 로컬에서 플러그인 로드
```

## 알려진 제약

- Agent Teams는 실험 기능이며 팀원 수만큼 토큰을 씁니다. Windows에서는 in-process 모드로 동작합니다.
- 팀원에게는 에이전트 파일의 frontmatter hook이 적용되지 않아 역할 경계를 플러그인 hook(agent_type 기준)으로 강제합니다. 팀원의 hook 입력에 agent_type이 없으면 역할 경계는 통과 처리되므로 첫 사용 때 확인하세요.
- 하네스는 Claude가 실행하는 명령까지만 통제합니다. 개발 DB 계정의 권한 범위를 최소로 두는 것이 마지막 방어선입니다.
