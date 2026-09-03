/* 中文排版体检 · 界面
   只管状态、渲染、事件。所有判断和数字都在 type.js 里。 */

(function () {
  'use strict';

  const T = window.AzType;
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  /* 预览用的样例。故意混进英文单词、数字和标点，
     因为中文排版真正出事的地方几乎都在混排和标点上，纯汉字段落看不出问题。 */
  const SAMPLE = [
    '做中文排版和做英文排版不是同一门手艺。英文的字母有升部有降部，一行字天然高低起伏，'
      + '行与行之间靠这些参差就能分开。汉字是一个个方块，每个字都顶天立地把格子填满，'
      + '行与行贴在一起就是一堵墙。',
    '西文排版那些数值，行高 1.5、每行 45 到 75 个字符、标题字距收紧一点，搬到中文上前提就不成立了。'
      + '它们不是错的，是在回答另一个问题。',
    '这些都能算。汉字的字面大约占 em 框的 86%，拉丁小写字母大约占一半，'
      + '差出来的那 0.34 就是中文行高该比拉丁多给的量。1.5 加 0.34 等于 1.84。',
  ];

  const SAMPLE_TEXT = '他说:"这个方案我想想...大概需要3个sprint吧." 这件事--说来话长，'
    + '我们上周开会的时候已经聊过一轮了,当时的结论是:先做MVP,后面再迭代。\n'
    + '　另外，第2个问题我还没想清楚，明天再说吧....';

  const PRESETS = [
    { name: 'AI 常见写法', v: { fontSize: 14, lineHeight: 1.5, letterSpacing: -0.01, fontWeight: 300,
        measure: 960, fontFamily: '"Microsoft YaHei", "PingFang SC", Arial, sans-serif',
        wordBreak: 'break-all', spacingTrim: false, textAlign: 'left', lineHeightUnit: '' } },
    { name: '拉丁参数原样套', v: { fontSize: 16, lineHeight: 1.5, letterSpacing: 0, fontWeight: 400,
        measure: 65 * 16, fontFamily: 'Inter, sans-serif',
        wordBreak: '', spacingTrim: false, textAlign: 'left', lineHeightUnit: '' } },
    { name: '中文正文该有的样子', v: { fontSize: 17, lineHeight: 1.8, letterSpacing: 0.01, fontWeight: 400,
        measure: 36 * 17, fontFamily: 'Inter, "PingFang SC", "Microsoft YaHei", sans-serif',
        wordBreak: '', spacingTrim: 'space-first', textAlign: 'left', lineHeightUnit: '' } },
  ];

  const state = Object.assign({}, PRESETS[0].v);

  /* ---------- 控件 ---------- */

  const RANGES = [
    { key: 'fontSize', label: '字号', min: 12, max: 24, step: 1, unit: 'px' },
    { key: 'lineHeight', label: '行高', min: 1.2, max: 2.4, step: 0.05, unit: '' },
    { key: 'letterSpacing', label: '字间距', min: -0.06, max: 0.2, step: 0.01, unit: 'em' },
    { key: 'measure', label: '正文栏宽', min: 280, max: 1200, step: 20, unit: 'px' },
  ];

  function buildCtrls() {
    const host = $('#ctrls');
    host.textContent = '';
    for (const r of RANGES) {
      const f = el('div', 'ty-f');
      const lab = el('label');
      lab.appendChild(document.createTextNode(r.label));
      const b = el('b');
      b.id = 'v-' + r.key;
      lab.appendChild(b);
      f.appendChild(lab);
      const inp = document.createElement('input');
      inp.type = 'range';
      inp.min = r.min; inp.max = r.max; inp.step = r.step;
      inp.id = 'r-' + r.key;
      inp.addEventListener('input', () => { state[r.key] = Number(inp.value); render(); });
      f.appendChild(inp);
      host.appendChild(f);
    }

    // 字重
    const wf = el('div', 'ty-f');
    const wl = el('label');
    wl.appendChild(document.createTextNode('字重'));
    wf.appendChild(wl);
    const ws = document.createElement('select');
    ws.id = 'r-fontWeight';
    for (const w of [200, 300, 350, 400, 450, 500, 600]) {
      const o = document.createElement('option');
      o.value = w; o.textContent = w;
      ws.appendChild(o);
    }
    ws.addEventListener('change', () => { state.fontWeight = Number(ws.value); render(); });
    wf.appendChild(ws);
    host.appendChild(wf);

    // 字体栈
    const ff = el('div', 'ty-f');
    const fl = el('label');
    fl.appendChild(document.createTextNode('font-family'));
    ff.appendChild(fl);
    const fi = document.createElement('input');
    fi.type = 'text';
    fi.id = 'r-fontFamily';
    fi.spellcheck = false;
    fi.addEventListener('input', () => { state.fontFamily = fi.value; render(); });
    ff.appendChild(fi);
    host.appendChild(ff);

    // 开关
    const cw = $('#checks');
    cw.textContent = '';
    const TOGGLES = [
      { key: 'spacingTrim', label: 'text-spacing-trim（标点挤压）', on: 'space-first', off: false },
      { key: 'wordBreak', label: 'word-break: break-all', on: 'break-all', off: '' },
      { key: 'textAlign', label: 'text-align: justify（两端对齐）', on: 'justify', off: 'left' },
      { key: 'lineHeightUnit', label: '行高带 px 单位', on: 'px', off: '' },
    ];
    for (const t of TOGGLES) {
      const l = el('label');
      const c = document.createElement('input');
      c.type = 'checkbox';
      c.id = 'c-' + t.key;
      c.addEventListener('change', () => { state[t.key] = c.checked ? t.on : t.off; render(); });
      l.appendChild(c);
      l.appendChild(document.createTextNode(t.label));
      cw.appendChild(l);
    }

    const ph = $('#presets');
    ph.textContent = '';
    PRESETS.forEach((p) => {
      const b = el('button', null, p.name);
      b.type = 'button';
      b.addEventListener('click', () => { Object.assign(state, p.v); syncCtrls(); render(); });
      ph.appendChild(b);
    });
  }

  function syncCtrls() {
    for (const r of RANGES) $('#r-' + r.key).value = state[r.key];
    $('#r-fontWeight').value = state.fontWeight;
    $('#r-fontFamily').value = state.fontFamily;
    $('#c-spacingTrim').checked = !!state.spacingTrim;
    $('#c-wordBreak').checked = state.wordBreak === 'break-all';
    $('#c-textAlign').checked = state.textAlign === 'justify';
    $('#c-lineHeightUnit').checked = state.lineHeightUnit === 'px';
  }

  /* ---------- 预览 ---------- */

  function fill(host, style) {
    host.textContent = '';
    for (const p of SAMPLE) host.appendChild(el('p', null, p));
    Object.assign(host.style, style);
  }

  function renderPreview() {
    const size = state.fontSize;
    // 左边永远是「拉丁那一套」：行高 1.5、每行 65 个单位、字距 0 —— 参照系不能动，
    // 不然两边一起变，就看不出差别了。
    fill($('#prevBad'), {
      fontSize: size + 'px', lineHeight: '1.5', letterSpacing: '0',
      fontWeight: '400', maxWidth: 65 * size + 'px', fontFamily: state.fontFamily,
      textAlign: 'left', wordBreak: 'normal',
    });
    fill($('#prevGood'), {
      fontSize: size + 'px',
      lineHeight: state.lineHeightUnit === 'px' ? state.lineHeight * size + 'px' : String(state.lineHeight),
      letterSpacing: state.letterSpacing + 'em',
      fontWeight: String(state.fontWeight),
      maxWidth: state.measure + 'px',
      fontFamily: state.fontFamily,
      textAlign: state.textAlign || 'left',
      wordBreak: state.wordBreak || 'normal',
      textSpacingTrim: state.spacingTrim || 'normal',
    });
    $('#lhLatin').textContent = `1.5 · 每行 65 · ${size}px`;
    $('#lhNow').textContent =
      `${state.lineHeight} · 每行 ${Math.round(state.measure / size)} · ${size}px`;
  }

  /* ---------- 报告 ---------- */

  function badge(text, level) {
    return el('span', 'badge ' + level, text);
  }

  /* 两块体检的计数攒在这儿：CSS 参数一份、标点一份。
     页面顶上那句总结要把两边合起来说，不然「这一页到底查出几个问题」
     得用户自己把两处加起来。 */
  const TALLY = { css: { fail: 0, warn: 0, pass: 0 }, text: { han: 0, issues: 0 } };

  function tabCount(node, text, level) {
    if (!node) return;
    node.textContent = text;
    node.className = level;
  }

  function updateTally() {
    const c = TALLY.css;
    const t = TALLY.text;

    tabCount($('#tabCssN'),
      c.fail ? c.fail + ' 要改' : (c.warn ? c.warn + ' 可改' : '全过'),
      c.fail ? 'fail' : (c.warn ? 'warn' : 'pass'));
    tabCount($('#tabTextN'),
      !t.han ? '未查' : (t.issues ? t.issues + ' 类' : '全过'),
      !t.han ? '' : (t.issues ? 'fail' : 'pass'));

    const lead = $('#repLead');
    if (!lead) return;
    const cssPart = c.fail ? `CSS 参数有 ${c.fail} 处要改`
      : (c.warn ? `CSS 参数没有硬伤，${c.warn} 处可以更好` : 'CSS 参数全过');
    const textPart = !t.han ? '标点还没查，切到另一栏粘一段中文进来'
      : (t.issues ? `标点有 ${t.issues} 类问题` : '标点全过');
    lead.textContent = cssPart + '；' + textPart + '。';
  }

  function renderReport() {
    const res = T.checkCss(state);
    const host = $('#report');
    host.textContent = '';

    const n = { fail: 0, warn: 0, pass: 0 };
    res.forEach((r) => { n[r.level]++; });
    TALLY.css = n;
    const sum = $('#sum');
    sum.textContent = '';
    if (n.fail) sum.appendChild(badge(n.fail + ' 处要改', 'fail'));
    if (n.warn) sum.appendChild(badge(n.warn + ' 处可以更好', 'warn'));
    sum.appendChild(badge(n.pass + ' 处没问题', 'pass'));

    for (const r of res) {
      const item = el('div', 'ty-item ' + r.level);
      const top = el('div', 'ty-top');
      top.appendChild(el('h4', null, r.title));
      top.appendChild(el('span', 'ty-found', r.found + '  →  ' + r.want));
      item.appendChild(top);
      item.appendChild(el('p', 'ty-why', r.why));
      if (r.fix && r.level !== 'pass') item.appendChild(el('pre', 'ty-fix', r.fix));
      host.appendChild(item);
    }

    updateTally();
  }

  /* ---------- 标点 ---------- */

  function renderText() {
    const res = T.checkText($('#textIn').value);
    const host = $('#textOut');
    host.textContent = '';
    // ⚠ 空输入时 checkText 返回的是个空数组，不是带 issues 的对象，
    // 直接读 .issues.length 会当场抛错。这两个默认值不能省。
    TALLY.text = {
      han: res.hanCount || 0,
      // 中英文之间没空格那条只报数不判对错，所以不算进「问题类数」里
      issues: res.issues ? res.issues.length : 0,
    };
    updateTally();
    if (!res.hanCount) {
      host.appendChild(el('p', 'wb-note', '粘一段中文进来，这里会列出标点上的问题。'));
      return;
    }

    const sum = el('div', 'ty-sum');
    sum.appendChild(badge(res.hanCount + ' 个汉字', 'pass'));
    if (res.issues.length) sum.appendChild(badge(res.issues.length + ' 类问题', 'fail'));
    else sum.appendChild(badge('标点没问题', 'pass'));
    host.appendChild(sum);

    const rep = el('div', 'ty-rep');
    for (const i of res.issues) {
      const item = el('div', 'ty-item fail');
      const top = el('div', 'ty-top');
      top.appendChild(el('h4', null, i.name));
      top.appendChild(el('span', 'ty-found', i.count + ' 处  →  ' + i.fix));
      item.appendChild(top);
      item.appendChild(el('p', 'ty-why', i.why));
      const sp = el('div', 'ty-samples');
      i.samples.forEach((s) => sp.appendChild(el('div', 'ty-sample', '…' + s + '…')));
      item.appendChild(sp);
      rep.appendChild(item);
    }
    if (res.mixedNoSpace) {
      const item = el('div', 'ty-item warn');
      const top = el('div', 'ty-top');
      top.appendChild(el('h4', null, '中英文之间没有空格'));
      top.appendChild(el('span', 'ty-found', res.mixedNoSpace + ' 处'));
      item.appendChild(top);
      item.appendChild(el('p', 'ty-why',
        '加不加空格是长期有争议的事，所以这里只报数，不判对错。'
        + '要点是整篇保持一致。一半加一半不加，比统一不加还难看。'
        + '如果决定加，用 CSS 的 text-autospace 或构建期处理，别手动敲，手动一定会漏。'));
      rep.appendChild(item);
    }
    host.appendChild(rep);
  }

  /* ---------- 导出 ---------- */

  function buildCss() {
    const s = state;
    const latin = 1.5;
    const derived = T.cjkLineHeight(latin);
    const cpl = Math.round(s.measure / s.fontSize);
    const lines = [
      '/* 中文正文排版。每个值的来历写在后面，改之前先看一眼。',
      '   由 design.azi36.com/tools/cjk-type/ 生成。 */',
      '',
      '.prose {',
      '  /* 西文字体排在前面：浏览器逐字回退，西文字体里没有汉字，',
      '     汉字自然落到后面的中文字体。反过来排，拉丁字母会被中文字体',
      '     自带的那套西文字形接管，通常不好看。 */',
      '  font-family: ' + s.fontFamily + ';',
      '',
      '  font-size: ' + s.fontSize + 'px;',
      '',
      '  /* 汉字字面约占 em 框的 ' + T.CJK_FACE + '，拉丁小写字母约占 ' + T.X_HEIGHT + '。',
      '     拉丁 ' + latin + ' 的行高留白是 ' + (latin - T.X_HEIGHT).toFixed(2) + ' em；',
      '     要让中文有同样宽裕的行间，得给到 ' + derived.toFixed(2) + '。不带单位，让子元素按自己的字号算。 */',
      '  line-height: ' + s.lineHeight + ';',
      '',
      '  /* 汉字是等宽方块，1 个字正好 1em，所以这里的数字就是每行字数。',
      '     拉丁字母宽度不定，只能用 ch 近似，中文这一点是白捡的便宜。 */',
      '  max-width: ' + cpl + 'em;   /* 每行约 ' + cpl + ' 字 */',
      '',
      '  font-weight: ' + s.fontWeight + ';',
    ];
    if (s.letterSpacing) {
      lines.push('  letter-spacing: ' + s.letterSpacing + 'em;'
        + (s.letterSpacing < 0 ? '   /* ⚠ 负字距会挤压汉字笔画，建议改成 0 */' : ''));
    }
    if (s.textAlign === 'justify') {
      lines.push('');
      lines.push('  /* 中文可以两端对齐：方块字一行本来就基本齐平，微调量很小。',
        '     拉丁忌讳 justify 是因为要拉大词间距，容易出贯穿段落的白河。 */',
        '  text-align: justify;');
    }
    lines.push('');
    lines.push('  /* 全角标点各占一个整字宽，但墨迹通常只占一半，连着出现会留大片空洞。',
      '     渐进增强：不支持的浏览器忽略，没有副作用。 */',
      '  text-spacing-trim: space-first;');
    lines.push('');
    lines.push('  /* 汉字本来就能任意断行，不需要 break-all，那会把夹在中间的',
      '     英文单词和网址拦腰切断。真正要防的是超长不断词撑破容器。 */',
      '  overflow-wrap: anywhere;',
      '  word-break: normal;');
    lines.push('}');
    lines.push('');
    lines.push('/* 深色模式下不要再调细字重：亮字压暗底会产生光晕，把汉字的细笔画吃掉。 */');
    lines.push(':root[data-theme="dark"] .prose { font-weight: ' + Math.max(400, s.fontWeight) + '; }');
    lines.push('@media (prefers-color-scheme: dark) {');
    lines.push('  :root:not([data-theme="light"]) .prose { font-weight: ' + Math.max(400, s.fontWeight) + '; }');
    lines.push('}');
    return lines.join('\n');
  }

  /* ---------- 总渲染 ---------- */

  function render() {
    for (const r of RANGES) {
      const v = state[r.key];
      $('#v-' + r.key).textContent = (r.key === 'measure'
        ? v + 'px（每行约 ' + Math.round(v / state.fontSize) + ' 字）'
        : v + r.unit);
    }
    renderPreview();
    renderReport();
    const css = buildCss();
    $('#cssOut').textContent = css;
    // 代码框限了高，行数就得写出来，不然看不出这一份是长还是短
    if ($('#cssLines')) $('#cssLines').textContent = '共 ' + css.split('\n').length + ' 行';
  }

  /* 报告分两栏切着看。切换只动 hidden 和 aria-selected，
     两栏的内容一直都是最新的（各自的 render 一直在跑），
     所以切过去不用等重算，顶上那句总结也永远是两边合起来的。 */
  function initTabs() {
    const tabs = Array.from(document.querySelectorAll('.ty-tab'));
    if (!tabs.length) return;
    tabs.forEach((t) => {
      t.addEventListener('click', () => {
        tabs.forEach((other) => {
          const on = other === t;
          other.setAttribute('aria-selected', String(on));
          const pane = document.getElementById(other.dataset.pane);
          if (pane) pane.hidden = !on;
        });
      });
    });
  }

  function init() {
    buildCtrls();
    syncCtrls();
    initTabs();
    $('#textIn').value = SAMPLE_TEXT;
    $('#textIn').addEventListener('input', renderText);
    $('#copyCss').addEventListener('click', () => {
      const msg = $('#copyMsg');
      const done = () => { msg.textContent = '复制好了'; setTimeout(() => { msg.textContent = ''; }, 1600); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(buildCss()).then(done, () => { msg.textContent = '复制失败，手动选一下'; });
      } else {
        msg.textContent = '这个浏览器不给复制，手动选一下';
      }
    });
    render();
    renderText();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
