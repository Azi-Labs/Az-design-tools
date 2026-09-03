/* 文章页里的活演示，也要真跑一遍。
   这两个演示是文章论点的证据，渲染出来但算错了，比不做还糟。 */

import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DOCS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs');

let fails = 0;
const ok = (name, cond, extra) => {
  if (!cond) fails++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${extra ? ' — ' + extra : ''}`);
};

function load(rel) {
  const html = fs.readFileSync(path.join(DOCS, rel, 'index.html'), 'utf8');
  const errors = [];
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://design.azi36.com/' + rel + '/' });
  const w = dom.window;
  w.addEventListener('error', (e) => errors.push(e.message));
  for (const f of ['tools/contrast/color.js', 'assets/post.js']) {
    try { w.eval(fs.readFileSync(path.join(DOCS, f), 'utf8')); }
    catch (e) { errors.push(`${f}: ${e.message}`); }
  }
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  return { w, errors, $: (s) => w.document.querySelector(s), $$: (s) => Array.from(w.document.querySelectorAll(s)) };
}

/* ---------- 文章一：极性演示 ---------- */

console.log('\nposts/wcag-dark-mode —— 同一比值两种极性');
{
  const { w, errors, $, $$ } = load('posts/wcag-dark-mode');
  ok('脚本没抛错', errors.length === 0, errors.join(' | '));

  const readCell = (which) => {
    const cell = $(`[data-cell="${which}"]`);
    const nums = Array.from(cell.querySelectorAll('.demo-num b')).map((n) => n.textContent);
    return {
      bg: cell.style.background,
      fg: cell.querySelector('[data-body]').style.color,
      ratio: parseFloat(nums[0]),
      lc: parseFloat(nums[1].replace('Lc ', '')),
      hex: nums[3],
    };
  };

  const l = readCell('light'), d = readCell('dark');
  ok('两块都上了色', !!l.fg && !!d.fg && !!l.bg && !!d.bg);
  ok('浅色那块底是白的', /255,\s*255,\s*255|#fff/i.test(l.bg), l.bg);
  ok('深色那块底是黑的', /\(0,\s*0,\s*0\)|#000/i.test(d.bg), d.bg);

  // 这是整篇文章的论点：比值构造成相等，Lc 却差很多
  ok(`两边 WCAG 比值相等（${l.ratio} vs ${d.ratio}）`, Math.abs(l.ratio - d.ratio) < 0.05);
  ok(`两边 APCA 差距显著（Lc ${l.lc} vs ${d.lc}）`, Math.abs(Math.abs(l.lc) - Math.abs(d.lc)) > 20);
  ok('浅底深字的 Lc 更高（文章说的方向）', Math.abs(l.lc) > Math.abs(d.lc));

  // 文章正文写死了「停在 4.5 时是 Lc 71 和 Lc 29」，这两个数必须跟演示对得上
  const slider = $('[data-demo="polarity"] input[type="range"]');
  slider.value = '4.5';
  slider.dispatchEvent(new w.Event('input', { bubbles: true }));
  const l2 = readCell('light'), d2 = readCell('dark');
  ok(`4.5 那一档，浅底深字 Lc ≈ 71（实际 ${l2.lc}）`, Math.abs(Math.abs(l2.lc) - 71) < 2);
  ok(`4.5 那一档，深底浅字 Lc ≈ 29（实际 ${d2.lc}）`, Math.abs(Math.abs(d2.lc) - 29) < 2);
  const body = $('.post-body').textContent;
  ok('正文里引用的 Lc 71 / Lc 29 与演示一致', body.includes('Lc 71') && body.includes('Lc 29'));

  // 拖到两端不能崩
  for (const v of ['1.5', '15', '7.3']) {
    slider.value = v;
    slider.dispatchEvent(new w.Event('input', { bubbles: true }));
  }
  ok('拖到两端不抛错', errors.length === 0, errors.join(' | '));
  ok('拖完仍有数值', !Number.isNaN(readCell('light').ratio));

  // 正文表格里那几个数，拿引擎复核一遍，别让文章跟引擎对不上
  const C = w.AzColor;
  const pairs = [
    ['#e9eaf0', '#101116', 15.70, -93.8],
    ['#a9adbb', '#101116', 8.42, -57.5],
    ['#868b9a', '#101116', 5.54, -39.6],
  ];
  for (const [fg, bg, wantR, wantLc] of pairs) {
    const r = C.wcagRatio(C.parseHex(fg), C.parseHex(bg));
    const lc = C.apcaLc(C.parseHex(fg), C.parseHex(bg));
    ok(`表里 ${fg} on ${bg} 的数字属实（${r.toFixed(2)}:1 / Lc ${lc.toFixed(1)}）`,
       Math.abs(r - wantR) < 0.02 && Math.abs(lc - wantLc) < 0.15);
    ok(`  这两个数确实都写在正文里`, body.includes(wantR.toFixed(2)) && body.includes(String(Math.abs(wantLc))));
  }
}

/* ---------- 文章二：中文/拉丁演示 ---------- */

console.log('\nposts/cjk-contrast —— 同样对比度谁先糊');
{
  const { w, errors, $ } = load('posts/cjk-contrast');
  ok('脚本没抛错', errors.length === 0, errors.join(' | '));

  const stage = $('[data-stage]');
  ok('演示区上了色', !!stage.style.color, stage.style.color);
  ok('色值标注已填', /^#[0-9a-f]{6}$/i.test($('[data-hex]').textContent), $('[data-hex]').textContent);
  ok('比值标注已填', /:1$/.test($('[data-ratio]').textContent), $('[data-ratio]').textContent);
  ok('WCAG 判定已填', $('[data-wcag]').textContent.length > 0, $('[data-wcag]').textContent);

  // 滑杆调的是 Lc 目标，选出来的颜色必须真的接近那个目标
  const C = w.AzColor;
  const slider = $('[data-demo="cjk"] input[type="range"]');
  for (const want of [30, 60, 75, 90, 105]) {
    slider.value = String(want);
    slider.dispatchEvent(new w.Event('input', { bubbles: true }));
    const hex = $('[data-hex]').textContent;
    const got = Math.abs(C.apcaLc(C.parseHex(hex), [255, 255, 255]));
    ok(`目标 Lc ${want} → 选中 ${hex}，实际 Lc ${got.toFixed(1)}`, Math.abs(got - want) < 1.5);
  }

  // 眯眼开关
  const toggle = $('.demo-toggle');
  ok('眯眼默认关着', toggle.getAttribute('aria-pressed') === 'false');
  toggle.dispatchEvent(new w.Event('click', { bubbles: true }));
  ok('点一下打开，并给演示区加上模糊类', toggle.getAttribute('aria-pressed') === 'true' && stage.classList.contains('on'));
  toggle.dispatchEvent(new w.Event('click', { bubbles: true }));
  ok('再点一下关掉', toggle.getAttribute('aria-pressed') === 'false' && !stage.classList.contains('on'));

  ok('全程没抛错', errors.length === 0, errors.join(' | '));

  // 文章里那张笔画数图，数字别写错
  const glyphs = Array.from(w.document.querySelectorAll('.glyph')).map((g) => [
    g.querySelector('b').textContent, g.querySelector('i').textContent,
  ]);
  const KNOWN = { o: '1', m: '3', 的: '8', 是: '9', 说: '9', 操: '16', 警: '19' };
  const wrong = glyphs.filter(([ch, n]) => KNOWN[ch] !== n);
  ok('笔画数标注跟预期一致', wrong.length === 0, JSON.stringify(wrong));
}

/* ---------- 两篇共同的要求 ---------- */

console.log('\n两篇共同');
for (const rel of ['posts/wcag-dark-mode', 'posts/cjk-contrast']) {
  const { $, $$ } = load(rel);
  ok(`${rel} 标注了外推边界（post-caveat）`, !!$('.post-caveat'));
  ok(`${rel} 文末有去处`, !!$('.post-next a'));

  /* 右栏目录是从正文现扫的，不是手写的。手写那份迟早跟正文对不上，
     所以这里对着正文里的标题逐条核，顺便确认锚点真能跳到东西上。 */
  const heads = $$('.post-body h2, .post-body h3');
  const items = $$('[data-toc] .pa-item');
  ok(`${rel} 目录条数跟正文标题数一致`, items.length === heads.length && heads.length > 0,
     `目录 ${items.length} / 标题 ${heads.length}`);
  ok(`${rel} 目录文字跟标题逐条对得上`,
     items.every((a, i) => a.textContent === heads[i].textContent),
     items.map((a) => a.textContent).join(' | ').slice(0, 60));
  ok(`${rel} 每个锚点都指到真实存在的标题`,
     items.every((a) => {
       const id = a.getAttribute('href').slice(1);
       return id && !!$('#' + id);
     }));
  ok(`${rel} h3 缩进成子项`,
     items.filter((a) => a.classList.contains('sub')).length
       === heads.filter((h) => h.tagName === 'H3').length);
  ok(`${rel} 高亮正好一项`, $$('[data-toc] .pa-item.on').length === 1);
  ok(`${rel} 目录盒子生成后才露出来`, $('[data-toc]').parentNode.hidden === false);
  ok(`${rel} 进度显示已经填上`, /^\d+%$/.test($('[data-progress]').textContent), $('[data-progress]').textContent);
}

console.log(`\n${fails === 0 ? '全部通过' : fails + ' 项不通过'}\n`);
process.exit(fails ? 1 : 0);
