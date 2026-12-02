// 修复「翻译把代码前缀吃掉」的单元。
//
// 典型坏例:原文 `eprintln!("  --device SPEC ...");`
// 译文却成了 `  --device SPEC ...`(丢了 `eprintln!("`),apply-zh 写进源码后直接是语法错误。
// 原因:模型把整行当文案翻译,顺手删掉了代码包装。
//
// 做法:对 .rs 单元,若 en 里有字符串字面量而 zh 缺了前面的代码前缀,
// 就把 en 的前缀(含开引号)补回去,并保证结尾的 `");` 也在。
// 用法: node tools/zh-structfix.mjs [--root <仓库>] [--strings zh/strings.json] [--dry-run]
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

const data = JSON.parse(readFileSync(stringsPath, 'utf8'));
const fixes = [];

for (const u of data.units) {
  if (typeof u.zh !== 'string' || !u.zh.trim()) continue;
  if (u.file && !/\.rs$/.test(u.file)) continue;           // 只修 Rust 源码行

  const en = u.en;
  // 只处理「整行就是一个 eprintln! 调用」的单元,且译文中完全丢了 eprintln!
  // 其它形态(有意重构成 usage_error、多行结构变化)一律不碰。
  if (!en.trim().startsWith('eprintln!("')) continue;
  if (u.zh.includes('eprintln!')) continue;

  const quote = en.indexOf('"');
  if (quote < 0) continue;                                  // 没有字符串字面量,不管

  const codePart = en.slice(0, quote);                      // 例如 `    eprintln!(`
  const openQuote = en.slice(0, quote + 1);
  const codeKey = codePart.trim();                          // 例如 `eprintln!(`
  if (!codeKey) continue;

  const zhTrim = u.zh.trim();
  if (zhTrim.startsWith(codeKey)) continue;                 // 前缀还在,不用修

  // 结尾:en 最后一个引号之后的部分,如 `);`
  const lastQuote = en.lastIndexOf('"');
  const tail = en.slice(lastQuote);                         // 含引号,如 `");`

  let body = u.zh;
  if (!body.endsWith(tail)) {
    // 译文末尾若已有引号/括号的残片,先削掉再补完整 tail
    body = body.replace(/["'）)\s]+$/, '');
    body += tail;
  }
  const fixed = openQuote + body;
  if (fixed !== u.zh) {
    fixes.push({ file: u.file, en: en.trim().slice(0, 60), before: u.zh.trim().slice(0, 60), after: fixed.trim().slice(0, 60) });
    if (!dryRun) u.zh = fixed;
  }
}

console.log(`结构修复:${fixes.length} 条(共 ${data.units.length} 条单元)`);
for (const f of fixes.slice(0, 10)) {
  console.log(`  ${f.file}`);
  console.log(`    - ${f.before}`);
  console.log(`    + ${f.after}`);
}
if (fixes.length > 10) console.log(`  ... 其余 ${fixes.length - 10} 条`);

if (dryRun) { console.log('--dry-run,未写入'); process.exit(0); }
if (fixes.length === 0) { console.log('无需修复,文件不变'); process.exit(0); }
writeFileSync(stringsPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
console.log(`已写回 ${stringsPath}`);
