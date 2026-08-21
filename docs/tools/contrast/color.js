/* ============================================
   配色工作台 · 颜色引擎
   sRGB ⇄ OKLCH 换算、WCAG 2.1 对比度、APCA Lc、明度阶梯生成
   纯函数，不碰 DOM。挂在 window.AzColor 下，方便 file:// 直接打开调试。
   ============================================ */

(function (root) {
  'use strict';

  /* ---------- 1. hex / rgb 互转 ---------- */

  // 认 #abc、#aabbcc、带不带井号都行；认不出来返回 null，别抛异常，
  // 因为它接的是用户正在敲的输入框，中间态必然是残缺的。
  function parseHex(str) {
    if (typeof str !== 'string') return null;
    let s = str.trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{3}$/.test(s)) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
    return [
      parseInt(s.slice(0, 2), 16),
      parseInt(s.slice(2, 4), 16),
      parseInt(s.slice(4, 6), 16),
    ];
  }

  function toHex(rgb) {
    return '#' + rgb.map(function (v) {
      const n = Math.max(0, Math.min(255, Math.round(v)));
      return n.toString(16).padStart(2, '0');
    }).join('');
  }

  /* ---------- 2. sRGB ⇄ OKLCH ----------
     为什么不用 HSL：HSL 的 L 是纯数学中点，不是人眼看到的亮度。
     同样 L=50% 的黄和蓝，看起来亮度差一大截，拿它生成阶梯会一深一浅乱跳。
     OKLab 是感知均匀的，固定 L 换色相，看上去才是同一档深浅。 */

  function srgbToLinear(c) {
    c /= 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function linearToSrgb(c) {
    const v = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    return v * 255;
  }

  function rgbToOklab(rgb) {
    const r = srgbToLinear(rgb[0]), g = srgbToLinear(rgb[1]), b = srgbToLinear(rgb[2]);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
    ];
  }

  function oklabToRgbRaw(lab) {
    const L = lab[0], A = lab[1], B = lab[2];
    const l = Math.pow(L + 0.3963377774 * A + 0.2158037573 * B, 3);
    const m = Math.pow(L - 0.1055613458 * A - 0.0638541728 * B, 3);
    const s = Math.pow(L - 0.0894841775 * A - 1.2914855480 * B, 3);
    return [
      linearToSrgb(+4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
      linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
      linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s),
    ];
  }

  function rgbToOklch(rgb) {
    const lab = rgbToOklab(rgb);
    const C = Math.sqrt(lab[1] * lab[1] + lab[2] * lab[2]);
    let h = Math.atan2(lab[2], lab[1]) * 180 / Math.PI;
    if (h < 0) h += 360;
    return { l: lab[0], c: C, h: C < 1e-6 ? 0 : h };
  }

  // 判定要卡死在 [0,255]，不能放宽到 ±0.5 想着「反正等下要取整」。
  // 放宽的话二分会停在 255.5 这种位置，取整时被截回 255，等于色度白降了一轮，
  // 浅色阶梯的色相会被这半个数拨出好几度。留 1e-4 只为容浮点误差。
  function inGamut(rgb) {
    const EPS = 1e-4;
    return rgb[0] >= -EPS && rgb[0] <= 255 + EPS
        && rgb[1] >= -EPS && rgb[1] <= 255 + EPS
        && rgb[2] >= -EPS && rgb[2] <= 255 + EPS;
  }

  // OKLCH 能表示的颜色比 sRGB 多，超出的必须收回来。
  // 直接把 0-255 截断会连色相一起拧歪（截红通道时颜色会往黄偏），
  // 所以固定 L 和 h、二分降 C，先落回色域再取整，色相才保得住。
  function oklchToRgb(lch) {
    const make = function (c) {
      return oklabToRgbRaw([
        lch.l,
        Math.cos(lch.h * Math.PI / 180) * c,
        Math.sin(lch.h * Math.PI / 180) * c,
      ]);
    };
    let c = lch.c;
    let raw = make(c);
    if (!inGamut(raw)) {
      let lo = 0, hi = c;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if (inGamut(make(mid))) lo = mid; else hi = mid;
      }
      c = lo;
      raw = make(c);
    }
    return quantize(raw, [
      lch.l,
      Math.cos(lch.h * Math.PI / 180) * c,
      Math.sin(lch.h * Math.PI / 180) * c,
    ]);
  }

  // 取整不要直接四舍五入：色度小的时候，一个通道差 1/255 就能把色相拨好几度，
  // 浅色阶梯里这是看得见的色偏（一排浅蓝里混进一格发紫的）。
  // 所以在四舍五入结果的 ±1 邻域里挑 Oklab 距离最近的那个。
  // 为什么不只看上下取整那 8 个角：sRGB 是带 gamma 的，Oklab 又是非线性的，
  // 暗部最近的整数色会落到包围盒外面去，8 个角覆盖不全（实测 300 组里漏 2 组）。
  // 27 次换算而已，一次生成阶梯也就三百来次，不值得为这点开销留个破绽。
  function quantize(raw, targetLab) {
    const clamp = function (v) { return Math.max(0, Math.min(255, v)); };
    const c0 = [Math.round(raw[0]), Math.round(raw[1]), Math.round(raw[2])];
    let best = null, bestD = Infinity;
    for (let i = 0; i < 27; i++) {
      const cand = [
        clamp(c0[0] + (i % 3) - 1),
        clamp(c0[1] + (Math.floor(i / 3) % 3) - 1),
        clamp(c0[2] + (Math.floor(i / 9) % 3) - 1),
      ];
      const lab = rgbToOklab(cand);
      // 直接用没有配重的 Oklab 欧氏距离。Oklab 的设计前提就是「欧氏距离≈感知差」，
      // 给 L 加权反而是在拿一个没依据的系数去改它的度量。
      const dl = lab[0] - targetLab[0];
      const da = lab[1] - targetLab[1];
      const db = lab[2] - targetLab[2];
      const d = dl * dl + da * da + db * db;
      if (d < bestD) { bestD = d; best = cand; }
    }
    return best;
  }

  /* ---------- 2.5 其它色彩表示法 ----------
     只做「显示与输入」用。真正的计算一律回到 sRGB / OKLCH，
     别拿 HSL 去生成色阶（理由见上面那段注释）。 */

  function rgbToHsl(rgb) {
    const r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    if (d === 0) return { h: 0, s: 0, l: l * 100 };
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
    return { h: h * 360, s: s * 100, l: l * 100 };
  }

  function hslToRgb(hsl) {
    const h = ((hsl.h % 360) + 360) % 360 / 360, s = hsl.s / 100, l = hsl.l / 100;
    if (s === 0) { const v = Math.round(l * 255); return [v, v, v]; }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hue = function (t) {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return [hue(h + 1 / 3), hue(h), hue(h - 1 / 3)].map(function (v) {
      return Math.max(0, Math.min(255, Math.round(v * 255)));
    });
  }

  // ⚠ 朴素换算，不带任何 ICC 特性曲线。真正的印刷分色要走具体的输出色彩空间
  //（Japan Color、FOGRA 这些），同一个 RGB 在不同纸张和油墨下得到的 CMYK 完全不同。
  // 这里给的值只够在屏幕上讨论"大致偏向哪个油墨"，不能拿去印厂对色。
  // 界面上必须原样把这句话讲出来，不然就是在骗人。
  function rgbToCmyk(rgb) {
    const r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
    const k = 1 - Math.max(r, g, b);
    if (k === 1) return { c: 0, m: 0, y: 0, k: 100 };
    return {
      c: (1 - r - k) / (1 - k) * 100,
      m: (1 - g - k) / (1 - k) * 100,
      y: (1 - b - k) / (1 - k) * 100,
      k: k * 100,
    };
  }

  const FORMATS = ['hex', 'rgb', 'hsl', 'oklch', 'cmyk'];

  function formatColor(rgb, fmt) {
    if (fmt === 'rgb') return 'rgb(' + rgb[0] + ' ' + rgb[1] + ' ' + rgb[2] + ')';
    if (fmt === 'hsl') {
      const o = rgbToHsl(rgb);
      return 'hsl(' + o.h.toFixed(1) + ' ' + o.s.toFixed(1) + '% ' + o.l.toFixed(1) + '%)';
    }
    if (fmt === 'oklch') {
      const o = rgbToOklch(rgb);
      return 'oklch(' + o.l.toFixed(4) + ' ' + o.c.toFixed(4) + ' ' + o.h.toFixed(2) + ')';
    }
    if (fmt === 'cmyk') {
      const o = rgbToCmyk(rgb);
      return 'cmyk(' + [o.c, o.m, o.y, o.k].map(function (v) { return v.toFixed(0) + '%'; }).join(' ') + ')';
    }
    return toHex(rgb);
  }

  // 认 hex / rgb() / hsl() / oklch()，逗号空格都行。认不出来返回 null。
  // 存在的意义是让人能直接从别处粘一段色值进来，不用先手动转成 hex。
  function parseColor(str) {
    if (typeof str !== 'string') return null;
    const s = str.trim().toLowerCase();
    const hex = parseHex(s);
    if (hex) return hex;

    const nums = function (body) {
      const m = body.replace(/[,/]/g, ' ').match(/-?[\d.]+%?/g);
      return m ? m.map(function (v) { return parseFloat(v); }) : null;
    };
    let m;
    if ((m = s.match(/^rgba?\(([^)]+)\)$/))) {
      const n = nums(m[1]);
      if (!n || n.length < 3) return null;
      return n.slice(0, 3).map(function (v) { return Math.max(0, Math.min(255, Math.round(v))); });
    }
    if ((m = s.match(/^hsla?\(([^)]+)\)$/))) {
      const n = nums(m[1]);
      if (!n || n.length < 3) return null;
      return hslToRgb({ h: n[0], s: n[1], l: n[2] });
    }
    if ((m = s.match(/^oklch\(([^)]+)\)$/))) {
      const n = nums(m[1]);
      if (!n || n.length < 3) return null;
      // L 允许写成 0-1 或百分数；百分号已经被上面的正则吃掉了，所以按大小猜
      const l = /%/.test(m[1].split(/[\s,]+/)[0]) || n[0] > 1 ? n[0] / 100 : n[0];
      return oklchToRgb({ l: l, c: n[1], h: n[2] });
    }
    return null;
  }

  /* ---------- 3. WCAG 2.1 对比度 ---------- */

  function relLuminance(rgb) {
    const r = srgbToLinear(rgb[0]), g = srgbToLinear(rgb[1]), b = srgbToLinear(rgb[2]);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  // 返回 1 ~ 21
  function wcagRatio(fg, bg) {
    const a = relLuminance(fg), b = relLuminance(bg);
    const hi = Math.max(a, b), lo = Math.min(a, b);
    return (hi + 0.05) / (lo + 0.05);
  }

  /* ---------- 4. APCA Lc（W3C SAPC-APCA 0.1.9） ----------
     WCAG 2.1 那条公式在深色背景上系统性高估可读性 —— 同样一个 4.5:1，
     浅底黑字清清楚楚，深底浅字其实糊得多。APCA 把极性算进去了，
     所以做深色模式必须看它。两个数一起给，谁也不替谁。

     Lc 有正负：正数=深字压浅底，负数=浅字压深底，判档看绝对值。 */

  const APCA = {
    mainTRC: 2.4,
    Rco: 0.2126729, Gco: 0.7151522, Bco: 0.0721750,
    normBG: 0.56, normTXT: 0.57, revTXT: 0.62, revBG: 0.65,
    blkThrs: 0.022, blkClmp: 1.414,
    scaleBoW: 1.14, scaleWoB: 1.14,
    loBoWoffset: 0.027, loWoBoffset: 0.027,
    deltaYmin: 0.0005, loClip: 0.1,
  };

  function apcaY(rgb) {
    const f = function (c) { return Math.pow(c / 255, APCA.mainTRC); };
    return APCA.Rco * f(rgb[0]) + APCA.Gco * f(rgb[1]) + APCA.Bco * f(rgb[2]);
  }

  // 贴近纯黑的一段要软钳位，否则 gamma 会把那点差值放大到失真
  function softClamp(Y) {
    return Y > APCA.blkThrs ? Y : Y + Math.pow(APCA.blkThrs - Y, APCA.blkClmp);
  }

  function apcaLc(fg, bg) {
    const Ytxt = softClamp(apcaY(fg));
    const Ybg = softClamp(apcaY(bg));
    if (Math.abs(Ybg - Ytxt) < APCA.deltaYmin) return 0;
    let out;
    if (Ybg > Ytxt) {                       // 深字压浅底
      const S = (Math.pow(Ybg, APCA.normBG) - Math.pow(Ytxt, APCA.normTXT)) * APCA.scaleBoW;
      out = S < APCA.loClip ? 0 : S - APCA.loBoWoffset;
    } else {                                // 浅字压深底
      const S = (Math.pow(Ybg, APCA.revBG) - Math.pow(Ytxt, APCA.revTXT)) * APCA.scaleWoB;
      out = S > -APCA.loClip ? 0 : S + APCA.loWoBoffset;
    }
    return out * 100;
  }

  /* ---------- 5. 判定 ----------
     WCAG：正文 4.5、大字（≥18.66px 加粗 或 ≥24px）3.0、图形与界面部件 3.0。
     APCA：Lc 90 够小字正文、75 正文、60 次要文字、45 大字、30 只配当装饰。 */

  function wcagVerdict(ratio) {
    if (ratio >= 7) return { key: 'aaa', label: 'AAA', note: '正文随便用' };
    if (ratio >= 4.5) return { key: 'aa', label: 'AA', note: '正文可用' };
    if (ratio >= 3) return { key: 'large', label: 'AA 大字', note: '只够大字和图形' };
    return { key: 'fail', label: '不达标', note: '别放文字' };
  }

  function apcaVerdict(lc) {
    const v = Math.abs(lc);
    if (v >= 90) return { key: 'aaa', label: 'Lc 90+', note: '小字正文都行' };
    if (v >= 75) return { key: 'aa', label: 'Lc 75+', note: '正文可用' };
    if (v >= 60) return { key: 'body2', label: 'Lc 60+', note: '次要文字' };
    if (v >= 45) return { key: 'large', label: 'Lc 45+', note: '只够大字' };
    if (v >= 30) return { key: 'deco', label: 'Lc 30+', note: '只配当装饰' };
    return { key: 'fail', label: 'Lc <30', note: '看不清' };
  }

  // 中文比拉丁字母吃亏：同字号下汉字笔画密、竖笔细，抗锯齿一糊就连成一团。
  // 这不是拍脑袋 —— APCA 的字重查找表里笔画越细要求的 Lc 越高，
  // 而正文汉字的等效笔重本就比同字号的拉丁字母轻一档。
  // 所以这里给中文压一档：拉丁 Lc 75 能过的，中文要到 90 才算稳。
  function cjkVerdict(lc) {
    const v = Math.abs(lc);
    if (v >= 90) return { key: 'aa', label: '中文正文可用', note: '' };
    if (v >= 75) return { key: 'large', label: '中文限 16px 以上', note: '' };
    return { key: 'fail', label: '中文读着费劲', note: '' };
  }

  /* ---------- 6. 明度阶梯 ----------
     L 是固定靶子，色度按钟形走：两头淡（不然浅色发荧光、深色发脏），
     中段最饱和。峰值取输入色自己的色度，所以喂一个灰它就老实出一套灰阶。 */

  const STEPS = [
    { k: 50,  l: 0.977, cm: 0.09 },
    { k: 100, l: 0.951, cm: 0.19 },
    { k: 200, l: 0.906, cm: 0.36 },
    { k: 300, l: 0.846, cm: 0.56 },
    { k: 400, l: 0.771, cm: 0.79 },
    { k: 500, l: 0.699, cm: 0.94 },
    { k: 600, l: 0.628, cm: 1.00 },
    { k: 700, l: 0.549, cm: 0.93 },
    { k: 800, l: 0.470, cm: 0.79 },
    { k: 900, l: 0.400, cm: 0.63 },
    { k: 950, l: 0.297, cm: 0.45 },
  ];

  // sRGB 在中段明度能放下的色度上限大致就这个量级，
  // 锚点在两头时放大系数会失控，拿它兜住。
  const PEAK_C_CAP = 0.37;

  // 锚定：先找输入色最贴近哪一级，然后把整条阶梯挪一点，
  // 让那一级正好就是输入色本身。
  //
  // 为什么非要这样：不锚定的话，喂进去 #1e40d8，阶梯 800 档给的是 #2a4ec0 ——
  // 用户的品牌色不在自己的色阶里，导出的 CSS 变量等于换了个颜色，没人敢用。
  // 明度偏移向两端衰减（50 和 950 保持不动），阶梯该有的跨度不会被一个
  // 偏暗或偏亮的输入色带歪。
  function makeScale(baseRgb, opts) {
    const anchored = !(opts && opts.anchor === false);
    const base = rgbToOklch(baseRgb);

    let ai = 0;
    for (let i = 1; i < STEPS.length; i++) {
      if (Math.abs(STEPS[i].l - base.l) < Math.abs(STEPS[ai].l - base.l)) ai = i;
    }

    const peakC = anchored ? Math.min(base.c / STEPS[ai].cm, PEAK_C_CAP) : base.c;
    const last = STEPS.length - 1;
    const taper = function (i) {
      if (i === ai) return 1;
      return i < ai ? i / ai : (last - i) / (last - ai);
    };

    // 明度偏移过大时首尾两级之间可能挤到不再单调（浅的反而比深的暗）。
    // 与其猜一个安全阈值，不如生成完直接验，不单调就把偏移减半重来。
    let dL = anchored ? base.l - STEPS[ai].l : 0;
    let out;
    for (let attempt = 0; attempt < 8; attempt++) {
      out = STEPS.map(function (s, i) {
        const rgb = oklchToRgb({ l: s.l + dL * taper(i), c: peakC * s.cm, h: base.h });
        return {
          step: s.k,
          rgb: rgb,
          hex: toHex(rgb),
          // 落地的 L 用回算值：降过色度后 L 基本不动，但别拿理论值糊弄
          l: rgbToOklch(rgb).l,
          isAnchor: anchored && i === ai,
        };
      });
      let ok = true;
      for (let i = 1; i < out.length; i++) {
        if (out[i].l >= out[i - 1].l) { ok = false; break; }
      }
      if (ok) break;
      dL /= 2;
    }

    // 取整可能让锚点差个一两位，直接按输入色钉死，免得用户对不上自己的 hex
    if (anchored) {
      out[ai].rgb = baseRgb.slice();
      out[ai].hex = toHex(baseRgb);
      out[ai].l = base.l;
    }
    return out;
  }

  // 输入色最接近阶梯哪一级 —— 用来在阶梯上标「你给的就是这一档」
  function nearestStep(scale, rgb) {
    const L = rgbToOklch(rgb).l;
    let best = scale[0];
    for (let i = 0; i < scale.length; i++) {
      if (Math.abs(scale[i].l - L) < Math.abs(best.l - L)) best = scale[i];
    }
    return best.step;
  }

  /* ---------- 7. 语义色 ----------
     成功/警告/危险/信息这四个色，色相是**不能动**的：
     红就得是红，绿就得是绿。用户靠色相认语义，跟着主色转一圈就废了。

     那怎么让它们跟主色像一家人？让色相各就各位，把**明度和色度**向主色看齐 ——
     同样的深浅、同样的鲜艳程度，摆在一起就是一套；这也正好是 OKLCH 能干、
     HSL 干不了的事。 */

  const SEMANTIC = [
    { key: 'danger', name: '危险', hue: 25 },
    { key: 'warning', name: '警告', hue: 75 },
    { key: 'success', name: '成功', hue: 150 },
    { key: 'info', name: '信息', hue: 250 },
  ];

  function hueGap(a, b) {
    const d = Math.abs(a - b) % 360;
    return d > 180 ? 360 - d : d;
  }

  // 主色跟某个语义色撞色相，是要当面讲的事：主色是绿的、成功也是绿的，
  // 用户分不清"这是个操作"还是"这件事成了"。
  const CLASH_DEG = 22;

  function makeSemantic(baseRgb) {
    const base = rgbToOklch(baseRgb);
    return SEMANTIC.map(function (s) {
      const seed = oklchToRgb({ l: base.l, c: base.c, h: s.hue });
      return {
        key: s.key,
        name: s.name,
        hue: s.hue,
        scale: makeScale(seed, { anchor: false }),
        // 色度可能被色域收掉：想知道"这个色相在这个明度撑不撑得住主色的鲜艳度"
        chroma: rgbToOklch(seed).c,
        clash: base.c > 0.05 && hueGap(base.h, s.hue) < CLASH_DEG,
        gap: hueGap(base.h, s.hue),
      };
    });
  }

  /* ---------- 8. 状态色 ----------
     hover / active 就是在同一条色阶上挪档：浅色模式往深里走，深色模式往浅里走
     —— 两边都是"往对比更强的方向"，手感才一致。
     disabled 不是把颜色调淡，是把色度砍掉再拉向背景：光调淡会变成"另一个浅色按钮"，
     砍掉色度才读得出"这东西现在不能点"。 */

  function makeStates(scale, baseStep, mode, pageBgRgb) {
    const idx = scale.findIndex(function (s) { return s.step === baseStep; });
    const dir = mode === 'dark' ? -1 : 1;     // 深色模式往浅里（下标变小）
    const at = function (k) {
      return scale[Math.max(0, Math.min(scale.length - 1, idx + k * dir))];
    };
    const o = rgbToOklch(scale[idx].rgb);
    const disabled = oklchToRgb({
      l: mode === 'dark' ? Math.max(0.22, o.l - 0.12) : Math.min(0.93, o.l + 0.30),
      c: o.c * 0.18,
      h: o.h,
    });

    // 焦点环。WCAG 2.2「焦点外观」要的是环跟**相邻颜色** 3:1，
    // 而不是环跟按钮底 3:1 —— 想在同一条色阶上同时拉开跟按钮底和跟页面底的距离，
    // 往往根本无解（主色本来就夹在两者中间）。
    // 真实做法是把环画在按钮外面、中间留一圈页面底色的缝（outline-offset），
    // 这样"相邻"的就只有页面底，只需要对页面底达标。
    // ⚠ 所以导出的 CSS 必须带 outline-offset，缝没了这个环就不合规。
    const bg = pageBgRgb || (mode === 'dark' ? [16, 17, 22] : [255, 255, 255]);
    let ring = scale[idx];
    if (wcagRatio(ring.rgb, bg) < 3) {
      ring = scale.reduce(function (best, s) {
        return wcagRatio(s.rgb, bg) > wcagRatio(best.rgb, bg) ? s : best;
      }, scale[0]);
    }

    return {
      base: scale[idx],
      hover: at(1),
      active: at(2),
      disabled: { rgb: disabled, hex: toHex(disabled) },
      ring: ring,
      ringOnBg: wcagRatio(ring.rgb, bg),
    };
  }

  /* ---------- 9. 撞衫区 ----------
     Tailwind / shadcn 的默认主色实测出来挤在一条很窄的色相带里。
     AI 生成的界面绝大多数是这两样搭出来的，于是全都长一个样。

     ⚠ 这一节**不是在说蓝紫色不好**。蓝紫本身是好色，Stripe、Linear、Discord
     都在这一带，用得很漂亮。真正的问题是「一模一样」—— 直接拿 indigo-500
     当主色，跟另外几十万个页面撞的是同一个色号，不是同一个色系。
     所以这里判的是**离那几个默认值有多远**（在 OKLab 里量距离），
     而不是「你是不是蓝紫」。留在这一带、但把色调成自己的，一样算过关。 */

  const CROWDED = [
    { name: 'blue-500', hex: '#3b82f6' },
    { name: 'indigo-500', hex: '#6366f1' },
    { name: 'indigo-600', hex: '#4f46e5' },
    { name: 'violet-500', hex: '#8b5cf6' },
    { name: 'violet-600', hex: '#7c3aed' },
    { name: 'purple-500', hex: '#a855f7' },
  ];

  // 感知色差，OKLab 里的欧氏距离。阈值不是拍的，是拿这几个默认色彼此的距离校准的：
  // 同色系相邻两档（indigo-500 / indigo-600）差多少，不同色（blue-500 / violet-500）
  // 又差多少 —— 取中间。tools/test-export.mjs 会核对这两个距离没变。
  function oklabDist(a, b) {
    const x = rgbToOklab(a), y = rgbToOklab(b);
    return Math.sqrt(
      (x[0] - y[0]) * (x[0] - y[0]) +
      (x[1] - y[1]) * (x[1] - y[1]) +
      (x[2] - y[2]) * (x[2] - y[2])
    );
  }

  const SAME_DE = 0.05;      // 到这个距离以内，等于直接用了人家的色号
  const NEAR_DE = 0.12;      // 到这个距离以内，摆在一起还是会被认成同一个色
  const BAND_MARGIN = 12;    // 色相带外沿再放宽这么多才算真的出来了

  function crowdBand() {
    const hs = CROWDED.map(function (c) { return rgbToOklch(parseHex(c.hex)).h; });
    const lo = Math.min.apply(null, hs), hi = Math.max.apply(null, hs);
    return { lo: lo, hi: hi, center: (lo + hi) / 2, refs: CROWDED, hues: hs };
  }

  /* 色相的中文名。只用大类，不细分 —— 「品红」跟「玫红」的界线本来就人言人殊，
     分太细只会显得精确得可疑。 */
  const HUE_NAMES = [
    [0, 25, '红'], [25, 55, '橙'], [55, 95, '琥珀'], [95, 140, '黄绿'],
    [140, 175, '绿'], [175, 215, '青'], [215, 250, '蓝'], [250, 285, '靛'],
    [285, 320, '紫'], [320, 340, '品红'], [340, 360, '玫红'],
  ];

  function hueName(h) {
    const x = ((h % 360) + 360) % 360;
    for (const r of HUE_NAMES) {
      if (r[0] < r[1] ? (x >= r[0] && x < r[1]) : (x >= r[0] || x < r[1])) return r[2];
    }
    return '';
  }

  /* 撞衫判定。分五档，不是「是/否」：
       gray  色度太低，没有色相可谈
       same  就是某个默认色号本身
       near  不是同一个色号，但离得近到会被认成同一个
       band  在这一带里，可是已经调成自己的了 —— 这一档是**放行**的
       edge  刚出这一带
       clear 完全不在这一带
     把 band 判为放行是这一节的关键：问题从来不是蓝紫，是千篇一律。 */
  function crowdInfo(rgb) {
    const band = crowdBand();
    const o = rgbToOklch(rgb);
    const refs = CROWDED.map(function (c, i) {
      const crgb = parseHex(c.hex);
      return {
        name: c.name, hex: c.hex, hue: band.hues[i],
        d: hueGap(o.h, band.hues[i]), de: oklabDist(rgb, crgb),
      };
    });
    const nearest = refs.reduce(function (best, r) { return best && best.de <= r.de ? best : r; }, null);
    const nearestHue = refs.reduce(function (best, r) { return best && best.d <= r.d ? best : r; }, null);
    const inBand = o.h >= band.lo && o.h <= band.hi;
    const nearBand = o.h >= band.lo - BAND_MARGIN && o.h <= band.hi + BAND_MARGIN;

    let level;
    if (o.c <= 0.04) level = 'gray';
    else if (nearest.de <= SAME_DE) level = 'same';
    else if (nearest.de <= NEAR_DE) level = 'near';
    else if (inBand) level = 'band';
    else if (nearBand) level = 'edge';
    else level = 'clear';

    return {
      band: band, hue: o.h, chroma: o.c, lightness: o.l,
      hueName: hueName(o.h),
      gray: level === 'gray',
      inBand: inBand, nearBand: nearBand,
      level: level,
      // 最终结论。band / edge / clear 都算过 —— 在这一带里但调成了自己的，
      // 不该跟直接抄 indigo-500 判一样的分。
      ok: level === 'band' || level === 'edge' || level === 'clear',
      distinctness: nearest.de,
      distance: hueGap(o.h, band.center),
      nearest: nearest, nearestHue: nearestHue, refs: refs,
    };
  }

  /* ---------- 9b. 两条出路 ----------
     撞衫了不等于必须换色系。给两条：留在这一带把色调成自己的，或者换个色相。
     两条都给，是因为「喜欢蓝紫」是完全正当的偏好，只有「照抄默认值」不是。 */

  // 某个色相在某个明度下 sRGB 装得下多少色度。二分，用来把色度顶到边界。
  function maxChroma(l, h) {
    let lo = 0, hi = 0.42;
    for (let i = 0; i < 22; i++) {
      const m = (lo + hi) / 2;
      if (rgbToOklch(oklchToRgb({ l: l, c: m, h: h })).c >= m - 0.004) lo = m; else hi = m;
    }
    return lo;
  }

  // 能不能压住字。主色至少要能配白字或黑字到正文级，压不住的主色是个麻烦制造机。
  function textFit(rgb) {
    const rw = wcagRatio([255, 255, 255], rgb), lw = Math.abs(apcaLc([255, 255, 255], rgb));
    const rk = wcagRatio([0, 0, 0], rgb), lk = Math.abs(apcaLc([0, 0, 0], rgb));
    const white = rw >= 4.5 && lw >= 75, black = rk >= 4.5 && lk >= 75;
    if (!white && !black) return null;
    const useWhite = white && (!black || rw >= rk);   // 两边都行就挑更宽裕的
    return { on: useWhite ? 'white' : 'black', ratio: useWhite ? rw : rk, lc: useWhite ? -lw : lk };
  }

  /* 出路一：不换色系，只把它调成你自己的。
     方向是编辑好的六条，每一条都能说清「为什么这样就不像默认色了」。

     ⚠ 实测里最意外的一条：**这一带很密，小幅调整会直接撞上带里的另一个默认色。**
     indigo-500 往冷转 26° 落在 blue-500 上（ΔE 0.05），往暖转 26° 落在 violet-500 上。
     所以这里不是「按固定量挪一下」，而是**沿着方向一直走，走到真的拉开为止**，
     走了多少如实报出来。走不出去的方向就不给 —— 假装解决了比不解决糟。 */

  const ESCAPE_DE = 0.14;    // 走到离所有默认色这么远，才算真的调成自己的了

  function refineInBand(rgb, count) {
    const o = rgbToOklch(rgb);
    if (o.c <= 0.04) return [];

    const MOVES = [
      { key: 'deep', name: '压深', axis: 'l', n: 16,
        why: '默认色全挤在 L 0.49–0.62 那一层。往下压一层就不像了，深色也更好压白字。',
        at: function (i) { return { l: o.l - 0.03 * i, c: o.c, h: o.h }; } },
      { key: 'ink', name: '墨感', axis: 'lc', n: 14,
        why: '压深和降纯一起来，得到接近墨色的深调。适合正文密集、不想让主色抢戏的站。',
        at: function (i) { return { l: o.l - 0.025 * i, c: Math.max(0.05, o.c - 0.016 * i), h: o.h }; } },
      { key: 'muted', name: '降纯', axis: 'c', n: 14,
        why: '默认色都是高色度的鲜蓝紫。色度降下来变成雾感，气质完全不同，也更经得住大面积铺。',
        at: function (i) { return { l: o.l, c: Math.max(0.03, o.c - 0.014 * i), h: o.h }; } },
      { key: 'cool', name: '偏冷', axis: 'h', n: 18,
        why: '色相往蓝的一侧转。转小了会落在 blue-500 上，得一直转到出这一带。',
        at: function (i) { return { l: o.l, c: o.c, h: o.h - 4 * i }; } },
      { key: 'warm', name: '偏暖', axis: 'h', n: 18,
        why: '色相往品红一侧转。紫红比紫少见得多，辨识度反而更高。',
        at: function (i) { return { l: o.l, c: o.c, h: o.h + 4 * i }; } },
      { key: 'tint', name: '提亮', axis: 'l', n: 12,
        why: '反过来往上走，做成配深色字的淡色主调。中间那一段白字黑字都压不住，所以得一次走到位。',
        at: function (i) { return { l: o.l + 0.03 * i, c: o.c, h: o.h }; } },
    ];

    // 先试「只走这条轴」（明度补偿 0）。走不通再允许小幅补明度，
    // 否则补偿会替这条轴把活干了 —— 标着「偏冷」实际是靠压深逃出去的，那是骗人。
    const NUDGE = [0, -0.05, 0.05, -0.1, 0.1];

    const out = [], seen = {};
    for (const m of MOVES) {
      let hit = null;
      for (const d of NUDGE) {
        for (let i = 1; i <= m.n && !hit; i++) {
          const b = m.at(i);
          const spec = { l: Math.min(0.88, Math.max(0.24, b.l + d)), c: b.c, h: b.h };
          const cand = oklchToRgb(spec);
          const info = crowdInfo(cand);
          if (info.distinctness < ESCAPE_DE) continue;
          const fit = textFit(cand);
          if (!fit) continue;
          hit = { cand: cand, info: info, fit: fit, nudge: d };
        }
        if (hit) break;
      }
      if (!hit) continue;
      const hex = toHex(hit.cand);
      if (seen[hex] || hex === toHex(rgb)) continue;
      seen[hex] = 1;
      const got = rgbToOklch(hit.cand);

      // 走了多少要说人话，不然「调成自己的」听着像玄学
      let moved;
      if (m.axis === 'h') {
        moved = '色相 ' + o.h.toFixed(0) + '° → ' + got.h.toFixed(0) + '°（转了 ' + hueGap(o.h, got.h).toFixed(0) + '°）';
      } else if (m.axis === 'c') {
        moved = '色度 ' + o.c.toFixed(3) + ' → ' + got.c.toFixed(3);
      } else if (m.axis === 'lc') {
        moved = '明度 ' + o.l.toFixed(2) + ' → ' + got.l.toFixed(2) + '，色度 ' + o.c.toFixed(3) + ' → ' + got.c.toFixed(3);
      } else {
        moved = '明度 ' + o.l.toFixed(2) + ' → ' + got.l.toFixed(2);
      }

      out.push({
        key: m.key, name: m.name, why: m.why, hex: hex,
        hue: got.h, chroma: got.c, l: got.l, hueName: hueName(got.h),
        on: hit.fit.on, ratio: hit.fit.ratio, lc: hit.fit.lc,
        distinctness: hit.info.distinctness, nearest: hit.info.nearest.name,
        stillInBand: hit.info.inBand, moved: moved,
        // 这条轴自己走不出去，借了明度的力，得说明白
        nudged: hit.nudge !== 0,
      });
      if (out.length >= (count || 6)) break;
    }
    return out;
  }

  /* 出路二：换个色相。
     ⚠ 这里最容易犯的错，之前也确实犯了：按「离蓝紫越远越好」排序。
     蓝紫的对跖点正是橄榄绿，于是推出来一串 #847700 这样的土色 ——
     难看是排序键直接推出来的，不是那些色相的锅。

     真正该守的是原本就写着的那句话：**换的只是色相，分量不变**。
     所以排序按「输入色的色度和明度保住了多少」来。一个色相在这个明度下
     装不下原来的色度（黄绿在中明度只装得下 0.11，而输入是 0.23），
     它自己就会排到后面去 —— 不必另外发明一套「好看」的公式。

     语义色也不再硬排除。红色品牌一大把（Netflix、小红书、NutUI），
     绿色品牌也一大把（微信），它们只是得靠图标和文案把「危险」跟主色分开。
     一律封杀，跟「一律封杀蓝紫」是同一个错误。撞上了标出来，让人自己定。 */
  function suggestHues(rgb, count) {
    const o = rgbToOklch(rgb);
    const band = crowdBand();
    const semHues = SEMANTIC.map(function (s) { return s.hue; });

    // 输入几乎是灰的（纯白、纯黑、中性灰）就没有「分量」可继承，
    // 这时候拿它的明度去推毫无意义 —— 纯黑会推出一串墨色。给一组中庸的起点。
    const gray = o.c < 0.04;
    const L = gray ? 0.55 : Math.min(0.72, Math.max(0.28, o.l));
    const targetC = gray ? 0.14 : o.c;
    const minC = Math.max(0.05, targetC * 0.45);

    // 明度只允许小幅让步。让太多就是在换一个颜色，不是换色相 ——
    // 之前允许 ±0.26，正是把黄绿硬拽到中明度、变成橄榄色的那一步。
    const OFFSETS = [0];
    for (let d = 0.02; d <= 0.12; d += 0.02) { OFFSETS.push(d, -d); }

    const out = [];
    for (let hue = 0; hue < 360; hue += 2) {
      if (hue >= band.lo - BAND_MARGIN && hue <= band.hi + BAND_MARGIN) continue;   // 必须真的出这一带

      let found = null;
      for (const d of OFFSETS) {
        const l2 = Math.min(0.76, Math.max(0.26, L + d));
        const cand = oklchToRgb({ l: l2, c: targetC, h: hue });
        const got = rgbToOklch(cand);
        if (got.c < minC) continue;                     // 色度被色域砍到发灰，那就不是「分量不变」了
        const fit = textFit(cand);
        if (!fit) continue;
        // 只按色相排除这一带还不够：紫红那一侧在色相上出了带，色差上仍可能贴着
        // purple-500（实测 #b344be 离它只有 0.11）。推荐色自己必须先过撞衫这一关。
        if (crowdInfo(cand).distinctness < NEAR_DE) continue;

        const semGap = Math.min.apply(null, semHues.map(function (sh) { return hueGap(got.h, sh); }));
        const sem = SEMANTIC.filter(function (s) { return hueGap(got.h, s.hue) < CLASH_DEG; })[0];
        const keepC = Math.min(1, got.c / targetC);                       // 保住多少色度（主项）
        const keepL = Math.max(0, 1 - Math.abs(got.l - o.l) / 0.2);       // 明度挪了多少（次项）
        // 离撞衫带远一点当然更保险，但只给很小的权重 —— 一旦让它主导，
        // 结果就又会被推到对跖点上去。
        const away = Math.min(1, Math.max(0, (hueGap(got.h, band.center) - 30) / 60));
        // 撞语义色的扣分要压得住上面那点「离得远」的加分，否则一个撞了危险色的候选
        // 会靠「离蓝紫远」把干净的候选顶掉，排序就说不通了。
        const semPenalty = semGap >= 30 ? 0 : 0.12 * (1 - semGap / 30);

        found = {
          hex: toHex(cand), hue: got.h, chroma: got.c, l: got.l, hueName: hueName(got.h),
          on: fit.on, ratio: fit.ratio, lc: fit.lc,
          gapToCrowd: hueGap(got.h, band.center),
          gapToSemantic: semGap,
          semanticNear: sem ? sem.name : null,        // 撞语义色不再是排除条件，是一句要说清的话
          keepChroma: keepC,
          score: keepC * 0.62 + keepL * 0.26 + away * 0.03 - semPenalty,
          // 明度挪过、或色度没跟上输入，都如实标出来，别让人以为只是换了个色相
          adjusted: Math.abs(got.l - o.l) > 0.03 || got.c < targetC - 0.02,
        };
        break;
      }
      if (found) out.push(found);
    }

    out.sort(function (a, b) { return b.score - a.score; });
    const picked = [];   // 挑开彼此至少 30° 的，免得推荐出来一串近亲
    for (const c of out) {
      if (picked.every(function (p) { return hueGap(p.hue, c.hue) >= 30; })) picked.push(c);
      if (picked.length >= (count || 4)) break;
    }
    return picked;
  }

  /* ---------- 10. Element Plus 那种「混白/混黑」的衍生阶 ----------
     它的 light-i 是 i×10% 的白跟主色在 sRGB 里直接线性混合，
     不是感知均匀的做法。这里照它的算法原样实现，因为导出去是要能对得上的，
     不是要"更正确"。 */

  function mixSrgb(a, b, weightOfA) {
    return [0, 1, 2].map(function (i) {
      return Math.round(a[i] * weightOfA + b[i] * (1 - weightOfA));
    });
  }

  root.AzColor = {
    SEMANTIC: SEMANTIC, CROWDED: CROWDED, CLASH_DEG: CLASH_DEG,
    makeSemantic: makeSemantic, makeStates: makeStates,
    crowdBand: crowdBand, crowdInfo: crowdInfo, suggestHues: suggestHues,
    refineInBand: refineInBand, hueName: hueName, oklabDist: oklabDist,
    maxChroma: maxChroma, textFit: textFit,
    SAME_DE: SAME_DE, NEAR_DE: NEAR_DE, BAND_MARGIN: BAND_MARGIN,
    hueGap: hueGap, mixSrgb: mixSrgb,
    parseHex: parseHex, toHex: toHex,
    rgbToOklch: rgbToOklch, oklchToRgb: oklchToRgb, rgbToOklab: rgbToOklab,
    rgbToHsl: rgbToHsl, hslToRgb: hslToRgb, rgbToCmyk: rgbToCmyk,
    parseColor: parseColor, formatColor: formatColor, FORMATS: FORMATS,
    relLuminance: relLuminance, wcagRatio: wcagRatio, apcaLc: apcaLc,
    // 下面两个只给 tools/test-color.mjs 用：要验「取整取到了最优解」，
    // 就得拿到取整之前那个浮点值和色域判定本身。
    _oklabToRgbRaw: oklabToRgbRaw, _inGamut: inGamut,
    wcagVerdict: wcagVerdict, apcaVerdict: apcaVerdict, cjkVerdict: cjkVerdict,
    makeScale: makeScale, nearestStep: nearestStep, STEPS: STEPS,
  };

})(typeof window !== 'undefined' ? window : globalThis);
