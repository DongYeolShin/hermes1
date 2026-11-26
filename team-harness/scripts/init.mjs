// /team-harness:init 이 실행하는 설치 스크립트
// 사용: node init.mjs [--domain generic|shop] [--backend <폴더>] [--frontend <폴더>] [--lead-default] [--force]
// 프로젝트 구조를 감지해 .claude/harness, .claude/agents, settings, .gitignore 를 준비한다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const plugin = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const args = process.argv.slice(2);
const opt = (name) => args.includes(name);
const di = args.indexOf('--domain');
const domain = di >= 0 && args[di + 1] ? args[di + 1] : 'generic';
const force = opt('--force');
const log = [];
const exists = (p) => fs.existsSync(path.join(root, p));
const read = (p) => (exists(p) ? fs.readFileSync(path.join(root, p), 'utf8') : '');
const sub = (dir, p) => (dir === '.' ? p : `${dir}/${p}`);

if (!fs.existsSync(path.join(plugin, 'templates', 'domains', `${domain}.md`))) {
  console.error(`알 수 없는 도메인 팩: ${domain} (사용 가능: ${fs.readdirSync(path.join(plugin, 'templates', 'domains')).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)).join(', ')})`);
  process.exit(1);
}

// ---------- 1. 감지 ----------
const argOf = (name) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1].replace(/[\\/]+$/, '') : undefined; };
const SKIP = new Set(['node_modules', '.git', '.idea', '.vscode', '.gradle', '.next', 'build', 'dist', 'out', 'target', 'docs', '.claude']);
// 하위 폴더 후보: 루트 1단계 + apps/*, packages/* (모노레포 관례)
const candidates = (() => {
  const list = [];
  const scan = (base) => {
    const abs = path.join(root, base);
    if (!fs.existsSync(abs)) return;
    for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
      if (e.isDirectory() && !SKIP.has(e.name) && !e.name.startsWith('.')) list.push(base === '.' ? e.name : `${base}/${e.name}`);
    }
  };
  scan('.'); scan('apps'); scan('packages');
  return list;
})();
const BE_FILES = ['build.gradle', 'build.gradle.kts', 'pom.xml'];
const readBuild = (d) => BE_FILES.map((f) => read(sub(d, f))).join('').toLowerCase();
const readPkg = (d) => { try { return JSON.parse(read(sub(d, 'package.json')) || '{}'); } catch { return {}; } };
const depsOf = (d) => { const p = readPkg(d); return { ...(p.dependencies || {}), ...(p.devDependencies || {}) }; };
const pick = (list, score, preferred) => list
  .map((d) => ({ d, s: score(d) + (preferred.includes(d) ? 1 : 0) }))
  .sort((a, b) => b.s - a.s)[0]?.d;
const detectWarnings = [];

const beCands = candidates.filter((d) => BE_FILES.some((f) => exists(sub(d, f))));
const beDir = argOf('--backend')
  ?? pick(beCands, (d) => (/spring-boot|springframework\.boot/.test(readBuild(d)) ? 10 : 0), ['backend', 'server', 'api'])
  ?? (BE_FILES.some((f) => exists(f)) ? '.' : undefined);
if (!argOf('--backend') && beCands.length > 1) detectWarnings.push(`백엔드 후보가 여러 개입니다(${beCands.join(', ')}). ${beDir}을(를) 골랐습니다. 다르면 --backend <폴더>로 지정하세요.`);

const feCands = candidates.filter((d) => d !== beDir && exists(sub(d, 'package.json')));
const feDir = argOf('--frontend')
  ?? pick(feCands, (d) => { const x = depsOf(d); return x.next ? 20 : x.react ? 10 : 0; }, ['frontend', 'client', 'web', 'ui', 'apps/web'])
  ?? (!beDir && exists('package.json') ? '.' : undefined);
