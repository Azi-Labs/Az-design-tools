/* 状态色 / 语义色 / 撞衫 / 九种导出格式。
   全部走真实页面（jsdom 里点标签页读结果），测的是用户真会拿到的东西，
   不是绕过界面直接调函数。

   导出这块的重点只有一个：**token 名必须跟各家官方源文件对得上**。
   名字错一个字母，整块粘进去就是不生效，比不给还糟。 */

import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'tools', 'contrast');

let fails = 0;
const ok = (name, cond, extra) => {
  if (!cond) fails++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${extra ? ' — ' + extra : ''}`);
};

function open(query) {
  const html = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');
  const errors = [];
  const dom = new JSDOM(html, {
    runScripts: 'outside-only', pretendToBeVisual: true,
    url: 'https://design.azi36.com/tools/contrast/' + (query || ''),
  });
  const w = dom.window;
  w.addEventListener('error', (e) => errors.push(e.message));
  w.navigator.clipboard = { writeText: (t) => { w.__copied = t; return Promise.resolve(); } };
  for (const f of ['color.js', 'palette.js', 'export.js', 'app.js']) {
    try { w.eval(fs.readFileSync(path.join(DIR, f), 'utf8')); }
    catch (e) { errors.push(`${f}: ${e.message}`); }
  }
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  const $ = (s) => w.document.querySelector(s);
  const $$ = (s) => Array.from(w.document.querySelectorAll(s));
  const exportAs = (key) => {
    const b = $$('#exportTabs .wb-fmt').find((x) => x.dataset.fmt === key);
    b.dispatchEvent(new w.Event('click', { bubbles: true }));
    return $('#css').textContent;
  };
  return { w, errors, $, $$, exportAs };
}

const P = open();
ok('页面加载没抛错', P.errors.length === 0, P.errors.join(' | '));

/* ---------- 状态色 ---------- */

console.log('\n状态色');
{
  const boxes = P.$$('#states .sg-mode');
  ok('浅色深色两块都渲染了', boxes.length === 2);
  for (const [i, mode] of [[0, '浅色'], [1, '深色']]) {
    const rows = boxes[i].querySelectorAll('.sg-row');
    ok(`${mode}：常态/悬停/按下/禁用/焦点环 五行齐`, rows.length === 5, `实际 ${rows.length}`);
  }
  ok('五种状态的色值互不相同（不是复制粘贴出来的）', (() => {
    const hexes = Array.from(boxes[0].querySelectorAll('.sg-chip')).map((n) => n.dataset.copy);
    return new Set(hexes).size >= 4;
  })());
  const fail = P.$$('#states .bd-fail');
  ok('默认状态色没有红色徽标', fail.length === 0, fail.map((n) => n.textContent).join(', '));
}

/* ---------- 语义色 ---------- */

console.log('\n语义色');
{
  const cards = P.$$('#semantic .sem-card');
  ok('四个语义色都有卡片', cards.length === 4);
  ok('卡名是成功/警告/危险/信息', cards.map((c) => c.querySelector('h4').textContent).join(',') === '危险,警告,成功,信息',
     cards.map((c) => c.querySelector('h4').textContent).join(','));
  const fail = P.$$('#semantic .bd-fail');
  ok('默认语义色没有红色徽标', fail.length === 0, fail.map((n) => n.textContent).join(', '));

  // 提示文字有两处要站得住：语义浅底上（提示条里）和页面底上（表单下面那行小字）
  {
    const C = P.w.AzColor;
    const css = P.exportAs('css');
    const pick = (mode, key) => {
      const block = mode === 'light'
        ? css.slice(css.indexOf(':root {'), css.indexOf(':root[data-theme'))
        : css.slice(css.indexOf(':root[data-theme'));
      const m = block.match(new RegExp('--' + key + ':\\s*(#[0-9a-f]{6})'));
      return m && C.parseHex(m[1]);
    };
    let bad = [];
    for (const mode of ['light', 'dark']) {
      for (const k of ['success', 'warning', 'danger', 'info']) {
        const t = pick(mode, k + '-text'), b = pick(mode, k + '-bg'), page = pick(mode, 'bg');
        for (const [where, on] of [['浅底', b], ['页面底', page]]) {
          const r = C.wcagRatio(t, on), lc = Math.abs(C.apcaLc(t, on));
          if (r < 4.5 || lc < 75) bad.push(`${mode}/${k}/${where} ${r.toFixed(2)}:1 Lc${lc.toFixed(0)}`);
        }
      }
    }
    ok('八组语义文字在两种底上都到正文级', bad.length === 0, bad.join(' | '));
  }

  // 主色换成绿色时，得当面说「跟成功撞了」
  const G = open('?c=00953a');
  const warns = G.$$('#semantic .bd-warn').map((n) => n.textContent);
  ok('主色是绿时，语义区出现「跟主色撞了」的提示', warns.includes('跟主色撞了'), warns.join(','));
  ok('  但危险色仍然是红的（没跟着主色转）', (() => {
    const css = G.exportAs('css');
    const m = css.match(/--danger:\s*(#[0-9a-f]{6})/);
    if (!m) return false;
    const hue = G.w.AzColor.rgbToOklch(G.w.AzColor.parseHex(m[1])).h;
    return G.w.AzColor.hueGap(hue, 25) < 20;
  })());
}

/* ---------- 撞衫 ---------- */

console.log('\n撞衫');
{
  const B = open('?c=1e40d8');
  const txt = B.$('#crowd').textContent;
  ok('撞衫的蓝被判为「离默认色太近」', txt.includes('离默认色太近'), txt.slice(0, 60));
  ok('  并报出了具体的色差数字，不是只说「撞了」', /色差 0[.]\d{3}/.test(txt), (txt.match(/色差 0[.]\d{3}/) || [''])[0]);
  ok('  列出了六个参照色', B.$$('#crowd .cw-ref').length === 6);
  ok('  两条出路都给了：不换色系 + 换色相', /出路一/.test(txt) && /出路二/.test(txt));
  ok('  给了方案卡片', B.$$('#crowd .cw-card').length >= 6, String(B.$$('#crowd .cw-card').length));

  const teal = P.$('#crowd').textContent;
  ok('青色被判为「不在这一带」', teal.includes('不在这一带'), teal.slice(0, 60));
  ok('  过关的色不再被推销替代色', P.$$('#crowd .cw-card').length === 0);

  // 立场那一条：在这一带里、但已经调成自己的色，必须放行而不是判死
  const mine = open('?c=454b85');
  const mt = mine.$('#crowd').textContent;
  ok('调过的靛 #454b85 仍在带内，但放行', mt.includes('在这一带，但是你自己的色'), mt.slice(0, 60));
  ok('  并说清了蓝紫本身没错', mt.includes('蓝紫本身没有错'));
  ok('  也不给它推替代色', mine.$$('#crowd .cw-card').length === 0);

  // 点一张推荐卡就该真的换主色
  const card = B.$$('#crowd .cw-card')[0];
  const want = card.querySelector('.hex').textContent;
  card.dispatchEvent(new B.w.Event('click', { bubbles: true }));
  ok(`点推荐卡换主色 → ${want}`, B.$('#hex').value === want, B.$('#hex').value);
}

/* ---------- 九种导出 ---------- */

console.log('\n导出：每种都得能生成，且不许漏出 undefined');
const OUT = {};
for (const key of ['css', 'tw4', 'tw3', 'shadcn', 'element', 'antd', 'scss', 'tokens', 'prompt']) {
  const s = P.exportAs(key);
  OUT[key] = s;
  ok(`${key.padEnd(8)} 生成 ${String(s.length).padStart(5)} 字`, s.length > 200);
  ok(`  ${key} 没有 undefined / NaN / [object`, !/undefined|NaN|\[object/.test(s),
     (s.match(/undefined|NaN|\[object \w+/) || [''])[0]);
}

console.log('\n导出：token 名对照官方源');
{
  const css = OUT.css;
  ok('CSS 有成对的深色规则', css.includes(':root[data-theme="dark"]') && css.includes(':root:not([data-theme="light"])'));
  const grab = (re) => (css.match(re) || [''])[0].match(/--[a-z0-9-]+:\s*#[0-9a-f]{6};/g) || [];
  const a = grab(/:root\[data-theme="dark"\] \{[\s\S]*?\n\}/);
  const b = grab(/:root:not\(\[data-theme="light"\]\) \{[\s\S]*?\n  \}/);
  ok(`CSS 两条深色规则逐行一致（${a.length} 条）`, a.length > 0 && a.join('|') === b.join('|'));
  ok('CSS 带上了 outline-offset（焦点环合规的前提）', /outline-offset:\s*2px/.test(css));
  ok('CSS 含状态色与四个语义色', ['--brand-hover', '--brand-active', '--brand-disabled', '--focus-ring',
    '--success', '--warning', '--danger', '--info'].every((k) => css.includes(k + ':')));

  ok('Tailwind v4 用 @theme 且命名空间是 --color-', OUT.tw4.includes('@theme {') && /--color-brand-600:\s*#/.test(OUT.tw4));
  ok('Tailwind v4 也带上了成对深色', OUT.tw4.includes(':root[data-theme="dark"]') && OUT.tw4.includes('prefers-color-scheme'));
  ok('Tailwind v3 是能直接放进 config 的对象', OUT.tw3.includes('module.exports') && /brand:\s*\{/.test(OUT.tw3));
  ok('Tailwind v3 的 darkMode 同时认 class 和 data-theme', /darkMode:\s*\['class', '\[data-theme="dark"\]'\]/.test(OUT.tw3));

  // shadcn 的 token 名单来自 shadcn-ui/ui 的 apps/v4/app/globals.css
  const SHADCN = ['--background', '--foreground', '--card', '--card-foreground', '--popover',
    '--popover-foreground', '--primary', '--primary-foreground', '--secondary', '--secondary-foreground',
    '--muted', '--muted-foreground', '--accent', '--accent-foreground', '--destructive',
    '--border', '--input', '--ring', '--chart-1', '--chart-5'];
  ok(`shadcn 的 ${SHADCN.length} 个 token 名一个不少`, SHADCN.every((k) => OUT.shadcn.includes(k + ':')),
     SHADCN.filter((k) => !OUT.shadcn.includes(k + ':')).join(','));
  ok('shadcn 深色挂在 .dark 上（不是 data-theme）', OUT.shadcn.includes('.dark {') && !OUT.shadcn.includes(':root[data-theme'));
  ok('shadcn 的值用 oklch()', /--primary:\s*oklch\(/.test(OUT.shadcn));

  ok('Element Plus 的衍生阶命名对', ['--el-color-primary:', '--el-color-primary-light-3:',
    '--el-color-primary-light-9:', '--el-color-primary-dark-2:', '--el-color-danger:'].every((k) => OUT.element.includes(k)));
  ok('Element Plus 的 light-5 确实是主色与白各一半', (() => {
    const C = P.w.AzColor;
    const base = OUT.element.match(/--el-color-primary:\s*(#[0-9a-f]{6})/)[1];
    const l5 = OUT.element.match(/--el-color-primary-light-5:\s*(#[0-9a-f]{6})/)[1];
    return C.toHex(C.mixSrgb([255, 255, 255], C.parseHex(base), 0.5)) === l5;
  })());

  ok('Ant 用的是 seed.ts 里那几个名字', ['colorPrimary', 'colorSuccess', 'colorWarning', 'colorError', 'colorInfo']
    .every((k) => OUT.antd.includes(k + ':')));
  ok('Ant 的深色提醒挂 darkAlgorithm', OUT.antd.includes('theme.darkAlgorithm'));

  ok('SCSS 出了变量并说明了 LESS 怎么换', /\$brand-600:\s*#/.test(OUT.scss) && OUT.scss.includes('LESS'));

  const tok = JSON.parse(OUT.tokens);
  ok('Design Tokens 是合法 JSON 且用 $type/$value', tok.palette.brand['600'].$type === 'color' && /^#/.test(tok.palette.brand['600'].$value));
  ok('Design Tokens 里浅深两套都在', !!tok.semantic.light && !!tok.semantic.dark);
}

console.log('\n给 AI 的约束');
{
  const p = OUT.prompt;
  ok('浅色深色两段都在', p.includes('## 浅色模式') && p.includes('## 深色模式'));
  ok('四个语义色都点了名', ['成功', '警告', '危险', '信息'].every((k) => p.includes(k)));
  ok('讲了深色必须写两遍', p.includes('必须写两遍') && p.includes('prefers-color-scheme'));
  ok('讲了焦点环要 outline-offset', p.includes('outline-offset'));
  ok('禁止用 opacity 做禁用态', p.includes('opacity'));
  // 点名的是六个**具体色号**，不是「不许用蓝紫」—— 后者会把一整片好色一棍子打死
  ok('点名的是六个具体色号，不是一整个色系',
     ['#3b82f6', '#6366f1', '#4f46e5', '#8b5cf6', '#7c3aed', '#a855f7'].every((x) => p.includes(x)));
  ok('  并说明了它们本身不难看，问题是用的人太多', p.includes('本身不难看'));
  ok('里面全是真实色值，没有占位', (p.match(/#[0-9a-f]{6}/g) || []).length >= 20);
  ok('不是代码块，是能直接粘进对话的话', !p.includes('module.exports') && !p.includes('@theme'));
}

console.log('\n换个主色，所有格式都得跟着变');
{
  const R = open('?c=c81e3a');
  for (const key of ['css', 'tw4', 'tw3', 'shadcn', 'element', 'antd', 'scss', 'tokens', 'prompt']) {
    const s = R.exportAs(key);
    const changed = key === 'shadcn' ? !s.includes('oklch(0.484') : s !== OUT[key];
    ok(`${key.padEnd(8)} 跟着主色变了`, changed);
  }
  ok('换色过程没抛错', R.errors.length === 0, R.errors.join(' | '));
}

console.log(`\n${fails === 0 ? '全部通过' : fails + ' 项不通过'}\n`);
process.exit(fails ? 1 : 0);
