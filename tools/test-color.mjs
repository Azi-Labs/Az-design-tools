/* 颜色引擎自测。改完 docs/tools/contrast/color.js 就跑一次：
     node tools/test-color.mjs
   期望值全部来自外部权威口径（W3C 的 WCAG 定义、APCA 官方参考值、
   CSS Color 4 的 OKLCH 示例），不是拿本引擎自己的输出反过来对答案。 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(here, '..', 'docs', 'tools', 'contrast', 'color.js'), 'utf8');
new Function(src)();
const C = globalThis.AzColor;
const h = (s) => C.parseHex(s);

let fails = 0;
const near = (name, got, want, tol) => {
  const ok = Math.abs(got - want) <= tol;
  if (!ok) fails++;
  console.log(`${ok ? '  ok  ' : ' FAIL '}${name}：${got.toFixed(4)}（期望 ${want} ±${tol}）`);
};
const ok = (name, cond) => {
  if (!cond) fails++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}`);
};

console.log('\nWCAG 2.1 对比度');
near('黑字白底 = 21（定义上限）', C.wcagRatio(h('#000'), h('#fff')), 21, 0.001);
near('白底白字 = 1（定义下限）', C.wcagRatio(h('#fff'), h('#fff')), 1, 0.001);
near('#767676 白底 ≈ 4.54（W3C 举的 AA 临界例）', C.wcagRatio(h('#767676'), h('#fff')), 4.54, 0.02);
ok('前景背景对调，比值不变', Math.abs(C.wcagRatio(h('#123'), h('#eee')) - C.wcagRatio(h('#eee'), h('#123'))) < 1e-9);

console.log('\nAPCA 0.1.9（对照官方参考值）');
near('#000 压 #fff = 106.04', C.apcaLc(h('#000'), h('#fff')), 106.04, 0.05);
near('#fff 压 #000 = -107.88', C.apcaLc(h('#fff'), h('#000')), -107.88, 0.05);
near('#888 压 #fff = 63.06', C.apcaLc(h('#888'), h('#fff')), 63.06, 0.1);
near('同色 = 0', C.apcaLc(h('#579'), h('#579')), 0, 0.001);
ok('极性有别：白压黑 与 黑压白 绝对值不相等（WCAG 会相等，APCA 不该）',
   Math.abs(Math.abs(C.apcaLc(h('#fff'), h('#000'))) - Math.abs(C.apcaLc(h('#000'), h('#fff')))) > 1);

console.log('\nOKLCH 换算（对照 CSS Color 4 参考值）');
near('白 L = 1', C.rgbToOklch(h('#ffffff')).l, 1, 0.001);
near('白 C = 0', C.rgbToOklch(h('#ffffff')).c, 0, 0.001);
near('黑 L = 0', C.rgbToOklch(h('#000000')).l, 0, 0.001);
near('纯红 L = 0.6280', C.rgbToOklch(h('#ff0000')).l, 0.6280, 0.001);
near('纯红 C = 0.2577', C.rgbToOklch(h('#ff0000')).c, 0.2577, 0.001);
near('纯红 H = 29.23', C.rgbToOklch(h('#ff0000')).h, 29.23, 0.05);
near('纯蓝 L = 0.4520', C.rgbToOklch(h('#0000ff')).l, 0.4520, 0.001);
near('纯蓝 H = 264.05', C.rgbToOklch(h('#0000ff')).h, 264.05, 0.05);

console.log('\n其它表示法');
{
  const hsl = C.rgbToHsl(h('#ff0000'));
  near('纯红 HSL 色相 = 0', hsl.h, 0, 0.01);
  near('纯红 HSL 饱和度 = 100', hsl.s, 100, 0.01);
  near('纯红 HSL 明度 = 50', hsl.l, 50, 0.01);
  near('中灰 #808080 的 HSL 饱和度 = 0', C.rgbToHsl(h('#808080')).s, 0, 0.01);

  let worst = 0;
  let seed = 99;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let i = 0; i < 300; i++) {
    const rgb = [Math.floor(rnd() * 256), Math.floor(rnd() * 256), Math.floor(rnd() * 256)];
    const back = C.hslToRgb(C.rgbToHsl(rgb));
    worst = Math.max(worst, ...rgb.map((v, j) => Math.abs(v - back[j])));
  }
  ok(`300 个随机色 rgb→hsl→rgb 原样返回（最大差 ${worst}）`, worst === 0);

  const cw = C.rgbToCmyk(h('#ffffff')), ck = C.rgbToCmyk(h('#000000')), cr = C.rgbToCmyk(h('#ff0000'));
  ok('白的 CMYK 四个通道全 0', [cw.c, cw.m, cw.y, cw.k].every((v) => Math.abs(v) < 0.01));
  ok('黑的 CMYK 是 K100', Math.abs(ck.k - 100) < 0.01 && Math.abs(ck.c) < 0.01);
  ok('纯红的 CMYK 是 M100 Y100', Math.abs(cr.m - 100) < 0.01 && Math.abs(cr.y - 100) < 0.01 && Math.abs(cr.c) < 0.01);

  console.log('\n色值解析：能从别处粘进来');
  const cases = [
    ['#016c73', '#016c73'], ['016C73', '#016c73'], ['#abc', '#aabbcc'],
    ['rgb(1 108 115)', '#016c73'], ['rgb(1, 108, 115)', '#016c73'], ['rgba(1,108,115,0.5)', '#016c73'],
    ['hsl(0 100% 50%)', '#ff0000'], ['hsl(0, 100%, 50%)', '#ff0000'],
  ];
  for (const [input, want] of cases) {
    const got = C.parseColor(input);
    ok(`${input.padEnd(22)} → ${want}`, got && C.toHex(got) === want, got ? C.toHex(got) : 'null');
  }
  const okl = C.parseColor(C.formatColor(h('#016c73'), 'oklch'));
  ok('oklch(...) 原样解析回同一个色', okl && C.toHex(okl) === '#016c73', okl ? C.toHex(okl) : 'null');
  for (const junk of ['', 'zzz', '#12', 'rgb(', 'hsl(1 2)', 'oklch()', null, undefined, 42]) {
    ok(`垃圾输入 ${JSON.stringify(junk)} 返回 null 而不是抛错`, C.parseColor(junk) === null);
  }

  console.log('\n格式化：五种写法都要能再解析回去');
  for (const fmt of C.FORMATS) {
    const s = C.formatColor(h('#016c73'), fmt);
    if (fmt === 'cmyk') { ok(`${fmt.padEnd(5)} ${s}（朴素换算，不参与往返）`, /^cmyk\(/.test(s)); continue; }
    const back = C.parseColor(s);
    ok(`${fmt.padEnd(5)} ${s} → 解析回 ${back && C.toHex(back)}`, back && C.toHex(back) === '#016c73');
  }
}

console.log('\n往返换算');
{
  let seed = 1234567;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  let worst = 0, worstHex = '';
  for (let i = 0; i < 500; i++) {
    const rgb = [Math.floor(rnd() * 256), Math.floor(rnd() * 256), Math.floor(rnd() * 256)];
    const back = C.oklchToRgb(C.rgbToOklch(rgb));
    const d = Math.max(Math.abs(rgb[0] - back[0]), Math.abs(rgb[1] - back[1]), Math.abs(rgb[2] - back[2]));
    if (d > worst) { worst = d; worstHex = C.toHex(rgb); }
  }
  ok(`500 个随机色 rgb→oklch→rgb 原样返回（最差 ${worstHex} 差 ${worst}）`, worst === 0);
}

console.log('\n色域收敛');
{
  // 强行要一个 sRGB 装不下的色度，必须收回来且不改色相
  const want = { l: 0.62, c: 0.9, h: 264 };
  const got = C.oklchToRgb(want);
  const back = C.rgbToOklch(got);
  ok('超色域的色度被收回 sRGB 内', got.every((v) => v >= 0 && v <= 255));
  near('收色度时色相不跑偏', back.h, want.h, 1.0);
  near('收色度时明度不跑偏', back.l, want.l, 0.01);
}

console.log('\n明度阶梯');
{
  const BRAND = '#1e40d8';
  const scale = C.makeScale(h(BRAND));
  console.log('       ' + scale.map((s) => `${s.step}:${s.hex}`).join(' '));

  let mono = true;
  for (let i = 1; i < scale.length; i++) if (scale[i].l >= scale[i - 1].l) mono = false;
  ok('明度单调递减', mono);

  const anchors = scale.filter((s) => s.isAnchor);
  ok('有且只有一个锚点', anchors.length === 1);
  ok(`锚点就是输入色本身（${anchors[0] && anchors[0].step} 档 = ${BRAND}）`,
     anchors.length === 1 && anchors[0].hex === BRAND);

  // 色相漂移不该卡一个固定度数：色度越小，同样 1/255 的取整误差折成角度就越大，
  // 最浅那两级的漂移已经贴着 8 位色的量化下限，再改算法也压不动。
  // 所以分两层测：色度还够看的级别卡角度（那里的漂移是肉眼能看出的色偏），
  // 全阶梯卡感知距离（Oklab ΔE，人眼可辨阈值约 0.02）。
  const HUES = [BRAND, '#c81e3a', '#12b886', '#f59f00', '#7048e8', '#495057'];
  let worstHue = -Infinity, worstHueAt = '';
  for (const hex of HUES) {
    const h0 = C.rgbToOklch(h(hex)).h;
    for (const s of C.makeScale(h(hex))) {
      const o = C.rgbToOklch(s.rgb);
      if (o.c < 0.08) continue;
      let d = Math.abs(o.h - h0);
      if (d > 180) d = 360 - d;                        // 色相是环，别在 0/360 处误判
      if (d > worstHue) { worstHue = d; worstHueAt = `${hex} 的 ${s.step} 档`; }
    }
  }
  ok(`六个色相，色度 ≥0.08 的级别不出现肉眼色偏（最大 ${worstHue.toFixed(2)}°，在 ${worstHueAt}）`, worstHue < 0.8);

  // 取整最优性：产出的整数三元组必须是 ±1 邻域里离目标最近的那个。
  // 这一条直接测 quantize 的契约，比卡阈值实在 —— 只要它成立，
  // 剩下的误差就都是 sRGB 8 位表示本身的下限，不是算法欠的账。
  let notBest = 0, worstDe = 0;
  for (let i = 0; i < 300; i++) {
    const req = { l: 0.10 + (i % 17) / 20, c: 0.02 + (i % 11) * 0.02, h: (i * 37) % 360 };
    const lab = [req.l, Math.cos(req.h * Math.PI / 180) * req.c, Math.sin(req.h * Math.PI / 180) * req.c];
    const raw = C._oklabToRgbRaw(lab);
    if (!C._inGamut(raw)) continue;                    // 超色域的会先降色度，目标已不是 req
    const got = C.oklchToRgb(req);
    const de = (rgb) => {
      const l2 = C.rgbToOklab(rgb);
      return Math.hypot(l2[0] - lab[0], l2[1] - lab[1], l2[2] - lab[2]);
    };
    worstDe = Math.max(worstDe, de(got));
    for (let dr = -1; dr <= 1; dr++) for (let dg = -1; dg <= 1; dg++) for (let db = -1; db <= 1; db++) {
      const cand = [got[0] + dr, got[1] + dg, got[2] + db];
      if (cand.some((v) => v < 0 || v > 255)) continue;
      if (de(cand) < de(got) - 1e-12) { notBest++; dr = dg = db = 2; }
    }
  }
  ok(`取整取到了邻域最优（300 组请求，${notBest} 组存在更近的整数色）`, notBest === 0);
  ok(`产出与目标的感知差远低于可辨阈值（最大 ΔE ${worstDe.toFixed(4)}，阈值约 0.02）`, worstDe < 0.006);

  const gray = C.makeScale(h('#808080'));
  ok('喂中性灰出中性灰阶，不带色偏', gray.every((s) => C.rgbToOklch(s.rgb).c < 0.005));

  // 锚点落在最浅/最深两级时，衰减系数的分母会变成 0，别让它算出 NaN
  for (const edge of ['#fdfdff', '#050308', '#ffffff', '#000000']) {
    const sc = C.makeScale(h(edge));
    ok(`极端输入 ${edge} 不产生 NaN`, sc.every((s) => s.rgb.every(Number.isFinite)));
  }
}

console.log('\n语义色：色相锁死，明度色度跟主色走');
{
  const sem = C.makeSemantic(h('#016c73'));
  ok('四个语义色都在', sem.length === 4 && sem.map((s) => s.key).join(',') === 'danger,warning,success,info');
  for (const s of sem) {
    const mid = s.scale.find((x) => x.step === 600);
    const got = C.rgbToOklch(mid.rgb).h;
    let d = Math.abs(got - s.hue); if (d > 180) d = 360 - d;
    ok(`${s.name} 的色相仍在 ${s.hue}°（实际 ${got.toFixed(0)}°）`, d < 12, `${mid.hex}`);
  }
  // 这条是这套设计的重点：危险色不许跟着主色跑
  const green = C.makeSemantic(h('#00953a'));
  const dangerHue = C.rgbToOklch(green.find((s) => s.key === 'danger').scale.find((x) => x.step === 600).rgb).h;
  ok(`主色换成绿色，危险色依然是红的（${dangerHue.toFixed(0)}°）`, C.hueGap(dangerHue, 25) < 12);

  ok('主色是青时不跟任何语义色撞', C.makeSemantic(h('#016c73')).every((s) => !s.clash));
  const clash = C.makeSemantic(h('#00953a')).find((s) => s.key === 'success');
  ok('主色是绿时，会明说跟「成功」撞色相', clash.clash === true, `相差 ${clash.gap.toFixed(0)}°`);
  ok('灰色主色不报撞色（没有色相可言）', C.makeSemantic(h('#808080')).every((s) => !s.clash));
}

console.log('\n状态色');
{
  const scale = C.makeScale(h('#016c73'));
  const L = C.makeStates(scale, 800, 'light');
  const D = C.makeStates(scale, 400, 'dark');
  const lum = (x) => C.relLuminance(x.rgb !== undefined ? x.rgb : x);
  ok(`浅色 hover 比常态更深（${L.base.hex} → ${L.hover.hex}）`, lum(L.hover) < lum(L.base));
  ok(`浅色 active 比 hover 更深（${L.active.hex}）`, lum(L.active) < lum(L.hover));
  ok(`深色 hover 比常态更浅（${D.base.hex} → ${D.hover.hex}）`, lum(D.hover) > lum(D.base));
  ok(`深色 active 比 hover 更浅（${D.active.hex}）`, lum(D.active) > lum(D.hover));

  const dc = C.rgbToOklch(L.disabled.rgb), bc = C.rgbToOklch(L.base.rgb);
  ok(`disabled 的色度被砍掉大半（${bc.c.toFixed(3)} → ${dc.c.toFixed(3)}）`, dc.c < bc.c * 0.3);
  ok(`disabled 在浅色下更靠近背景（${L.disabled.hex}）`, dc.l > bc.l);

  // WCAG 2.2 的焦点外观要求环跟**相邻颜色** 3:1。环画在按钮外面、中间留一圈页面底的缝，
  // 所以相邻的是页面底，只需要对页面底达标（导出的 CSS 必须带 outline-offset，缝没了就不算）。
  ok(`浅色焦点环对白底达标（${L.ring.hex}，${L.ringOnBg.toFixed(2)}:1）`, L.ringOnBg >= 3);
  ok(`深色焦点环对暗底达标（${D.ring.hex}，${D.ringOnBg.toFixed(2)}:1）`, D.ringOnBg >= 3);
  // 主色本身对页面底不够时，得自己往对比大的方向挪
  const pale = C.makeStates(scale, 200, 'light');
  ok(`主色浅到 200 档时，环会另挑一个（${pale.ring.hex}，${pale.ringOnBg.toFixed(2)}:1）`,
     pale.ringOnBg >= 3 && pale.ring.step !== 200);

  // 边界：主色已经在色阶最深一端时，hover 不能越界
  const edge = C.makeStates(scale, 950, 'light');
  ok('主色取在最深一档时 hover/active 不越界', !!edge.hover && !!edge.active && edge.hover.hex === scale[scale.length - 1].hex);
}

console.log('\n撞衫区：判的是「离默认色号多远」，不是「是不是蓝紫」');
{
  const band = C.crowdBand();
  near('撞衫带下沿', band.lo, 259.8, 0.5);
  near('撞衫带上沿', band.hi, 303.9, 0.5);

  // 阈值不是拍的，是拿默认色彼此的距离校准的。这两个数变了，SAME_DE / NEAR_DE 就得跟着重定。
  const dStep = C.oklabDist(h('#6366f1'), h('#4f46e5'));      // 同色系相邻两档
  const dDiff = C.oklabDist(h('#3b82f6'), h('#8b5cf6'));      // 明显是两个色
  near(`indigo-500 ↔ indigo-600 的色差（同色系相邻档）`, dStep, 0.079, 0.004);
  near(`blue-500 ↔ violet-500 的色差（两个色）`, dDiff, 0.120, 0.004);
  ok('阈值卡在这两个数之间', C.SAME_DE < dStep && dStep < C.NEAR_DE && C.NEAR_DE <= dDiff,
     `SAME_DE ${C.SAME_DE} < ${dStep.toFixed(3)} < NEAR_DE ${C.NEAR_DE} ≤ ${dDiff.toFixed(3)}`);

  // 分档：抄默认值判死，自己调过的放行 —— 这一条是整节的立场
  const same = C.crowdInfo(h('#6366f1'));
  ok('直接用 indigo-500 判为 same，不放行', same.level === 'same' && same.ok === false);
  const nearBlue = C.crowdInfo(h('#1e40d8'));
  ok(`旧主站蓝 #1e40d8（${nearBlue.hue.toFixed(0)}°）判为 near，不放行`,
     nearBlue.level === 'near' && nearBlue.ok === false, `ΔE ${nearBlue.distinctness.toFixed(3)}`);
  const mine = C.crowdInfo(h('#454b85'));
  ok(`调过的靛 #454b85（${mine.hue.toFixed(0)}°）仍在带内，但放行`,
     mine.inBand === true && mine.level === 'band' && mine.ok === true,
     `ΔE ${mine.distinctness.toFixed(3)}`);
  const teal = C.crowdInfo(h('#016c73'));
  ok(`青 #016c73（${teal.hue.toFixed(0)}°）判为 clear`, teal.level === 'clear' && teal.ok === true);
  ok('纯灰不参与色相判定', C.crowdInfo(h('#808080')).gray === true);
  ok('色相有中文名', C.hueName(203) === '青' && C.hueName(266) === '靛' && C.hueName(25) === '橙');

  /* ---- 出路一：不换色系 ---- */
  const ref = C.refineInBand(h('#6366f1'), 6);
  ok(`给 indigo-500 提了 ${ref.length} 条「调成自己的」方案`, ref.length >= 4,
     ref.map((r) => `${r.name}${r.hex}`).join(' '));
  ok('  每一条都真的拉开了距离（ΔE ≥ 0.14）', ref.every((r) => r.distinctness >= 0.14),
     ref.map((r) => r.distinctness.toFixed(3)).join(','));
  ok('  每一条都压得住白字或黑字', ref.every((r) => r.ratio >= 4.5 && Math.abs(r.lc) >= 75));
  ok('  至少有一条是留在这一带里的（证明「留下」确实可行）', ref.some((r) => r.stillInBand));
  ok('  每一条都说清了挪了多少', ref.every((r) => /→/.test(r.moved)));
  // 这一带很密：小幅旋转会撞上另一个默认色，所以「偏冷」必须走得够远
  const cool = ref.find((r) => r.key === 'cool');
  ok('  偏冷不是象征性地转两度', !cool || C.hueGap(cool.hue, C.rgbToOklch(h('#6366f1')).h) >= 20,
     cool ? `转了 ${C.hueGap(cool.hue, C.rgbToOklch(h('#6366f1')).h).toFixed(0)}°` : '没这条');
  ok('灰色没有色系可调，不硬凑', C.refineInBand(h('#808080'), 6).length === 0);

  /* ---- 出路二：换色相 ---- */
  const sug = C.suggestHues(h('#1e40d8'), 4);
  ok(`给撞衫的蓝推荐了 ${sug.length} 个替代色`, sug.length >= 3,
     sug.map((s) => `${s.hex}@${s.hue.toFixed(0)}°`).join(' '));
  // 这条最关键：躲开蓝紫不能躲进压不住字的色相
  ok('推荐色全部压得住正文级的字', sug.every((s) => s.ratio >= 4.5 && Math.abs(s.lc) >= 75));
  // 推荐色自己也得过撞衫这一关 —— 紫红那侧在色相上出了带，色差上仍可能贴着 purple-500
  ok('推荐色自己都过撞衫关', sug.every((s) => C.crowdInfo(h(s.hex)).ok),
     sug.map((s) => C.crowdInfo(h(s.hex)).level).join(','));
  ok('推荐色彼此至少岔开 30°，不是一串近亲',
     sug.every((a, i) => sug.every((b, j) => i === j || C.hueGap(a.hue, b.hue) >= 30)));

  /* 排序键换掉之后最该盯的一条。
     旧版按「离蓝紫越远越好」排，蓝紫的对跖点正是橄榄绿，于是推出一串 #847700 那样的土色。
     现在按「分量不变」排，保住原色度多的排前面 —— 这条测试就是防它退回去。 */
  ok('推荐按「保住原色度」排序，不是按「离蓝紫远」',
     sug.every((s, i) => i === 0 || sug[i - 1].keepChroma >= s.keepChroma - 0.001),
     sug.map((s) => Math.round(s.keepChroma * 100) + '%').join(' '));
  ok('第一推荐保住了原色度的七成以上，不会推出灰扑扑的土色',
     sug[0].keepChroma >= 0.7, `${Math.round(sug[0].keepChroma * 100)}%`);
  ok('没有一个推荐掉进 95°–140° 那段暗黄绿（旧版必踩的坑）',
     sug.every((s) => !(s.hue > 95 && s.hue < 140 && s.l < 0.62)),
     sug.map((s) => `${s.hue.toFixed(0)}°/L${s.l.toFixed(2)}`).join(' '));

  /* 语义色不再硬排除 —— 红色品牌（Netflix、小红书、NutUI）和绿色品牌（微信）一大把，
     一律封杀跟「一律封杀蓝紫」是同一个错误。但撞上了必须标出来。 */
  const all = C.suggestHues(h('#6366f1'), 8);
  ok('撞语义色的候选不再被一律排除', all.some((s) => s.semanticNear !== null),
     all.filter((s) => s.semanticNear).map((s) => `${s.hex}~${s.semanticNear}`).join(' ') || '一个都没有');
  ok('  但撞上了都点了名', all.every((s) => (s.gapToSemantic < C.CLASH_DEG) === (s.semanticNear !== null)));
  ok('  第一推荐不是撞语义色的那个', all[0].semanticNear === null, all[0].hex);
  // 分量（色度和明度都）一样的时候，撞语义色的必须排在后面 ——
  // 扣分要压得住「离蓝紫远」那点加分，否则一个撞了危险色的候选会靠跑得远把干净的顶掉。
  // 注意只有分量真的相当才能这样比：#da380d 排在 #a02fab 前面是合理的，
  // 它虽然撞了危险色，但明度一分没让，而后者让了 0.06。
  ok('  分量相当时，撞语义色的排在后面', all.every((x) => all.every((y) =>
    !(Math.abs(x.keepChroma - y.keepChroma) < 0.02 && Math.abs(x.l - y.l) < 0.02
      && x.semanticNear && !y.semanticNear && x.score > y.score))),
     all.map((s) => (s.semanticNear ? '撞' : '净') + Math.round(s.keepChroma * 100) + '/L' + s.l.toFixed(2)).join(' '));

  // 极端输入不能崩
  for (const hex of ['#ffffff', '#000000', '#808080', '#ff0000']) {
    const s = C.suggestHues(h(hex), 4);
    ok(`极端输入 ${hex} 不抛错（给出 ${s.length} 个）`, Array.isArray(s) && s.length > 0);
  }
  // 灰色输入没有「分量」可继承，不该拿它的明度去推
  const fromBlack = C.suggestHues(h('#000000'), 4);
  ok('纯黑输入给的是能用的中间调，不是一串墨色',
     fromBlack.every((s) => s.l > 0.4), fromBlack.map((s) => `${s.hex}/L${s.l.toFixed(2)}`).join(' '));
}

console.log('\nElement Plus 的混合衍生阶');
{
  const p = h('#016c73'), white = [255, 255, 255];
  ok('mix 权重 1 就是白本身', C.toHex(C.mixSrgb(white, p, 1)) === '#ffffff');
  ok('mix 权重 0 就是主色本身', C.toHex(C.mixSrgb(white, p, 0)) === '#016c73');
  const l5 = C.mixSrgb(white, p, 0.5);
  ok(`light-5 是主色与白各一半（${C.toHex(l5)}）`, l5.every((v, i) => Math.abs(v - (255 + p[i]) / 2) <= 0.5));
}

console.log(`\n${fails === 0 ? '全部通过' : fails + ' 项不通过'}\n`);
process.exit(fails ? 1 : 0);