if (!argOf('--frontend') && feCands.length > 1) detectWarnings.push(`프론트 후보가 여러 개입니다(${feCands.join(', ')}). ${feDir}을(를) 골랐습니다. 다르면 --frontend <폴더>로 지정하세요.`);
for (const [flag, dir] of [['--backend', argOf('--backend')], ['--frontend', argOf('--frontend')]]) {
  if (dir && !exists(dir)) { console.error(`${flag} ${dir}: 폴더가 없습니다.`); process.exit(1); }
}
const build = beDir && (exists(sub(beDir, 'pom.xml')) ? 'maven' : 'gradle');
const buildText = beDir ? (read(sub(beDir, 'build.gradle')) + read(sub(beDir, 'build.gradle.kts')) + read(sub(beDir, 'pom.xml'))).toLowerCase() : '';
const dbKind = /postgresql/.test(buildText) ? 'postgresql' : /ojdbc|oracle/.test(buildText) ? 'oracle' : /mysql|mariadb/.test(buildText) ? 'mysql' : null;
const hasFlyway = /org\.flywaydb\.flyway|flyway-maven-plugin/.test(buildText); // 마이그레이션 태스크를 돌릴 빌드 플러그인
const migDir = beDir ? sub(beDir, 'src/main/resources/db/migration') : 'db/migration';
const fePkg = feDir ? JSON.parse(read(sub(feDir, 'package.json')) || '{}') : {};
const feScripts = fePkg.scripts || {};
const feDeps = { ...(fePkg.dependencies || {}), ...(fePkg.devDependencies || {}) };
const feStack = !feDir ? null : feDeps.next ? 'nextjs' : feDeps.react ? 'react' : 'generic';
const nextVer = (String(feDeps.next || '').match(/(\d+)\.?(\d+)?/) || []).slice(1).map(Number);
const nextAtLeast = (maj, min = 0) => nextVer.length && (nextVer[0] > maj || (nextVer[0] === maj && (nextVer[1] || 0) >= min));
const hasEslintConfig = feDir && ['eslint.config.mjs', 'eslint.config.js', 'eslint.config.ts', '.eslintrc.json', '.eslintrc.js', '.eslintrc.cjs'].some((f) => exists(sub(feDir, f)));
const usesNextLint = /\bnext\s+lint\b/.test(feScripts.lint || '');
const feWarnings = [];
let lintCmd = null;
if (feScripts.lint && !usesNextLint) lintCmd = 'npm run lint';
else if (usesNextLint || (feStack === 'nextjs' && hasEslintConfig)) {
  lintCmd = 'npx eslint .';
  if (usesNextLint) feWarnings.push(`${feDir}/package.json 의 "lint": "next lint" 는 Next.js 16에서 제거됐습니다. 게이트는 npx eslint . 로 대신 실행합니다. 스크립트도 바꾸려면: npx @next/codemod@latest next-lint-to-eslint-cli .`);
} else if (hasEslintConfig) lintCmd = 'npx eslint .';
const hasTs = feDir && exists(sub(feDir, 'tsconfig.json'));
const typeCmd = !hasTs ? null : feStack === 'nextjs' && (nextAtLeast(15, 5) || !nextVer.length) ? 'npx next typegen && npx tsc --noEmit' : 'npx tsc --noEmit';
const feCmds = [lintCmd, typeCmd, !lintCmd && !typeCmd && feScripts.test && 'npm test'].filter(Boolean);
const beTest = build === 'maven' ? '{mvnw} test' : '{gradlew} test --console=plain';

// ---------- 2. 설정 ----------
const domainRulesFile = path.join(plugin, 'templates', 'domains', `${domain}.rules.json`);
const domainExtra = fs.existsSync(domainRulesFile) ? JSON.parse(fs.readFileSync(domainRulesFile, 'utf8')) : {};

