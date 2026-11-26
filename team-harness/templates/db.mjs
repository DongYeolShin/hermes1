// 개발 DB 단일 진입점 (team-harness가 설치). 실제 명령은 .claude/harness/config.json 의 db 섹션이 결정한다.
//   node .claude/harness/db.mjs migrate | info | query "SQL"(또는 stdin)
// 접속 정보는 config.db.envFile(기본 <백엔드>/.env)의 DB_URL·DB_USERNAME·DB_PASSWORD 하나로 관리한다.
// Flyway·psql 등 도구별 변수는 그 값에서 자동으로 만든다. 이미 설정된 환경변수가 있으면 그쪽이 우선.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.CLAUDE_PROJECT_DIR || path.resolve(here, '..', '..');
const cfg = JSON.parse(fs.readFileSync(path.join(here, 'config.json'), 'utf8'));
const db = cfg.db;
const win = process.platform === 'win32';
const [action, ...rest] = process.argv.slice(2);

if (!db) { console.error('config.json 에 db 섹션이 없습니다. /team-harness:init 으로 다시 설치하거나 직접 추가하세요.'); process.exit(1); }

// ---------- 개발 DB 접속 정보 (.env 한 곳에서 관리) ----------
// .env 를 읽어 환경변수로 채운다. Spring Boot 의 spring.config.import ...[.properties] 와 같은 KEY=VALUE 형식.
// 이미 있는 환경변수(settings.local.json 등)가 우선한다.
function loadDotEnv(root, files) {
  const loaded = [];
  for (const rel of files.filter(Boolean)) {
    const f = path.join(root, rel);
    if (!fs.existsSync(f)) continue;
    loaded.push(rel);
    for (const raw of fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('#') || line.startsWith('!')) continue;
      const m = line.match(/^([\w.-]+)\s*[=:]\s*(.*)$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/\\\\/g, '\\');
    }
  }
  return loaded;
}

// DB_URL(JDBC) / DB_USERNAME / DB_PASSWORD 하나로 도구별 변수를 만든다 (없는 것만 채움)
function deriveDbEnv() {
  const e = process.env;
  const set = (k, v) => { if (v != null && v !== '' && !e[k]) e[k] = String(v); };
  const url = e.DB_URL || e.FLYWAY_URL;
  const user = e.DB_USERNAME || e.FLYWAY_USER;
  const pass = e.DB_PASSWORD || e.FLYWAY_PASSWORD;
  set('FLYWAY_URL', url); set('FLYWAY_USER', user); set('FLYWAY_PASSWORD', pass);
  const m = String(url || '').match(/^jdbc:(\w+):(?:thin:@)?\/\/([^:/?;]+)(?::(\d+))?\/([^?;]+)/);
  if (!m) return;
  const [, kind, host, portRaw, name] = m;
  const port = portRaw || { postgresql: 5432, mysql: 3306, mariadb: 3306, oracle: 1521 }[kind];
  set('DEV_DB_HOST', host); set('DEV_DB_PORT', port); set('DEV_DB_NAME', name);
  set('DEV_DB_USER', user); set('DEV_DB_PASSWORD', pass);
  set('DEV_DB_CONNECT', `//${host}:${port}/${name}`);
  if (kind === 'postgresql' && user) {
    set('DEV_DB_PSQL_URL', `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(pass || '')}@${host}:${port}/${name}`);
  }
}

loadDotEnv(root, [db.envFile, db.dir && db.dir !== '.' ? `${db.dir}/.env` : null, '.env']); // envFile 없는 예전 설정도 백엔드 폴더의 .env 를 찾음
deriveDbEnv();


function expand(t) {
  // Windows도 .\\ 를 붙인다 (NoDefaultCurrentDirectoryInExePath 대응)
  return t.replaceAll('{gradlew}', win ? '.\\gradlew.bat' : './gradlew').replaceAll('{mvnw}', win ? '.\\mvnw.cmd' : './mvnw')
    .replace(/\$\{(\w+)\}/g, (_, k) => {
      if (!process.env[k]) { console.error(`접속 정보 ${k}를 만들 수 없습니다. ${db.envFile || '.env'} 에 DB_URL, DB_USERNAME, DB_PASSWORD 를 넣으세요.`); process.exit(1); }
      return process.env[k];
    });
}
function exec(t, input) {
  const r = spawnSync(expand(t), { cwd: path.join(root, db.dir || '.'), shell: true, encoding: 'utf8', input,
    stdio: [input == null ? 'inherit' : 'pipe', 'inherit', 'inherit'] });
  return r.status ?? 1;
}
function recordApplied() {
  const dir = path.join(root, cfg.migrationDir);
  if (!fs.existsSync(dir)) return;
  const files = fs.readdirSync(dir).filter((f) => /\.sql$/i.test(f)).map((f) => `${cfg.migrationDir}/${f}`).sort();
  fs.mkdirSync(path.join(here, 'state'), { recursive: true });
  fs.writeFileSync(path.join(here, 'state', 'applied'), files.join('\n') + '\n');
}

if (action === 'migrate') { const c = exec(db.migrate); if (c === 0) recordApplied(); process.exit(c); }
if (action === 'info') process.exit(exec(db.info));
if (action === 'query') {
  const sql = rest.length ? rest.join(' ') : fs.readFileSync(0, 'utf8');
  if (!sql.trim()) { console.error('실행할 SQL이 없습니다.'); process.exit(1); }
  process.exit(exec(db.query, sql));
}
console.error('사용법: node .claude/harness/db.mjs <migrate|info|query "SQL">');
process.exit(1);
