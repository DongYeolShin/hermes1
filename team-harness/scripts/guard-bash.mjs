// PreToolUse(Bash|PowerShell): 되돌릴 수 없는 명령 차단
import { readInput, projectDir, requireConfig, block } from './_lib.mjs';

const input = readInput();
requireConfig(projectDir(input));
const cmd = String(input.tool_input?.command || '');
if (!cmd) process.exit(0);

const RULES = [
  [/\bgit\s+push\b.*\s(--force(?!-with-lease)|-f)(\s|$)/, 'force push는 원격 이력을 덮어씁니다. 필요하면 사람이 직접 실행하세요.'],
  [/\bgit\s+reset\s+--hard\b/, 'git reset --hard는 작업 내용을 버립니다. git stash를 쓰세요.'],
  [/\bgit\s+clean\s+-[a-z]*f/i, 'git clean -f는 추적되지 않은 파일을 영구 삭제합니다.'],
  [/--no-verify\b/, '--no-verify로 git hook을 우회할 수 없습니다. 실패 원인을 고치세요.'],
  [/\bflyway\s*:?\s*clean\b|\bflywayClean\b/i, 'Flyway clean은 DB 스키마 전체를 지웁니다.'],
  [/\b(drop\s+(table|database|schema|user)|truncate\s+table)\b/i, 'DROP/TRUNCATE는 데이터를 되돌릴 수 없게 지웁니다. 마이그레이션 파일로 작성하고 사람에게 확인받으세요.'],
  [/(spring\.profiles\.active|SPRING_PROFILES_ACTIVE)\s*=\s*\S*prod/i, '로컬에서 prod 프로필로 실행할 수 없습니다.'],
  [/\bnpm\s+publish\b/, 'npm publish는 사람이 직접 하세요.'],
  [/\b(curl|wget|iwr|Invoke-WebRequest)\b[^|]*\|\s*(sh|bash|iex|Invoke-Expression)\b/i, '내려받은 스크립트를 바로 실행할 수 없습니다.'],
  [/\bdocker\s+(system\s+prune|volume\s+(rm|prune))\b/, 'Docker 볼륨 삭제는 로컬 데이터를 지웁니다.'],
];
for (const [re, why] of RULES) {
  if (re.test(cmd)) block([`[guard-bash] 차단: ${why}`, `명령: ${cmd}`]);
}

const SAFE_DELETE = /^(\.\/)?(build|dist|out|target|coverage|node_modules|\.gradle|\.next)\/?$/i;
for (const seg of cmd.split(/&&|\|\||;|\|/)) {
  const t = seg.trim().split(/\s+/).filter(Boolean);
  if (!t.length) continue;
  const head = t[0].toLowerCase();
  const flags = t.filter((x) => x.startsWith('-')).join('').toLowerCase();
  const targets = t.slice(1).filter((x) => !x.startsWith('-')).map((x) => x.replace(/^["']|["']$/g, ''));
  const recursive =
    (head === 'rm' && flags.includes('r') && flags.includes('f')) ||
    (['remove-item', 'ri', 'rd', 'rmdir'].includes(head) && /recurse|\/s/.test(flags + seg.toLowerCase()));
  if (recursive && targets.some((x) => !SAFE_DELETE.test(x))) {
    block(['[guard-bash] 차단: 재귀 삭제는 build/dist/target/node_modules 등 산출물 폴더만 허용됩니다.', `명령: ${seg.trim()}`]);
  }
}
process.exit(0);
