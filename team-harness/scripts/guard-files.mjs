// PreToolUse(Edit|Write|MultiEdit): 보호 파일 / 커밋·적용된 마이그레이션 / 비밀값 차단
import { readInput, projectDir, requireConfig, toRel, globToRegex, block, git, readState } from './_lib.mjs';

const input = readInput();
const ti = input.tool_input || {};
const file = ti.file_path || ti.path;
if (!file) process.exit(0);

const root = projectDir(input);
const cfg = requireConfig(root);
const rel = toRel(root, file);

const hit = (cfg.protectedFiles || []).find((g) => globToRegex(g).test(rel));
if (hit) {
  block([
    `[guard-files] 차단: ${rel} 은(는) 보호 파일입니다 (규칙: ${hit}).`,
    '하네스 설정·에이전트·비밀 설정은 사람이 직접 수정합니다. 필요한 변경을 사용자에게 제안하세요.',
  ]);
}

if (cfg.migrationDir && rel.startsWith(`${cfg.migrationDir}/`) && /\.sql$/i.test(rel)) {
  const applied = (readState(root, 'applied') || '').split(/\r?\n/).includes(rel);
  if (applied || git(['ls-files', '--error-unmatch', rel], root).ok) {
    block([
      `[guard-files] 차단: ${rel} 은(는) 이미 ${applied ? '개발 DB에 적용된' : '커밋된'} 마이그레이션입니다.`,
      '기존 파일을 고치지 말고 다음 버전 번호로 새 파일(V{n+1}__설명.sql)을 만드세요.',
    ]);
  }
}

const content = [ti.content, ti.new_string, ...(ti.edits || []).map((e) => e.new_string)].filter(Boolean).join('\n');
const SECRETS = [
  [/\bAKIA[0-9A-Z]{16}\b/, 'AWS 액세스 키'],
  [/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, '개인 키'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}\b/, 'GitHub 토큰'],
  ...(cfg.secretPatterns || []).map((p) => [new RegExp(p.pattern, p.flags || ''), p.label]),
];
if (/\.(ya?ml|properties)$/i.test(rel) && !rel.includes('/src/test/')) {
  SECRETS.push([
    /^\s*[\w.-]*(password|secret|secret-key|api-key|client-secret)\s*[:=]\s*(?!["']?\$\{)["']?[^\s"'#]{6,}/im,
    '설정 파일의 평문 비밀번호/시크릿',
  ]);
}
for (const [re, label] of SECRETS) {
  if (re.test(content)) {
    block([`[guard-files] 차단: ${label}(으)로 보이는 값이 ${rel} 에 들어가려 합니다.`, '환경변수로 빼고 ${ENV_NAME} 형태로 참조하세요.']);
  }
}
process.exit(0);
