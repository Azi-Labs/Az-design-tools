/* ============================================
   配色工作台 · 配色策略
   从一个主色推出整套：九个语义角色、状态色、四个语义色、撞衫判定。

   这一层**不碰 DOM**。抽出来是因为它有两个消费者：
   网页上的工作台，和给 AI 用的那个命令行 skill。
   两边必须算出完全一样的结果，所以只能有一份。

   算色的数学在 color.js，这里放的是「政策」—— 哪一级该给谁用。
   ============================================ */

(function (root) {
  'use strict';

  const C = root.AzColor;

  // 中性阶不是纯灰：留一点主色的色相，跟品牌色摆在一起才像一套，
  // 纯 #888 配任何有色相的品牌色都会显脏。6% 是肉眼刚好察觉不到"这是灰"的量。
  const NEUTRAL_C = 0.06;

  // 页面底和卡片底不该挤进 50-950 那条坡道：深色页面的底通常比 950 还深，
  // 浅色页面的底又比 50 还浅。分开定义，跟真实设计系统的做法一致。
  const SURFACES = [
    { key: 'nlight', name: '浅底', l: 0.985, cm: 0.35 },
    { key: 'ncard', name: '暗卡', l: 0.235, cm: 1.00 },
    { key: 'nbg', name: '暗底', l: 0.185, cm: 0.90 },
  ];

  const ROLES = [
    { key: 'bg', name: '页面底', on: null, kind: null },
    { key: 'surface', name: '卡片底', on: 'bg', kind: 'info' },
    { key: 'text', name: '正文', on: 'bg', kind: 'text', cjk: true },
    { key: 'text2', name: '次要文字', on: 'bg', kind: 'text-2' },
    { key: 'text3', name: '弱化文字', on: 'surface', kind: 'text-2' },
    { key: 'border', name: '边框', on: 'surface', kind: 'edge' },
    { key: 'brand', name: '主色底', on: 'bg', kind: 'graphic' },
    { key: 'brandText', name: '主色上的字', on: 'brand', kind: 'text' },
    { key: 'link', name: '链接', on: 'bg', kind: 'text' },
  ];

  // 各档的及格线。WCAG 那一列是规范原文，APCA 那一列取官方 readability 分档。
  //
  // 两处不按教条办，理由都写在这儿：
  // ① 卡片底 vs 页面底不设及格线。这一对天生就在 1.04~1.12 之间 —— 浅色页面的
  //    卡片本来就只比底色亮一丝，层次是靠边框和阴影撑的，不是靠对比度。
  //    给它安一条门槛，只会逼出一堆脏兮兮的灰卡片。所以只报数，不判。
  // ② 边框单列一档，只问「看得见吗」。WCAG 1.4.11 要求 3:1 的是**有意义的界面部件**
  //    （按钮边界、图标这类），装饰性的分隔线明确不在其列，拿 3:1 卡它是误用规范。
  const KINDS = {
    'text': { wcag: 4.5, apca: 75, cjk: 90, name: '正文' },
    'text-2': { wcag: 4.5, apca: 60, name: '次要文字' },
    'graphic': { wcag: 3.0, apca: 45, name: '界面部件' },
    'edge': { wcag: 1.2, apca: 0, name: '分隔线', soft: true },
    'info': null,
  };

  // 自动配色的候选顺序：第一个是想要的效果，后面的依次让步换对比度。
  // 不写死一套默认值，是因为「哪一级够用」跟主色本身有关 ——
  // 深蓝的 700 白字压得住，浅绿的 700 压不住，同一套固定值必然有颜色翻车。
  const AUTO = {
    light: {
      bg: ['#ffffff'], surface: ['nlight'],
      text: ['n950', 'n900'],
      text2: ['n800', 'n900', 'n950'],
      text3: ['n700', 'n800', 'n900'],
      border: ['n200', 'n300', 'n400'],
      brand: ['b600', 'b700', 'b800', 'b900', 'b950'],
      brandText: ['#ffffff', 'n50', 'n950', '#000000'],
      link: ['b700', 'b800', 'b900', 'b950'],
    },
    dark: {
      bg: ['nbg'], surface: ['ncard'],
      text: ['n100', 'n50'],
      text2: ['n300', 'n200', 'n100'],
      text3: ['n400', 'n300', 'n200'],
      border: ['n800', 'n700', 'n600'],
      brand: ['b400', 'b300', 'b200', 'b500'],
      brandText: ['nbg', '#000000', 'n950'],
      link: ['b300', 'b200', 'b100'],
    },
  };

  // 每个语义色要挑四样：实心底、实心底上的字、压在页面底上的文字、浅底与浅底上的边框。
  const SEM_PICK = {
    light: { solid: [600, 700, 800, 900], text: [700, 800, 900, 950], bg: [50], border: [200, 300] },
    dark: { solid: [400, 300, 500, 200], text: [300, 200, 100, 50], bg: [950], border: [800, 700] },
  };

  /* ---------- 色板与查表 ---------- */

  function scales(baseRgb) {
    const base = C.rgbToOklch(baseRgb);
    const brand = C.makeScale(baseRgb);
    const neutral = C.makeScale(C.oklchToRgb({ l: base.l, c: NEUTRAL_C, h: base.h }), { anchor: false });
    const surfaces = SURFACES.map(function (s) {
      const rgb = C.oklchToRgb({ l: s.l, c: NEUTRAL_C * s.cm, h: base.h });
      return { key: s.key, name: s.name, rgb: rgb, hex: C.toHex(rgb) };
    });

    const table = { '#ffffff': [255, 255, 255], '#000000': [0, 0, 0] };
    brand.forEach(function (s) { table['b' + s.step] = s.rgb; });
    neutral.forEach(function (s) { table['n' + s.step] = s.rgb; });
    surfaces.forEach(function (s) { table[s.key] = s.rgb; });

    const options = [{ v: '#ffffff', label: '纯白' }, { v: '#000000', label: '纯黑' }]
      .concat(surfaces.map(function (s) { return { v: s.key, label: s.name + ' ' + s.hex }; }))
      .concat(brand.map(function (s) { return { v: 'b' + s.step, label: '品牌 ' + s.step }; }))
      .concat(neutral.map(function (s) { return { v: 'n' + s.step, label: '中性 ' + s.step }; }));

    return {
      brand: brand, neutral: neutral, surfaces: surfaces,
      table: table, options: options, semantic: C.makeSemantic(baseRgb),
    };
  }

  function makeJudge(table) {
    const rgbOf = function (v) { return table[v] || C.parseHex(v) || [128, 128, 128]; };
    const judge = function (fgV, bgV, kind, wantCjk) {
      const fg = rgbOf(fgV), bg = rgbOf(bgV);
      const ratio = C.wcagRatio(fg, bg);
      const lc = C.apcaLc(fg, bg);
      const need = KINDS[kind];
      if (!need) return { ratio: ratio, lc: lc, need: null, level: 'info' };
      const passW = ratio >= need.wcag;
      const passA = need.soft ? passW : Math.abs(lc) >= need.apca;
      return {
        ratio: ratio, lc: lc, need: need, soft: !!need.soft,
        passW: passW, passA: passA,
        // 两把尺子都点头才算过。它们分歧的地方恰恰最该亲眼看一下 ——
        // 深色模式下 WCAG 常常放行一些 APCA 判死的组合。
        level: passW && passA ? 'pass' : (passW || passA ? 'warn' : 'fail'),
        // 中文那一档只压在正文上。次要文字、脚注本来就是要弱下去的，
        // 拿正文的尺子去量它们，只会满屏警告，反而把真问题埋了。
        cjk: wantCjk && need.cjk ? { pass: Math.abs(lc) >= need.cjk, need: need.cjk } : null,
      };
    };
    return { rgbOf: rgbOf, hexOf: function (v) { return C.toHex(rgbOf(v)); }, judge: judge };
  }

  /* ---------- 自动配一套达标的搭配 ----------
     每个角色顺着候选往下走，挑第一个过线的。全都过不了就退回第一候选，让它红着 ——
     有些主色（比如很浅的黄绿）确实撑不住白字，这时候瞒着用户才是害他。 */

  function autoMap(judge) {
    const out = {};
    ['light', 'dark'].forEach(function (mode) {
      const pick = {}, cand = AUTO[mode];
      const pass = function (fg, bg, kind) {
        if (!KINDS[kind]) return true;
        const j = judge(fg, bg, kind, false);
        return j.passW && j.passA;
      };
      ROLES.forEach(function (role) {
        const list = cand[role.key];
        if (!role.kind || !role.on) { pick[role.key] = list[0]; return; }
        // 主色底要连着它上面的字一起挑：底色单独达标没用，字压不上去照样是个废按钮。
        if (role.key === 'brand') {
          for (let i = 0; i < list.length; i++) {
            if (!pass(list[i], pick[role.on], 'graphic')) continue;
            const t = cand.brandText.filter(function (tv) { return pass(tv, list[i], 'text'); })[0];
            if (t) { pick.brand = list[i]; pick.brandText = t; return; }
          }
          pick.brand = list[0];
          pick.brandText = cand.brandText[0];
          return;
        }
        if (role.key === 'brandText') return;            // 上一步已经定了
        pick[role.key] = list.filter(function (v) { return pass(v, pick[role.on], role.kind); })[0] || list[0];
      });
      out[mode] = pick;
    });
    return out;
  }

  /* ---------- 语义色分级 ---------- */

  function pickSemantic(scale, mode, map, helpers) {
    const at = function (k) { return scale.find(function (s) { return s.step === k; }); };
    const pageBg = map[mode].bg;
    const onSolidCand = mode === 'light' ? ['#ffffff', 'n950'] : [map.dark.bg, '#000000'];
    const cand = SEM_PICK[mode];
    const judge = helpers.judge;

    let solid = at(cand.solid[0]), onSolid = onSolidCand[0];
    for (const step of cand.solid) {
      const s = at(step);
      if (C.wcagRatio(s.rgb, helpers.rgbOf(pageBg)) < 3) continue;       // 底色对页面底得像个部件
      const t = onSolidCand.find(function (tv) {
        const j = judge(tv, C.toHex(s.rgb), 'text', false);
        return j.passW && j.passA;
      });
      if (t) { solid = s; onSolid = t; break; }
    }

    const bg = at(cand.bg[0]);

    // 提示文字要拿**它真正压着的那层**去挑，不能拿页面底 ——
    // 语义浅底跟文字的明度差比页面底小，是更难的那一关；
    // 按浅底挑出来的，压回页面底上必然更宽裕，两处都稳。
    const text = cand.text.map(at).find(function (s) {
      const onSoft = judge(C.toHex(s.rgb), C.toHex(bg.rgb), 'text', false);
      const onPage = judge(C.toHex(s.rgb), pageBg, 'text', false);
      return onSoft.passW && onSoft.passA && onPage.passW && onPage.passA;
    }) || at(cand.text[0]);

    const border = cand.border.map(at).find(function (s) {
      return C.wcagRatio(s.rgb, bg.rgb) >= 1.2;
    }) || at(cand.border[0]);

    return {
      solid: solid.hex, onSolid: helpers.hexOf(onSolid),
      text: text.hex, bg: bg.hex, border: border.hex,
    };
  }

  /* ---------- 总装 ----------
     mapOverride 是给网页用的：用户在双查表里手动改过的搭配要盖回来。
     命令行那边不传，直接用自动配的。 */

  function build(baseRgb, mapOverride) {
    const sc = scales(baseRgb);
    const helpers = makeJudge(sc.table);
    const map = mapOverride || autoMap(helpers.judge);

    const semantic = sc.semantic.map(function (sm) {
      return Object.assign({}, sm, {
        light: pickSemantic(sm.scale, 'light', map, helpers),
        dark: pickSemantic(sm.scale, 'dark', map, helpers),
      });
    });

    const roles = {}, states = {};
    ['light', 'dark'].forEach(function (mode) {
      const r = {};
      ROLES.forEach(function (role) { r[role.key] = helpers.hexOf(map[mode][role.key]); });
      roles[mode] = r;

      const key = map[mode].brand;
      const step = /^b(\d+)$/.test(key) ? Number(RegExp.$1) : null;
      // 主色被手动改成了色阶之外的值（纯白纯黑之类），就没有"在色阶上挪档"这回事了
      const st = step === null ? null : C.makeStates(sc.brand, step, mode, helpers.rgbOf(map[mode].bg));
      states[mode] = st ? {
        base: st.base.hex, hover: st.hover.hex, active: st.active.hex,
        disabled: st.disabled.hex, ring: st.ring.hex, ringOnBg: st.ringOnBg, raw: st,
      } : { base: r.brand, hover: r.brand, active: r.brand, disabled: r.brand, ring: r.brand, ringOnBg: 1, raw: null };
    });

    return {
      base: baseRgb, baseHex: C.toHex(baseRgb),
      brand: sc.brand, neutral: sc.neutral, surfaces: sc.surfaces,
      table: sc.table, options: sc.options,
      semantic: semantic, crowd: C.crowdInfo(baseRgb),
      // 两条出路一起给：不换色系把它调成自己的，或者换个色相。
      // 撞衫了不代表必须换色系 —— 蓝紫本身没错，错的是照抄默认值。
      refine: C.refineInBand(baseRgb, 6), suggest: C.suggestHues(baseRgb, 4),
      map: map, roles: roles, states: states,
      rgbOf: helpers.rgbOf, hexOf: helpers.hexOf, judge: helpers.judge,
    };
  }

  root.AzPalette = {
    ROLES: ROLES, KINDS: KINDS, AUTO: AUTO, SEM_PICK: SEM_PICK,
    SURFACES: SURFACES, NEUTRAL_C: NEUTRAL_C,
    scales: scales, makeJudge: makeJudge, autoMap: autoMap,
    pickSemantic: pickSemantic, build: build,
  };

})(typeof window !== 'undefined' ? window : globalThis);