const config = {
  version: 1,
  domain,
  frontendStack: feStack,
  backendDir: beDir ?? null,
  frontendDir: feDir ?? null,
  migrationDir: migDir,
  protectedFiles: [
    '.env', '**/.env', '**/.env.local', '**/.env.production',
    '**/application-prod*.yml', '**/application-prod*.properties',
    '**/*.pem', '**/*.key', '**/*.jks', '**/*.p12',
    '.claude/settings.json', '.claude/settings.local.json', '.claude/harness/**', '.claude/agents/**',
  ],
  gates: [
    beDir && { name: 'backend', dir: beDir, commands: [beTest], timeoutSec: 400 },
    feDir && feCmds.length && { name: 'frontend', dir: feDir, commands: feCmds, timeoutSec: 150 },
  ].filter(Boolean),
  taskGates: { ...(beDir && { '[BE]': 'backend' }), ...(feDir && feCmds.length && { '[FE]': 'frontend' }) },
  roles: {
    planner: ['docs/specs/', 'docs/api/'],
    dba: [`${migDir}/`, 'docs/db/'],
    ...(beDir && { 'backend-dev': [beDir === '.' ? 'src/' : `${beDir}/`, `!${migDir}/`, 'docs/api/'] }),
    ...(feDir && { 'frontend-dev': [feDir === '.' ? 'src/' : `${feDir}/`] }),
    'qa-tester': [beDir && sub(beDir, 'src/test/'), ...(feDir ? ['__tests__/', 'src/__tests__/', 'e2e/', 'tests/'].map((d) => sub(feDir, d)) : []), 'docs/qa/'].filter(Boolean),
  },
  domainRules: [
    { files: '\\.(java|kt)$', pattern: 'new\\s+BigDecimal\\(\\s*-?\\d+\\.\\d+\\s*\\)', message: 'new BigDecimal(0.1) 금지 → new BigDecimal("0.1") 또는 BigDecimal.valueOf()' },
    { files: '\\.(java|kt)$', pattern: 'System\\.(?:out|err)\\.print|\\.printStackTrace\\(\\)', message: 'System.out / printStackTrace 금지 → 로거 사용' },
    { files: '\\.java$', pattern: '^\\s*@Autowired\\s*$', message: '필드 주입 대신 생성자 주입(private final + @RequiredArgsConstructor)' },
    { files: '\\.(tsx?|jsx?)$', pattern: 'console\\.log\\(', message: 'console.log 제거' },
    { files: '\\.(tsx|jsx)$', pattern: 'dangerouslySetInnerHTML', message: 'HTML 렌더링은 DOMPurify.sanitize()를 거쳐야 합니다', unlessFileMatches: 'DOMPurify|sanitize' },
    ...(feStack === 'nextjs' ? [
      { files: '\\.(tsx?|jsx?|mjs)$', pattern: 'NEXT_PUBLIC_\\w*(SECRET|PRIVATE|PASSWORD|TOKEN|API_KEY|CREDENTIAL)', flags: 'i', message: 'NEXT_PUBLIC_ 변수는 브라우저에 노출됩니다. 비밀 값은 서버 전용 환경변수로 옮기세요' },
      { files: '\\.(tsx?|jsx?)$', pattern: 'process\\.env\\.(?!NEXT_PUBLIC_|NODE_ENV)\\w+', message: '클라이언트 컴포넌트("use client")에서 서버 전용 환경변수를 읽을 수 없습니다. 서버에서 처리하거나 props로 전달하세요', ifFileMatches: '^\\s*["\']use client["\']' },
    ] : []),
    ...(domainExtra.domainRules || []),
  ],
  secretPatterns: domainExtra.secretPatterns || [],
};

