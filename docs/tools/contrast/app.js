/* ============================================
   配色工作台 · 界面
   一条龙：主色 → 色阶 → 浅深双查 → 真实界面预览 → 成对 CSS 变量
   颜色计算全在 color.js，这里只管状态和渲染。
   ============================================ */

(function () {
  'use strict';

  const C = window.AzColor;
  const $ = (s, r) => (r || document).querySelector(s);
  const el = (tag, cls, txt) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt != null) n.textContent = txt;
    return n;
  };

  /* ---------- 状态 ---------- */

  // 配色策略全在 palette.js 里，那一层不碰 DOM，网页和命令行 skill 共用同一份。
  // 这里只留界面该管的事：状态、渲染、事件。两边各写一套迟早会算出不一样的结果。
  const P = window.AzPalette;
  const ROLES = P.ROLES;

  // 允许 ?c=1677ff 带一个主色进来（品牌色那页的「拿去工作台」就走这条路）。
  // 认不出来就当没传，不报错也不空白 —— 链接是会被人手改的。
  function baseFromUrl() {
    try {
      const v = new URLSearchParams(location.search).get('c');
      return v ? C.parseHex(v.charAt(0) === '#' ? v : '#' + v) : null;
    } catch (e) { return null; }
  }

  const state = {
    base: baseFromUrl() || C.parseHex('#016c73'),
    map: null,      // 首次渲染时按主色自动配一套
    scales: null,
    pal: null,         // 每次渲染由 palette.js 重建
    fmt: 'hex',        // 大色块上显示哪种表示法
    exportFmt: 'css',  // 「拿走用」那一段导出成哪种框架的写法
  };

  /* ---------- 调色板 ---------- */

  function buildPalette() {
    // 用户在双查表里手动改过的搭配要盖回去；没改过就传 null，让它自动配一套
    state.pal = P.build(state.base, state.map);
    state.map = state.pal.map;
    state.scales = state.pal;      // brand / neutral / surfaces / table / options / semantic 都在里头
  }

  const rgbOf = (v) => state.pal.rgbOf(v);
  const hexOf = (v) => state.pal.hexOf(v);

  /* ---------- 评判 ---------- */

  const judge = (fgV, bgV, kind, wantCjk) => state.pal.judge(fgV, bgV, kind, wantCjk);

  /* ---------- 渲染：色阶 ---------- */

  function renderScale(host, scale, prefix) {
    host.textContent = '';
    scale.forEach((s) => {
      const cell = el('button', 'sw');
      cell.type = 'button';
      cell.style.background = s.hex;
      cell.title = '点一下复制 ' + s.hex;
      cell.dataset.copy = s.hex;

      // 色块上的字要能看清，所以黑白哪个压得住就用哪个 —— 这本来就是这个工具在教的事
      const onWhite = Math.abs(C.apcaLc([255, 255, 255], s.rgb));
      const onBlack = Math.abs(C.apcaLc([0, 0, 0], s.rgb));
      cell.style.color = onWhite >= onBlack ? '#fff' : '#000';

      const top = el('span', 'sw-step', prefix + ' ' + s.step);
      if (s.isAnchor) {
        top.textContent = prefix + ' ' + s.step;
        const dot = el('i', 'sw-anchor');
        dot.title = '这一级就是你给的色';
        top.appendChild(dot);
      }
      cell.appendChild(top);
      cell.appendChild(el('span', 'sw-hex', s.hex));
      host.appendChild(cell);
    });
  }

  /* ---------- 渲染：双查表 ---------- */

  function badge(text, level, title) {
    const b = el('span', 'bd bd-' + level, text);
    if (title) b.title = title;
    return b;
  }

  function renderPairs() {
    const body = $('#pairsBody');
    body.textContent = '';

    ROLES.forEach((role) => {
      const tr = el('tr');
      tr.appendChild(el('th', 'r-name', role.name));

      ['light', 'dark'].forEach((mode) => {
        const td = el('td', 'r-cell');
        const wrap = el('div', 'r-pick');

        const sw = el('span', 'r-dot');
        sw.style.background = hexOf(state.map[mode][role.key]);
        wrap.appendChild(sw);

        const sel = el('select', 'r-sel');
        sel.setAttribute('aria-label', role.name + '（' + (mode === 'light' ? '浅色' : '深色') + '）');
        state.scales.options.forEach((o) => {
          const op = el('option', null, o.label);
          op.value = o.v;
          if (o.v === state.map[mode][role.key]) op.selected = true;
          sel.appendChild(op);
        });
        sel.addEventListener('change', () => {
          state.map[mode][role.key] = sel.value;
          render();
        });
        wrap.appendChild(sel);
        wrap.appendChild(el('code', 'r-hex', hexOf(state.map[mode][role.key])));
        td.appendChild(wrap);

        if (role.kind) {
          const j = judge(state.map[mode][role.key], state.map[mode][role.on], role.kind, role.cjk);
          const row = el('div', 'r-verdict');

          if (j.level === 'info') {
            row.appendChild(badge(j.ratio.toFixed(2) + ':1', 'info', '只报数：卡片和页面底本来就该只差一丝'));
            td.appendChild(row);
            td.appendChild(el('span', 'r-on', '层次靠边框，不靠对比度'));
          } else {
            row.appendChild(badge(
              j.ratio.toFixed(2) + ':1',
              j.passW ? 'pass' : 'fail',
              'WCAG 2.1 · ' + j.need.name + '要求 ' + j.need.wcag + ':1'
            ));
            if (!j.soft) {
              row.appendChild(badge(
                'Lc ' + Math.round(j.lc),
                j.passA ? 'pass' : 'fail',
                'APCA · ' + j.need.name + '要求 Lc ' + j.need.apca
              ));
            }
            if (j.cjk) {
              row.appendChild(badge(
                j.cjk.pass ? '中文也够' : '中文吃力',
                j.cjk.pass ? 'pass' : 'warn',
                '中文正文比拉丁字母更吃对比度，这一档要 Lc ' + j.cjk.need + '（建议，非规范）'
              ));
            }
            if (j.level === 'warn') row.appendChild(badge('两把尺子不一致', 'warn', 'WCAG 和 APCA 判得不一样，这种组合最该亲眼看一下'));
            td.appendChild(row);
            td.appendChild(el('span', 'r-on', '压在「' + roleName(role.on) + '」上·' + j.need.name));
          }
        }
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });

    // 顶部小结：有几处不达标
    let bad = 0, warn = 0;
    ROLES.forEach((role) => {
      if (!role.kind) return;
      ['light', 'dark'].forEach((mode) => {
        const j = judge(state.map[mode][role.key], state.map[mode][role.on], role.kind, role.cjk);
        if (j.level === 'fail') bad++;
        else if (j.level === 'warn') warn++;
      });
    });
    const sum = $('#summary');
    sum.textContent = '';
    if (bad === 0 && warn === 0) {
      sum.appendChild(badge('浅深两套全部达标', 'pass'));
    } else {
      if (bad) sum.appendChild(badge(bad + ' 处不达标', 'fail'));
      if (warn) sum.appendChild(badge(warn + ' 处两把尺子有分歧', 'warn'));
    }
  }

  function roleName(key) {
    const r = ROLES.filter((x) => x.key === key)[0];
    return r ? r.name : key;
  }

  /* ---------- 渲染：真实界面预览 ---------- */

  function renderPreview(host, mode) {
    const m = state.map[mode];
    const c = {};
    ROLES.forEach((r) => { c[r.key] = hexOf(m[r.key]); });

    host.textContent = '';
    host.style.background = c.bg;
    host.style.color = c.text;
    host.style.borderColor = c.border;

    const tag = el('div', 'pv-tag', mode === 'light' ? '浅色' : '深色');
    tag.style.color = c.text3;
    host.appendChild(tag);

    const card = el('div', 'pv-card');
    card.style.background = c.surface;
    card.style.borderColor = c.border;

    const h = el('h4', 'pv-h', '这一行是标题');
    h.style.color = c.text;
    card.appendChild(h);

    const p = el('p', 'pv-p', '这是一段正文。汉字笔画密、竖笔细，同样的对比度下比拉丁字母更容易糊成一团，所以两种字都摆出来对照着看。');
    p.style.color = c.text;
    card.appendChild(p);

    const p2 = el('p', 'pv-p pv-latin', 'The quick brown fox jumps over the lazy dog. 次要文字通常用来放说明。');
    p2.style.color = c.text2;
    card.appendChild(p2);

    const small = el('p', 'pv-small', '12px 的弱化小字，时间戳、脚注一般长这样。');
    small.style.color = c.text3;
    card.appendChild(small);

    const row = el('div', 'pv-row');
    const btn = el('span', 'pv-btn', '主按钮');
    btn.style.background = c.brand;
    btn.style.color = c.brandText;
    row.appendChild(btn);

    const ghost = el('span', 'pv-ghost', '次按钮');
    ghost.style.borderColor = c.border;
    ghost.style.color = c.text2;
    row.appendChild(ghost);

    const a = el('a', 'pv-link', '一条链接');
    a.href = '#';
    a.style.color = c.link;
    a.addEventListener('click', (e) => e.preventDefault());
    row.appendChild(a);
    card.appendChild(row);

    host.appendChild(card);
  }

  /* ---------- 状态色 ---------- */

  const STATE_ROWS = [
    ['base', '常态'], ['hover', '悬停'], ['active', '按下'],
    ['disabled', '禁用'], ['ring', '焦点环'],
  ];

  const statesFor = (mode) => state.pal.states[mode].raw;

  function renderStates() {
    const host = $('#states');
    host.textContent = '';
    const grid = el('div', 'sg');

    ['light', 'dark'].forEach((mode) => {
      const box = el('div', 'sg-mode');
      box.style.background = hexOf(state.map[mode].bg);
      box.style.borderColor = hexOf(state.map[mode].border);

      const h4 = el('h4', null, mode === 'light' ? '浅色' : '深色');
      h4.style.color = hexOf(state.map[mode].text3);
      box.appendChild(h4);

      const st = statesFor(mode);
      if (!st) {
        const p = el('p', 'sg-note', '主色被改成了色阶之外的值，没法在色阶上推状态色。');
        p.style.color = hexOf(state.map[mode].text2);
        box.appendChild(p);
        grid.appendChild(box);
        return;
      }

      const onBrand = hexOf(state.map[mode].brandText);
      STATE_ROWS.forEach(([key, name]) => {
        const hex = key === 'disabled' ? st.disabled.hex : st[key].hex;
        const row = el('div', 'sg-row');
        const nm = el('span', 'sg-name', name);
        nm.style.color = hexOf(state.map[mode].text2);
        row.appendChild(nm);

        const right = el('div', 'sg-right');
        const chip = el('button', 'sg-chip');
        chip.type = 'button';
        chip.dataset.copy = hex;
        chip.title = '点一下复制 ' + hex;
        chip.textContent = hex;
        if (key === 'ring') {
          // 焦点环是画在按钮外面的，所以按它真实的样子演示：底色是页面底，环在外圈
          chip.style.background = hexOf(state.map[mode].bg);
          chip.style.color = hexOf(state.map[mode].text);
          chip.style.boxShadow = `0 0 0 2px ${hexOf(state.map[mode].bg)}, 0 0 0 4px ${hex}`;
          chip.style.borderColor = 'transparent';
        } else {
          chip.style.background = hex;
          chip.style.color = key === 'disabled' ? hexOf(state.map[mode].text3) : onBrand;
          chip.style.borderColor = 'transparent';
        }
        right.appendChild(chip);

        if (key === 'ring') {
          right.appendChild(badge(st.ringOnBg.toFixed(2) + ':1', st.ringOnBg >= 3 ? 'pass' : 'fail', '焦点环对页面底，WCAG 2.2 要求 3:1'));
        } else if (key === 'disabled') {
          right.appendChild(badge('色度 ' + C.rgbToOklch(st.disabled.rgb).c.toFixed(3), 'info', '砍到常态的两成以下才读得出"不能点"'));
        } else {
          const j = judge(hex, state.map[mode].bg, 'graphic', false);
          right.appendChild(badge(j.ratio.toFixed(2) + ':1', j.passW ? 'pass' : 'fail', '按钮底对页面底，界面部件要 3:1'));
          const t = judge(state.map[mode].brandText, hex, 'text', false);
          right.appendChild(badge('字 Lc ' + Math.round(t.lc), t.passW && t.passA ? 'pass' : 'fail', '按钮上的字，正文级要 4.5:1 且 Lc 75'));
        }
        row.appendChild(right);
        box.appendChild(row);
      });
      grid.appendChild(box);
    });
    host.appendChild(grid);
  }

  /* ---------- 语义色 ---------- */

  function renderSemantic() {
    const host = $('#semantic');
    host.textContent = '';
    const list = el('div', 'sem');

    state.scales.semantic.forEach((sm) => {
      const card = el('div', 'sem-card');
      const head = el('div', 'sem-head');
      head.appendChild(el('h4', null, sm.name));
      head.appendChild(el('span', 'sem-hue', '色相 ' + sm.hue + '°'));
      if (sm.clash) {
        head.appendChild(badge('跟主色撞了', 'warn',
          `主色色相跟「${sm.name}」只差 ${sm.gap.toFixed(0)}°，用户会分不清"这是个操作"还是"这件事${sm.name === '成功' ? '成了' : '出问题了'}"`));
      }
      card.appendChild(head);

      const body = el('div', 'sem-body');
      ['light', 'dark'].forEach((mode) => {
        const v = sm[mode];
        const cell = el('div');
        const demo = el('div', 'sem-demo');
        demo.style.background = v.bg;
        demo.style.borderColor = v.border;
        demo.style.color = v.text;
        const b = el('b', null, sm.name + '提示');
        demo.appendChild(b);
        demo.appendChild(document.createTextNode(
          mode === 'light' ? '浅底提示条长这样，边框和文字都从这一族里取。' : '深色下同一条提示，明度整体反过来。'));
        const btn = el('span', 'sem-btn', sm.name + '按钮');
        btn.style.background = v.solid;
        btn.style.color = v.onSolid;
        demo.appendChild(btn);
        cell.appendChild(demo);

        const nums = el('div', 'sem-nums');
        const jt = judge(v.text, v.bg, 'text', false);
        nums.appendChild(badge('文字 ' + jt.ratio.toFixed(2) + ':1', jt.passW && jt.passA ? 'pass' : 'fail', '提示文字压在浅底上'));
        const jb = judge(v.onSolid, v.solid, 'text', false);
        nums.appendChild(badge('按钮字 ' + jb.ratio.toFixed(2) + ':1', jb.passW && jb.passA ? 'pass' : 'fail', '按钮上的字'));
        const js = judge(v.solid, state.map[mode].bg, 'graphic', false);
        nums.appendChild(badge('底 ' + js.ratio.toFixed(2) + ':1', js.passW ? 'pass' : 'fail', '按钮底对页面底'));
        cell.appendChild(nums);
        body.appendChild(cell);
      });
      card.appendChild(body);
      list.appendChild(card);
    });
    host.appendChild(list);
  }

  /* ---------- 撞衫 ----------
     判的是「离那几个默认色号有多远」，不是「你是不是蓝紫」。
     所以在这一带里、但已经调成自己的色，这里是**放行**的。 */

  const CROWD_SAY = {
    gray: ['几乎是灰的', 'info', '色度太低，没有色相可谈。这个色撞不上谁，也撑不起品牌。'],
    same: ['就是默认色本身', 'fail', null],
    near: ['离默认色太近', 'fail', null],
    band: ['在这一带，但是你自己的色', 'pass', null],
    edge: ['刚出这一带', 'pass', null],
    clear: ['不在这一带', 'pass', null],
  };

  function crowdCard(s, onPick) {
    const card = el('button', 'cw-card');
    card.type = 'button';
    card.title = '点一下把主色换成 ' + s.hex;
    card.addEventListener('click', () => onPick(s.hex));

    const top = el('div', 'top', s.on === 'white' ? '白字' : '黑字');
    top.style.background = s.hex;
    top.style.color = s.on === 'white' ? '#fff' : '#000';
    card.appendChild(top);

    const bot = el('div', 'bot');
    if (s.name) bot.appendChild(el('div', 'nm', s.name));
    bot.appendChild(el('div', 'hex', s.hex));
    const meta = el('div', 'meta');
    meta.style.whiteSpace = 'pre-line';
    meta.textContent = s.lines.join('\n');
    bot.appendChild(meta);
    card.appendChild(bot);
    return card;
  }

  function renderCrowd() {
    const host = $('#crowd');
    host.textContent = '';
    const info = C.crowdInfo(state.base);
    const pick = (hex) => setBase(C.parseHex(hex));
    const say = CROWD_SAY[info.level];

    const v = el('div', 'cw-verdict');
    v.appendChild(badge(say[0], say[1]));
    let line = say[2];
    if (!line) {
      const who = `${info.nearest.name} ${info.nearest.hex}`;
      const me = `色相 ${info.hue.toFixed(0)}°（${info.hueName}）`;
      if (info.level === 'same') {
        line = `${me}，跟 ${who} 的色差只有 ${info.distinctness.toFixed(3)}。不是同一个色系，是同一个色号。`;
      } else if (info.level === 'near') {
        line = `${me}，离 ${who} 色差 ${info.distinctness.toFixed(3)}。不是同一个色号，但摆在一起会被认成同一个。`;
      } else if (info.level === 'band') {
        line = `${me}，是在这一带里没错，但离最近的 ${who} 也有 ${info.distinctness.toFixed(3)} 的色差，已经是你自己的色了。`;
      } else {
        line = `${me}，离最近的 ${who} 色差 ${info.distinctness.toFixed(3)}。`;
      }
    }
    v.appendChild(el('span', 'cw-big', line));
    host.appendChild(v);

    // 参照色报的是「离你多远」，比报各自的色相坐标有用
    const refs = el('div', 'cw-refs');
    info.refs.slice().sort((a, b) => a.de - b.de).forEach((r) => {
      const tag = el('span', 'cw-ref' + (r.de <= C.NEAR_DE ? ' hot' : ''));
      const dot = el('i');
      dot.style.background = r.hex;
      tag.appendChild(dot);
      tag.appendChild(document.createTextNode(`${r.name} ΔE ${r.de.toFixed(3)}`));
      refs.appendChild(tag);
    });
    host.appendChild(refs);

    if (info.ok) {
      if (info.level === 'band' || info.level === 'edge') {
        host.appendChild(el('p', 'wb-note',
          '这一档是放行的。蓝紫本身没有错，Stripe、Linear、Discord 都在这一带，用得很漂亮。'
          + '要命的只是照抄默认值。你这个色不是默认值，不用换。'));
      }
      return;
    }

    /* 撞上了给两条出路，不是一条。喜欢蓝紫是完全正当的偏好，
       只有「跟三十万个页面用同一个色号」不是。 */
    const refine = C.refineInBand(state.base, 6);
    if (refine.length) {
      host.appendChild(el('h3', 'wb-h3', '出路一：不换色系，把它调成你自己的'));
      host.appendChild(el('p', 'wb-note',
        '这一带比看上去密。往冷转 26° 会落在 blue-500 上，往暖转 26° 会落在 violet-500 上。'
        + '所以下面每条都沿着那个方向一直走，走到真拉开为止，走了多少也写出来。'));
      const g1 = el('div', 'cw-sug');
      refine.forEach((r) => {
        g1.appendChild(crowdCard({
          hex: r.hex, on: r.on, name: r.name,
          lines: [
            r.moved,
            `ΔE ${r.distinctness.toFixed(3)}·${r.stillInBand ? '仍在这一带' : '已出这一带'}`,
            r.why,
          ],
        }, pick));
      });
      host.appendChild(g1);
    }

    const sug = C.suggestHues(state.base, 4);
    if (sug.length) {
      host.appendChild(el('h3', 'wb-h3', '出路二：换个色相'));
      host.appendChild(el('p', 'wb-note',
        '按分量挑的：换掉的只有色相，原来那个色的明度和色度尽量保住。'
        + '一个色相在这个明度下装不下原来的色度，自己就排到后面去了。'));
      const g2 = el('div', 'cw-sug');
      sug.forEach((s) => {
        g2.appendChild(crowdCard({
          hex: s.hex, on: s.on, name: `${s.hueName} ${s.hue.toFixed(0)}°`,
          lines: [
            `保住原色度 ${Math.round(s.keepChroma * 100)}%`,
            `${s.ratio.toFixed(2)}:1 · Lc ${Math.round(Math.abs(s.lc))}`,
            s.semanticNear ? `⚠ 色相接近「${s.semanticNear}」，得靠图标和文案分开` : '',
          ].filter(Boolean),
        }, pick));
      });
      host.appendChild(g2);
    }
  }

  /* ---------- 导出 ---------- */

  const EXPORT_NOTE = {
    css: '直接粘进你的样式表。焦点环那段的 outline-offset 别删。',
    tw4: 'Tailwind v4 的颜色写在 @theme 里，命名空间是 --color-<名>-<档>（对照 tailwindcss 的 theme.css）。',
    tw3: '放进 tailwind.config.js。darkMode 同时认 class 和 data-theme，跟上面导出的 CSS 对得上。',
    shadcn: '⚠ shadcn 的深色走 .dark 这个类，不是 data-theme，别跟本站的写法搞混。token 名对照 shadcn-ui/ui 的 globals.css。',
    element: 'light-i / dark-2 照 element-plus 自己的算法生成（sRGB 线性混白/混黑），不是感知均匀的，但能跟它对得上。',
    antd: '深色不要只换色值，得同时挂 theme.darkAlgorithm，否则 antd 内部那批派生色仍按浅色算。',
    scss: 'SCSS 用 $，LESS 把 $ 换成 @，其余一字不用改。',
    tokens: 'W3C Design Tokens 草案的形状（$type / $value），Figma 那边的插件基本都认。',
    prompt: '这一份不是代码，是说给模型听的规矩，直接粘进跟 AI 的对话里。',
  };

  // export.js 要的字段（baseHex / brand / neutral / semantic / crowd / roles / states）
  // palette.js 已经全备好了，这里不用再拼一遍
  const fullPalette = () => state.pal;

  function buildExport() {
    const fmt = window.AzExport.FORMATS.find((f) => f.key === state.exportFmt)
      || window.AzExport.FORMATS[0];
    return fmt.build(fullPalette());
  }

  function renderExportTabs() {
    const host = $('#exportTabs');
    if (!host.children.length) {
      window.AzExport.FORMATS.forEach((f) => {
        const b = el('button', 'wb-fmt', f.label);
        b.type = 'button';
        b.dataset.fmt = f.key;
        b.addEventListener('click', () => { state.exportFmt = f.key; render(); });
        host.appendChild(b);
      });
    }
    Array.from(host.children).forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.fmt === state.exportFmt));
    });
    $('#exportNote').textContent = EXPORT_NOTE[state.exportFmt] || '';
  }

  /* ---------- 输入同步 ---------- */

  // CMYK 得把话说在明处，别让人拿屏幕上的数去印厂对色
  const FMT_NOTE = {
    hex: '',
    rgb: '',
    hsl: 'HSL 的 L 是数学中点不是人眼亮度，只适合当输入，别拿它排色阶。',
    oklch: '引擎内部就用这个空间算，感知均匀，色阶和对比度都从这儿来。',
    cmyk: '⚠ 朴素换算，不带任何 ICC 特性曲线。真正的分色取决于纸张油墨和输出色彩空间，这个数只够在屏幕上讨论偏向，不能拿去印厂对色。',
  };

  /* 主色的输入控件有两套：页面顶上那一份，和滚下去之后浮出来的那份
     （见下面 initDock）。两套绑同一批处理函数、读写同一个 state，
     没有主副之分，所以不会出现「浮动台上是一个色、顶上是另一个色」。 */
  const INPUT_SETS = [
    { hex: '#hex', picker: '#picker', h: '#sH', c: '#sC', l: '#sL', hL: '#hLabel', cL: '#cLabel', lL: '#lLabel' },
    { hex: '#dockHex', picker: '#dockPicker', h: '#dH', c: '#dC', l: '#dL', hL: '#dhLabel', cL: '#dcLabel', lL: '#dlLabel' },
  ];

  function syncInputs() {
    const hex = C.toHex(state.base);
    const lch = C.rgbToOklch(state.base);

    INPUT_SETS.forEach((s) => {
      const hexIn = $(s.hex);
      // ⚠ 正在这个框里打字时绝不回写，否则会把人敲了一半的字冲掉。
      // 这就是「敲到第三个字符就跳色」那个 bug 的另一半原因。
      if (hexIn && document.activeElement !== hexIn) hexIn.value = hex;
      if ($(s.picker)) $(s.picker).value = hex;
      if ($(s.h)) { $(s.h).value = lch.h; $(s.hL).textContent = lch.h.toFixed(0) + '°'; }
      if ($(s.c)) { $(s.c).value = lch.c; $(s.cL).textContent = lch.c.toFixed(3); }
      if ($(s.l)) { $(s.l).value = lch.l; $(s.lL).textContent = lch.l.toFixed(3); }
    });

    const onWhite = Math.abs(C.apcaLc([255, 255, 255], state.base)) >= Math.abs(C.apcaLc([0, 0, 0], state.base));
    $('#bigSwatch').style.background = hex;
    $('#bigSwatch').style.color = onWhite ? '#fff' : '#000';

    // 副行永远给另一个最常用的：选了 hex 就补 oklch，选了别的就补 hex，
    // 免得切走格式之后连个能到处粘的 hex 都找不到
    const main = C.formatColor(state.base, state.fmt);
    const alt = C.formatColor(state.base, state.fmt === 'hex' ? 'oklch' : 'hex');
    $('#bigVal').textContent = main;
    $('#bigAlt').textContent = alt;
    if ($('#dockSw')) $('#dockSw').style.background = hex;
    if ($('#dockVal')) $('#dockVal').textContent = main;
    if ($('#dockAlt')) $('#dockAlt').textContent = alt;

    $('#fmtNote').textContent = FMT_NOTE[state.fmt] || '';
    document.querySelectorAll('.wb-fmt').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.fmt === state.fmt));
    });
  }

  function setBase(rgb) {
    state.base = rgb;
    render();
  }

  function fromSliders(s) {
    setBase(C.oklchToRgb({
      l: parseFloat($(s.l).value),
      c: parseFloat($(s.c).value),
      h: parseFloat($(s.h).value),
    }));
  }

  /* 一套输入控件的绑定。顶上那份和浮动台那份共用这一段，
     所以「打字期间只认完整写法」这条规矩不会只在一边生效。 */
  function bindInputSet(s) {
    const hexIn = $(s.hex);
    if (hexIn) {
      // 打字期间只认「完整的六位 hex」和「括号闭合了的函数写法」。
      //
      // 为什么要这么挑：#abc 这种三位简写是合法的，于是敲 #1e40d8 敲到第三个字符
      // 就已经是个合法色（#11ee44），色阶当场跳成一片绿，输入框里的字还被回写掉了。
      // 三位简写不是不认，是挪到失焦/回车时再认，那时候人已经敲完了。
      hexIn.addEventListener('input', (e) => {
        const v = e.target.value.trim();
        const full6 = /^#?[0-9a-fA-F]{6}$/.test(v);
        const closedFn = /^(rgba?|hsla?|oklch)\([^)]*\)$/i.test(v);
        if (!full6 && !closedFn) return;
        const rgb = C.parseColor(v);
        if (rgb) { state.base = rgb; render(); }
      });

      // 失焦或回车：这才认三位简写，并把框里的内容规范化
      const commitHex = () => {
        const rgb = C.parseColor(hexIn.value);
        if (rgb) state.base = rgb;
        hexIn.value = C.toHex(state.base);
        render();
      };
      hexIn.addEventListener('change', commitHex);
      hexIn.addEventListener('blur', commitHex);
      hexIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') hexIn.blur(); });
    }

    if ($(s.picker)) $(s.picker).addEventListener('input', (e) => setBase(C.parseHex(e.target.value)));
    [s.h, s.c, s.l].forEach((sel) => {
      if ($(sel)) $(sel).addEventListener('input', () => fromSliders(s));
    });
  }

  /* 浮动主色台：取色区一滚出视口就浮出来，滚回去就收掉。
     判定优先用 IntersectionObserver，没有它（老浏览器、jsdom）就退回算矩形，
     两条路都得走通，不然这一页在测试环境里会直接抛错。 */
  function initDock() {
    const dock = $('#dock');
    const source = document.querySelector('.wb-source');
    if (!dock || !source) return;
    dock.hidden = false;

    const show = (on) => dock.classList.toggle('off', !on);
    if (window.IntersectionObserver) {
      const io = new window.IntersectionObserver(
        (es) => es.forEach((e) => show(!e.isIntersecting)),
        { rootMargin: '-72px 0px 0px 0px' });
      io.observe(source);
    } else {
      const onScroll = () => show(source.getBoundingClientRect().bottom < 72);
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    }

    // 折叠状态记在本地：窄屏默认收成一条（摊开会挡住正文），宽屏默认摊开
    const body = $('#dockBody');
    const fold = $('#dockFold');
    let open = true;
    try {
      const saved = localStorage.getItem('azi-wb-dock');
      open = saved ? saved === 'open'
        : !(window.matchMedia && window.matchMedia('(max-width: 620px)').matches);
    } catch (e) { /* 隐私模式下读不到就用默认 */ }

    const applyFold = () => {
      body.hidden = !open;
      fold.setAttribute('aria-expanded', String(open));
      fold.setAttribute('aria-label', open ? '收起主色台' : '展开主色台');
    };
    applyFold();
    fold.addEventListener('click', () => {
      open = !open;
      applyFold();
      try { localStorage.setItem('azi-wb-dock', open ? 'open' : 'fold'); } catch (e) { /* 同上 */ }
    });

    $('#dockSw').addEventListener('click', (e) => {
      copy(C.formatColor(state.base, state.fmt), e.currentTarget, '✓');
    });
    $('#dockRand').addEventListener('click', randomBase);
    $('#dockTop').addEventListener('click', () => {
      if (source.scrollIntoView) source.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function randomBase() {
    setBase(C.oklchToRgb({
      l: 0.35 + Math.random() * 0.35,
      c: 0.08 + Math.random() * 0.19,
      h: Math.random() * 360,
    }));
  }

  /* ---------- 总渲染 ---------- */

  function render() {
    buildPalette();
    if (!state.map) state.map = autoMap();   // 头一次进来，按主色自动配一套
    syncInputs();
    renderScale($('#scaleBrand'), state.scales.brand, '品牌');
    renderScale($('#scaleNeutral'), state.scales.neutral, '中性');
    renderPairs();
    renderPreview($('#pvLight'), 'light');
    renderPreview($('#pvDark'), 'dark');

    renderStates();
    renderSemantic();
    renderCrowd();

    renderExportTabs();
    const out = buildExport();
    $('#css').textContent = out;
    // 代码框限了高，行数就得写出来，不然看不出这一份是长还是短
    if ($('#cssLines')) $('#cssLines').textContent = '共 ' + out.split('\n').length + ' 行';
  }

  /* ---------- 复制 ---------- */

  function flash(btn, text) {
    const old = btn.dataset.old || btn.textContent;
    btn.dataset.old = old;
    btn.textContent = text;
    clearTimeout(btn._t);
    btn._t = setTimeout(() => { btn.textContent = btn.dataset.old; }, 1400);
  }

  function copy(text, btn, okText) {
    const done = () => flash(btn, okText);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, () => fallback());
    } else fallback();

    // http 页面和老浏览器拿不到 clipboard API，退回选中 textarea 那套老办法
    function fallback() {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { flash(btn, '复制不了，手动选一下'); }
      document.body.removeChild(ta);
    }
  }

  /* ---------- 绑定 ---------- */

  function init() {
    if (!C) return;

    INPUT_SETS.forEach(bindInputSet);

    document.querySelectorAll('.wb-fmt').forEach((b) => {
      b.addEventListener('click', () => { state.fmt = b.dataset.fmt; render(); });
    });
    $('#bigVal').addEventListener('click', (e) => copy(C.formatColor(state.base, state.fmt), e.currentTarget, '已复制 ✓'));

    $('#rand').addEventListener('click', randomBase);
    initDock();

    $('#reset').addEventListener('click', () => {
      state.map = null;                      // 清掉手动改过的，让 palette.js 重新自动配一套
      render();
    });

    document.querySelectorAll('.wb-preset').forEach((b) => {
      b.addEventListener('click', () => setBase(C.parseHex(b.dataset.hex)));
      b.style.setProperty('--pc', b.dataset.hex);
    });

    // 色块用事件委托，色阶每次重渲染都会换掉整批节点
    document.addEventListener('click', (e) => {
      const sw = e.target.closest ? e.target.closest('.sw') : null;
      // 提示写在 hex 那一行上，别去动色块本身 —— 它底下挂着两个 span，
      // 直接改 textContent 会把结构冲掉，恢复时就只剩一串连在一起的字。
      if (sw && sw.dataset.copy) copy(sw.dataset.copy, sw.querySelector('.sw-hex'), '已复制 ✓');
    });

    $('#copyCss').addEventListener('click', (e) => copy(buildExport(), e.currentTarget, '已复制 ✓'));

    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
