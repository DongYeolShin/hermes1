// PostToolUse(Edit|Write|MultiEdit): config.domainRules 로 코드 규칙 검사 → 위반 시 Claude에게 피드백(exit 2)
import fs from 'node:fs';
import path from 'node:path';
import { readInput, projectDir, requireConfig, toRel, block, writeState } from './_lib.mjs';

const input = readInput();
const file = input.tool_input?.file_path || input.tool_input?.path;
if (!file) process.exit(0);

const root = projectDir(input);
const cfg = requireConfig(root);
const abs = path.resolve(root, file);
const rel = toRel(root, abs);

try { writeState(root, 'dirty', `${rel}\n`, true); } catch { /* Stop 게이트용 기록, 실패 무시 */ }

if (!fs.existsSync(abs) || /\/src\/test\/|__tests__|\.test\.|\.spec\./.test(rel)) process.exit(0);

const rules = (cfg.domainRules || []).filter((r) => new RegExp(r.files, 'i').test(rel));
if (!rules.length) process.exit(0);

const text = fs.readFileSync(abs, 'utf8');
const issues = [];
text.split(/\r?\n/).forEach((line, i) => {
  if (/^\s*(\/\/|\*|\/\*|#)/.test(line)) return;
  for (const r of rules) {
    if (new RegExp(r.pattern, r.flags || '').test(line)
      && !(r.unlessFileMatches && new RegExp(r.unlessFileMatches).test(text))
      && !(r.ifFileMatches && !new RegExp(r.ifFileMatches).test(text))) {
      issues.push(`  ${rel}:${i + 1}  ${r.message}`);
    }
  }
});
if (issues.length) block(['[domain-rules] 코드 규칙 위반을 수정하세요:', ...issues.slice(0, 15)]);
process.exit(0);
