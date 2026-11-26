// PreToolUse(Edit|Write|MultiEdit): agent_type 별 수정 범위 (config.roles). 역할 미정의 에이전트·메인 세션은 제한 없음
import { readInput, projectDir, requireConfig, toRel, block, agentType } from './_lib.mjs';

const input = readInput();
const file = input.tool_input?.file_path || input.tool_input?.path;
const type = agentType(input);
if (!file || !type) process.exit(0);

const root = projectDir(input);
const scope = requireConfig(root).roles?.[type];
if (!scope) process.exit(0);

const rel = toRel(root, file);
const deny = scope.filter((p) => p.startsWith('!')).map((p) => p.slice(1));
const allow = [...scope.filter((p) => !p.startsWith('!')), '.claude/agent-memory/'];
if (rel.startsWith('..') || deny.some((p) => rel.startsWith(p)) || !allow.some((p) => rel.startsWith(p))) {
  block([
    `[role-scope] ${rel} 은(는) ${type}의 담당 범위가 아닙니다.`,
    `수정 가능: ${allow.join(', ')}${deny.length ? ` (제외: ${deny.join(', ')})` : ''}`,
    '다른 영역 변경이 필요하면 담당 팀원에게 SendMessage로 요청하세요.',
  ]);
}
process.exit(0);
