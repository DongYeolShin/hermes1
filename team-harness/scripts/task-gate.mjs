// TaskCompleted: 작업 제목 접두사([BE] [FE] ...)에 연결된 게이트를 통과해야 완료 처리
import path from 'node:path';
import { readInput, projectDir, requireConfig, run, tail, block } from './_lib.mjs';

const input = readInput();
const subject = String(input.task_subject || '');
const root = projectDir(input);
const cfg = requireConfig(root);

const prefix = Object.keys(cfg.taskGates || {}).find((p) => subject.startsWith(p));
const gate = prefix && (cfg.gates || []).find((g) => g.name === cfg.taskGates[prefix]);
if (!gate) process.exit(0);

for (const cmd of gate.commands) {
  const r = run(cmd, path.join(root, gate.dir), (gate.timeoutSec || 300) * 1000);
  if (!r.ok) {
    block([
      `[task-gate] "${subject}" 를 완료로 표시할 수 없습니다. ${cmd} ${r.timedOut ? '시간 초과' : '실패'}:`,
      tail(r.out, 30),
      '실패를 고친 뒤 다시 완료 처리하세요. 다른 팀원 영역 문제라면 그 팀원에게 메시지로 알리세요.',
    ]);
  }
}
process.exit(0);
