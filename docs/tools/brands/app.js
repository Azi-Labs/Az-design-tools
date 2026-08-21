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
      const src = el('a', 'bc-btn', '看源文件');
      src.href = d.source;
      src.target = '_blank';
      src.rel = 'noopener';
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
  }

  function fact(k, v) {
    const d = el('div', 'bc-fact');
    d.appendChild(el('span', null, k));
    d.appendChild(el('code', null, v));
    return d;
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest ? e.target.closest('.bs') : null;
    if (!b || !b.dataset.copy) return;
    copy(b.dataset.copy, b.querySelector('.bs-hex'), '已复制 ✓');
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
  else render();
})();
