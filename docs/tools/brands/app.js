/* ============================================
   中国设计体系色板 · 界面
   色值来自 data.js（由 tools/fetch-brands.mjs 从各家源文件生成）。
   这一页跟别的"品牌色速查"不一样的地方：每个色都当场跑一遍对比度，
   直接告诉你该配白字还是黑字 —— 用的是跟配色工作台同一套引擎。
   ============================================ */

(function () {
  'use strict';

  const C = window.AzColor;
  const DATA = window.AzBrands;
  if (!C || !DATA) return;

  const el = (tag, cls, txt) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt != null) n.textContent = txt;
    return n;
  };

  /* 一个色该配白字还是黑字，以及配上之后够不够格。
     这是这一页真正在回答的问题 —— 光给个 hex，用的人还得自己再去别处校一遍。 */
  function textOn(bgHex) {
    const bg = C.parseHex(bgHex);
    const white = C.apcaLc([255, 255, 255], bg);
    const black = C.apcaLc([0, 0, 0], bg);
    const useWhite = Math.abs(white) >= Math.abs(black);
    const lc = useWhite ? white : black;
    const fg = useWhite ? [255, 255, 255] : [0, 0, 0];
    return {
      hex: useWhite ? '#ffffff' : '#000000',
      label: useWhite ? '白字' : '黑字',
      lc: lc,
      ratio: C.wcagRatio(fg, bg),
      // 按钮上的字属于正文级：WCAG 4.5、APCA 75
      ok: C.wcagRatio(fg, bg) >= 4.5 && Math.abs(lc) >= 75,
    };
  }

  function copy(text, btn, okText) {
    const old = btn.dataset.old || btn.textContent;
    btn.dataset.old = old;
    const done = () => {
      btn.textContent = okText;
      clearTimeout(btn._t);
      btn._t = setTimeout(() => { btn.textContent = btn.dataset.old; }, 1400);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else fallback();

    function fallback() {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { /* 复制不了就算了 */ }
      document.body.removeChild(ta);
    }
  }

  function swatch(hex, label, big) {
    const b = el('button', 'bs' + (big ? ' bs-big' : ''));
    b.type = 'button';
    b.style.background = hex;
    b.dataset.copy = hex;
    b.title = '点一下复制 ' + hex;

    const t = textOn(hex);
    b.style.color = t.hex;
    if (label) b.appendChild(el('span', 'bs-label', label));
    b.appendChild(el('span', 'bs-hex', hex));
    return b;
  }

  function render() {
    const host = document.getElementById('list');
    host.textContent = '';

    DATA.forEach((d) => {
      const card = el('article', 'bcard');
      card.id = 'b-' + d.id;

      // —— 头 ——
      const head = el('div', 'bc-head');
      const title = el('div', 'bc-title');
      title.appendChild(el('h2', null, d.name));
      title.appendChild(el('span', 'bc-owner', d.owner));
      head.appendChild(title);
      head.appendChild(el('p', 'bc-note', d.note));
      card.appendChild(head);

      // —— 主色 ——
      const main = el('div', 'bc-main');
      main.appendChild(swatch(d.primary, '主色', true));

      const facts = el('div', 'bc-facts');
      const o = C.rgbToOklch(C.parseHex(d.primary));
      facts.appendChild(fact('OKLCH', `${o.l.toFixed(3)} ${o.c.toFixed(3)} ${o.h.toFixed(1)}°`));

      const t = textOn(d.primary);
      const verdict = el('div', 'bc-verdict');
      verdict.appendChild(el('span', 'bc-vlabel', '这个色上该放'));
      const chip = el('span', 'bc-chip' + (t.ok ? ' good' : ' warn'));
      chip.style.background = d.primary;
      chip.style.color = t.hex;
      chip.textContent = t.label;
      verdict.appendChild(chip);
      verdict.appendChild(el('span', 'bc-vnum', `${t.ratio.toFixed(2)}:1 · Lc ${Math.round(t.lc)}`));
      verdict.appendChild(el('span', 'bc-vsay', t.ok ? '按钮上放正文级的字够用' : '按正文级还差一点，放大字或加粗才稳'));
      facts.appendChild(verdict);

      const acts = el('div', 'bc-acts');
      const go = el('a', 'bc-btn primary', '拿去配色工作台');
      go.href = '../contrast/?c=' + d.primary.slice(1);
      acts.appendChild(go);
      // 仍然是个真链接：中键、Ctrl+点、右键复制地址都照旧，
      // 只有普通左键被接管，改成在页内弹出（见下面的源文件查看器）。
      const src = el('a', 'bc-btn', '看源文件');
      src.href = d.source;
      src.target = '_blank';
      src.rel = 'noopener';
      src.dataset.src = d.id;
      src.title = '在页内看，并高亮出这几个色值所在的行';
      acts.appendChild(src);
      const site = el('a', 'bc-btn', '官网');
      site.href = d.site;
      site.target = '_blank';
      site.rel = 'noopener';
      acts.appendChild(site);
      facts.appendChild(acts);

      main.appendChild(facts);
      card.appendChild(main);

      // —— 色阶 ——
      if (d.ramp) {
        card.appendChild(el('h3', 'bc-sub', '官方色阶'));
        const ramp = el('div', 'bc-ramp');
        d.ramp.forEach((hex, i) => {
          const n = i + (d.rampBase == null ? 0 : d.rampBase);
          const s = swatch(hex, String(n));
          if (hex === d.primary) s.classList.add('is-primary');
          ramp.appendChild(s);
        });
        card.appendChild(ramp);
      }

      // —— 语义色 ——
      if (d.semantic) {
        card.appendChild(el('h3', 'bc-sub', '语义色'));
        const row = el('div', 'bc-sem');
        Object.keys(d.semantic).forEach((k) => row.appendChild(swatch(d.semantic[k], k)));
        card.appendChild(row);
      }

      card.appendChild(el('p', 'bc-checked', '色值取自源文件，核对于 ' + d.checked));
      host.appendChild(card);
    });

    // 顶部小结
    const sum = document.getElementById('summary');
    const withRamp = DATA.filter((d) => d.ramp).length;
    sum.textContent = `收录 ${DATA.length} 套，其中 ${withRamp} 套带完整官方色阶。每条都能点到出处。`;

    // 顺手算出来的一个结论。它是当场统计的，不是写死的文案 ——
    // 哪天哪家把主色调深了，这句话会自己改口。
    const notOk = DATA.filter((d) => !textOn(d.primary).ok);
    const finding = document.getElementById('finding');
    finding.textContent = notOk.length
      ? `顺带一提：${DATA.length} 套里有 ${notOk.length} 套（${notOk.map((d) => d.name).join('、')}）的主色，`
        + '按正文级标准配字都还差一点 —— 按钮上那行小字如果是常规字重，是过不了 WCAG AA 的。'
      : '这批主色配字全部达到正文级标准。';

    renderNav();
  }

  /* ---------- 快速跳转 ----------
     一进来八张卡糊在一起，想找某一家只能自己翻。这一条按 data.js 的顺序生成，
     加了新条目自动多一格，不用回来改。

     高亮判定跟文章页目录同一套：取"最后一张已经滚过顶线的卡"，
     不是"哪张卡在视野里"。一张卡比一屏高的时候视野里可能一张完整的都没有，
     按后者判会整段丢掉高亮。 */

  function renderNav() {
    const nav = document.getElementById('bnav');
    if (!nav) return;
    nav.textContent = '';
    nav.appendChild(el('span', 'bnav-lbl', '跳到'));

    const links = DATA.map((d) => {
      const a = el('a');
      a.href = '#b-' + d.id;
      const dot = el('i');
      dot.style.background = d.primary;
      a.appendChild(dot);
      a.appendChild(document.createTextNode(d.name));
      nav.appendChild(a);
      return a;
    });

    const cards = DATA.map((d) => document.getElementById('b-' + d.id));

    function update() {
      let idx = -1;
      for (let i = 0; i < cards.length; i++) {
        if (cards[i] && cards[i].getBoundingClientRect().top <= 130) idx = i;
      }
      links.forEach((a, i) => a.classList.toggle('on', i === idx));
    }

    let waiting = false;
    window.addEventListener('scroll', () => {
      if (waiting) return;
      waiting = true;
      const raf = window.requestAnimationFrame || ((f) => setTimeout(f, 16));
      raf(() => { waiting = false; update(); });
    }, { passive: true });
    update();
  }

  function fact(k, v) {
    const d = el('div', 'bc-fact');
    d.appendChild(el('span', null, k));
    d.appendChild(el('code', null, v));
    return d;
  }

  /* ============================================
     源文件查看器

     这一页的立场是「每条都能点到出处」，可原来的做法是把人踢去一个新标签，
     那边是几千行没有高亮的纯文本，用的人还得自己搜那一行色值，看完再点回来。
     出处是给人核对的，核对的动作就该留在这一页里。

     所以默认不铺全文，只展开命中色值的那几段（前后各留 3 行），
     命中行加底色并在行尾摆一个真实色块 —— 「哪一行是它」不用再自己找。
     全文随时能展开，原文件链接也一直在，页面只是省掉了「自己搜一遍」这一步。

     文件是浏览器直接从上游取的，本站不转发；取不到就退回原来的做法。
     ============================================ */

  const SRC_CTX = 3;          // 命中行前后各留几行
  const SRC_MAX = 4000;       // 全文最多铺多少行，再多浏览器会卡
  const srcCache = new Map(); // 同一个文件在一次会话里只取一次

  const M = {
    root: document.getElementById('srcModal'),
    title: document.getElementById('srcTitle'),
    path: document.getElementById('srcPath'),
    stat: document.getElementById('srcStat'),
    body: document.getElementById('srcBody'),
    all: document.getElementById('srcAll'),
    copy: document.getElementById('srcCopy'),
    open: document.getElementById('srcOpen'),
  };
  const hasModal = Object.keys(M).every((k) => M[k]);

  let cur = null;      // 当前这张卡的数据
  let curText = '';    // 当前文件全文
  let showAll = false; // 是不是铺了全文
  let lastFocus = null;

  /* 这张卡声称的所有色值：主色、色阶、语义色。

     命中判定不能只找 hex：Semi 的源文件整份写成 `--semi-blue-5: 0,100,250;`，
     只认 hex 的话这一家会一行都对不上，页面只好摊开全文说「没找到」，
     可色值分明就在那儿。所以每个色再配一条 r,g,b 的正则，
     两头都卡住数字边界，免得 1234,245,2550 这种也算数。 */
  function probesOf(d) {
    const list = [d.primary];
    if (d.ramp) list.push.apply(list, d.ramp);
    if (d.semantic) list.push.apply(list, Object.keys(d.semantic).map((k) => d.semantic[k]));
    return Array.from(new Set(list.map((h) => h.toLowerCase()))).map((hex) => {
      const rgb = C.parseHex(hex);
      return {
        hex: hex,
        re: new RegExp('(?:^|[^\\d.])' + rgb[0] + '\\s*,\\s*' + rgb[1] + '\\s*,\\s*' + rgb[2] + '(?![\\d.])'),
      };
    });
  }

  function codeLine(n, text, hex) {
    const row = el('div', 'cl' + (hex ? ' hit' : ''));
    row.appendChild(el('span', 'cl-n', String(n)));
    row.appendChild(el('span', 'cl-t', text));
    if (hex) {
      const dot = el('span', 'cl-dot');
      dot.style.background = hex;
      dot.title = hex;
      row.appendChild(dot);
    }
    return row;
  }

  function renderCode() {
    const lines = curText.replace(/\r\n?/g, '\n').split('\n');
    const probes = probesOf(cur);
    const hit = lines.map((ln) => {
      const low = ln.toLowerCase();
      for (let i = 0; i < probes.length; i++) {
        if (low.indexOf(probes[i].hex) > -1 || probes[i].re.test(low)) return probes[i].hex;
      }
      return null;
    });
    const hits = hit.filter(Boolean).length;

    // 一行都没命中，多半是色值由变量拼出来的，那就老老实实铺全文，别装作找到了
    const full = showAll || hits === 0;
    const keep = lines.map(() => full);
    if (!full) {
      hit.forEach((h, i) => {
        if (!h) return;
        for (let j = Math.max(0, i - SRC_CTX); j <= Math.min(lines.length - 1, i + SRC_CTX); j++) keep[j] = true;
      });
    }

    const code = el('div', 'srcm-code');
    let firstHit = null;
    let shown = 0;
    for (let i = 0; i < lines.length; i++) {
      if (!keep[i]) {
        let j = i;
        while (j < lines.length && !keep[j]) j++;
        const gap = el('button', 'cl-gap', `⋯ 中间 ${j - i} 行，点开看完整文件`);
        gap.type = 'button';
        gap.addEventListener('click', () => { showAll = true; renderCode(); });
        code.appendChild(gap);
        i = j - 1;
        continue;
      }
      if (shown >= SRC_MAX) {
        code.appendChild(el('div', 'srcm-msg', `文件太长，这里只铺了前 ${SRC_MAX} 行。余下的点右上角「原文件」看。`));
        break;
      }
      const row = codeLine(i + 1, lines[i], hit[i]);
      if (hit[i] && !firstHit) firstHit = row;
      code.appendChild(row);
      shown++;
    }

    M.body.textContent = '';
    M.body.appendChild(code);
    M.stat.textContent = hits
      ? `共 ${lines.length} 行，命中 ${hits} 行`
      : `共 ${lines.length} 行。没找到这些色值的字面写法，可能是由变量算出来的`;
    M.all.textContent = full ? '只看命中的段落' : '看完整文件';
    M.all.disabled = hits === 0;
    if (firstHit) M.body.scrollTop = Math.max(0, firstHit.offsetTop - 60);
  }

  function message(html) {
    M.body.textContent = '';
    M.body.appendChild(html);
  }

  function openSource(d) {
    cur = d;
    curText = '';
    showAll = false;
    lastFocus = document.activeElement;

    M.title.textContent = d.name + ' 的源文件';
    M.path.textContent = d.source;
    M.open.href = d.source;
    M.all.disabled = true;
    M.copy.disabled = true;
    M.stat.textContent = '正在取文件…';
    M.body.textContent = '';
    M.root.hidden = false;
    document.documentElement.style.overflow = 'hidden';
    M.root.querySelector('.srcm-x').focus();

    fetchSource(d.source).then((text) => {
      if (cur !== d) return;               // 期间换了一张卡，这次结果作废
      curText = text;
      M.copy.disabled = false;
      renderCode();
    }, (err) => {
      if (cur !== d) return;
      M.stat.textContent = '取不到文件';
      const p = el('p', 'srcm-msg', '这个文件没能取下来（' + err.message + '）。'
        + '上游可能限流或改了路径，也可能是浏览器拦了跨域请求。');
      const a = el('a', null, '直接打开原文件 ↗');
      a.href = d.source;
      a.target = '_blank';
      a.rel = 'noopener';
      p.appendChild(document.createTextNode(' '));
      p.appendChild(a);
      message(p);
    });
  }

  function fetchSource(url) {
    if (srcCache.has(url)) return Promise.resolve(srcCache.get(url));
    if (!window.fetch) return Promise.reject(new Error('这个浏览器不支持 fetch'));
    return window.fetch(url).then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }).then((t) => {
      srcCache.set(url, t);
      return t;
    });
  }

  function closeSource() {
    if (!hasModal || M.root.hidden) return;
    M.root.hidden = true;
    cur = null;
    document.documentElement.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  if (hasModal) {
    M.all.addEventListener('click', () => { showAll = !showAll; renderCode(); });
    M.copy.addEventListener('click', (e) => copy(curText, e.currentTarget, '已复制 ✓'));
    M.root.addEventListener('click', (e) => { if (e.target.hasAttribute('data-close')) closeSource(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSource(); });
  }

  document.addEventListener('click', (e) => {
    const t = e.target.closest ? e.target : null;
    if (!t) return;

    const b = t.closest('.bs');
    if (b && b.dataset.copy) { copy(b.dataset.copy, b.querySelector('.bs-hex'), '已复制 ✓'); return; }

    // 带修饰键的点击留给浏览器：新标签、新窗口、下载，都还是原来的行为
    const link = t.closest('a[data-src]');
    if (!link || !hasModal) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const d = DATA.filter((x) => x.id === link.dataset.src)[0];
    if (!d) return;
    e.preventDefault();
    openSource(d);
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
  else render();
})();