const DB = {
  postgresql: { query: 'psql "${DEV_DB_PSQL_URL}" -X -v ON_ERROR_STOP=1 -f -', module: 'flyway-database-postgresql',
    env: { FLYWAY_URL: 'jdbc:postgresql://<호스트>:5432/<DB명>', DEV_DB_PSQL_URL: 'postgresql://<사용자>:<비밀번호>@<호스트>:5432/<DB명>' } },
  oracle: { query: 'sql -S "${DEV_DB_USER}/${DEV_DB_PASSWORD}@${DEV_DB_CONNECT}"', module: 'flyway-database-oracle',
    env: { FLYWAY_URL: 'jdbc:oracle:thin:@//<호스트>:1521/<서비스명>', DEV_DB_USER: '<사용자>', DEV_DB_PASSWORD: '<비밀번호>', DEV_DB_CONNECT: '//<호스트>:1521/<서비스명>' } },
  mysql: { query: 'mysql -h "${DEV_DB_HOST}" -P "${DEV_DB_PORT}" -u "${DEV_DB_USER}" -p"${DEV_DB_PASSWORD}" "${DEV_DB_NAME}"', module: 'flyway-mysql',
    env: { FLYWAY_URL: 'jdbc:mysql://<호스트>:3306/<DB명>', DEV_DB_HOST: '<호스트>', DEV_DB_PORT: '3306', DEV_DB_USER: '<사용자>', DEV_DB_PASSWORD: '<비밀번호>', DEV_DB_NAME: '<DB명>' } },
};
if (dbKind && beDir) {
  config.db = {
    kind: dbKind, dir: beDir, envFile: sub(beDir, '.env'),
    migrate: build === 'maven' ? '{mvnw} flyway:migrate' : '{gradlew} flywayMigrate',
    info: build === 'maven' ? '{mvnw} flyway:info' : '{gradlew} flywayInfo',
    query: DB[dbKind].query,
    migrateRoles: ['dba'], writeRoles: ['dba'],
    directClients: ['psql', 'pg_dump', 'pg_restore', 'sqlplus', 'sql', 'sqlcl', 'mysql', 'mariadb', 'flyway'],
  };
}

// ---------- 3. 파일 쓰기 ----------
function write(rel, content, { overwrite = force, label = rel } = {}) {
  const abs = path.join(root, rel);
  if (fs.existsSync(abs) && !overwrite) { log.push(`  · 유지  ${label} (이미 있음, --force로 덮어쓰기)`); return false; }
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
  log.push(`  ✓ 작성  ${label}`);
  return true;
}

write('.claude/harness/config.json', JSON.stringify(config, null, 2) + '\n');
write('.claude/harness/domain.md', fs.readFileSync(path.join(plugin, 'templates', 'domains', `${domain}.md`), 'utf8'));
write('.claude/harness/db.mjs', fs.readFileSync(path.join(plugin, 'templates', 'db.mjs'), 'utf8'), { overwrite: true });

const vars = {
  BE: beDir ?? '(없음)', FE: feDir ?? '(없음)', MIG: migDir,
  BE_TEST: (beDir ? `${beDir}에서 ` : '') + beTest.replace('{gradlew}', './gradlew').replace('{mvnw}', './mvnw'),
  FE_CHECK: feCmds.join(' && ') || '프로젝트의 검사 명령',
  FE_STACK: { nextjs: 'Next.js', react: 'React', generic: '프로젝트 기존 스택' }[feStack] || '-',
  FE_STACK_RULES: ['nextjs', 'react'].includes(feStack) ? fs.readFileSync(path.join(plugin, 'templates', 'frontend', `${feStack}.md`), 'utf8').trim() : '',
};
for (const f of fs.readdirSync(path.join(plugin, 'templates', 'agents'))) {
  if (f === 'frontend-dev.md' && !feDir) continue;
  if (f === 'backend-dev.md' && !beDir) continue;
  const text = fs.readFileSync(path.join(plugin, 'templates', 'agents', f), 'utf8').replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? _);
  write(`.claude/agents/${f}`, text);
}

// settings.json 병합 (기존 값 보존)
const settingsPath = path.join(root, '.claude', 'settings.json');
const settings = fs.existsSync(settingsPath) ? JSON.parse(fs.readFileSync(settingsPath, 'utf8')) : {};
settings.env = { ...(settings.env || {}), CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: '1', CLAUDE_CODE_FORK_SUBAGENT: '0' };
const allow = new Set(settings.permissions?.allow || []);
[build === 'maven' ? 'Bash(./mvnw *)' : 'Bash(./gradlew *)', build === 'maven' ? 'Bash(mvnw.cmd *)' : 'Bash(gradlew.bat *)',
  'Bash(npm run *)', 'Bash(npm test*)', 'Bash(npx tsc *)', 'Bash(git status*)', 'Bash(git diff*)', 'Bash(git log*)',
  'Bash(node .claude/harness/db.mjs *)'].forEach((r) => allow.add(r));
