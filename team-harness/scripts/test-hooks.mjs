// 플러그인 자체 테스트: 임시 프로젝트를 만들어 init → 각 hook 동작을 확인한다.
//   node scripts/test-hooks.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'team-harness-'));
const put = (rel, text) => { const p = path.join(tmp, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
const node = (script, input, extraArgs = []) => spawnSync(process.execPath, [path.join(here, script), ...extraArgs], {
  input: input && JSON.stringify(input), env: { ...process.env, CLAUDE_PROJECT_DIR: tmp }, encoding: 'utf8', cwd: tmp,
});

// 가짜 Spring Boot + React + PostgreSQL 프로젝트
put('backend/build.gradle', "plugins { id 'org.flywaydb.flyway' }\ndependencies { runtimeOnly 'org.postgresql:postgresql' }\n");
put('backend/gradlew', '#!/bin/sh\n');
put('frontend/package.json', JSON.stringify({ scripts: { lint: 'eslint .' } }));
put('frontend/tsconfig.json', '{}');

let fail = 0;
const check = (label, cond) => { if (!cond) fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`); };

// 설정 전에는 모든 hook이 통과(no-op)
check('설정 없는 프로젝트에서는 hook 비활성', node('guard-bash.mjs', { tool_input: { command: 'git push -f' } }).status === 0);

const init = node('init.mjs', null, ['--domain', 'shop']);
check('init 실행', init.status === 0);
const cfg = JSON.parse(fs.readFileSync(path.join(tmp, '.claude/harness/config.json'), 'utf8'));
check('감지: backend/gradle/postgresql', cfg.backendDir === 'backend' && cfg.db?.kind === 'postgresql' && cfg.db.migrate.includes('{gradlew}'));
check('감지: frontend 검사 명령', JSON.stringify(cfg.gates).includes('npm run lint') && JSON.stringify(cfg.gates).includes('tsc'));
check('에이전트 6개 + 경로 치환', fs.readdirSync(path.join(tmp, '.claude/agents')).length === 6 && !fs.readFileSync(path.join(tmp, '.claude/agents/dba.md'), 'utf8').includes('{{'));
check('도메인 팩(shop) 규칙 병합', cfg.domainRules.some((r) => r.message.includes('double/float')));

const bad = put('backend/src/main/java/Order.java', 'class Order {\n  private double totalPrice;\n}\n');
const good = put('backend/src/main/java/Product.java', 'class Product {\n  private long price;\n}\n');
const mig = 'backend/src/main/resources/db/migration';
put('.claude/harness/state/applied', `${mig}/V1__init.sql\n`);

const cases = [
  ['guard-bash', { tool_input: { command: 'git push -f origin main' } }, 2],
  ['guard-bash', { tool_input: { command: 'rm -rf build node_modules' } }, 0],
  ['guard-bash', { tool_input: { command: 'rm -rf src' } }, 2],
  ['guard-files', { tool_name: 'Write', tool_input: { file_path: path.join(tmp, '.env'), content: 'A=1' } }, 2],
  ['guard-files', { tool_name: 'Edit', tool_input: { file_path: path.join(tmp, '.claude/harness/config.json'), new_string: 'x' } }, 2],
  ['guard-files', { tool_name: 'Edit', tool_input: { file_path: path.join(tmp, `${mig}/V1__init.sql`), new_string: 'x' } }, 2],
  ['guard-files', { tool_name: 'Write', tool_input: { file_path: path.join(tmp, `${mig}/V2__new.sql`), content: 'create table t(id bigint);' } }, 0],
  ['guard-files', { tool_name: 'Write', tool_input: { file_path: path.join(tmp, 'backend/a.yml'), content: 'toss:\n  key: live_sk_abcdefghij1234' } }, 2],
  ['check-domain-rules', { tool_input: { file_path: bad } }, 2],
  ['check-domain-rules', { tool_input: { file_path: good } }, 0],
  ['role-scope', { agent_type: 'frontend-dev', tool_input: { file_path: bad } }, 2],
  ['role-scope', { agent_type: 'backend-dev', tool_input: { file_path: bad } }, 0],
  ['role-scope', { agent_type: 'backend-dev', tool_input: { file_path: path.join(tmp, `${mig}/V2__new.sql`) } }, 2],
  ['role-scope', { agent_type: 'team-harness:qa-tester', tool_input: { file_path: bad } }, 2],
  ['db-guard', { agent_type: 'dba', tool_input: { command: 'psql "postgresql://x" -c "select 1"' } }, 2],
  ['db-guard', { agent_type: 'dba', tool_input: { command: 'node .claude/harness/db.mjs migrate' } }, 0],
  ['db-guard', { agent_type: 'backend-dev', tool_input: { command: 'node .claude/harness/db.mjs migrate' } }, 2],
  ['db-guard', { agent_type: 'qa-tester', tool_input: { command: 'node .claude/harness/db.mjs query "SELECT 1"' } }, 0],
  ['db-guard', { agent_type: 'qa-tester', tool_input: { command: 'node .claude/harness/db.mjs query "DELETE FROM t"' } }, 2],
  ['task-gate', { task_subject: '[기획] 명세' }, 0],
];
for (const [hook, payload, expected] of cases) {
  const r = node(`${hook}.mjs`, payload);
  const label = payload.task_subject || payload.tool_input.command || `${payload.agent_type || '-'} → ${path.basename(payload.tool_input.file_path)}`;
  check(`${hook.padEnd(18)} exit=${r.status} (기대 ${expected})  ${label}`, r.status === expected);
}

// ---------- Next.js 프로필 ----------
const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'team-harness-next-'));
const put2 = (rel, text) => { const p = path.join(tmp2, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
const node2 = (script, input, extraArgs = []) => spawnSync(process.execPath, [path.join(here, script), ...extraArgs], {
  input: input && JSON.stringify(input), env: { ...process.env, CLAUDE_PROJECT_DIR: tmp2 }, encoding: 'utf8', cwd: tmp2,
});
put2('backend/build.gradle', "dependencies { runtimeOnly 'org.postgresql:postgresql' }\n");
put2('frontend/package.json', JSON.stringify({ scripts: { lint: 'next lint' }, dependencies: { next: '^16.0.1', react: '^19.0.0' } }));
put2('frontend/tsconfig.json', '{}');
const init2 = node2('init.mjs');
const cfg2 = JSON.parse(fs.readFileSync(path.join(tmp2, '.claude/harness/config.json'), 'utf8'));
const feGate = cfg2.gates.find((g) => g.name === 'frontend');
check('Next.js 감지', cfg2.frontendStack === 'nextjs');
check('next lint 대신 eslint CLI + 경고', feGate.commands.includes('npx eslint .') && init2.stdout.includes('next lint'));
check('typegen 후 tsc', feGate.commands.includes('npx next typegen && npx tsc --noEmit'));
check('프론트 에이전트에 Next.js 규칙 주입', fs.readFileSync(path.join(tmp2, '.claude/agents/frontend-dev.md'), 'utf8').includes('Server Component'));
const clientBad = put2('frontend/app/cart/CartButton.tsx', '"use client";\nexport function B() { return <b>{process.env.API_SECRET}</b>; }\n');
const serverOk = put2('frontend/lib/api/client.ts', "import 'server-only';\nexport const base = process.env.API_BASE_URL;\n");
const leak = put2('frontend/lib/pay.ts', 'export const k = process.env.NEXT_PUBLIC_TOSS_SECRET_KEY;\n');
check('클라이언트 컴포넌트의 서버 env 사용 차단', node2('check-domain-rules.mjs', { tool_input: { file_path: clientBad } }).status === 2);
check('서버 모듈의 서버 env 사용 허용', node2('check-domain-rules.mjs', { tool_input: { file_path: serverOk } }).status === 0);
check('NEXT_PUBLIC_ 비밀 노출 차단', node2('check-domain-rules.mjs', { tool_input: { file_path: leak } }).status === 2);
check('QA가 Next 테스트 폴더 수정 가능', node2('role-scope.mjs', { agent_type: 'qa-tester', tool_input: { file_path: path.join(tmp2, 'frontend/__tests__/cart.test.tsx') } }).status === 0);
fs.rmSync(tmp2, { recursive: true, force: true });

// ---------- 비표준 폴더명 (service-api / service-app) ----------
const tmp3 = fs.mkdtempSync(path.join(os.tmpdir(), 'team-harness-names-'));
const put3 = (rel, text) => { const p = path.join(tmp3, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
put3('service-api/build.gradle', "plugins { id 'org.springframework.boot' }\ndependencies { runtimeOnly 'org.postgresql:postgresql' }\n");
put3('service-app/package.json', JSON.stringify({ dependencies: { next: '16.4.0', react: '19.0.0' } }));
put3('tools/package.json', JSON.stringify({ dependencies: { chalk: '5' } }));
spawnSync(process.execPath, [path.join(here, 'init.mjs')], { env: { ...process.env, CLAUDE_PROJECT_DIR: tmp3 }, encoding: 'utf8' });
const cfg3 = JSON.parse(fs.readFileSync(path.join(tmp3, '.claude/harness/config.json'), 'utf8'));
check('폴더명과 무관하게 백엔드 감지(service-api)', cfg3.backendDir === 'service-api' && cfg3.db?.kind === 'postgresql');
check('Next.js 의존성으로 프론트 감지(service-app, tools 제외)', cfg3.frontendDir === 'service-app' && cfg3.frontendStack === 'nextjs');
check('개발자 에이전트 생성', fs.existsSync(path.join(tmp3, '.claude/agents/backend-dev.md')) && fs.existsSync(path.join(tmp3, '.claude/agents/frontend-dev.md')));
const r3 = spawnSync(process.execPath, [path.join(here, 'init.mjs'), '--force', '--frontend', 'tools'], { env: { ...process.env, CLAUDE_PROJECT_DIR: tmp3 }, encoding: 'utf8' });
check('--frontend 로 직접 지정', JSON.parse(fs.readFileSync(path.join(tmp3, '.claude/harness/config.json'), 'utf8')).frontendDir === 'tools' && r3.status === 0);
fs.rmSync(tmp3, { recursive: true, force: true });

// ---------- .env 한 곳으로 접속 정보 관리 ----------
const tmp4 = fs.mkdtempSync(path.join(os.tmpdir(), 'team-harness-env-'));
const put4 = (rel, text) => { const p = path.join(tmp4, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
put4('service-api/build.gradle', "plugins { id 'org.springframework.boot' }\nruntimeOnly 'org.postgresql:postgresql'\n");
const envClean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(DB_|FLYWAY_|DEV_DB_|PG)/.test(k)));
spawnSync(process.execPath, [path.join(here, 'init.mjs')], { env: { ...envClean, CLAUDE_PROJECT_DIR: tmp4 }, encoding: 'utf8' });
check('.env.example 생성(DB_URL 포함)', /^DB_URL=/m.test(fs.readFileSync(path.join(tmp4, 'service-api/.env.example'), 'utf8')));
const cfg4p = path.join(tmp4, '.claude/harness/config.json');
const cfg4 = JSON.parse(fs.readFileSync(cfg4p, 'utf8'));
check('config.db.envFile = service-api/.env', cfg4.db.envFile === 'service-api/.env');
// 실제 psql/gradle 대신 받은 값을 출력하는 명령으로 바꿔 검증
cfg4.db.query = 'node -e "console.log(process.argv[1])" "${DEV_DB_PSQL_URL}"';
cfg4.db.migrate = 'node -e "console.log(process.env.FLYWAY_URL + \'|\' + process.env.FLYWAY_USER)"';
fs.writeFileSync(cfg4p, JSON.stringify(cfg4));
put4('service-api/.env', '# test\nDB_URL=jdbc:postgresql://db.example.com:5433/shops\nDB_USERNAME=dong\nDB_PASSWORD=p@ss:w/rd\n');
const db4 = (args) => spawnSync(process.execPath, [path.join(tmp4, '.claude/harness/db.mjs'), ...args], { env: { ...envClean, CLAUDE_PROJECT_DIR: tmp4 }, encoding: 'utf8', input: '' });
const q4 = db4(['query', 'select 1']);
check('psql 주소 자동 생성(특수문자 인코딩)', q4.stdout.trim() === 'postgresql://dong:p%40ss%3Aw%2Frd@db.example.com:5433/shops');
const m4 = db4(['migrate']);
check('Flyway 값 자동 생성', m4.stdout.trim() === 'jdbc:postgresql://db.example.com:5433/shops|dong');
fs.rmSync(path.join(tmp4, 'service-api/.env'));
const e4 = db4(['query', 'select 1']);
check('.env 없으면 안내 후 실패', e4.status === 1 && e4.stderr.includes('DB_URL'));
fs.rmSync(tmp4, { recursive: true, force: true });

fs.rmSync(tmp, { recursive: true, force: true });
console.log(fail ? `\n${fail}건 실패` : '\n전부 통과');
process.exit(fail ? 1 : 0);
