/* 给 AI 用的 skill。
   这里盯两件事，都是会悄悄坏掉、不测就发现不了的：
   ① skill 里的引擎跟 docs/ 下的源文件一致（改了源码忘了重新打包）；
   ② 命令行算出来的跟网页上算出来的**逐字节相同**（两套实现迟早会漂）。 */

import { JSDOM } from 'jsdom';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKILL = path.join(ROOT, 'skill', 'az-design-color');
const DIR = path.join(ROOT, 'docs', 'tools', 'contrast');

let fails = 0;
const ok = (name, cond, extra) => {
  if (!cond) fails++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${extra ? ' — ' + extra : ''}`);
};

const run = (...args) =>
  execFileSync(process.execPath, [path.join(SKILL, 'palette.mjs'), ...args], { encoding: 'utf8' });

console.log('\n文件齐不齐');
for (const f of ['SKILL.md', 'palette.mjs', 'lib.mjs']) {
  ok(`skill/az-design-color/${f} 在`, fs.existsSync(path.join(SKILL, f)));
}

console.log('\n打包的引擎有没有过期');
{
  // 重新生成一份到临时目录，跟仓库里的比。不一致就是有人改了源码没重新打包。
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'azskill-'));
  const parts = ['color.js', 'palette.js', 'export.js'];
  const nowSrc = parts.map((f) => fs.readFileSync(path.join(DIR, f), 'utf8')).join('\n');
  const packed = fs.readFileSync(path.join(SKILL, 'lib.mjs'), 'utf8');
  const stripped = parts
    .map((f) => {
      const start = packed.indexOf(`/* ======== ${f} ======== */`);
      const end = parts.indexOf(f) === parts.length - 1
        ? packed.indexOf('export const AzColor')
        : packed.indexOf(`/* ======== ${parts[parts.indexOf(f) + 1]} ======== */`);
      return packed.slice(start + `/* ======== ${f} ======== */\n`.length, end).replace(/\n+$/, '');
    })
    .join('\n');
  ok('lib.mjs 里的引擎跟 docs/ 下的源文件一字不差',
     stripped.replace(/\s+$/gm, '') === nowSrc.replace(/\s+$/gm, ''),
     '不一致就跑 node tools/build-skill.mjs 重新打包');
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('\n命令行本身');
{
  ok('不带参数会给用法并以非零退出', (() => {
    try { run(); return false; } catch (e) { return /用法/.test(String(e.stdout || '')); }
  })());
  ok('认不出的色会报错而不是算出一堆垃圾', (() => {
    try { run('zzz'); return false; } catch (e) { return /认不出这个色/.test(String(e.stderr || '')); }
  })());
  ok('没有的格式会报错并列出可选项', (() => {
    try { run('#016c73', 'nope'); return false; } catch (e) { return /没有这种格式/.test(String(e.stderr || '')); }
  })());
  ok('rgb() 也能当输入', run('rgb(1 108 115)', 'css').includes('#016c73'));
  ok('不带格式时默认出「给 AI 的约束」', run('#016c73').includes('## 硬性要求'));

  const copied = run('#6366f1', 'check');
  ok('直接抄来的 indigo-500 判为「同一个色号」',
     /撞衫：色相 277°/.test(copied) && /同一个色号/.test(copied), copied.split('\n')[2]);
  const check = run('#1e40d8', 'check');
  ok('离默认色很近的蓝也判撞衫，措辞是「会被认成同一个」',
     /撞衫：色相 266°/.test(check) && /认成同一个/.test(check), check.split('\n')[2]);
  ok('check 给了两条出路，不是只让人换色系', /出路一/.test(check) && /出路二/.test(check));
  ok('  出路一里每条都报了走了多少、拉开了多少', (check.match(/ΔE 0[.]\d{3}/g) || []).length >= 4);
  ok('  出路二按「保住原色度」报，不是按「离蓝紫多远」', /保住原色度 \d+%/.test(check));

  // 立场那一条：在这一带里但已经调开的色，必须放行，而且不再劝他换
  const mine = run('#454b85', 'check');
  ok('调过的靛 #454b85 判为过关，而不是撞衫',
     /过关：色相 277°/.test(mine) && !/出路一/.test(mine), mine.split('\n')[2]);
  const teal = run('#016c73', 'check');
  ok('check 认出青色过关', /过关：色相 203°/.test(teal), teal.split('\n')[2]);
  ok('check 会报自动配色达没达标', /全部达标|处不达标/.test(teal));
}

console.log('\n命令行 vs 网页：必须逐字节相同');
{
  const html = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');
  const FORMATS = ['css', 'tw4', 'tw3', 'shadcn', 'element', 'antd', 'scss', 'tokens', 'prompt'];

  for (const hex of ['#016c73', '#1e40d8', '#c81e3a', '#00953a']) {
    const dom = new JSDOM(html, {
      runScripts: 'outside-only', pretendToBeVisual: true,
      url: 'https://design.azi36.com/tools/contrast/?c=' + hex.slice(1),
    });
    const w = dom.window;
    w.navigator.clipboard = { writeText: () => Promise.resolve() };
    for (const f of ['color.js', 'palette.js', 'export.js', 'app.js']) {
      w.eval(fs.readFileSync(path.join(DIR, f), 'utf8'));
    }
    w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
    const tabs = Array.from(w.document.querySelectorAll('#exportTabs .wb-fmt'));

    const diff = [];
    for (const key of FORMATS) {
      tabs.find((b) => b.dataset.fmt === key).dispatchEvent(new w.Event('click', { bubbles: true }));
      const web = w.document.querySelector('#css').textContent;
      const cli = run(hex, key);
      if (web !== cli) diff.push(key);
    }
    ok(`${hex} 的九种格式，网页与命令行完全一致`, diff.length === 0, diff.join('、'));
  }
}

console.log('\nSKILL.md 该讲的规矩都讲了');
{
  const md = fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8');
  ok('有 name 和 description 的 frontmatter', /^---\nname: az-design-color\ndescription: /.test(md));
  ok('description 写了触发场景（AI 生成的界面很丑那类）', /一眼假|很 AI|蓝紫/.test(md.split('---')[1]));
  ok('讲了深色必须写两遍', md.includes('必须写两遍') && md.includes('prefers-color-scheme'));
  ok('讲了 outline-offset 不能删', md.includes('outline-offset'));
  ok('讲了禁用态别用 opacity', md.includes('opacity'));
  ok('讲了语义色色相不能动', md.includes('色相不能动'));
  ok('讲了撞衫区的坐标', md.includes('260°–304°'));
  ok('讲了中文那一档', md.includes('Lc 90') && md.includes('16px'));
  ok('命令行用法写对了（格式名跟实现对得上）',
     ['css', 'tw4', 'tw3', 'shadcn', 'element', 'antd', 'scss', 'tokens', 'prompt', 'check']
       .every((k) => md.includes('`' + k + '`')));
}

console.log(`\n${fails === 0 ? '全部通过' : fails + ' 项不通过'}\n`);
process.exit(fails ? 1 : 0);
