// 공통 유틸. 프로젝트 설정은 <프로젝트>/.claude/harness/config.json
// 설정이 없는 프로젝트에서는 모든 hook이 아무것도 하지 않는다 (플러그인을 켜 둬도 다른 프로젝트에 영향 없음).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export function readInput() {
  try {
    const raw = fs.readFileSync(0, 'utf8');
    return raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export const projectDir = (input = {}) => process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
export const harnessDir = (root) => path.join(root, '.claude', 'harness');
export const stateFile = (root, name) => path.join(harnessDir(root), 'state', name);

export function loadConfig(root) {
  const file = path.join(harnessDir(root), 'config.json');
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// 설정이 없으면 종료 (hook 공통 진입)
export function requireConfig(root) {
  const cfg = loadConfig(root);
  if (!cfg) process.exit(0);
  return cfg;
}

export function writeState(root, name, content, append = false) {
  const f = stateFile(root, name);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  (append ? fs.appendFileSync : fs.writeFileSync)(f, content);
}

export function readState(root, name) {
  const f = stateFile(root, name);
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null;
}

export function toRel(root, file) {
  return path.relative(root, path.resolve(root, file)).split(path.sep).join('/');
}

export function globToRegex(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        if (glob[i + 2] === '/') { re += '(?:.*/)?'; i += 2; }
        else { re += '.*'; i += 1; }
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`, 'i');
}

export function block(lines) {
  process.stderr.write([].concat(lines).join('\n') + '\n');
  process.exit(2);
}

// {gradlew} {mvnw} 를 OS에 맞게 치환
// Windows도 반드시 현재 폴더 경로(.\\)를 붙인다. Claude Code는 NoDefaultCurrentDirectoryInExePath=1 을 설정하므로
// 경로 없이 'gradlew.bat' 만 쓰면 cmd가 현재 폴더에서 찾지 않아 "not recognized"로 실패한다.
export function wrapper(cmd) {
  const win = process.platform === 'win32';
  return cmd
    .replaceAll('{gradlew}', win ? '.\\gradlew.bat' : './gradlew')
    .replaceAll('{mvnw}', win ? '.\\mvnw.cmd' : './mvnw');
}

export function run(cmd, cwd, timeoutMs = 300000) {
  const r = spawnSync(wrapper(cmd), {
    cwd, shell: true, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024,
  });
  return { ok: r.status === 0, out: `${r.stdout || ''}${r.stderr || ''}`, timedOut: r.error?.code === 'ETIMEDOUT' };
}

export function git(args, cwd) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  return { ok: r.status === 0, out: r.stdout || '' };
}

export function tail(text, n = 40) {
  return text.trim().split(/\r?\n/).slice(-n).join('\n');
}

export const agentType = (input) => String(input.agent_type || '').split(':').pop();

// ---------- 개발 DB 접속 정보 (.env 한 곳에서 관리) ----------
// .env 를 읽어 환경변수로 채운다. Spring Boot 의 spring.config.import ...[.properties] 와 같은 KEY=VALUE 형식.
// 이미 있는 환경변수(settings.local.json 등)가 우선한다.
export function loadDotEnv(root, files) {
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
export function deriveDbEnv() {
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
