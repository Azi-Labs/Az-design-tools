/* ============================================
   文章里的活演示
   跟工作台共用同一个颜色引擎（color.js），文章里出现的每个数字
   都是当场算的，不是写死在 HTML 里的截图数字。
   ============================================ */

(function () {
  'use strict';

  const C = window.AzColor;
  if (!C) return;

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  /* 已知相对亮度，反推那个灰。
     直接用引擎的 relLuminance 二分，而不是自己再写一遍 gamma 解码 ——
     两份 gamma 实现迟早会对不上，到时候文章里的数字跟工具里的对不上就麻烦了。 */
  function greyForLuminance(target) {
    let lo = 0, hi = 255;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (C.relLuminance([mid, mid, mid]) < target) lo = mid; else hi = mid;
    }
    const v = Math.round((lo + hi) / 2);
    return [v, v, v];
  }

  const fmtLc = (lc) => (lc > 0 ? '+' : '') + lc.toFixed(1);

  /* ---------- 演示一：同一个 WCAG 比值，两种极性 ----------
     滑杆调的是「WCAG 比值」本身。左右两边按这个比值反推出各自的灰，
     所以两边的比值永远相等 —— 相等是构造出来的，不是巧合。
     然后把 APCA 的 Lc 摆出来，差距一目了然。 */

  function initPolarity(root) {
    const slider = $('input[type="range"]', root);
    const out = $('output', root);
    const light = $('[data-cell="light"]', root);
    const dark = $('[data-cell="dark"]', root);

    function paint() {
      const ratio = parseFloat(slider.value);
      out.textContent = ratio.toFixed(2) + ':1';

      // 白底(Y=1)：ratio = 1.05 / (Y + 0.05)
      const yOnWhite = 1.05 / ratio - 0.05;
      // 黑底(Y=0)：ratio = (Y + 0.05) / 0.05
      const yOnBlack = 0.05 * ratio - 0.05;

      fill(light, greyForLuminance(Math.max(0, yOnWhite)), [255, 255, 255]);
      fill(dark, greyForLuminance(Math.min(1, yOnBlack)), [0, 0, 0]);
    }

    function fill(cell, fg, bg) {
      const body = $('[data-body]', cell);
      const nums = $('[data-nums]', cell);
      body.style.color = C.toHex(fg);
      cell.style.background = C.toHex(bg);
      cell.style.borderColor = C.toHex(bg);

      const ratio = C.wcagRatio(fg, bg);
      const lc = C.apcaLc(fg, bg);
      const v = C.apcaVerdict(lc);
      nums.textContent = '';
      nums.appendChild(num('WCAG', ratio.toFixed(2) + ':1'));
      nums.appendChild(num('APCA', 'Lc ' + fmtLc(lc)));
      nums.appendChild(num('', v.note));
      nums.appendChild(num('色值', C.toHex(fg)));
    }

    function num(label, value) {
      const s = document.createElement('span');
      s.className = 'demo-num';
      if (label) s.appendChild(document.createTextNode(label + ' '));
      const b = document.createElement('b');
      b.textContent = value;
      s.appendChild(b);
      return s;
    }

    slider.addEventListener('input', paint);
    paint();
  }

  /* ---------- 演示二：同样的 Lc，中文先糊 ----------
     滑杆调的是 APCA 的 Lc 目标，两边用同一个颜色，只是一个是汉字一个是拉丁。
     「眯眼」按钮加一点模糊，粗略模拟低分辨率屏和裸眼近视的效果 ——
     它不是精确的视觉模型，只是让笔画糊在一起这件事看得见。 */

  function initCjk(root) {
    const slider = $('input[type="range"]', root);
    const out = $('output', root);
    const toggle = $('.demo-toggle', root);
    const stage = $('[data-stage]', root);
    const bgHex = '#ffffff';

    function paint() {
      const want = parseFloat(slider.value);
      out.textContent = 'Lc ' + want.toFixed(0);

      // 在灰阶上找出最贴近目标 Lc 的那个灰
      let best = [0, 0, 0], bestD = Infinity;
      for (let v = 0; v <= 255; v++) {
        const d = Math.abs(Math.abs(C.apcaLc([v, v, v], C.parseHex(bgHex))) - want);
        if (d < bestD) { bestD = d; best = [v, v, v]; }
      }
      const hex = C.toHex(best);
      stage.style.color = hex;
      $('[data-hex]', root).textContent = hex;
      $('[data-ratio]', root).textContent = C.wcagRatio(best, C.parseHex(bgHex)).toFixed(2) + ':1';

      const wv = C.wcagVerdict(C.wcagRatio(best, C.parseHex(bgHex)));
      $('[data-wcag]', root).textContent = wv.label;
    }

    toggle.addEventListener('click', () => {
      const on = toggle.getAttribute('aria-pressed') === 'true';
      toggle.setAttribute('aria-pressed', String(!on));
      stage.classList.toggle('on', !on);
    });

    slider.addEventListener('input', paint);
    paint();
  }

  /* ---------- 右栏目录 + 阅读进度 ----------
     目录从正文的 h2 / h3 现扫，不手写在 HTML 里：手写的那份迟早跟正文对不上。

     高亮判定用"最后一个已经滚过顶部线的标题"，不是"哪个标题正在视野里"。
     这一步是踩出来的：一节比一屏长的时候，屏幕里一个标题都没有，
     按"在视野里"判会整段没有高亮，读者反而以为目录坏了。

     进度按正文本身算，不按整页：页脚和文末推荐不该算进"读完了"。 */

  function initAside() {
    const nav = document.querySelector('[data-toc]');
    const body = document.querySelector('.post-body');
    if (!nav || !body) return;

    const heads = $$('h2, h3', body);
    const links = heads.map((h, i) => {
      if (!h.id) h.id = 'sec-' + (i + 1);
      const a = document.createElement('a');
      a.className = 'pa-item' + (h.tagName === 'H3' ? ' sub' : '');
      a.href = '#' + h.id;
      a.textContent = h.textContent;
      nav.appendChild(a);
      return a;
    });

    // 目录盒子在 HTML 里是收着的：脚本没跑起来时，宁可没有这一栏，
    // 也别摆一个空壳子在那儿。
    const box = nav.parentNode;
    if (heads.length && box) box.hidden = false;

    const bar = document.querySelector('[data-progress-bar]');
    const pct = document.querySelector('[data-progress]');

    function update() {
      let idx = -1;
      for (let i = 0; i < heads.length; i++) {
        if (heads[i].getBoundingClientRect().top <= 96) idx = i;
      }
      links.forEach((a, i) => a.classList.toggle('on', i === idx));

      const vh = window.innerHeight || 800;
      const top = body.getBoundingClientRect().top;          // 正文顶相对视口
      const span = body.offsetHeight - vh * 0.5;             // 正文最后半屏算读完
      const read = span > 0 ? (vh * 0.5 - top) / span : 1;
      const p = Math.max(0, Math.min(1, read));
      if (bar) bar.style.width = (p * 100).toFixed(1) + '%';
      if (pct) pct.textContent = Math.round(p * 100) + '%';
    }

    let waiting = false;
    function onScroll() {
      if (waiting) return;
      waiting = true;
      const raf = window.requestAnimationFrame || ((f) => setTimeout(f, 16));
      raf(() => { waiting = false; update(); });
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    update();
  }

  /* ---------- 挂载 ---------- */

  const KINDS = { polarity: initPolarity, cjk: initCjk };

  function boot() {
    $$('[data-demo]').forEach((root) => {
      const fn = KINDS[root.dataset.demo];
      if (fn) fn(root);
    });
    initAside();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
