// /team-harness:doctor — 설치 상태 점검 (Claude Code 세션 안에서 실행해야 env가 보임)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { loadDotEnv, deriveDbEnv } from './_lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const out = [];
let bad = 0;
const ok = (m) => out.push(`  ✓ ${m}`);
const ng = (m, fix) => { bad++; out.push(`  ✗ ${m}${fix ? `\n      → ${fix}` : ''}`); };
const warn = (m) => out.push(`  ! ${m}`);
const has = (bin) => spawnSync(process.platform === 'win32' ? 'where' : 'which', [bin], { encoding: 'utf8' }).status === 0;

const cfgPath = path.join(root, '.claude', 'harness', 'config.json');
if (!fs.existsSync(cfgPath)) { console.log('✗ 하네스가 설치되지 않았습니다 → /team-harness:init'); process.exit(0); }
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));

out.push('[환경]');
const major = Number(process.versions.node.split('.')[0]);
major >= 18 ? ok(`Node ${process.versions.node}`) : ng(`Node ${process.versions.node}`, 'Node 18 이상 필요');
spawnSync('git', ['rev-parse'], { cwd: root }).status === 0 ? ok('git 저장소') : warn('git 저장소가 아님 → 커밋된 마이그레이션 보호가 동작하지 않음');
process.env.CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS === '1' ? ok('Agent Teams 활성화') : ng('Agent Teams 비활성', 'Claude Code를 새로 열거나 settings.json env 확인');

out.push('[구조]');
for (const g of cfg.gates || []) {
  fs.existsSync(path.join(root, g.dir)) ? ok(`${g.name} 폴더: ${g.dir}`) : ng(`${g.name} 폴더 없음: ${g.dir}`, 'config.json의 gates/roles 경로 수정');
  const w = g.commands.join(' ');
  if (w.includes('{gradlew}') && !fs.existsSync(path.join(root, g.dir, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew'))) ng(`${g.dir}에 Gradle Wrapper 없음`, 'gradle wrapper 생성');
  if (w.includes('{mvnw}') && !fs.existsSync(path.join(root, g.dir, process.platform === 'win32' ? 'mvnw.cmd' : 'mvnw'))) ng(`${g.dir}에 Maven Wrapper 없음`, 'mvn wrapper:wrapper');
}
for (const a of ['tech-lead', 'planner', 'qa-tester']) {
  fs.existsSync(path.join(root, '.claude', 'agents', `${a}.md`)) ? ok(`에이전트 ${a}`) : ng(`에이전트 ${a} 없음`, '/team-harness:init --force');
}
fs.existsSync(path.join(root, '.claude', 'harness', 'domain.md')) ? ok('도메인 가이드') : ng('domain.md 없음', '/team-harness:init');

const settings = (() => { try { return JSON.parse(fs.readFileSync(path.join(root, '.claude', 'settings.json'), 'utf8')); } catch { return {}; } })();
if (JSON.stringify(settings.hooks || {}).includes('.claude/hooks/')) warn('settings.json에 예전 .claude/hooks/ hook이 있음 → 플러그인 hook과 이중 실행, 지우세요');

if (cfg.db) {
  out.push(`[개발 DB: ${cfg.db.kind}]`);
  const loaded = loadDotEnv(root, [cfg.db.envFile, cfg.db.dir && cfg.db.dir !== '.' ? `${cfg.db.dir}/.env` : null, '.env']);
  deriveDbEnv();
  loaded.length ? ok(`접속 정보 파일: ${loaded.join(', ')}`) : ng(`접속 정보 파일 없음 (${cfg.db.envFile || '.env'})`, `${(cfg.db.envFile || '.env')}.example 을 .env 로 복사해 DB_URL·DB_USERNAME·DB_PASSWORD 입력`);
  const vars = [...new Set([...(cfg.db.query.match(/\$\{(\w+)\}/g) || []).map((v) => v.slice(2, -1)), 'FLYWAY_URL', 'FLYWAY_USER', 'FLYWAY_PASSWORD'])];
  for (const v of vars) process.env[v] ? ok(`접속 정보 ${v}`) : ng(`접속 정보 ${v} 없음`, `${cfg.db.envFile || '.env'} 에 DB_URL·DB_USERNAME·DB_PASSWORD 확인`);
  const client = cfg.db.query.trim().split(/\s+/)[0];
  has(client) ? ok(`DB 클라이언트 ${client}`) : ng(`DB 클라이언트 ${client} 없음`, `${client} 설치 후 PATH 등록`);
  const bf = ['build.gradle', 'build.gradle.kts', 'pom.xml'].map((f) => path.join(root, cfg.db.dir, f)).filter(fs.existsSync).map((f) => fs.readFileSync(f, 'utf8')).join('');
  /org\.flywaydb\.flyway|flyway-maven-plugin/.test(bf) ? ok('Flyway 빌드 플러그인') : ng('Flyway 빌드 플러그인 없음', 'README의 Flyway 설정 블록 추가');
}

out.push('[hook 자체 테스트]');
const t = spawnSync(process.execPath, [path.join(here, 'test-hooks.mjs')], { encoding: 'utf8' });
t.status === 0 ? ok('전부 통과') : ng('실패가 있음', t.stdout.split('\n').filter((l) => l.startsWith('FAIL')).join(' / '));

console.log(['== team-harness 점검 ==', ...out, '', bad ? `문제 ${bad}건` : '문제 없음'].join('\n'));
