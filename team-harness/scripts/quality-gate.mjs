// Stop: 이번 턴에 바뀐 영역의 검사 실행, 실패하면 종료를 막음
import fs from 'node:fs';
import path from 'node:path';
import { readInput, projectDir, requireConfig, run, tail, readState, stateFile } from './_lib.mjs';

const input = readInput();
if (input.stop_hook_active) process.exit(0);

const root = projectDir(input);
const cfg = requireConfig(root);
const dirty = readState(root, 'dirty');
if (!dirty) process.exit(0);

const changed = dirty.split(/\r?\n/).filter(Boolean);
const failures = [];
for (const gate of cfg.gates || []) {
  const prefix = gate.dir === '.' ? '' : `${gate.dir}/`;
  if (!changed.some((f) => f.startsWith(prefix))) continue;
  for (const cmd of gate.commands) {
    const r = run(cmd, path.join(root, gate.dir), (gate.timeoutSec || 300) * 1000);
    if (!r.ok) { failures.push(`■ [${gate.name}] ${cmd} ${r.timedOut ? '(시간 초과)' : '실패'}\n${tail(r.out, 30)}`); break; }
  }
}
if (failures.length) {
  console.log(JSON.stringify({ decision: 'block', reason: `품질 게이트 실패. 고친 뒤 끝내세요. 고칠 수 없다면 이유를 설명하세요.\n\n${failures.join('\n\n')}` }));
} else {
  fs.rmSync(stateFile(root, 'dirty'), { force: true });
}
process.exit(0);
