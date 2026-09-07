/* ============================================
   质感引擎：半透明、毛玻璃、渐变、阴影、分割线、圆角、令牌盘点
   纯函数，不碰 DOM，挂在 window.AzSurface 下。
   颜色数学一律借 color.js（AzColor），这里只做「颜色怎么落到材质上」这一层：
   一层半透明压在底上实际是什么色、毛玻璃后面滚过什么内容时字最难读、
   渐变走到哪一段最灰、阴影的边到底看不看得见。

   每个数的口径都写在函数上方，期望值在 tools/test-surface.mjs 里对着外部来源核。
   ============================================ */

(function (root) {
  'use strict';

  const C = root.AzColor;
  if (!C) throw new Error('surface.js 依赖 color.js，先加载它');

  /* 「看得见吗」的门槛只能有一份：跟配色工作台判分隔线用的是同一个数
     （palette.js 的 KINDS.edge）。这里不另写一个，写了迟早对不上。 */
  const P = root.AzPalette;
  const EDGE_MIN = P && P.KINDS && P.KINDS.edge ? P.KINDS.edge.wcag : 1.2;

  const clamp01 = function (v) { return Math.max(0, Math.min(1, v)); };
  const round3 = function (rgb) { return rgb.map(function (v) { return Math.round(v); }); };

  /* ---------- 1. 半透明叠底 ----------
     CSS Compositing 1 §5.1 的 source-over：
       co = Cs × αs + Cb × αb × (1 − αs)
     底是不透明的（αb = 1），就剩 Cs×α + Cb×(1−α)。
     浏览器默认在 sRGB 的编码值上直接做这个混合，不先解 gamma，
     所以这里也在 0–255 上直接算，跟屏幕上画出来的一致。 */

  function composite(fg, alpha, bg) {
    const a = clamp01(alpha);
    return [0, 1, 2].map(function (i) { return fg[i] * a + bg[i] * (1 - a); });
  }

  function over(fg, alpha, bg) { return round3(composite(fg, alpha, bg)); }

  /* 多层从下往上叠：layers = [{ rgb, alpha }, …]，第一层最靠近底。 */
  function stack(bg, layers) {
    let cur = bg.slice();
    layers.forEach(function (l) { cur = composite(l.rgb, l.alpha, cur); });
    return cur;
  }

  function judge(fg, bg) {
    const ratio = C.wcagRatio(fg, bg);
    const lc = C.apcaLc(fg, bg);
    return { ratio: ratio, lc: lc, wcag: C.wcagVerdict(ratio), apca: C.apcaVerdict(lc) };
  }

  /* 半透明的字压在底上：实际成色 + 两个口径的判定 */
  function alphaText(fg, alpha, bg) {
    const rgb = over(fg, alpha, bg);
    const j = judge(rgb, bg);
    j.rgb = rgb;
    j.hex = C.toHex(rgb);
    return j;
  }

  /* 要过某条线，α 至少要多少。
     不用二分：混合是沿一条直线走，但相对亮度对三个通道的权重不同，
     前景和底色的通道方向不一致时对比度沿途未必单调。一百步扫一遍才 100 次乘法，
     不值得为省这点开销留个破绽。 */
  function minAlpha(fg, bg, target) {
    for (let i = 1; i <= 100; i++) {
      const a = i / 100;
      if (C.wcagRatio(over(fg, a, bg), bg) >= target) return a;
    }
    return null;
  }

  /* 同一层半透明压在几种底上，哪种底最糟 */
  function worstBackdrop(fg, alpha, backdrops) {
    let worst = null;
    backdrops.forEach(function (b) {
      const j = alphaText(fg, alpha, b.rgb);
      if (!worst || j.ratio < worst.ratio) worst = { name: b.name, bg: b.rgb, rgb: j.rgb, ratio: j.ratio, lc: j.lc };
    });
    return worst;
  }

  /* ---------- 2. 毛玻璃 ----------
     backdrop-filter: blur() 只是把后面的像素做加权平均，平均值一定落在
     那片像素的最小值和最大值之间，不会造出更亮或更暗的颜色来。
     所以不管后面滚过什么内容，玻璃的成色都夹在「蒙层压纯黑」和「蒙层压纯白」
     这两个极值之间；字的对比度在这个区间里取最小值，就是最坏情况。

     对比度 = (亮的 + 0.05) / (暗的 + 0.05)，字的亮度 Yt 固定、玻璃亮度 Y 在
     [Ylo, Yhi] 里变：Y 落到 Yt 上时比值是 1，离得越远越大。
     所以最坏点要么在区间内（比值 1，字会被吞掉），要么在离 Yt 最近的那个端点。 */

  function glassWorst(tint, alpha, text) {
    const lo = over(tint, alpha, [0, 0, 0]);
    const hi = over(tint, alpha, [255, 255, 255]);
    const yLo = C.relLuminance(lo), yHi = C.relLuminance(hi), yT = C.relLuminance(text);
    let at, ratio;
    if (yT >= yLo && yT <= yHi) { at = 'inside'; ratio = 1; }
    else if (yT < yLo) { at = 'black'; ratio = (yLo + 0.05) / (yT + 0.05); }
    else { at = 'white'; ratio = (yT + 0.05) / (yHi + 0.05); }
    return {
      ratio: ratio, at: at, lo: lo, hi: hi,
      lcLo: C.apcaLc(text, lo), lcHi: C.apcaLc(text, hi),
      wcag: C.wcagVerdict(ratio),
    };
  }

  /* 要让字在任何内容上都过线，蒙层至少多不透明 */
  function minGlassAlpha(tint, text, target) {
    for (let i = 1; i <= 100; i++) {
      const a = i / 100;
      if (glassWorst(tint, a, text).ratio >= target) return a;
    }
    return null;
  }

  /* ---------- 3. 渐变 ----------
     CSS Images 4：不写 in … 时，老式颜色（hex / rgb / hsl）之间在 sRGB 里插值；
     写了 in oklch 就在 OKLCH 里插值，色相走短弧。
     sRGB 插值的毛病是两个互补色的中点会塌成灰（蓝到黄的正中间是 #808080），
     OKLCH 是保住色度只转色相。两种都算出来，摆在一起看。 */

  function lerp(a, b, t) { return a + (b - a) * t; }

  function lerpSrgb(a, b, t) {
    return [0, 1, 2].map(function (i) { return lerp(a[i], b[i], t); });
  }

  function lerpOklch(a, b, t) {
    const A = C.rgbToOklch(a), B = C.rgbToOklch(b);
    // 色度太小的颜色没有可靠的色相，按 CSS Color 4 的规矩拿另一头的色相顶上
    let ha = A.c < 0.005 ? B.h : A.h, hb = B.c < 0.005 ? A.h : B.h;
    let d = hb - ha;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    return C.oklchToRgb({ l: lerp(A.l, B.l, t), c: lerp(A.c, B.c, t), h: ((ha + d * t) % 360 + 360) % 360 });
  }

  /* stops：[{ rgb, at }]，at 是 0–1 的位置；不给 at 就均分 */
  function gradientSamples(stops, space, n) {
    const N = n || 64;
    const st = stops.map(function (s, i) {
      return { rgb: s.rgb, at: typeof s.at === 'number' ? s.at : i / (stops.length - 1) };
    });
    const out = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      let k = 0;
      while (k < st.length - 2 && t > st[k + 1].at) k++;
      const a = st[k], b = st[k + 1];
      const local = b.at === a.at ? 0 : clamp01((t - a.at) / (b.at - a.at));
      const rgb = space === 'oklch' ? lerpOklch(a.rgb, b.rgb, local) : round3(lerpSrgb(a.rgb, b.rgb, local));
      out.push({ t: t, rgb: rgb });
    }
    return out;
  }

  /* 字压在渐变上，哪一点最难读 */
  function gradientWorst(stops, text, space, n) {
    const samples = gradientSamples(stops, space, n);
    let worst = null;
    samples.forEach(function (s) {
      const ratio = C.wcagRatio(text, s.rgb);
      if (!worst || ratio < worst.ratio) worst = { t: s.t, rgb: s.rgb, ratio: ratio, lc: C.apcaLc(text, s.rgb) };
    });
    worst.wcag = C.wcagVerdict(worst.ratio);
    worst.samples = samples;
    return worst;
  }

  /* 渐变中途最灰的一点：Oklab 里的色度最小值。
     两端色度都高、中间掉到接近零，就是 sRGB 插值那个「发灰的中段」。 */
  function gradientGrey(stops, space, n) {
    const samples = gradientSamples(stops, space, n);
    let min = null;
    samples.forEach(function (s) {
      const c = C.rgbToOklch(s.rgb).c;
      if (!min || c < min.c) min = { t: s.t, rgb: s.rgb, c: c };
    });
    const ends = stops.map(function (s) { return C.rgbToOklch(s.rgb).c; });
    min.endsMin = Math.min.apply(null, ends);
    min.drop = min.endsMin > 0 ? 1 - min.c / min.endsMin : 0;   // 中段比两端最淡的那个还掉了几成
    return min;
  }

  /* ---------- 4. 阴影 ----------
     CSS Backgrounds 3 §7.2：blur radius 为 B 的阴影，等价于对硬边阴影做一次
     标准差 σ = B/2 的高斯模糊。模糊后阴影在某条边外侧 d 处的覆盖率是
     Φ(−d/σ)，Φ 是标准正态分布函数。阴影盒子本身相对元素挪了 (x, y)、
     胀了 spread，所以元素下边缘之外能看见的最大覆盖率是 Φ((y + spread)/σ)，
     四条边各算一个取最大。这个覆盖率乘上颜色自带的 α，才是眼睛真正看到的那层。

     不算这一步，直接拿 rgba 里的 α 当阴影浓度，会高估一倍以上：
     常见的 0 4px 14px rgba(0,0,0,.05)，元素边上实际只有 0.036。 */

  // Abramowitz & Stegun 7.1.26，误差 < 1.5e-7
  function erf(x) {
    const sign = x < 0 ? -1 : 1;
    const ax = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * ax);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
    return sign * y;
  }
  function Phi(z) { return 0.5 * (1 + erf(z / Math.SQRT2)); }

  function shadowPeak(s) {
    const spread = s.spread || 0;
    const reach = [s.y + spread, -s.y + spread, s.x + spread, -s.x + spread];   // 下、上、右、左
    const sigma = (s.blur || 0) / 2;
    let cov = 0;
    reach.forEach(function (d) {
      const c = sigma > 0 ? Phi(d / sigma) : (d > 0 ? 1 : 0);
      if (c > cov) cov = c;
    });
    return { coverage: cov, alpha: cov * (typeof s.alpha === 'number' ? s.alpha : 1) };
  }

  /* 解析 box-shadow 的写法：多层用逗号分开，每层「x y blur spread color」，
     color 可以在前也可以在后。inset 的阴影不算「浮起来」，标出来单独处理。 */
  function parseShadow(str) {
    if (!str || /^\s*none\s*$/.test(str)) return [];
    const layers = [];
    let depth = 0, cur = '', parts = [];
    for (const ch of str) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
    }
    parts.push(cur);
    parts.forEach(function (raw) {
      const s = raw.trim();
      if (!s) return;
      const layer = { x: 0, y: 0, blur: 0, spread: 0, rgb: [0, 0, 0], alpha: 1, inset: /\binset\b/.test(s), raw: s };
      const colorM = s.match(/(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|oklch\([^)]*\)|transparent|black|white)/i);
      if (colorM) {
        const parsed = parseColorAlpha(colorM[1]);
        if (parsed) { layer.rgb = parsed.rgb; layer.alpha = parsed.alpha; }
      }
      const rest = s.replace(colorM ? colorM[1] : '', '').replace(/\binset\b/, '');
      const nums = rest.match(/-?[\d.]+(px|rem|em)?/g) || [];
      const px = function (v) {
        const n = parseFloat(v);
        return /rem|em/.test(v) ? n * 16 : n;
      };
      if (nums[0] !== undefined) layer.x = px(nums[0]);
      if (nums[1] !== undefined) layer.y = px(nums[1]);
      if (nums[2] !== undefined) layer.blur = Math.max(0, px(nums[2]));
      if (nums[3] !== undefined) layer.spread = px(nums[3]);
      layers.push(layer);
    });
    return layers;
  }

  /* 带 α 的颜色解析：color.js 只认不透明色，这里补上 α 那一位 */
  function parseColorAlpha(str) {
    if (!str) return null;
    const s = str.trim().toLowerCase();
    if (s === 'transparent') return { rgb: [0, 0, 0], alpha: 0 };
    if (s === 'black') return { rgb: [0, 0, 0], alpha: 1 };
    if (s === 'white') return { rgb: [255, 255, 255], alpha: 1 };
    let m;
    if ((m = s.match(/^#([0-9a-f]{8})$/))) {
      const rgb = C.parseHex('#' + m[1].slice(0, 6));
      return rgb ? { rgb: rgb, alpha: parseInt(m[1].slice(6), 16) / 255 } : null;
    }
    if ((m = s.match(/^#([0-9a-f]{4})$/))) {
      const h = m[1];
      const rgb = C.parseHex('#' + h[0] + h[0] + h[1] + h[1] + h[2] + h[2]);
      return rgb ? { rgb: rgb, alpha: parseInt(h[3] + h[3], 16) / 255 } : null;
    }
    if ((m = s.match(/^(rgba?|hsla?|oklch)\(([^)]+)\)$/))) {
      const body = m[2];
      // 斜杠后面或第四个数是 α，可以是 0–1 或百分数
      let alpha = 1;
      const slash = body.split('/');
      const nums = (slash[0].replace(/,/g, ' ').match(/-?[\d.]+%?/g) || []);
      let aStr = null;
      if (slash[1]) aStr = slash[1].trim();
      else if (nums.length >= 4) aStr = nums[3];
      if (aStr !== null) alpha = /%/.test(aStr) ? parseFloat(aStr) / 100 : parseFloat(aStr);
      const first3 = nums.slice(0, 3).join(' ');
      const rgb = C.parseColor(m[1].replace(/a$/, '') + '(' + first3 + ')');
      return rgb ? { rgb: rgb, alpha: clamp01(isNaN(alpha) ? 1 : alpha) } : null;
    }
    const rgb = C.parseColor(s);
    return rgb ? { rgb: rgb, alpha: 1 } : null;
  }

  /* 一组阴影压在底上，元素边缘外那一圈实际成色，以及看不看得见。
     多层按 CSS 的次序：写在前面的在上面，所以从最后一层开始往上叠。 */
  function shadowEdge(layers, bg) {
    const outer = layers.filter(function (l) { return !l.inset; });
    let cur = bg.slice();
    const detail = [];
    outer.slice().reverse().forEach(function (l) {
      const p = shadowPeak(l);
      cur = composite(l.rgb, p.alpha, cur);
      detail.unshift({ layer: l, coverage: p.coverage, alpha: p.alpha });
    });
    const rgb = round3(cur);
    const ratio = C.wcagRatio(rgb, bg);
    return { rgb: rgb, hex: C.toHex(rgb), ratio: ratio, visible: ratio >= EDGE_MIN, layers: detail, lc: C.apcaLc(rgb, bg) };
  }

  /* 深色底上的「海拔」：Material Design 深色主题的做法不是加深阴影，
     是往表面上盖一层半透明的白，越高越亮。下面这张表是它文档里的原值
     （Dark theme → Elevation overlays），dp 是 Material 的海拔单位。
     引它不是因为它是规范（它不是），而是这是唯一一份把数写出来的公开口径。 */
  const MD_OVERLAY = [
    { dp: 0, pct: 0 }, { dp: 1, pct: 5 }, { dp: 2, pct: 7 }, { dp: 3, pct: 8 }, { dp: 4, pct: 9 },
    { dp: 6, pct: 11 }, { dp: 8, pct: 12 }, { dp: 12, pct: 14 }, { dp: 16, pct: 15 }, { dp: 24, pct: 16 },
  ];

  function darkElevation(bg, dp) {
    let row = MD_OVERLAY[0];
    MD_OVERLAY.forEach(function (r) { if (dp >= r.dp) row = r; });
    const rgb = over([255, 255, 255], row.pct / 100, bg);
    return { dp: row.dp, pct: row.pct, rgb: rgb, hex: C.toHex(rgb), ratio: C.wcagRatio(rgb, bg) };
  }

  /* ---------- 5. 分割线 ---------- */

  function dividerOn(color, alpha, bg) {
    const rgb = over(color, alpha, bg);
    const ratio = C.wcagRatio(rgb, bg);
    return { rgb: rgb, hex: C.toHex(rgb), ratio: ratio, visible: ratio >= EDGE_MIN, lc: C.apcaLc(rgb, bg) };
  }

  function minDividerAlpha(color, bg) { return minAlpha(color, bg, EDGE_MIN); }

  /* ---------- 6. 圆角 ----------
     嵌套的规矩只有一条：内圆角 = 外圆角 − 两者之间的间距。
     两个同心的圆角矩形要让弧线平行，半径之差必须等于它们的距离，
     这是几何，不是审美。内层照抄外层的半径，四个角会鼓出来。 */

  function innerRadius(outer, padding) { return Math.max(0, outer - padding); }

  function checkNesting(outer, padding, inner) {
    const want = innerRadius(outer, padding);
    return { want: want, got: inner, delta: inner - want, ok: Math.abs(inner - want) <= 0.5 };
  }

  /* 常用刻度：这不是规范，是把一个基数展开成一组有倍数关系的值，
     目的是让整站只有这几个数，而不是每个组件各写一个。 */
  function radiusScale(base) {
    const b = Math.max(0, base);
    return {
      xs: Math.round(b / 2), sm: Math.round(b * 0.75), md: Math.round(b),
      lg: Math.round(b * 1.5), xl: Math.round(b * 2), full: 9999,
    };
  }

  /* ---------- 7. 令牌盘点 ----------
     粘一段 CSS，数一数圆角、阴影、透明度、z-index、字号、颜色各有几种。
     不判「好不好看」，只报「有几种」；一个站的圆角有十一种，
     问题不在哪一种，而在十一。 */

  const INV_PROPS = {
    radius: /^border(-(top|bottom)-(left|right))?-radius$/,
    shadow: /^box-shadow$/,
    opacity: /^opacity$/,
    zIndex: /^z-index$/,
    fontSize: /^font-size$/,
    fontWeight: /^font-weight$/,
    spacing: /^(margin|padding|gap|row-gap|column-gap)(-(top|right|bottom|left|inline|block)(-(start|end))?)?$/,
  };

  /* 每类最多几档才算「有刻度」。这个站的建议，不是规范：一套设计系统的圆角刻度
     通常 3–5 档、阴影 2–4 档、字号 6–8 档（Tailwind、Ant、Material 都在这个范围）。 */
  const INV_LIMITS = { radius: 5, shadow: 4, fontSize: 8, zIndex: 6, colors: 16, opacity: 4 };

  const COLOR_RE = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|color)\([^)]*\)/gi;

  function splitTop(value, sep) {
    const out = [];
    let depth = 0, cur = '';
    for (const ch of value) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (depth === 0 && sep.test(ch)) { if (cur.trim()) out.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  function normColor(tok) {
    const t = tok.trim().toLowerCase().replace(/\s+/g, ' ');
    const m = t.match(/^#([0-9a-f]{3,4})$/);
    if (m) {
      const h = m[1];
      return '#' + h.split('').map(function (c) { return c + c; }).join('');
    }
    return t;
  }

  function cssInventory(css) {
    const text = String(css || '').replace(/\/\*[\s\S]*?\*\//g, '');
    const bins = {};
    Object.keys(INV_PROPS).forEach(function (k) { bins[k] = new Map(); });
    bins.colors = new Map();
    const flags = [];
    let decls = 0;
    let disabledOpacity = 0, outlineNone = 0, hasBackdrop = false, hasVars = 0;

    // 逐条规则：selector { decls }。嵌套（@media 里）用同一个正则也能扫到最内层的块。
    const blockRe = /([^{}]+)\{([^{}]*)\}/g;
    let m;
    while ((m = blockRe.exec(text)) !== null) {
      const selector = m[1].trim();
      const body = m[2];
      body.split(';').forEach(function (d) {
        const i = d.indexOf(':');
        if (i < 0) return;
        const prop = d.slice(0, i).trim().toLowerCase();
        const value = d.slice(i + 1).trim().replace(/!important/g, '').trim();
        if (!prop || !value) return;
        decls++;
        if (/^--/.test(prop)) hasVars++;
        if (/var\(/.test(value)) return;   // 已经是令牌的不算散值

        if (INV_PROPS.radius.test(prop)) {
          splitTop(value.split('/')[0], /\s/).forEach(function (v) { bump(bins.radius, v); });
        } else if (INV_PROPS.shadow.test(prop)) {
          if (value !== 'none') bump(bins.shadow, value.replace(/\s+/g, ' '));
        } else if (INV_PROPS.opacity.test(prop)) {
          bump(bins.opacity, value);
          if (/disabled/i.test(selector)) disabledOpacity++;
        } else if (INV_PROPS.zIndex.test(prop)) {
          if (value !== 'auto') bump(bins.zIndex, value);
        } else if (INV_PROPS.fontSize.test(prop)) {
          bump(bins.fontSize, value);
        } else if (INV_PROPS.fontWeight.test(prop)) {
          bump(bins.fontWeight, value);
        } else if (INV_PROPS.spacing.test(prop)) {
          splitTop(value, /\s/).forEach(function (v) { if (v !== '0' && v !== 'auto') bump(bins.spacing, v); });
        }
        if (prop === 'outline' && /^(none|0)$/.test(value)) outlineNone++;
        if (/backdrop-filter$/.test(prop)) hasBackdrop = true;

        const colors = value.match(COLOR_RE);
        if (colors && !/^--/.test(prop)) colors.forEach(function (c) { bump(bins.colors, normColor(c)); });
      });
    }

    function bump(map, v) { map.set(v, (map.get(v) || 0) + 1); }
    function list(map, sorter) {
      const arr = Array.from(map.entries()).map(function (e) { return { value: e[0], count: e[1] }; });
      return arr.sort(sorter || function (a, b) { return b.count - a.count; });
    }
    const byPx = function (a, b) {
      const pa = parseFloat(a.value), pb = parseFloat(b.value);
      if (isNaN(pa) || isNaN(pb)) return b.count - a.count;
      return pa - pb;
    };

    const out = {
      decls: decls, vars: hasVars,
      radius: list(bins.radius, byPx), shadow: list(bins.shadow), opacity: list(bins.opacity, byPx),
      zIndex: list(bins.zIndex, byPx), fontSize: list(bins.fontSize, byPx), fontWeight: list(bins.fontWeight, byPx),
      spacing: list(bins.spacing, byPx), colors: list(bins.colors),
      flags: flags,
    };

    const LIMITS = INV_LIMITS;
    const NAMES = { radius: '圆角', shadow: '阴影', fontSize: '字号', zIndex: 'z-index', colors: '颜色', opacity: '透明度' };
    Object.keys(LIMITS).forEach(function (k) {
      const n = out[k].length;
      if (n > LIMITS[k]) flags.push({
        id: k, level: 'warn',
        title: NAMES[k] + '有 ' + n + ' 种',
        why: '一套刻度一般是 ' + LIMITS[k] + ' 档以内。' + n + ' 种不是刻度，是每个组件各写各的。把它们收成变量，多余的归到最近的一档。',
      });
    });
    if (bins.zIndex.size) {
      const max = Math.max.apply(null, Array.from(bins.zIndex.keys()).map(function (v) { return parseFloat(v) || 0; }));
      if (max >= 1000) flags.push({
        id: 'z-big', level: 'warn', title: 'z-index 最大 ' + max,
        why: '四位数的 z-index 是层叠上下文失控的信号：谁也不知道谁压谁，只能不停加零。层级定成刻度（比如 10 / 20 / 30 / 40），每一档对应一类东西。',
      });
    }
    if (disabledOpacity) flags.push({
      id: 'disabled-opacity', level: 'fail', title: '禁用态用了 opacity（' + disabledOpacity + ' 处）',
      why: '半透明叠在不同底色上的结果不可控，对比度无法保证；禁用态该砍色度再拉向背景，用一个实色。配色工作台会把这个色算出来。',
    });
    if (outlineNone) flags.push({
      id: 'outline-none', level: 'fail', title: '焦点环被删了（outline: none ×' + outlineNone + '）',
      why: '键盘用户靠焦点环知道自己在哪。要改样式就改 outline 的颜色和 offset，别删。WCAG 2.2 要求焦点指示跟相邻颜色 3:1。',
    });
    if (hasBackdrop) flags.push({
      id: 'backdrop', level: 'info', title: '用了 backdrop-filter',
      why: '毛玻璃后面滚过什么内容你控制不了，字的对比度要按最坏情况算。这个站的「毛玻璃」那一页会给出蒙层至少要多不透明。',
    });
    if (decls && !hasVars && out.colors.length > 3) flags.push({
      id: 'no-vars', level: 'warn', title: '一个自定义属性都没有',
      why: '颜色、圆角、阴影全是散值，改一处要全文搜。哪怕只把颜色收成变量，深色模式也才有地方下手。',
    });
    flags.sort(function (a, b) {
      const rank = { fail: 0, warn: 1, info: 2 };
      return rank[a.level] - rank[b.level];
    });
    return out;
  }

  root.AzSurface = {
    EDGE_MIN: EDGE_MIN, MD_OVERLAY: MD_OVERLAY,
    composite: composite, over: over, stack: stack, judge: judge,
    alphaText: alphaText, minAlpha: minAlpha, worstBackdrop: worstBackdrop,
    glassWorst: glassWorst, minGlassAlpha: minGlassAlpha,
    lerpSrgb: lerpSrgb, lerpOklch: lerpOklch, gradientSamples: gradientSamples,
    gradientWorst: gradientWorst, gradientGrey: gradientGrey,
    erf: erf, Phi: Phi, shadowPeak: shadowPeak, parseShadow: parseShadow, parseColorAlpha: parseColorAlpha,
    shadowEdge: shadowEdge, darkElevation: darkElevation,
    dividerOn: dividerOn, minDividerAlpha: minDividerAlpha,
    innerRadius: innerRadius, checkNesting: checkNesting, radiusScale: radiusScale,
    cssInventory: cssInventory, INV_LIMITS: INV_LIMITS,
  };

})(typeof window !== 'undefined' ? window : globalThis);
