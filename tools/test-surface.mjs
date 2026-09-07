/* 质感引擎 + 质感页面。
   ① 引擎的数对不对：期望值来自外部口径（CSS Compositing 的 source-over 公式、
      CSS Backgrounds 3 的高斯模糊定义、标准正态分布表、CSS Images 4 的插值规则、
      Material 深色主题的覆盖层表），不拿引擎自己的输出反过来当答案；
   ② 左栏导航那份数据跟磁盘上的页面对得上；
   ③ 每个专题页在 jsdom 里真跑一遍：导航、目录、演示、复制。 */

import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs');
const DIR = path.join(DOCS, 'tools', 'surface');
const CONTRAST = path.join(DOCS, 'tools', 'contrast');

let fails = 0;
const ok = (name, cond, extra) => {
  if (!cond) fails++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${extra ? ' — ' + extra : ''}`);
};
const near = (name, got, want, tol) =>
  ok(`${name}：${Number(got).toFixed(4)}（期望 ${want} ±${tol}）`, Math.abs(got - want) <= tol);

/* ---------- 引擎 ---------- */

const g = {};
for (const f of [path.join(CONTRAST, 'color.js'), path.join(CONTRAST, 'palette.js'), path.join(DIR, 'surface.js')]) {
  new Function('window', fs.readFileSync(f, 'utf8'))(g);
}
const C = g.AzColor, P = g.AzPalette, S = g.AzSurface;
const hex = (s) => C.parseHex(s);

console.log('\n半透明叠底：CSS Compositing 的 source-over');
{
  // co = Cs×α + Cb×(1−α)，在 sRGB 编码值上直接算，跟浏览器一致
  ok('50% 黑压白 = 127.5 → 取整 128（浏览器渲染 rgba(0,0,0,.5) 得 #808080）',
     S.over([0, 0, 0], 0.5, [255, 255, 255]).join() === '128,128,128');
  ok('50% 红压白 = (255, 127.5, 127.5)', S.composite([255, 0, 0], 0.5, [255, 255, 255]).join() === '255,127.5,127.5');
  ok('α=1 就是前景本身', S.over([1, 2, 3], 1, [255, 255, 255]).join() === '1,2,3');
  ok('α=0 就是底本身', S.over([1, 2, 3], 0, [255, 255, 255]).join() === '255,255,255');
  ok('多层叠：先 50% 黑再 50% 白，等于 50% 灰再往白拉一半 = 191.25',
     Math.abs(S.stack([255, 255, 255], [{ rgb: [0, 0, 0], alpha: .5 }, { rgb: [255, 255, 255], alpha: .5 }])[0] - 191.25) < 1e-9);

  // 黑字 60% 压白：成色 #666666，WCAG 里 #666 对白是 5.74:1（WebAIM 那种检查器的常见答案）
  const t = S.alphaText([0, 0, 0], 0.6, [255, 255, 255]);
  ok('60% 黑字压白 = #666666', t.hex === '#666666', t.hex);
  near('  它对白底的对比度', t.ratio, 5.74, 0.01);
  // 要过 4.5：白底上最浅的达标灰是 #767676（4.54:1，WebAIM 反复引用的那个数），
  // 黑压白 α=0.53 得 #787878（4.42）不够，0.54 得 #757575（4.61）过线
  const a = S.minAlpha([0, 0, 0], [255, 255, 255], 4.5);
  ok('黑字过 4.5 至少 α=0.54', a === 0.54, String(a));
  ok('  0.53 的成色 #787878 确实不够', C.toHex(S.over([0, 0, 0], 0.53, [255, 255, 255])) === '#787878'
     && C.wcagRatio(hex('#787878'), [255, 255, 255]) < 4.5);
  ok('  #767676 对白是 4.54', Math.abs(C.wcagRatio(hex('#767676'), [255, 255, 255]) - 4.54) < 0.01);
  ok('永远过不了线时返回 null', S.minAlpha([250, 250, 250], [255, 255, 255], 4.5) === null);

  const w = S.worstBackdrop([255, 255, 255], 0.8, [
    { name: '白', rgb: [255, 255, 255] }, { name: '黑', rgb: [0, 0, 0] }, { name: '中灰', rgb: [128, 128, 128] },
  ]);
  ok('半透明白字最糟的底是白', w.name === '白' && w.ratio === 1);
}

console.log('\n毛玻璃：夹在压黑和压白两个极值之间');
{
  // 白蒙层 60%，压黑得 153 灰：Y = ((153/255+.055)/1.055)^2.4 = 0.3185，对黑字 (0.3185+.05)/.05 = 7.37
  const r = S.glassWorst([255, 255, 255], 0.6, [0, 0, 0]);
  ok('黑字：最坏点在内容是纯黑时', r.at === 'black');
  near('  那时的对比度', r.ratio, 7.37, 0.02);
  ok('  压白的那头是纯白', C.toHex(r.hi) === '#ffffff');

  // 字的亮度落在区间内：一定有一种内容让字消失
  const mid = S.glassWorst([255, 255, 255], 0.5, [128, 128, 128]);
  ok('中灰字压 50% 白蒙层：某种内容下会被吞掉，比值记 1', mid.at === 'inside' && mid.ratio === 1);

  // 白蒙层配黑字，α 从小到大对比度单调上升，minGlassAlpha 给出第一个过线的
  const a = S.minGlassAlpha([255, 255, 255], [0, 0, 0], 4.5);
  ok('黑字过 4.5 至少 α=' + a, a !== null && S.glassWorst([255, 255, 255], a, [0, 0, 0]).ratio >= 4.5
     && S.glassWorst([255, 255, 255], a - 0.01, [0, 0, 0]).ratio < 4.5);
  // 手算核一次：黑字要 4.5 意味着玻璃压黑后 Y ≥ 4.5 × 0.05 − 0.05 = 0.175，
  // 解 gamma：通道值 ≥ 255 × (0.175^(1/2.4) × 1.055 − 0.055) = 116.1，取 117 → α ≥ 117/255 = 0.459 → 0.46
  ok('  跟手算的 0.46 一致', a === 0.46, String(a));
  ok('灰蒙层配灰字，怎么调都过不了 4.5，返回 null', S.minGlassAlpha([128, 128, 128], [110, 110, 110], 4.5) === null);
}

console.log('\n渐变：sRGB 插值中段塌灰，OKLCH 不会');
{
  const blue = hex('#0000ff'), yellow = hex('#ffff00');
  const s = S.gradientSamples([{ rgb: blue }, { rgb: yellow }], 'srgb', 2);
  ok('蓝→黄 sRGB 中点 = #808080（127.5 取整 128）', C.toHex(s[1].rgb) === '#808080', C.toHex(s[1].rgb));
  const gs = S.gradientGrey([{ rgb: blue }, { rgb: yellow }], 'srgb');
  ok('  Oklab 里的色度掉到接近零', gs.c < 0.01, gs.c.toFixed(4));
  const go = S.gradientGrey([{ rgb: blue }, { rgb: yellow }], 'oklch');
  ok('  OKLCH 插值中段仍保有色度', go.c > 0.1, go.c.toFixed(4));
  ok('  两端本身就是高色度', gs.endsMin > 0.15);

  // 色相走短弧：红(29°)→蓝(264°) 的短弧是经过品红那一侧（差 −125°），不是转过绿
  const mid = C.rgbToOklch(S.lerpOklch(hex('#ff0000'), hex('#0000ff'), 0.5));
  ok('红→蓝 OKLCH 中点走短弧，落在品红一侧（h≈326°）', mid.h > 300 && mid.h < 350, mid.h.toFixed(1));

  // 白字压「浅蓝→深蓝」：最难读的一点在浅的那头
  const w = S.gradientWorst([{ rgb: hex('#60a5fa') }, { rgb: hex('#1e3a8a') }], [255, 255, 255], 'srgb');
  ok('白字压浅→深渐变，最差点在 t=0', w.t === 0);
  near('  那一点的对比度就是 #60a5fa 对白', w.ratio, C.wcagRatio([255, 255, 255], hex('#60a5fa')), 1e-9);
  ok('  带了 WCAG 判定', w.wcag && w.wcag.label);
  // 三段渐变、指定位置
  const three = S.gradientSamples([{ rgb: [0, 0, 0], at: 0 }, { rgb: [255, 255, 255], at: 0.25 }, { rgb: [0, 0, 0], at: 1 }], 'srgb', 4);
  ok('三站渐变按 at 定位：t=0.25 正好是白', C.toHex(three[1].rgb) === '#ffffff');
}

console.log('\n阴影：CSS Backgrounds 3 的 σ = blur/2，覆盖率查正态分布');
{
  near('Φ(0) = 0.5', S.Phi(0), 0.5, 1e-6);
  near('Φ(1) = 0.8413（标准正态表）', S.Phi(1), 0.8413, 1e-4);
  near('Φ(−1.96) = 0.0250', S.Phi(-1.96), 0.025, 1e-4);
  near('erf(0.5) = 0.5205', S.erf(0.5), 0.5205, 1e-4);

  // 0 4px 14px：σ=7，下边缘 Φ(4/7)=Φ(0.5714)=0.7161
  const p = S.shadowPeak({ x: 0, y: 4, blur: 14, spread: 0, alpha: 1 });
  near('0 4px 14px 在下边缘的覆盖率', p.coverage, 0.7161, 5e-4);
  near('  乘上 α=.05 后眼睛看到的是', S.shadowPeak({ x: 0, y: 4, blur: 14, spread: 0, alpha: .05 }).alpha, 0.0358, 5e-4);
  ok('没有模糊、有偏移：覆盖率 1', S.shadowPeak({ x: 0, y: 2, blur: 0, spread: 0, alpha: .3 }).coverage === 1);
  ok('没有模糊、没偏移、没扩散：什么都看不见', S.shadowPeak({ x: 0, y: 0, blur: 0, spread: 0, alpha: 1 }).coverage === 0);
  ok('只有扩散也算：spread 4 blur 0 → 1', S.shadowPeak({ x: 0, y: 0, blur: 0, spread: 4, alpha: 1 }).coverage === 1);
  near('负偏移取上边缘：0 −4px 14px 也是 0.7161', S.shadowPeak({ x: 0, y: -4, blur: 14, spread: 0, alpha: 1 }).coverage, 0.7161, 5e-4);

  const layers = S.parseShadow('0 1px 2px rgba(0,0,0,.04), 0 4px 14px rgba(0,0,0,.05)');
  ok('多层阴影解析出 2 层', layers.length === 2);
  ok('  第二层 y=4 blur=14 α=.05', layers[1].y === 4 && layers[1].blur === 14 && Math.abs(layers[1].alpha - .05) < 1e-9);
  ok('颜色写在前面也行', S.parseShadow('rgba(0,0,0,.2) 0 2px 8px')[0].blur === 8);
  ok('inset 标出来', S.parseShadow('inset 0 1px 0 #fff')[0].inset === true);
  ok('none 是空数组', S.parseShadow('none').length === 0);
  ok('8 位 hex 的 α：#00000080 ≈ 0.502', Math.abs(S.parseColorAlpha('#00000080').alpha - 128 / 255) < 1e-9);
  ok('rgb() 斜杠写法：rgb(0 0 0 / 40%) → 0.4', Math.abs(S.parseColorAlpha('rgb(0 0 0 / 40%)').alpha - 0.4) < 1e-9);
  ok('rem 换成 px', S.parseShadow('0 .5rem 1rem #000')[0].y === 8);

  // 主站卡片阴影压在白底上：边缘成色 = 白 × 叠两层
  const e = S.shadowEdge(layers, [255, 255, 255]);
  ok('主站卡片阴影在白底上的边缘成色', /^#[0-9a-f]{6}$/.test(e.hex), e.hex);
  ok('  看得见的门槛跟配色工作台的分隔线是同一个数', S.EDGE_MIN === P.KINDS.edge.wcag);
  ok('  这份阴影在白底上看不见（对比度 ' + e.ratio.toFixed(2) + '）', e.visible === false);
  const strong = S.shadowEdge(S.parseShadow('0 8px 30px rgba(0,0,0,.12)'), [255, 255, 255]);
  ok('浮层阴影 0 8px 30px .12 看得见', strong.visible === true, strong.ratio.toFixed(2));
  // 深色底：同一份阴影几乎消失
  const dark = S.shadowEdge(S.parseShadow('0 8px 30px rgba(0,0,0,.12)'), hex('#101116'));
  ok('同一份阴影压在 #101116 上对比度掉到 ' + dark.ratio.toFixed(2), dark.ratio < strong.ratio);

  // Material 深色主题的覆盖层表：1dp 5%，24dp 16%
  const e1 = S.darkElevation(hex('#121212'), 1), e24 = S.darkElevation(hex('#121212'), 24);
  ok('1dp 覆盖 5% 白', e1.pct === 5 && e1.hex === C.toHex(S.over([255, 255, 255], .05, hex('#121212'))));
  ok('24dp 覆盖 16% 白', e24.pct === 16);
  ok('  #121212 + 5% 白 = #1e1e1e（Material 文档里画的那个色）', e1.hex === '#1e1e1e', e1.hex);
  ok('没在表里的 dp 取不超过它的那一档：5dp → 4dp 的 9%', S.darkElevation(hex('#121212'), 5).pct === 9);
}

console.log('\n分割线');
{
  const d = S.dividerOn([0, 0, 0], 0.08, [255, 255, 255]);
  ok('8% 黑压白 = #ebebeb', d.hex === '#ebebeb', d.hex);
  ok('  差一点不到线（' + d.ratio.toFixed(2) + ' < ' + S.EDGE_MIN + '）', d.visible === false);
  const d10 = S.dividerOn([0, 0, 0], 0.10, [255, 255, 255]);
  ok('10% 黑压白 = #e6e6e6，看得见（' + d10.ratio.toFixed(2) + '）', d10.hex === '#e6e6e6' && d10.visible === true);
  const faint = S.dividerOn([0, 0, 0], 0.03, [255, 255, 255]);
  ok('3% 黑压白看不见（' + faint.ratio.toFixed(2) + '）', faint.visible === false);
  const a = S.minDividerAlpha([0, 0, 0], [255, 255, 255]);
  ok('黑线压白至少 α=' + a + ' 才看得见', a !== null && S.dividerOn([0, 0, 0], a, [255, 255, 255]).visible
     && !S.dividerOn([0, 0, 0], a - 0.01, [255, 255, 255]).visible);
  const ad = S.minDividerAlpha([255, 255, 255], hex('#101116'));
  ok('白线压深底至少 α=' + ad, ad !== null && ad > 0);
}

console.log('\n圆角：内径 = 外径 − 间距');
{
  ok('外 16 内距 8 → 内 8', S.innerRadius(16, 8) === 8);
  ok('间距比外径还大 → 内 0，不出负数', S.innerRadius(8, 12) === 0);
  const bad = S.checkNesting(16, 8, 16);
  ok('内层照抄外层判不对，差 8', bad.ok === false && bad.delta === 8);
  ok('照公式来的判对', S.checkNesting(16, 8, 8).ok === true);
  const sc = S.radiusScale(8);
  ok('刻度从 8 展开：4 / 6 / 8 / 12 / 16 / full', [sc.xs, sc.sm, sc.md, sc.lg, sc.xl].join() === '4,6,8,12,16' && sc.full === 9999);
}

console.log('\n令牌盘点');
{
  const css = `
    :root { --r: 8px; }
    /* 注释里的 border-radius: 99px 不算 */
    .a { border-radius: 4px; box-shadow: 0 1px 2px rgba(0,0,0,.1); color: #FFF; padding: 8px 12px; }
    .b { border-radius: 6px; box-shadow: 0 1px 2px rgba(0,0,0,.1); background: #ffffff; z-index: 9999; }
    .c { border-radius: 8px 8px 0 0; opacity: .5; font-size: 14px; }
    .d { border-radius: var(--r); font-size: 16px; color: rgb(0 0 0 / 50%); }
    .btn:disabled { opacity: .4; }
    a:focus { outline: none; }
    @media (max-width: 600px) { .e { border-radius: 12px; font-size: 13px; } }
  `;
  const inv = S.cssInventory(css);
  const vals = (k) => inv[k].map((x) => x.value).join(' ');
  ok('圆角 5 种（4 6 8 0 12），var() 不算，注释不算', inv.radius.length === 5, vals('radius'));
  ok('  按数值排序', vals('radius') === '0 4px 6px 8px 12px');
  ok('  8px 出现 2 次（8px 8px 0 0 里两次）', inv.radius.find((x) => x.value === '8px').count === 2);
  ok('阴影同一份写两处只算 1 种', inv.shadow.length === 1 && inv.shadow[0].count === 2);
  ok('颜色 #FFF 和 #ffffff 归成一种', inv.colors.filter((x) => x.value === '#ffffff').length === 1
     && inv.colors.find((x) => x.value === '#ffffff').count === 2, vals('colors'));
  ok('字号 3 种，@media 里的也数到', inv.fontSize.length === 3, vals('fontSize'));
  ok('z-index 9999 被点名', inv.flags.some((f) => f.id === 'z-big'));
  ok('禁用态用 opacity 判 fail', inv.flags.find((f) => f.id === 'disabled-opacity')?.level === 'fail');
  ok('outline: none 判 fail', inv.flags.find((f) => f.id === 'outline-none')?.level === 'fail');
  ok('fail 排在 warn 前面', inv.flags[0].level === 'fail');
  ok('有自定义属性就不报「一个变量都没有」', !inv.flags.some((f) => f.id === 'no-vars'));
  ok('每条 flag 都有 why', inv.flags.every((f) => f.why && f.why.length > 15));

  const many = S.cssInventory(Array.from({ length: 7 }, (_, i) => `.x${i} { border-radius: ${i * 3}px; }`).join(''));
  ok('圆角超过 5 种会提醒', many.flags.some((f) => f.id === 'radius'));
  ok('空输入不崩', S.cssInventory('').decls === 0 && S.cssInventory(null).flags.length === 0);
}

/* ---------- 首页那张演示卡里写死的数 ----------
   卡片不加载引擎，数字是写死的，所以在这里对着引擎核一遍，引擎改了这里会红。 */

console.log('\n首页质感卡里写死的数');
{
  const home = fs.readFileSync(path.join(DOCS, 'index.html'), 'utf8');
  const W = [255, 255, 255], K = [0, 0, 0];
  const t = S.alphaText(K, .6, W);
  ok(`rgba(0,0,0,.6) 压白 = ${t.hex} / ${t.ratio.toFixed(2)}:1`, home.includes(t.hex) && home.includes(t.ratio.toFixed(2) + ':1'));
  const e = S.shadowEdge(S.parseShadow('0 1px 2px rgba(0,0,0,.04), 0 4px 14px rgba(0,0,0,.05)'), W);
  ok(`卡片阴影边缘 ${e.hex} / ${e.ratio.toFixed(2)}:1，看不见`, home.includes(e.hex) && home.includes(e.ratio.toFixed(2) + ':1') && !e.visible);
  const gw = S.glassWorst(W, .6, K);
  ok(`白蒙层 60% 配黑字最坏 ${gw.ratio.toFixed(2)}:1，色块 ${C.toHex(gw.lo)}`, home.includes(gw.ratio.toFixed(2) + ':1') && home.includes(C.toHex(gw.lo)));
  const mid = C.toHex(S.gradientSamples([{ rgb: hex('#0000ff') }, { rgb: hex('#ffff00') }], 'srgb', 2)[1].rgb);
  ok(`蓝→黄 sRGB 中点 ${mid}`, home.includes(mid));
  ok('外 16 内距 8 → 内 8', S.innerRadius(16, 8) === 8 && home.includes('内圆角 8'));
}

/* ---------- 左栏导航的数据 ---------- */

console.log('\n左栏导航跟磁盘上的页面对得上');
const NAV = (() => {
  const n = {};
  new Function('window', fs.readFileSync(path.join(DIR, 'nav.js'), 'utf8'))(n);
  return n.AzSurfaceNav;
})();
{
  ok('有分组', Array.isArray(NAV.groups) && NAV.groups.length >= 3);
  const items = NAV.groups.flatMap((gp) => gp.items);
  ok('每条都有 slug / title / blurb', items.every((it) => it.slug && it.title && it.blurb));
  for (const it of items) {
    ok(`${it.title} → surface/${it.slug}/index.html 存在`, fs.existsSync(path.join(DIR, it.slug, 'index.html')));
  }
  const slugs = items.map((it) => it.slug);
  ok('slug 不重复', new Set(slugs).size === slugs.length);
  // 磁盘上有的专题目录，导航里必须都有：漏一条那一页就没有入口
  const dirs = fs.readdirSync(DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  for (const d of dirs) ok(`目录 ${d} 在导航里`, slugs.includes(d));
  // 总览页要把每一条都静态列出来，没有脚本也找得到路
  const hub = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');
  for (const it of items) ok(`总览页静态链接到 ${it.title}`, hub.includes(`href="${it.slug}/"`));
}

/* ---------- 页面 ---------- */

console.log('\n每个页面在 jsdom 里真跑一遍');

function load(rel, url) {
  const file = path.join(DIR, rel, 'index.html');
  const html = fs.readFileSync(file, 'utf8');
  const errors = [];
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url });
  const w = dom.window;
  w.addEventListener('error', (e) => errors.push(e.message));
  w.navigator.clipboard = { writeText: (t) => { w.__copied = t; return Promise.resolve(); } };
  const scripts = [...html.matchAll(/<script src="([^"?]+)(?:\?[^"]*)?"><\/script>/g)].map((m) => m[1]);
  for (const src of scripts) {
    const abs = path.resolve(path.dirname(file), src);
    try { w.eval(fs.readFileSync(abs, 'utf8')); } catch (e) { errors.push(`${src}: ${e.message}`); }
  }
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  return { w, errors, $: (s) => w.document.querySelector(s), $$: (s) => Array.from(w.document.querySelectorAll(s)) };
}

const items = NAV.groups.flatMap((gp) => gp.items);
for (const it of [{ slug: '', title: '总览' }, ...items]) {
  const rel = it.slug;
  const url = 'https://design.azi36.com/tools/surface/' + (rel ? rel + '/' : '');
  const { w, errors, $, $$ } = load(rel, url);
  console.log(`\n  · ${it.title}`);
  ok('脚本没抛错', errors.length === 0, errors.join(' | '));
  const nav = $('[data-surface-nav]');
  ok('左栏导航渲染出来了', nav && nav.querySelectorAll('a.sf-item').length === items.length, nav ? String(nav.querySelectorAll('a.sf-item').length) : '没有导航容器');
  ok('左栏顶上有回总览的链接', nav && nav.querySelector('a.sf-nav-home'));
  const on = nav ? nav.querySelectorAll('a.on') : [];
  if (rel) ok('当前页在导航里高亮了正好一项', on.length === 1 && on[0].getAttribute('href').includes(rel));
  else ok('总览页导航里没有高亮项', on.length === 0);
  // 正文里引用的数字全部由引擎现算填进 data-fact 槽：槽都得被填上，填不上的会是「?」
  const facts = $$('[data-fact]');
  ok('正文里的数字槽都填上了（' + facts.length + ' 个）',
     facts.every((n) => n.textContent && n.textContent !== '?'),
     facts.filter((n) => !n.textContent || n.textContent === '?').map((n) => n.dataset.fact).join(','));
  if (!rel) continue;

  ok('右栏目录从正文标题生成', $$('[data-toc] a').length >= 2, String($$('[data-toc] a').length));
  ok('目录条目跟 h2/h3 一一对应',
     $$('[data-toc] a').map((a) => a.textContent).join('|') === $$('.post-body h2, .post-body h3').map((h) => h.textContent).join('|'));
  ok('目录盒子已显示', $('[data-toc]').parentNode.hidden === false);
  const demos = $$('[data-demo]');
  ok('有演示', demos.length >= 1);
  ok('每个演示都装上了', demos.every((d) => d.dataset.mounted === '1'), demos.filter((d) => d.dataset.mounted !== '1').map((d) => d.dataset.demo).join(','));
  const boxes = $$('.sf-code');
  ok('代码框上方有复制按钮和行数', boxes.every((b) => {
    const bar = b.previousElementSibling;
    return bar && bar.querySelector('button') && /共 \d+ 行/.test(bar.textContent);
  }));
  const nums = $$('.sf-num, .demo-num');
  ok('页面上有算出来的数', nums.length >= 1);
  ok('没有 NaN / undefined 漏出去', !/NaN|undefined/.test(w.document.body.textContent));
  // 拖一根滑杆，数字得跟着变
  const range = $('[data-demo] input[type="range"]');
  if (range) {
    const before = w.document.body.textContent;
    range.value = range.max;
    range.dispatchEvent(new w.Event('input', { bubbles: true }));
    ok('拖滑杆后页面有变化', w.document.body.textContent !== before);
  }
  const copy = $('.sf-bar button');
  if (copy) {
    copy.click();
    ok('点复制拿到的是代码框里的内容', typeof w.__copied === 'string' && w.__copied.length > 20);
  }
}

console.log(fails ? `\n${fails} 处没过\n` : '\n质感：引擎、导航、页面都过了\n');
process.exit(fails ? 1 : 0);
