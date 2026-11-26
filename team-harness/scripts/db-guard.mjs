// PreToolUse(Bash|PowerShell): 개발 DB는 .claude/harness/db.mjs 로만, 권한은 config.db 의 역할 목록으로
import { readInput, projectDir, requireConfig, block, agentType } from './_lib.mjs';

const input = readInput();
const cmd = String(input.tool_input?.command || '');
if (!cmd) process.exit(0);
const db = requireConfig(projectDir(input)).db;
if (!db) process.exit(0);
const type = agentType(input);

const heads = cmd.split(/&&|\|\||;|\|/).map((s) => s.trim().split(/\s+/)[0]?.split(/[\\/]/).pop()?.replace(/\.(exe|cmd|bat)$/i, '').toLowerCase());
const direct = heads.find((h) => h && db.directClients.includes(h));
if (direct || /\bflyway(Migrate|Clean|Repair|Baseline|Undo|Validate)\b|\bflyway:(migrate|clean|repair|baseline|undo|validate)\b/i.test(cmd)) {
  block([
    `[db-guard] DB에 직접 접속할 수 없습니다 (${direct || 'Flyway 태스크'}).`,
    '개발 DB는 node .claude/harness/db.mjs <migrate|info|query "SQL"> 로만 사용하세요.',
  ]);
}

const m = cmd.match(/db\.mjs\s+(migrate|info|query)\b([\s\S]*)/);
if (!m || !type) process.exit(0);
if (m[1] === 'migrate' && !db.migrateRoles.includes(type)) {
  block(`[db-guard] 마이그레이션 적용은 ${db.migrateRoles.join(', ')} 만 할 수 있습니다. 스키마 변경은 dba에게 요청하세요.`);
}
if (m[1] === 'query' && !db.writeRoles.includes(type)) {
  const WRITE = /\b(insert|update|delete|merge|create|alter|drop|truncate|grant|revoke|comment|rename|call|do)\b/i;
  if (WRITE.test(m[2]) || /<\s*\S/.test(m[2])) {
    block(`[db-guard] ${type}은(는) 개발 DB에서 조회(SELECT)만 할 수 있습니다. 데이터·스키마 변경은 dba에게 요청하세요.`);
  }
}
process.exit(0);
