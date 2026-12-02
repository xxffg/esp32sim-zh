// 把译文里「汉字后面紧跟半角标点」的情况统一成全角。
// 为什么需要:模型偶尔照抄原文的半角 ',' ';' ':' ')',门禁 C2 会拦下整条流水线。
// 只在「前一个字符是汉字」时才替换,所以 URL(https://)、`a:b`、代码标识符都不会被误改。
// 用法: node tools/zh-normalize.mjs [--root <仓库>] [--strings zh/strings.json] [--dry-run]
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(process.argv.includes('--root')
  ? process.argv[process.argv.indexOf('--root') + 1]
  : join(dirname(fileURLToPath(import.meta.url)), '..'));
const stringsArg = process.argv.includes('--strings')
  ? process.argv[process.argv.indexOf('--strings') + 1]
  : 'zh/strings.json';
const stringsPath = /^([A-Za-z]:[\\/]|[\\/])/.test(stringsArg) ? stringsArg : join(ROOT, stringsArg);
const dryRun = process.argv.includes('--dry-run');

const FULL = { ',': '，', ';': '；', ':': '：', ')': '）', '(': '（', '?': '？', '!': '！' };
const CJK = /[\u4e00-\u9fff]/;

// 汉字后紧跟半角标点 → 全角;半角左括号后紧跟汉字 → 也换(仅当右侧是汉字,避免影响代码)
function normalize(text) {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const prev = i > 0 ? text[i - 1] : '';
    const next = i + 1 < text.length ? text[i + 1] : '';
    if (FULL[ch] && CJK.test(prev)) { out += FULL[ch]; continue; }
    if (ch === '(' && CJK.test(next)) { out += '（'; continue; }
    out += ch;
  }
  return out;
}

const data = JSON.parse(readFileSync(stringsPath, 'utf8'));
let changed = 0;
const samples = [];
for (const u of data.units) {
  if (typeof u.zh !== 'string' || !u.zh) continue;
  const fixed = normalize(u.zh);
  if (fixed === u.zh) continue;
  changed++;
  if (samples.length < 5) samples.push({ en: String(u.en).slice(0, 50), before: u.zh.slice(0, 70), after: fixed.slice(0, 70) });
  if (!dryRun) u.zh = fixed;
}

console.log(`规范标点:${changed} 条需要修正(共 ${data.units.length} 条单元)`);
for (const s of samples) {
  console.log('  EN:', s.en);
  console.log('    -', s.before);
  console.log('    +', s.after);
}
if (dryRun || changed === 0) { if (dryRun) console.log('--dry-run,未写入'); process.exit(0); }
writeFileSync(stringsPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
console.log(`已写回 ${stringsPath}`);
