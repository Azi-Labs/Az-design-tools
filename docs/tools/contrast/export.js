/* ============================================
   配色工作台 · 导出
   把算好的一套色，翻译成各家框架能直接粘的写法。

   所有 token 名都是从各家**官方源文件**核过的，不是凭印象写的 ——
   名字错一个字母，整块粘进去就是不生效，比不给还糟。核对来源见每个格式的 note。
   ============================================ */

(function (root) {
  'use strict';

  const C = root.AzColor;

  const okl = (hex) => C.formatColor(C.parseHex(hex), 'oklch');
  const pad = (s, n) => (s + ' '.repeat(n)).slice(0, Math.max(n, s.length));

  /* 深色规则永远出两条：一条走属性给手动开关，一条走媒体查询跟随系统。
     CSS 没法把这俩选择器合成一条，漏掉任何一条都会有一半用户拿到浅色。 */
  function pairedDark(inner, indent) {
    const i = indent || '  ';
    return [
      ':root[data-theme="dark"] {',
      inner.map((l) => i + l).join('\n'),
      i + 'color-scheme: dark;',
      '}',
      '',
      '@media (prefers-color-scheme: dark) {',
      '  :root:not([data-theme="light"]) {',
      inner.map((l) => '  ' + i + l).join('\n'),
      '  ' + i + 'color-scheme: dark;',
      '  }',
      '}',
    ].join('\n');
  }

  const header = (p, extra) =>
    `/* 主色 ${p.baseHex} · 由 design.azi36.com 生成${extra ? ' · ' + extra : ''} */`;

  /* ---------- 1. CSS 变量 ---------- */

  const CSS_ROLE = {
    bg: '--bg', surface: '--surface', text: '--text', text2: '--text-2',
    text3: '--text-3', border: '--border', brand: '--brand',
    brandText: '--brand-text', link: '--link',
  };

  function roleLines(p, mode) {
    const r = p.roles[mode], s = p.states[mode];
    const out = Object.keys(CSS_ROLE).map((k) => `${CSS_ROLE[k]}: ${r[k]};`);
    out.push(
      `--brand-hover: ${s.hover};`,
      `--brand-active: ${s.active};`,
      `--brand-disabled: ${s.disabled};`,
      `--focus-ring: ${s.ring};`
    );
    p.semantic.forEach((sm) => {
      const v = sm[mode];
      out.push(
        `--${sm.key}: ${v.solid};`,
        `--${sm.key}-on: ${v.onSolid};`,
        `--${sm.key}-text: ${v.text};`,
        `--${sm.key}-bg: ${v.bg};`,
        `--${sm.key}-border: ${v.border};`
      );
    });
    return out;
  }

  function buildCss(p) {
    return [
      header(p),
      '',
      ':root {',
      roleLines(p, 'light').map((l) => '  ' + l).join('\n'),
      '}',
      '',
      '/* 深色要写两遍：一遍走属性给手动开关，一遍走媒体查询跟随系统。',
      '   CSS 没法把这两个选择器合成一条，漏掉任何一遍都会有一半用户拿到浅色。 */',
      pairedDark(roleLines(p, 'dark')),
      '',
      '/* 焦点环必须带 offset。WCAG 2.2 要的是环跟相邻颜色 3:1，',
      '   中间那圈页面底色的缝才让"相邻"变成页面底而不是按钮本身。缝没了就不合规。 */',
      ':where(a, button, input, select, textarea, [tabindex]):focus-visible {',
      '  outline: 2px solid var(--focus-ring);',
      '  outline-offset: 2px;',
      '}',
      '',
    ].join('\n');
  }

  /* ---------- 2. Tailwind v4 ----------
     核对来源：tailwindlabs/tailwindcss packages/tailwindcss/theme.css
     —— 颜色的命名空间就是 --color-<名>-<档>，写在 @theme 里。 */

  function buildTwV4(p) {
    const ramp = (name, scale) => scale.map((s) => `  --color-${name}-${s.step}: ${s.hex};`).join('\n');
    return [
      header(p, 'Tailwind v4'),
      '',
      '@import "tailwindcss";',
      '',
      '@theme {',
      ramp('brand', p.brand),
      '',
      ramp('neutral', p.neutral),
      '',
      p.semantic.map((sm) => ramp(sm.key, sm.scale)).join('\n\n'),
      '}',
      '',
      '/* 语义 token 仍然用 CSS 变量，深色才好整体切。@theme 里的是调色板，这里的是用途。 */',
      ':root {',
      roleLines(p, 'light').map((l) => '  ' + l).join('\n'),
      '}',
      '',
      pairedDark(roleLines(p, 'dark')),
      '',
    ].join('\n');
  }

  /* ---------- 3. Tailwind v3 ---------- */

  function buildTwV3(p) {
    const ramp = (scale) =>
      '{\n' + scale.map((s) => `          ${s.step}: '${s.hex}',`).join('\n') + '\n        }';
    return [
      `// 主色 ${p.baseHex} · 由 design.azi36.com 生成 · Tailwind v3`,
      '// 放进 tailwind.config.js',
      '',
      'module.exports = {',
      "  darkMode: ['class', '[data-theme=\"dark\"]'],",
      '  theme: {',
      '    extend: {',
      '      colors: {',
      `        brand: ${ramp(p.brand)},`,
      `        neutral: ${ramp(p.neutral)},`,
      p.semantic.map((sm) => `        ${sm.key}: ${ramp(sm.scale)},`).join('\n'),
      '      },',
      '    },',
      '  },',
      '}',
      '',
    ].join('\n');
  }

  /* ---------- 4. shadcn/ui ----------
     核对来源：shadcn-ui/ui apps/v4/app/globals.css
     —— token 名、深色挂 .dark、值用 oklch()，都照它的现状来。 */

  const SHADCN = (p, mode) => {
    const r = p.roles[mode], s = p.states[mode];
    const danger = p.semantic.find((x) => x.key === 'danger')[mode];
    const nl = (k) => p.neutral.find((n) => n.step === k).hex;
    const soft = mode === 'dark' ? nl(800) : nl(100);
    return [
      ['--background', r.bg],
      ['--foreground', r.text],
      ['--card', r.surface],
      ['--card-foreground', r.text],
      ['--popover', r.surface],
      ['--popover-foreground', r.text],
      ['--primary', r.brand],
      ['--primary-foreground', r.brandText],
      ['--secondary', soft],
      ['--secondary-foreground', r.text],
      ['--muted', soft],
      ['--muted-foreground', r.text2],
      ['--accent', soft],
      ['--accent-foreground', r.text],
      ['--destructive', danger.solid],
      ['--destructive-foreground', danger.onSolid],
      ['--border', r.border],
      ['--input', r.border],
      ['--ring', s.ring],
      ['--chart-1', r.brand],
      ['--chart-2', p.semantic.find((x) => x.key === 'success')[mode].solid],
      ['--chart-3', p.semantic.find((x) => x.key === 'warning')[mode].solid],
      ['--chart-4', p.semantic.find((x) => x.key === 'danger')[mode].solid],
      ['--chart-5', p.semantic.find((x) => x.key === 'info')[mode].solid],
    ];
  };

  function buildShadcn(p) {
    const block = (mode) =>
      SHADCN(p, mode).map(([k, v]) => `  ${pad(k + ':', 26)} ${okl(v)};`).join('\n');
    return [
      header(p, 'shadcn/ui'),
      '/* token 名对照 shadcn-ui/ui 的 apps/v4/app/globals.css。',
      '   ⚠ 它的深色走 .dark 这个类，不是 data-theme，别跟本站的写法搞混。 */',
      '',
      ':root {',
      '  --radius: 0.625rem;',
      block('light'),
      '}',
      '',
      '.dark {',
      block('dark'),
      '}',
      '',
    ].join('\n');
  }

  /* ---------- 5. Element Plus ----------
     核对来源：element-plus theme-chalk/src/common/var.scss
     —— light-i 是 i×10% 的白跟主色在 sRGB 里线性混合，dark-2 是 20% 的黑。
     这个混合方式不是感知均匀的，但导出去要能跟它对得上，所以照它的算法来。 */

  function buildElement(p) {
    const MAP = { primary: null, success: 'success', warning: 'warning', danger: 'danger', info: 'info' };
    const lines = [];
    Object.keys(MAP).forEach((name) => {
      const hex = MAP[name] === null ? p.roles.light.brand : p.semantic.find((x) => x.key === MAP[name]).light.solid;
      const rgb = C.parseHex(hex);
      lines.push(`  --el-color-${name}: ${hex};`);
      [3, 5, 7, 8, 9].forEach((i) => {
        lines.push(`  --el-color-${name}-light-${i}: ${C.toHex(C.mixSrgb([255, 255, 255], rgb, i / 10))};`);
      });
      lines.push(`  --el-color-${name}-dark-2: ${C.toHex(C.mixSrgb([0, 0, 0], rgb, 0.2))};`);
      lines.push('');
    });
    return [
      header(p, 'Element Plus'),
      '/* light-i / dark-2 的算法照 element-plus 的 var.scss：',
      '   light-i = i×10% 的白 + 主色，dark-2 = 20% 的黑 + 主色，sRGB 线性混合。 */',
      '',
      ':root {',
      lines.join('\n').replace(/\n$/, ''),
      '}',
      '',
    ].join('\n');
  }

  /* ---------- 6. Ant Design ----------
     核对来源：ant-design/ant-design components/theme/themes/seed.ts */

  function buildAntd(p) {
    const sm = (k) => p.semantic.find((x) => x.key === k);
    return [
      `// 主色 ${p.baseHex} · 由 design.azi36.com 生成 · Ant Design 5`,
      '// 种子 token 名对照 ant-design 的 components/theme/themes/seed.ts',
      '',
      "import { ConfigProvider, theme } from 'antd';",
      '',
      'const light = {',
      '  token: {',
      `    colorPrimary: '${p.roles.light.brand}',`,
      `    colorSuccess: '${sm('success').light.solid}',`,
      `    colorWarning: '${sm('warning').light.solid}',`,
      `    colorError:   '${sm('danger').light.solid}',`,
      `    colorInfo:    '${sm('info').light.solid}',`,
      `    colorTextBase: '${p.roles.light.text}',`,
      `    colorBgBase:   '${p.roles.light.bg}',`,
      '  },',
      '}',
      '',
      '// 深色不要只换色值，得同时挂上 darkAlgorithm，',
      '// 否则 antd 内部那一大批派生色仍按浅色规则算，会花。',
      'const dark = {',
      '  algorithm: theme.darkAlgorithm,',
      '  token: {',
      `    colorPrimary: '${p.roles.dark.brand}',`,
      `    colorSuccess: '${sm('success').dark.solid}',`,
      `    colorWarning: '${sm('warning').dark.solid}',`,
      `    colorError:   '${sm('danger').dark.solid}',`,
      `    colorInfo:    '${sm('info').dark.solid}',`,
      `    colorTextBase: '${p.roles.dark.text}',`,
      `    colorBgBase:   '${p.roles.dark.bg}',`,
      '  },',
      '}',
      '',
      '// <ConfigProvider theme={isDark ? dark : light}> … </ConfigProvider>',
      '',
    ].join('\n');
  }

  /* ---------- 7. SCSS / LESS ---------- */

  function buildScss(p) {
    const ramp = (sigil, name, scale) => scale.map((s) => `${sigil}${name}-${s.step}: ${s.hex};`).join('\n');
    const roles = (sigil, mode) =>
      roleLines(p, mode).map((l) => sigil + l.replace(/^--/, '').replace(/;$/, ';')).join('\n');
    return [
      `// 主色 ${p.baseHex} · 由 design.azi36.com 生成`,
      '// SCSS 用 $，LESS 把 $ 换成 @ 即可，其余一字不用改。',
      '',
      ramp('$', 'brand', p.brand),
      '',
      ramp('$', 'neutral', p.neutral),
      '',
      p.semantic.map((sm) => ramp('$', sm.key, sm.scale)).join('\n\n'),
      '',
      '// 浅色语义',
      roles('$', 'light'),
      '',
      '// 深色语义',
      roles('$dark-', 'dark'),
      '',
    ].join('\n');
  }

  /* ---------- 8. Design Tokens JSON ----------
     按 W3C Design Tokens 草案的形状写（$type / $value），Figma 那边的插件基本都认。 */

  function buildTokens(p) {
    const ramp = (scale) => {
      const o = {};
      scale.forEach((s) => { o[s.step] = { $type: 'color', $value: s.hex }; });
      return o;
    };
    const roles = (mode) => {
      const r = p.roles[mode], s = p.states[mode], o = {};
      Object.keys(CSS_ROLE).forEach((k) => { o[k] = { $type: 'color', $value: r[k] }; });
      o.brandHover = { $type: 'color', $value: s.hover };
      o.brandActive = { $type: 'color', $value: s.active };
      o.brandDisabled = { $type: 'color', $value: s.disabled };
      o.focusRing = { $type: 'color', $value: s.ring };
      p.semantic.forEach((sm) => {
        o[sm.key] = { $type: 'color', $value: sm[mode].solid };
        o[sm.key + 'Text'] = { $type: 'color', $value: sm[mode].text };
      });
      return o;
    };
    const doc = {
      $description: `主色 ${p.baseHex} · 由 design.azi36.com 生成`,
      palette: { brand: ramp(p.brand), neutral: ramp(p.neutral) },
      semantic: { light: roles('light'), dark: roles('dark') },
    };
    p.semantic.forEach((sm) => { doc.palette[sm.key] = ramp(sm.scale); });
    return JSON.stringify(doc, null, 2) + '\n';
  }

  /* ---------- 9. 给 AI 的约束 ----------
     这一份不是代码，是**说给模型听的规矩**。
     受众就是"让 AI 写页面的人"：他拿到的是一段能直接粘进对话的话，
     而不是一份还要自己想办法叫 AI 采纳的 CSS。
     所以要写成命令句、带上禁止项，并且**把不许用的色相点名**。 */

  function buildPrompt(p) {
    const sm = (k) => p.semantic.find((x) => x.key === k);
    const crowd = p.crowd;
    // 在这一带里但已经调开了，跟直接抄默认值是两回事，话要分开说
    const inBand = crowd.inBand || crowd.nearBand;
    const L = p.roles.light, D = p.roles.dark, SL = p.states.light, SD = p.states.dark;
    return [
      '以下是这个项目的配色规范，请严格照用，不要自己另挑颜色。',
      '',
      '## 浅色模式',
      `- 页面底 ${L.bg}，卡片底 ${L.surface}，边框 ${L.border}`,
      `- 正文 ${L.text}，次要文字 ${L.text2}，弱化文字 ${L.text3}`,
      `- 主色 ${L.brand}，其上的文字用 ${L.brandText}`,
      `- 主色悬停 ${SL.hover}，按下 ${SL.active}，禁用 ${SL.disabled}`,
      `- 链接 ${L.link}，焦点环 ${SL.ring}`,
      '',
      '## 深色模式',
      `- 页面底 ${D.bg}，卡片底 ${D.surface}，边框 ${D.border}`,
      `- 正文 ${D.text}，次要文字 ${D.text2}，弱化文字 ${D.text3}`,
      `- 主色 ${D.brand}，其上的文字用 ${D.brandText}`,
      `- 主色悬停 ${SD.hover}，按下 ${SD.active}，禁用 ${SD.disabled}`,
      `- 链接 ${D.link}，焦点环 ${SD.ring}`,
      '',
      '## 语义色（浅色 / 深色）',
      `- 成功 ${sm('success').light.solid} / ${sm('success').dark.solid}`,
      `- 警告 ${sm('warning').light.solid} / ${sm('warning').dark.solid}`,
      `- 危险 ${sm('danger').light.solid} / ${sm('danger').dark.solid}`,
      `- 信息 ${sm('info').light.solid} / ${sm('info').dark.solid}`,
      '',
      '## 硬性要求',
      '1. 深色模式的规则必须写两遍：一遍 `:root[data-theme="dark"]`，一遍',
      '   `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) }`。',
      '   两遍内容逐行一致。只写一遍会有一半用户拿到浅色。',
      '2. 焦点环用 `outline` 加 `outline-offset: 2px`，不要用 `outline: none`，',
      '   也不要让环紧贴按钮边缘，中间那圈缝是它合规的前提。',
      '3. 上面没列出的颜色一律不要新造。需要更浅或更深的层次时，',
      '   从同一条色阶里取，不要临时调一个新色相出来。',
      '4. 不要用 opacity 来做禁用态，用上面给的禁用色。半透明叠在不同底色上',
      '   结果不可控，对比度无法保证。',
      '',
      '## 别退回默认色',
      '- 以下六个具体色号不要用：' + crowd.band.refs.map((r) => r.hex).join(' '),
      '  （Tailwind / shadcn 的默认主色）。它们本身不难看，问题是用的人太多，',
      '  AI 生成的界面绝大多数就是这几个色号，用了跟谁都撞脸。',
      inBand
        ? '- ⚠ 注意：本项目主色 ' + p.baseHex + '（色相 ' + crowd.hue.toFixed(0) + '°，'
          + crowd.hueName + '）本来就在这一带里，这是**故意的、也是允许的**。'
        : '- 本项目主色 ' + p.baseHex + '（色相 ' + crowd.hue.toFixed(0) + '°，'
          + crowd.hueName + '）不在这一带。',
      inBand
        ? '  它跟上面每一个默认色的感知色差都在 ' + crowd.distinctness.toFixed(2)
          + ' 以上（离最近的 ' + crowd.nearest.name + ' ' + crowd.nearest.de.toFixed(2)
          + '），是调过的色，不是默认值。别把它"顺手"改回 indigo-500 那一档。'
        : '  做深浅变化时请留在这个色系里，不要另起一个色相。',
      '',
      '如果你需要一个上面没有的颜色，先说明用途，不要直接编一个。',
      '',
    ].join('\n');
  }

  root.AzExport = {
    FORMATS: [
      { key: 'css', label: 'CSS 变量', lang: 'css', build: buildCss },
      { key: 'tw4', label: 'Tailwind v4', lang: 'css', build: buildTwV4 },
      { key: 'tw3', label: 'Tailwind v3', lang: 'js', build: buildTwV3 },
      { key: 'shadcn', label: 'shadcn/ui', lang: 'css', build: buildShadcn },
      { key: 'element', label: 'Element Plus', lang: 'css', build: buildElement },
      { key: 'antd', label: 'Ant Design', lang: 'js', build: buildAntd },
      { key: 'scss', label: 'SCSS / LESS', lang: 'scss', build: buildScss },
      { key: 'tokens', label: 'Design Tokens', lang: 'json', build: buildTokens },
      { key: 'prompt', label: '给 AI 的约束', lang: 'text', build: buildPrompt },
    ],
  };

})(typeof window !== 'undefined' ? window : globalThis);