settings.permissions = { ...(settings.permissions || {}), allow: [...allow] };
if (opt('--lead-default')) settings.agent = 'tech-lead';
const oldHooks = JSON.stringify(settings.hooks || {}).includes('.claude/hooks/');
fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + '\n');
log.push('  ✓ 병합  .claude/settings.json (Agent Teams 활성화, 자주 쓰는 명령 허용' + (opt('--lead-default') ? ', 팀장을 기본 에이전트로' : '') + ')');

if (config.db) {
  const envEx = sub(beDir, '.env.example');
  const url = DB[dbKind].env.FLYWAY_URL;
  const lines = [`DB_URL=${url}`, 'DB_USERNAME=<사용자>', 'DB_PASSWORD=<비밀번호>'];
  if (!exists(envEx)) {
    write(envEx, ['# 개발 DB 접속 정보. 이 파일을 .env 로 복사해 값을 채우세요(.env 는 커밋 금지).',
      '# Spring Boot 앱과 하네스(db.mjs)가 같이 씁니다. 따옴표 없이 쓰고, 값의 \\ 는 \\\\ 로 씁니다.', ...lines, ''].join('\n'), { overwrite: false });
  } else if (!/^DB_URL\s*=/m.test(read(envEx))) {
    log.push(`  ! ${envEx} 에 DB_URL / DB_USERNAME / DB_PASSWORD 항목을 추가하세요.`);
  }
}

const gi = read('.gitignore');
const ignore = ['.env', '.claude/settings.local.json', '.claude/harness/state/', '.claude/agent-memory-local/'].filter((l) => !gi.split(/\r?\n/).includes(l));
if (ignore.length) {
  fs.appendFileSync(path.join(root, '.gitignore'), `${gi && !gi.endsWith('\n') ? '\n' : ''}# team-harness\n${ignore.join('\n')}\n`);
  log.push(`  ✓ 추가  .gitignore (${ignore.length}줄)`);
}

// ---------- 4. 보고 ----------
const row = (k, v) => `  ${k.padEnd(14)}${v}`;
console.log([
  '== team-harness 설치 결과 ==', '',
  '[감지]',
  row('백엔드', beDir ? `${beDir} (${build})` : '없음'),
  row('프론트', feDir ? `${feDir} (${vars.FE_STACK}${nextVer.length ? ` ${nextVer.join('.')}` : ''}, 검사: ${feCmds.join(' / ') || '없음'})` : '없음'),
  row('DB', dbKind ? `${dbKind}${hasFlyway ? ' + Flyway 빌드 플러그인' : ' (Flyway 빌드 플러그인 없음)'}` : '감지 안 됨 → 개발 DB 연동 비활성'),
  row('마이그레이션', migDir),
  row('도메인 팩', domain), '',
  '[파일]', ...log, '',
  '[다음 단계]',
  ...detectWarnings.map((w) => `  ! ${w}`),
  ...feWarnings.map((w) => `  ! ${w}`),
  ...(oldHooks ? ['  ! settings.json에 예전 .claude/hooks/ hook이 남아 있습니다. 플러그인 hook과 이중 실행되니 hooks 항목에서 지우세요.'] : []),
  '  1. 감지 결과가 틀리면 .claude/harness/config.json을 직접 고치세요(보호 파일).',
  '  2. .claude/harness/domain.md에 이 프로젝트의 도메인 규칙을 채우세요.',
  ...(config.db ? [
    `  3. ${sub(beDir, '.env.example')} → ${sub(beDir, '.env')} 로 복사해 DB_URL·DB_USERNAME·DB_PASSWORD 를 채우세요(앱과 하네스가 같이 씀).`,
    ...(hasFlyway ? [] : [`  4. ${beDir}의 빌드 파일에 Flyway ${build === 'maven' ? 'Maven' : 'Gradle'} 플러그인과 ${DB[dbKind].module} 를 추가하세요.`]),
  ] : []),
  '  · Claude Code를 새로 열고 /team-harness:doctor 로 점검하세요.',
  '  · 기능 개발: /team-harness:feature <요청>',
].join('\n'));
