/* ============================================
   质感页的界面：左栏导航、各专题的活演示、拿走用的代码框
   算的事全在 surface.js（AzSurface）和 color.js（AzColor）里，这里只管
   读控件、画结果、拼导出。右栏目录和阅读进度由 assets/post.js 生成。
   ============================================ */

(function () {
  'use strict';

  const C = window.AzColor, S = window.AzSurface, NAV = window.AzSurfaceNav;
  if (!C || !S) return;

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  function el(tag, attrs, kids) {
    const n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach((k) => {
      if (k === 'class') n.className = attrs[k];
      else if (k === 'text') n.textContent = attrs[k];
      else if (k === 'html') n.innerHTML = attrs[k];
      else if (k === 'style') n.style.cssText = attrs[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach((k) => { if (k != null) n.appendChild(typeof k === 'string' ? document.createTextNode(k) : k); });
    return n;
  }

  const hexOf = (rgb) => C.toHex(rgb);
  const rgba = (rgb, a) => 'rgba(' + rgb.join(',') + ',' + (+a.toFixed(3)) + ')';
  const fmtR = (r) => r.toFixed(2) + ':1';
  const fmtLc = (lc) => 'Lc ' + (lc > 0 ? '+' : '') + lc.toFixed(0);
  const pct = (a) => Math.round(a * 100) + '%';
  const levelW = (ratio, need) => (ratio >= need ? 'pass' : ratio >= 3 && need > 3 ? 'warn' : 'fail');

  /* 数字胶囊：label 值，可带色块和判定色 */
  function num(label, value, level, swatch) {
    const s = el('span', { class: 'sf-num' + (level ? ' ' + level : '') });
    if (swatch) s.appendChild(el('i', { style: 'background:' + swatch }));
    if (label) s.appendChild(document.createTextNode(label + ' '));
    s.appendChild(el('b', { text: value }));
    return s;
  }

  /* ---------- 左栏导航 ----------
     从 nav.js 那份数据渲染，当前页按 URL 里 surface/ 后面那一段判。 */

  function initNav() {
    const host = $('[data-surface-nav]');
    if (!host || !NAV) return;
    const m = location.pathname.match(/\/tools\/surface\/([^/]+)\//);
    const cur = m ? m[1] : '';
    const base = cur ? '../' : './';
    host.appendChild(el('a', { class: 'sf-nav-home', href: base }, [NAV.title, el('span', { text: '总览' })]));
    NAV.groups.forEach((g) => {
      const box = el('div', { class: 'sf-group' }, [el('p', { class: 'sf-group-name', text: g.name })]);
      g.items.forEach((it) => {
        box.appendChild(el('a', {
          class: 'sf-item' + (it.slug === cur ? ' on' : ''),
          href: base + it.slug + '/', text: it.title,
          'aria-current': it.slug === cur ? 'page' : null,
        }));
      });
      host.appendChild(box);
    });
    // 总览页：把卡片也按同一份数据排
    const cards = $('[data-surface-cards]');
    if (cards) {
      NAV.groups.forEach((g) => g.items.forEach((it) => {
        cards.appendChild(el('a', { class: 'sf-card', href: it.slug + '/' }, [
          el('div', { class: 'sf-card-group', text: g.name }),
          el('b', { text: it.title }),
          el('p', { text: it.blurb }),
        ]));
      }));
    }
  }

  /* ---------- 控件 ---------- */

  function field(spec, onChange) {
    const wrap = el('div', { class: 'sf-f' + (spec.wide ? ' wide' : '') });
    const label = el('label', {}, [spec.label]);
    const val = el('b');
    label.appendChild(val);
    wrap.appendChild(label);
    let get, set;

    if (spec.type === 'range') {
      const inp = el('input', { type: 'range', min: spec.min, max: spec.max, step: spec.step || 1 });
      inp.value = spec.value;
      const show = () => { val.textContent = (spec.fmt ? spec.fmt(+inp.value) : inp.value) + (spec.unit || ''); };
      inp.addEventListener('input', () => { show(); onChange(); });
      wrap.appendChild(inp);
      get = () => +inp.value;
      set = (v) => { inp.value = v; show(); };
      show();
    } else if (spec.type === 'hex') {
      const row = el('div', { class: 'sf-color' });
      const pick = el('input', { type: 'color' });
      const text = el('input', { type: 'text', spellcheck: 'false' });
      let cur = C.parseColor(spec.value) || [0, 0, 0];
      const paint = () => { pick.value = hexOf(cur); text.value = hexOf(cur); val.textContent = ''; };
      pick.addEventListener('input', () => { cur = C.parseColor(pick.value) || cur; text.value = hexOf(cur); onChange(); });
      text.addEventListener('input', () => {
        const p = C.parseColor(text.value);
        if (p) { cur = p; pick.value = hexOf(cur); onChange(); }
      });
      row.appendChild(pick); row.appendChild(text);
      wrap.appendChild(row);
      get = () => cur;
      set = (v) => { cur = C.parseColor(v) || cur; paint(); };
      paint();
    } else if (spec.type === 'select') {
      const sel = el('select');
      spec.options.forEach((o) => sel.appendChild(el('option', { value: o[0], text: o[1] })));
      sel.value = spec.value;
      sel.addEventListener('change', onChange);
      wrap.appendChild(sel);
      get = () => sel.value;
      set = (v) => { sel.value = v; };
    } else if (spec.type === 'textarea') {
      const ta = el('textarea', { spellcheck: 'false', placeholder: spec.placeholder || '' });
      ta.value = spec.value || '';
      ta.addEventListener('input', onChange);
      wrap.appendChild(ta);
      get = () => ta.value;
      set = (v) => { ta.value = v; };
    } else {
      const inp = el('input', { type: 'text', spellcheck: 'false' });
      inp.value = spec.value || '';
      inp.addEventListener('input', onChange);
      wrap.appendChild(inp);
      get = () => inp.value;
      set = (v) => { inp.value = v; };
    }
    return { el: wrap, get, set, key: spec.key };
  }

  function controls(specs, onChange) {
    const box = el('div', { class: 'sf-ctl' });
    const fields = {};
    specs.forEach((s) => { const f = field(s, onChange); fields[s.key] = f; box.appendChild(f.el); });
    return {
      el: box,
      get: (k) => fields[k].get(),
      set: (k, v) => fields[k].set(v),
    };
  }

  /* ---------- 拿走用 ---------- */

  function codeBox(title) {
    const btn = el('button', { type: 'button', text: '复制' });
    const lines = el('span');
    const msg = el('span');
    const bar = el('div', { class: 'sf-bar' }, [btn, lines, msg]);
    const pre = el('pre', { class: 'sf-code' });
    const head = el('p', { class: 'sf-lead', html: '<b>拿走用</b>' + (title ? ' · ' + title : '') });
    const wrap = el('div', {}, [head, bar, pre]);
    let text = '';
    btn.addEventListener('click', () => {
      const done = () => { msg.textContent = '已复制'; setTimeout(() => { msg.textContent = ''; }, 1600); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, () => { msg.textContent = '复制失败，手动选一下'; });
      } else {
        const ta = el('textarea', { style: 'position:fixed;opacity:0' });
        ta.value = text; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); done(); } catch (e) { msg.textContent = '复制失败，手动选一下'; }
        document.body.removeChild(ta);
      }
    });
    return {
      el: wrap,
      set: (t) => { text = t; pre.textContent = t; lines.textContent = '共 ' + t.split('\n').length + ' 行'; },
    };
  }

  /* 深色规则成对写：一条走属性，一条走媒体查询，两条内容逐行一致 */
  function darkPair(body) {
    const inner = body.map((l) => '  ' + l).join('\n');
    return ':root[data-theme="dark"] {\n' + inner + '\n}\n'
      + '@media (prefers-color-scheme: dark) {\n  :root:not([data-theme="light"]) {\n'
      + body.map((l) => '    ' + l).join('\n') + '\n  }\n}';
  }

  const fromUrl = () => {
    try { const v = new URLSearchParams(location.search).get('c'); return v ? C.parseColor('#' + v.replace('#', '')) : null; }
    catch (e) { return null; }
  };

  /* ================= 透明度 ================= */

  function initOpacity(root) {
    const brand = fromUrl();
    const ctl = controls([
      { key: 'fg', type: 'hex', label: '浅色底上的字', value: brand ? hexOf(brand) : '#000000' },
      { key: 'fgd', type: 'hex', label: '深色底上的字', value: '#ffffff' },
      { key: 'a', type: 'range', label: '透明度 α', min: 0, max: 1, step: 0.01, value: 0.6 },
      { key: 'bg', type: 'hex', label: '浅色页面底', value: '#ffffff' },
      { key: 'bgd', type: 'hex', label: '深色页面底', value: '#101116' },
    ], render);
    const stage = el('div', { class: 'sf-stage sf-pair' });
    const cells = ['light', 'dark'].map((k) => {
      const c = el('div', { class: 'sf-cell' }, [
        el('h4', { text: k === 'light' ? '浅色底' : '深色底' }),
        el('p', { text: '半透明的字压在这块底上，右边的色块是它的实际成色。' }),
        el('p', { class: 'sm', text: '12px 的小字长这样。' }),
        el('div', { class: 'sf-nums' }),
      ]);
      stage.appendChild(c);
      return c;
    });
    const lead = el('p', { class: 'sf-lead' });
    const box = codeBox('把半透明换成实色，对比度才是确定的');
    root.appendChild(ctl.el); root.appendChild(lead); root.appendChild(stage); root.appendChild(box.el);

    function side(cell, fg, a, bg) {
      const r = S.alphaText(fg, a, bg);
      cell.style.background = hexOf(bg);
      cell.style.borderColor = hexOf(bg);
      cell.querySelectorAll('p').forEach((p) => { p.style.color = rgba(fg, a); });
      const nums = cell.querySelector('.sf-nums');
      nums.textContent = '';
      nums.appendChild(num('成色', r.hex, null, r.hex));
      nums.appendChild(num('WCAG', fmtR(r.ratio), levelW(r.ratio, 4.5)));
      nums.appendChild(num('APCA', fmtLc(r.lc), r.apca.key === 'fail' || r.apca.key === 'deco' ? 'fail' : null));
      nums.appendChild(num('', r.wcag.note));
      const need = S.minAlpha(fg, bg, 4.5);
      nums.appendChild(num('过 4.5 至少 α', need === null ? '做不到' : String(need), need === null ? 'fail' : null));
      return r;
    }

    function render() {
      const a = ctl.get('a');
      const fg = ctl.get('fg'), fgd = ctl.get('fgd'), bg = ctl.get('bg'), bgd = ctl.get('bgd');
      const L = side(cells[0], fg, a, bg);
      const D = side(cells[1], fgd, a, bgd);
      const worst = S.worstBackdrop(fg, a, [
        { name: '页面底', rgb: bg }, { name: '中灰', rgb: [128, 128, 128] }, { name: '纯黑', rgb: [0, 0, 0] },
      ]);
      lead.innerHTML = '同一个 <b>' + rgba(fg, a) + '</b> 压在浅色底上成色是 <b>' + L.hex + '</b>，'
        + '压在深色底上（换成 ' + rgba(fgd, a) + '）是 <b>' + D.hex + '</b>。'
        + '这层字要是落到别的底上，最糟的一种是' + worst.name + '，只剩 <b>' + fmtR(worst.ratio) + '</b>。';
      box.set([
        '/* 半透明换成实色。',
        '   同一个 ' + rgba(fg, a) + ' 压在不同的底上成色不同，卡片里、弹层里、图片上各是一个数，',
        '   对比度没法保证。算出它在页面底上的成色写成实色，数才是定的。 */',
        ':root {',
        '  --text-muted: ' + L.hex + ';   /* ' + rgba(fg, a) + ' 压 ' + hexOf(bg) + '，' + fmtR(L.ratio) + '，' + L.wcag.label + ' */',
        '}',
        darkPair(['--text-muted: ' + D.hex + ';   /* ' + rgba(fgd, a) + ' 压 ' + hexOf(bgd) + '，' + fmtR(D.ratio) + '，' + D.wcag.label + ' */']),
        '',
        '/* 禁用态不要写 opacity：砍色度再拉向背景，同样用实色。配色工作台会算这个色。 */',
      ].join('\n'));
    }
    render();
  }

  /* ================= 毛玻璃 ================= */

  function initGlass(root) {
    const brand = fromUrl();
    const ctl = controls([
      { key: 'tint', type: 'hex', label: '蒙层颜色', value: '#ffffff' },
      { key: 'a', type: 'range', label: '蒙层透明度 α', min: 0, max: 1, step: 0.01, value: 0.6 },
      { key: 'blur', type: 'range', label: '模糊半径', min: 0, max: 40, step: 1, value: 12, unit: 'px' },
      { key: 'text', type: 'hex', label: '字色', value: brand ? hexOf(brand) : '#18181b' },
      { key: 'need', type: 'select', label: '要过的线', value: '4.5', options: [['4.5', 'WCAG 4.5:1 正文'], ['3', 'WCAG 3:1 大字'], ['7', 'WCAG 7:1 AAA']] },
    ], render);
    const lead = el('p', { class: 'sf-lead' });

    // 演示底：一堆刺眼的色块加纯黑纯白，让「后面滚过什么」这件事看得见
    const backdrop = el('div', {
      class: 'sf-cell',
      style: 'position:relative;overflow:hidden;min-height:180px;border:0;padding:0;'
        + 'background:linear-gradient(90deg,#000 0 12%,#ffb02e 12% 30%,#fff 30% 42%,#016c73 42% 60%,#c81e3a 60% 74%,#fff 74% 86%,#000 86%);',
    });
    const panel = el('div', { class: 'sf-glass', style: 'position:absolute;left:8%;right:8%;top:24px;bottom:24px;border-radius:12px;padding:18px 20px;' }, [
      el('p', { style: 'margin:0 0 6px;font-size:15px;line-height:1.75', text: '毛玻璃上的这行字，后面滚过什么都得读得出来。' }),
      el('p', { style: 'margin:0;font-size:12px', text: '12px 的小字长这样。' }),
    ]);
    backdrop.appendChild(panel);
    const ends = el('div', { class: 'sf-pair', style: 'margin-top:14px' });
    const endCells = ['black', 'white'].map((k) => {
      const c = el('div', { class: 'sf-cell' }, [
        el('h4', { text: k === 'black' ? '后面是纯黑时的成色' : '后面是纯白时的成色' }),
        el('p', { text: '玻璃能有的最暗和最亮就是这两块。' }),
        el('div', { class: 'sf-nums' }),
      ]);
      ends.appendChild(c);
      return c;
    });
    const stage = el('div', { class: 'sf-stage' }, [backdrop, ends]);
    const box = codeBox('蒙层按最坏情况定 α');
    root.appendChild(ctl.el); root.appendChild(lead); root.appendChild(stage); root.appendChild(box.el);

    function render() {
      const tint = ctl.get('tint'), a = ctl.get('a'), blur = ctl.get('blur'), text = ctl.get('text');
      const need = parseFloat(ctl.get('need'));
      const w = S.glassWorst(tint, a, text);
      const minA = S.minGlassAlpha(tint, text, need);
      panel.style.background = rgba(tint, a);
      panel.style.backdropFilter = 'blur(' + blur + 'px)';
      panel.style.webkitBackdropFilter = 'blur(' + blur + 'px)';
      panel.style.color = hexOf(text);
      [['black', w.lo, w.lcLo], ['white', w.hi, w.lcHi]].forEach((row, i) => {
        const cell = endCells[i];
        cell.style.background = hexOf(row[1]);
        cell.style.borderColor = hexOf(row[1]);
        cell.querySelectorAll('h4, p').forEach((p) => { p.style.color = hexOf(text); });
        const ratio = C.wcagRatio(text, row[1]);
        const nums = cell.querySelector('.sf-nums');
        nums.textContent = '';
        nums.appendChild(num('成色', hexOf(row[1]), null, hexOf(row[1])));
        nums.appendChild(num('WCAG', fmtR(ratio), levelW(ratio, need)));
        nums.appendChild(num('APCA', fmtLc(row[2])));
      });
      const where = w.at === 'inside' ? '某种内容会让字的亮度跟玻璃一样，字直接消失' : (w.at === 'black' ? '后面是纯黑时' : '后面是纯白时');
      lead.innerHTML = '最坏情况在<b>' + where + '</b>，对比度 <b>' + fmtR(w.ratio) + '</b>（' + w.wcag.note + '）。'
        + (minA === null
          ? '这个字色配这个蒙层色，蒙层完全不透明也过不了 ' + need + ':1，得换字色或蒙层色。'
          : '要在任何内容上都过 ' + need + ':1，蒙层至少 <b>α = ' + minA + '</b>' + (a >= minA ? '，现在够了。' : '，现在的 ' + a + ' 不够。'));
      const solid = hexOf(tint);
      box.set([
        '/* 毛玻璃。backdrop-filter 只是把后面的像素做平均，玻璃的成色一定夹在',
        '   「蒙层压纯黑」和「蒙层压纯白」之间。字的对比度按这两个极值里最差的算：',
        '   ' + hexOf(text) + ' 压 ' + hexOf(w.lo) + ' 是 ' + fmtR(C.wcagRatio(text, w.lo)) + '，压 ' + hexOf(w.hi) + ' 是 ' + fmtR(C.wcagRatio(text, w.hi)) + '。',
        '   要在任何内容上都过 ' + need + ':1，α 至少 ' + (minA === null ? '（做不到，换色）' : minA) + '。 */',
        '.glass {',
        '  color: ' + hexOf(text) + ';',
        '  background: ' + rgba(tint, a) + ';' + (minA !== null && a < minA ? '   /* 不够，至少 ' + minA + ' */' : ''),
        '  -webkit-backdrop-filter: blur(' + blur + 'px);',
        '  backdrop-filter: blur(' + blur + 'px);',
        '}',
        '',
        '/* 不支持 backdrop-filter 的浏览器：没有模糊，半透明蒙层后面的内容会原样透出来，',
        '   字会压在内容上。退成不透明的蒙层，对比度就是字对蒙层本身：' + fmtR(C.wcagRatio(text, tint)) + '。 */',
        '@supports not (backdrop-filter: blur(1px)) {',
        '  .glass { background: ' + solid + '; }',
        '}',
      ].join('\n'));
    }
    render();
  }

  /* ================= 渐变 ================= */

  function initGradient(root) {
    const brand = fromUrl();
    const ctl = controls([
      { key: 'a', type: 'hex', label: '起点色', value: brand ? hexOf(brand) : '#016c73' },
      { key: 'b', type: 'hex', label: '终点色', value: '#e2914f' },
      { key: 'angle', type: 'range', label: '角度', min: 0, max: 360, step: 1, value: 135, unit: '°' },
      { key: 'text', type: 'hex', label: '字色', value: '#ffffff' },
    ], render);
    const lead = el('p', { class: 'sf-lead' });
    const stage = el('div', { class: 'sf-stage' });
    const bars = ['srgb', 'oklch'].map((space) => {
      const bar = el('div', { class: 'sf-cell', style: 'margin-bottom:12px;border:0' }, [
        el('h4', { text: space === 'srgb' ? '默认：在 sRGB 里插值' : '写上 in oklch：在 OKLCH 里插值' }),
        el('p', { text: '字压在渐变上，最难读的是哪一点。' }),
      ]);
      const strip = el('div', { style: 'display:flex;height:14px;border-radius:4px;overflow:hidden;margin-top:12px' });
      const nums = el('div', { class: 'sf-nums' });
      const wrap = el('div', {}, [bar, strip, nums]);
      stage.appendChild(wrap);
      return { space, bar, strip, nums };
    });
    const box = codeBox('两条 background，支持 OKLCH 的浏览器用后一条');
    root.appendChild(ctl.el); root.appendChild(lead); root.appendChild(stage); root.appendChild(box.el);

    function render() {
      const A = ctl.get('a'), B = ctl.get('b'), text = ctl.get('text'), angle = ctl.get('angle');
      const stops = [{ rgb: A }, { rgb: B }];
      const res = {};
      bars.forEach((b) => {
        const w = S.gradientWorst(stops, text, b.space, 64);
        const grey = S.gradientGrey(stops, b.space, 64);
        res[b.space] = { w, grey };
        const css = 'linear-gradient(' + angle + 'deg' + (b.space === 'oklch' ? ' in oklch' : '') + ', ' + hexOf(A) + ', ' + hexOf(B) + ')';
        // 预览不靠浏览器画渐变（老浏览器不认 in oklch），直接铺采样出来的色条，两条走同一份数
        b.bar.style.background = 'linear-gradient(' + angle + 'deg, ' + w.samples.map((s) => hexOf(s.rgb) + ' ' + (s.t * 100).toFixed(1) + '%').join(', ') + ')';
        b.bar.querySelectorAll('h4, p').forEach((p) => { p.style.color = hexOf(text); });
        b.strip.textContent = '';
        w.samples.forEach((s) => b.strip.appendChild(el('i', { style: 'flex:1;background:' + hexOf(s.rgb) })));
        b.nums.textContent = '';
        b.nums.appendChild(num('最差点', Math.round(w.t * 100) + '% 处 ' + hexOf(w.rgb), null, hexOf(w.rgb)));
        b.nums.appendChild(num('WCAG', fmtR(w.ratio), levelW(w.ratio, 4.5)));
        b.nums.appendChild(num('APCA', fmtLc(w.lc)));
        b.nums.appendChild(num('中段色度', grey.drop > 0.05 ? '比两端掉了 ' + Math.round(grey.drop * 100) + '%' : '没有掉', grey.drop > 0.4 ? 'warn' : null));
        b.css = css;
      });
      const s = res.srgb, o = res.oklch;
      lead.innerHTML = '字最难读的一点：sRGB 插值在 <b>' + Math.round(s.w.t * 100) + '%</b> 处 ' + fmtR(s.w.ratio)
        + '，OKLCH 插值在 <b>' + Math.round(o.w.t * 100) + '%</b> 处 ' + fmtR(o.w.ratio) + '。'
        + (s.grey.drop > 0.4 ? ' sRGB 那条中段色度掉了 <b>' + Math.round(s.grey.drop * 100) + '%</b>，就是肉眼看到的那段灰。' : '');
      box.set([
        '/* 渐变上压字，对比度要按最差的一点算，不是按两端。',
        '   sRGB 插值：最差在 ' + Math.round(s.w.t * 100) + '% 处 ' + hexOf(s.w.rgb) + '，' + fmtR(s.w.ratio) + '（' + s.w.wcag.label + '）',
        '   OKLCH 插值：最差在 ' + Math.round(o.w.t * 100) + '% 处 ' + hexOf(o.w.rgb) + '，' + fmtR(o.w.ratio) + '（' + o.w.wcag.label + '）',
        '   两条都写，不认 in oklch 的浏览器会跳过第二条，落回第一条。 */',
        '.hero {',
        '  color: ' + hexOf(text) + ';',
        '  background: ' + bars[0].css + ';',
        '  background: ' + bars[1].css + ';',
        '}',
      ].join('\n'));
    }
    render();
  }

  /* ================= 阴影 ================= */

  function initShadow(root) {
    const DP = S.MD_OVERLAY.map((r) => r.dp);
    const ctl = controls([
      { key: 'sh', type: 'text', label: 'box-shadow', value: '0 1px 2px rgba(0,0,0,.04), 0 4px 14px rgba(0,0,0,.05)', wide: true },
      { key: 'bg', type: 'hex', label: '浅色页面底', value: '#ffffff' },
      { key: 'bgd', type: 'hex', label: '深色页面底', value: '#101116' },
      { key: 'dp', type: 'range', label: '深色底的海拔', min: 0, max: DP.length - 1, step: 1, value: 2, fmt: (i) => DP[i] + ' dp' },
    ], render);
    const lead = el('p', { class: 'sf-lead' });
    const stage = el('div', { class: 'sf-stage sf-pair sf-three' });
    const mk = (title) => el('div', { class: 'sf-cell', style: 'padding:22px' }, [
      el('h4', { text: title }),
      el('div', { class: 'sf-shadow-card', style: 'border-radius:12px;padding:16px 18px;margin:8px 0 6px' }, [
        el('p', { style: 'margin:0;font-size:14px', text: '一张卡片' }),
        el('p', { class: 'sm', style: 'margin:4px 0 0', text: '边上那圈阴影，看得见吗。' }),
      ]),
      el('div', { class: 'sf-nums' }),
    ]);
    const light = mk('浅色底 · 用阴影'), dark = mk('深色底 · 同一份阴影'), lift = mk('深色底 · 盖白提亮');
    stage.appendChild(light); stage.appendChild(dark); stage.appendChild(lift);
    const layerNums = el('div', { class: 'sf-nums', style: 'margin:0 0 14px' });
    const box = codeBox('浅色用阴影，深色用明度');
    root.appendChild(ctl.el); root.appendChild(lead); root.appendChild(layerNums); root.appendChild(stage); root.appendChild(box.el);

    function paint(cell, bg, surface, shadow, info) {
      cell.style.background = hexOf(bg); cell.style.borderColor = hexOf(bg);
      cell.style.color = C.wcagRatio([255, 255, 255], bg) > C.wcagRatio([0, 0, 0], bg) ? '#f4f4f5' : '#18181b';
      const card = cell.querySelector('.sf-shadow-card');
      card.style.background = hexOf(surface);
      card.style.boxShadow = shadow;
      const nums = cell.querySelector('.sf-nums');
      nums.textContent = '';
      info.forEach((n) => nums.appendChild(n));
    }

    function render() {
      const layers = S.parseShadow(ctl.get('sh'));
      const bg = ctl.get('bg'), bgd = ctl.get('bgd');
      const dp = DP[ctl.get('dp')];
      const eL = S.shadowEdge(layers, bg), eD = S.shadowEdge(layers, bgd);
      const lv = S.darkElevation(bgd, dp);
      const shadowCss = layers.length ? ctl.get('sh') : 'none';
      layerNums.textContent = '';
      if (!layers.length) layerNums.appendChild(num('', '没解析出阴影，检查写法', 'warn'));
      eL.layers.forEach((l, i) => {
        layerNums.appendChild(num('第 ' + (i + 1) + ' 层 边缘覆盖率', pct(l.coverage) + ' × α ' + l.layer.alpha + ' = ' + l.alpha.toFixed(3)));
      });
      paint(light, bg, bg, shadowCss, [
        num('边缘成色', eL.hex, null, eL.hex),
        num('对底', fmtR(eL.ratio), eL.visible ? 'pass' : 'fail'),
        num('', eL.visible ? '看得见' : '低于 ' + S.EDGE_MIN + '，看不见', eL.visible ? 'pass' : 'fail'),
      ]);
      paint(dark, bgd, bgd, shadowCss, [
        num('边缘成色', eD.hex, null, eD.hex),
        num('对底', fmtR(eD.ratio), eD.visible ? 'pass' : 'fail'),
        num('', eD.visible ? '看得见' : '低于 ' + S.EDGE_MIN + '，看不见', eD.visible ? 'pass' : 'fail'),
      ]);
      paint(lift, bgd, lv.rgb, 'none', [
        num('表面', lv.hex, null, lv.hex),
        num('盖白', lv.pct + '%（Material ' + lv.dp + ' dp）'),
        num('对底', fmtR(lv.ratio)),
      ]);
      lead.innerHTML = '这份阴影在浅色底上的边缘成色是 <b>' + eL.hex + '</b>，对底 <b>' + fmtR(eL.ratio) + '</b>，'
        + (eL.visible ? '看得见。' : '低于 ' + S.EDGE_MIN + '，看不见，层次全靠边框撑。')
        + ' 压到深色底上只剩 <b>' + fmtR(eD.ratio) + '</b>，黑影压黑底没有落差。深色下改用明度：表面盖 <b>' + lv.pct + '%</b> 白，得 <b>' + lv.hex + '</b>。';
      box.set([
        '/* 阴影在浅色底上：' + layers.map((l) => l.raw).join(', '),
        '   元素边缘实际覆盖率 = Φ((y + spread) / (blur/2))，乘上颜色的 α 才是眼睛看到的浓度：',
        eL.layers.map((l, i) => '   第 ' + (i + 1) + ' 层 ' + pct(l.coverage) + ' × ' + l.layer.alpha + ' = ' + l.alpha.toFixed(3)).join('\n'),
        '   边缘成色 ' + eL.hex + '，对 ' + hexOf(bg) + ' 是 ' + fmtR(eL.ratio) + (eL.visible ? '，看得见' : '，低于 ' + S.EDGE_MIN + '，看不见') + '。 */',
        ':root {',
        '  --surface: ' + hexOf(bg) + ';',
        '  --shadow-card: ' + shadowCss + ';',
        '}',
        '',
        '/* 深色底上同一份阴影只有 ' + fmtR(eD.ratio) + '，黑压黑没有落差。',
        '   Material 深色主题的做法：不加深阴影，往表面盖一层白，越高越亮（' + lv.dp + ' dp 盖 ' + lv.pct + '%）。 */',
        darkPair([
          '--surface: ' + lv.hex + ';   /* ' + hexOf(bgd) + ' 盖 ' + lv.pct + '% 白 */',
          '--shadow-card: none;',
        ]),
      ].join('\n'));
    }
    render();
  }

  /* ================= 分割线 ================= */

  function initDivider(root) {
    const ctl = controls([
      { key: 'c', type: 'hex', label: '浅色底上的线', value: '#000000' },
      { key: 'cd', type: 'hex', label: '深色底上的线', value: '#ffffff' },
      { key: 'a', type: 'range', label: '透明度 α', min: 0, max: 0.5, step: 0.01, value: 0.08 },
      { key: 'bg', type: 'hex', label: '浅色页面底', value: '#ffffff' },
      { key: 'bgd', type: 'hex', label: '深色页面底', value: '#101116' },
    ], render);
    const lead = el('p', { class: 'sf-lead' });
    const stage = el('div', { class: 'sf-stage sf-pair' });
    const mk = (title) => el('div', { class: 'sf-cell' }, [
      el('h4', { text: title }),
      el('p', { text: '第一段。' }),
      el('hr', { style: 'border:0;height:1px;margin:10px 0' }),
      el('p', { text: '第二段。中间那条线，看得见吗。' }),
      el('div', { class: 'sf-nums' }),
    ]);
    const L = mk('浅色底'), D = mk('深色底');
    stage.appendChild(L); stage.appendChild(D);
    const box = codeBox('分割线用实色');
    root.appendChild(ctl.el); root.appendChild(lead); root.appendChild(stage); root.appendChild(box.el);

    function side(cell, c, a, bg) {
      const r = S.dividerOn(c, a, bg);
      const minA = S.minDividerAlpha(c, bg);
      cell.style.background = hexOf(bg); cell.style.borderColor = hexOf(bg);
      cell.style.color = C.wcagRatio([255, 255, 255], bg) > C.wcagRatio([0, 0, 0], bg) ? '#e9eaf0' : '#18181b';
      cell.querySelector('hr').style.background = rgba(c, a);
      const nums = cell.querySelector('.sf-nums');
      nums.textContent = '';
      nums.appendChild(num('成色', r.hex, null, r.hex));
      nums.appendChild(num('对底', fmtR(r.ratio), r.visible ? 'pass' : 'fail'));
      nums.appendChild(num('', r.visible ? '看得见' : '看不见', r.visible ? 'pass' : 'fail'));
      nums.appendChild(num('至少 α', minA === null ? '做不到' : String(minA)));
      r.minA = minA;
      return r;
    }

    function render() {
      const a = ctl.get('a');
      const rl = side(L, ctl.get('c'), a, ctl.get('bg'));
      const rd = side(D, ctl.get('cd'), a, ctl.get('bgd'));
      lead.innerHTML = '浅色底上 ' + rgba(ctl.get('c'), a) + ' 成色 <b>' + rl.hex + '</b>，对底 <b>' + fmtR(rl.ratio) + '</b>，'
        + (rl.visible ? '看得见' : '看不见') + '；深色底上成色 <b>' + rd.hex + '</b>，' + fmtR(rd.ratio) + '，' + (rd.visible ? '看得见' : '看不见') + '。'
        + ' 门槛 ' + S.EDGE_MIN + ':1 是这个站的建议，不是规范：WCAG 1.4.11 的 3:1 管的是有意义的界面部件，装饰性分隔线不在其列。';
      box.set([
        '/* 分割线只问一件事：看得见吗。门槛 ' + S.EDGE_MIN + ':1 是建议值，跟配色工作台判分隔线用的同一个数。',
        '   半透明的线压在卡片里、表格里各是一个成色，写成实色数才是定的。 */',
        ':root {',
        '  --divider: ' + rl.hex + ';   /* ' + rgba(ctl.get('c'), a) + ' 压 ' + hexOf(ctl.get('bg')) + '，' + fmtR(rl.ratio) + (rl.visible ? '' : '，看不见，至少 α ' + rl.minA) + ' */',
        '}',
        darkPair(['--divider: ' + rd.hex + ';   /* ' + rgba(ctl.get('cd'), a) + ' 压 ' + hexOf(ctl.get('bgd')) + '，' + fmtR(rd.ratio) + (rd.visible ? '' : '，看不见，至少 α ' + rd.minA) + ' */']),
      ].join('\n'));
    }
    render();
  }

  /* ================= 圆角 ================= */

  function initRadius(root) {
    const ctl = controls([
      { key: 'outer', type: 'range', label: '外层圆角', min: 0, max: 32, step: 1, value: 16, unit: 'px' },
      { key: 'pad', type: 'range', label: '两层之间的间距', min: 0, max: 24, step: 1, value: 8, unit: 'px' },
      { key: 'inner', type: 'range', label: '你给内层的圆角', min: 0, max: 32, step: 1, value: 16, unit: 'px' },
      { key: 'base', type: 'range', label: '刻度基数', min: 2, max: 16, step: 1, value: 8, unit: 'px' },
    ], render);
    const btns = el('div', { class: 'sf-btns' }, [
      el('button', { class: 'sf-btn', type: 'button', text: '内层按公式算', onclick: () => { ctl.set('inner', S.innerRadius(ctl.get('outer'), ctl.get('pad'))); render(); } }),
      el('button', { class: 'sf-btn', type: 'button', text: '内层照抄外层', onclick: () => { ctl.set('inner', ctl.get('outer')); render(); } }),
    ]);
    const lead = el('p', { class: 'sf-lead' });
    const stage = el('div', { class: 'sf-stage sf-pair' });
    const mk = (title) => {
      const inner = el('div', { style: 'background:var(--brand-light);border:1px solid var(--brand);height:64px' });
      const outer = el('div', { style: 'border:1px solid var(--text-2);background:var(--bg)' }, [inner]);
      const c = el('div', { class: 'sf-cell' }, [el('h4', { text: title }), outer, el('div', { class: 'sf-nums' })]);
      c.outer = outer; c.inner = inner;
      stage.appendChild(c);
      return c;
    };
    const mine = mk('你现在的'), rule = mk('按公式：内径 = 外径 − 间距');
    const scaleNums = el('div', { class: 'sf-nums', style: 'margin:0 0 6px' });
    const box = codeBox('一套刻度，整站只用这几个数');
    root.appendChild(ctl.el); root.appendChild(btns); root.appendChild(lead); root.appendChild(stage);
    root.appendChild(el('p', { class: 'sf-lead', html: '<b>刻度</b> · 从基数展开，不是规范，是让全站只有这几个值' }));
    root.appendChild(scaleNums); root.appendChild(box.el);

    function draw(cell, outer, pad, inner, nums) {
      cell.outer.style.borderRadius = outer + 'px';
      cell.outer.style.padding = pad + 'px';
      cell.inner.style.borderRadius = inner + 'px';
      const n = cell.querySelector('.sf-nums');
      n.textContent = '';
      nums.forEach((x) => n.appendChild(x));
    }

    function render() {
      const outer = ctl.get('outer'), pad = ctl.get('pad'), inner = ctl.get('inner'), base = ctl.get('base');
      const chk = S.checkNesting(outer, pad, inner);
      draw(mine, outer, pad, inner, [
        num('外', outer + 'px'), num('间距', pad + 'px'), num('内', inner + 'px', chk.ok ? 'pass' : 'fail'),
        num('', chk.ok ? '弧线平行' : (chk.delta > 0 ? '内层多了 ' + chk.delta + 'px，四个角会鼓' : '内层少了 ' + (-chk.delta) + 'px，四个角发尖'), chk.ok ? 'pass' : 'fail'),
      ]);
      draw(rule, outer, pad, chk.want, [num('外', outer + 'px'), num('间距', pad + 'px'), num('内', chk.want + 'px', 'pass')]);
      const sc = S.radiusScale(base);
      scaleNums.textContent = '';
      ['xs', 'sm', 'md', 'lg', 'xl'].forEach((k) => scaleNums.appendChild(num('--radius-' + k, sc[k] + 'px')));
      scaleNums.appendChild(num('--radius-full', '9999px'));
      lead.innerHTML = '外层 <b>' + outer + 'px</b>、间距 <b>' + pad + 'px</b>，内层就该是 <b>' + chk.want + 'px</b>。'
        + (chk.ok ? '你给的正好。' : '你给的是 ' + inner + 'px，' + (chk.delta > 0 ? '内弧比外弧鼓出来' : '内弧比外弧尖') + '，两条弧不平行，肉眼看就是「角不对」。')
        + ' 这是几何，不是审美：两个同心圆角矩形要让弧线平行，半径之差必须等于它们的距离。';
      box.set([
        '/* 圆角刻度：从 ' + base + 'px 展开。整站只用这几个值，组件不各写各的。',
        '   哪一档给什么用是口味，这里不替你定；只保证它们之间有倍数关系。 */',
        ':root {',
        '  --radius-xs: ' + sc.xs + 'px;     /* 标签、小徽标 */',
        '  --radius-sm: ' + sc.sm + 'px;',
        '  --radius-md: ' + sc.md + 'px;     /* 按钮、输入框 */',
        '  --radius-lg: ' + sc.lg + 'px;',
        '  --radius-xl: ' + sc.xl + 'px;     /* 卡片、弹层 */',
        '  --radius-full: 9999px;  /* 胶囊 */',
        '}',
        '',
        '/* 嵌套：内径 = 外径 − 间距。写成 calc 就不会抄错。 */',
        '.card { border-radius: ' + outer + 'px; padding: ' + pad + 'px; }',
        '.card > .inner { border-radius: calc(' + outer + 'px - ' + pad + 'px); /* = ' + chk.want + 'px */ }',
      ].join('\n'));
    }
    render();
  }

  /* ================= 令牌体检 ================= */

  const AUDIT_SAMPLE = [
    '/* 一段典型的"生成出来"的 CSS：每个组件各写各的 */',
    '.card { border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,.08); padding: 16px; color: #333; }',
    '.card-sm { border-radius: 10px; box-shadow: 0 2px 8px rgba(0,0,0,.1); padding: 12px; color: #333333; }',
    '.btn { border-radius: 8px; box-shadow: 0 1px 3px rgba(0,0,0,.12); font-size: 14px; }',
    '.btn-lg { border-radius: 9px; font-size: 16px; padding: 12px 20px; }',
    '.btn:disabled { opacity: .5; }',
    '.btn:focus { outline: none; }',
    '.tag { border-radius: 4px; font-size: 12px; color: #666; }',
    '.avatar { border-radius: 50%; }',
    '.modal { border-radius: 16px; box-shadow: 0 20px 60px rgba(0,0,0,.3); z-index: 9999; }',
    '.tooltip { border-radius: 6px; z-index: 99999; font-size: 13px; background: rgba(0,0,0,.85); }',
    '.hero { background: linear-gradient(135deg, #6366f1, #a855f7); color: #fff; }',
    '.muted { color: rgba(0,0,0,.45); font-size: 13px; }',
    '.nav { backdrop-filter: blur(10px); background: rgba(255,255,255,.7); z-index: 100; }',
  ].join('\n');

  function initAudit(root) {
    const ctl = controls([
      { key: 'css', type: 'textarea', label: '粘一段 CSS', value: AUDIT_SAMPLE, wide: true, placeholder: '把一个组件文件、或整份 style.css 粘进来' },
    ], render);
    const btns = el('div', { class: 'sf-btns' }, [
      el('button', { class: 'sf-btn', type: 'button', text: '试一段样例', onclick: () => { ctl.set('css', AUDIT_SAMPLE); render(); } }),
      el('button', { class: 'sf-btn', type: 'button', text: '清空', onclick: () => { ctl.set('css', ''); render(); } }),
    ]);
    const lead = el('p', { class: 'sf-lead' });
    const chips = el('div', { class: 'sf-nums', style: 'margin:0 0 16px' });
    const rep = el('div', { class: 'sf-rep' });
    const tables = el('div', { class: 'sf-table-wrap' });
    const box = codeBox('把散值收成变量的草稿，名字自己改');
    root.appendChild(ctl.el); root.appendChild(btns); root.appendChild(lead); root.appendChild(chips); root.appendChild(rep); root.appendChild(tables); root.appendChild(box.el);

    const CATS = [
      ['radius', '圆角'], ['shadow', '阴影'], ['opacity', '透明度'], ['zIndex', 'z-index'],
      ['fontSize', '字号'], ['fontWeight', '字重'], ['spacing', '间距'], ['colors', '颜色'],
    ];

    function render() {
      const inv = S.cssInventory(ctl.get('css'));
      rep.textContent = ''; tables.textContent = ''; chips.textContent = '';
      if (!inv.decls) {
        lead.innerHTML = '还没有内容。粘一段 CSS，或者点「试一段样例」。';
        box.set('/* 粘一段 CSS 之后，这里会出一份把散值收成变量的草稿 */');
        return;
      }
      CATS.forEach((c) => { if (inv[c[0]].length) chips.appendChild(num(c[1], inv[c[0]].length + ' 种', c[0] in S.INV_LIMITS && inv[c[0]].length > S.INV_LIMITS[c[0]] ? 'warn' : null)); });
      lead.innerHTML = '扫了 <b>' + inv.decls + '</b> 条声明。'
        + (inv.flags.length ? ' 要处理的 <b>' + inv.flags.filter((f) => f.level !== 'info').length + '</b> 处在下面。' : ' 没有要处理的。');
      inv.flags.forEach((f) => {
        rep.appendChild(el('div', { class: 'sf-item ' + f.level }, [el('h4', { text: f.title }), el('p', { text: f.why })]));
      });
      const table = el('table', { class: 'sf-table' }, [el('thead', {}, [el('tr', {}, [el('th', { text: '类别' }), el('th', { text: '出现的值（按数值排）' }), el('th', { text: '种数' })])])]);
      const tb = el('tbody');
      CATS.forEach((c) => {
        const list = inv[c[0]];
        if (!list.length) return;
        const cell = el('td', { class: 'mono' });
        list.forEach((v, i) => {
          if (c[0] === 'colors') {
            const sw = C.parseColor(v.value) || (S.parseColorAlpha(v.value) || {}).rgb;
            if (sw) cell.appendChild(el('i', { class: 'sw', style: 'background:' + v.value }));
          }
          cell.appendChild(document.createTextNode(v.value + (v.count > 1 ? ' ×' + v.count : '') + (i < list.length - 1 ? '，  ' : '')));
        });
        tb.appendChild(el('tr', {}, [el('td', { text: c[1] }), cell, el('td', { class: 'n', text: String(list.length) })]));
      });
      table.appendChild(tb);
      tables.appendChild(table);

      const lines = ['/* 从这份 CSS 里收出来的散值。每一类按数值排，名字是占位，自己改。', '   同一类里挨得很近的两个值（10px 和 12px、.45 和 .5）多半该合成一个。 */', ':root {'];
      const emit = (list, prefix, limit) => {
        list.slice(0, limit || 12).forEach((v, i) => lines.push('  --' + prefix + '-' + (i + 1) + ': ' + v.value + ';' + (v.count > 1 ? '   /* ×' + v.count + ' */' : '')));
      };
      if (inv.colors.length) { lines.push('  /* 颜色 */'); emit(inv.colors, 'color', 16); }
      if (inv.radius.length) { lines.push('  /* 圆角 */'); emit(inv.radius, 'radius'); }
      if (inv.shadow.length) { lines.push('  /* 阴影 */'); emit(inv.shadow, 'shadow'); }
      if (inv.fontSize.length) { lines.push('  /* 字号 */'); emit(inv.fontSize, 'text'); }
      if (inv.spacing.length) { lines.push('  /* 间距 */'); emit(inv.spacing, 'space'); }
      if (inv.zIndex.length) { lines.push('  /* 层级：改成刻度，别再加零 */'); emit(inv.zIndex, 'z'); }
      lines.push('}');
      box.set(lines.join('\n'));
    }
    render();
  }

  /* ---------- 正文里引用的数 ----------
     页面上凡是写进句子里的数字，都从这里现算，HTML 里只留一个 data-fact 的槽。
     这样引擎改了，文章跟着变，不会出现「正文说 5.74，工具算 5.71」。
     test-surface.mjs 会核对每个槽都被填上了。 */

  const W = [255, 255, 255], K = [0, 0, 0];
  const DK = C.parseHex('#101116'), SOFT = C.parseHex('#fafafa'), MD = C.parseHex('#121212');
  const SITE_SHADOW = '0 1px 2px rgba(0,0,0,.04), 0 4px 14px rgba(0,0,0,.05)';
  const FLOAT_SHADOW = '0 8px 30px rgba(0,0,0,.12)';
  const BY = [{ rgb: C.parseHex('#0000ff') }, { rgb: C.parseHex('#ffff00') }];

  const FACTS = {
    'op-black60-white': () => S.alphaText(K, .6, W).hex,
    'op-black60-white-ratio': () => fmtR(S.alphaText(K, .6, W).ratio),
    'op-black60-soft': () => S.alphaText(K, .6, SOFT).hex,
    'op-min-black-white': () => String(S.minAlpha(K, W, 4.5)),
    'op-white60-dark': () => S.alphaText(W, .6, DK).hex,
    'op-white60-dark-ratio': () => fmtR(S.alphaText(W, .6, DK).ratio),
    'glass-white30-black': () => hexOf(S.over(W, .3, K)),
    'glass-white30-333': () => fmtR(C.wcagRatio(C.parseHex('#333333'), S.over(W, .3, K))),
    'glass-min-white-text': () => String(S.minGlassAlpha(W, C.parseHex('#333333'), 4.5)),
    'glass-min-dark-white': () => String(S.minGlassAlpha(DK, W, 4.5)),
    'grad-by-mid': () => hexOf(S.gradientSamples(BY, 'srgb', 2)[1].rgb),
    'grad-by-oklch-mid': () => hexOf(S.gradientSamples(BY, 'oklch', 2)[1].rgb),
    'grad-by-drop': () => Math.round(S.gradientGrey(BY, 'srgb').drop * 100) + '%',
    'sh-card-cov': () => pct(S.shadowPeak({ x: 0, y: 4, blur: 14, spread: 0, alpha: 1 }).coverage),
    'sh-card-alpha': () => S.shadowPeak({ x: 0, y: 4, blur: 14, spread: 0, alpha: .05 }).alpha.toFixed(3),
    'sh-card-edge': () => S.shadowEdge(S.parseShadow(SITE_SHADOW), W).hex,
    'sh-card-ratio': () => fmtR(S.shadowEdge(S.parseShadow(SITE_SHADOW), W).ratio),
    'sh-float-ratio': () => fmtR(S.shadowEdge(S.parseShadow(FLOAT_SHADOW), W).ratio),
    'sh-float-dark-ratio': () => fmtR(S.shadowEdge(S.parseShadow(FLOAT_SHADOW), DK).ratio),
    'sh-md-1dp': () => S.darkElevation(MD, 1).hex,
    'sh-md-24dp': () => S.darkElevation(MD, 24).hex,
    'dv-black8-white': () => S.dividerOn(K, .08, W).hex,
    'dv-black8-ratio': () => fmtR(S.dividerOn(K, .08, W).ratio),
    'dv-min-black-white': () => String(S.minDividerAlpha(K, W)),
    'dv-min-white-dark': () => String(S.minDividerAlpha(W, DK)),
    'dv-site-border': () => fmtR(C.wcagRatio(C.parseHex('#e4e4e7'), W)),
    'dv-site-border-dark': () => fmtR(C.wcagRatio(C.parseHex('#313543'), DK)),
    'edge-min': () => String(S.EDGE_MIN),
  };

  function fillFacts() {
    $$('[data-fact]').forEach((n) => {
      const f = FACTS[n.dataset.fact];
      n.textContent = f ? f() : '?';
    });
  }

  /* ---------- 挂载 ---------- */

  const KINDS = {
    opacity: initOpacity, glass: initGlass, gradient: initGradient, shadow: initShadow,
    divider: initDivider, radius: initRadius, audit: initAudit,
  };

  function boot() {
    initNav();
    fillFacts();
    $$('[data-demo]').forEach((root) => {
      const fn = KINDS[root.dataset.demo];
      if (!fn) return;
      fn(root);
      root.dataset.mounted = '1';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
