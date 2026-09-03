/* 色板页 + 数据文件的检查。
   这一页的全部价值在于"数字可核对"，所以测的重点是：
   数据本身合法、页面上的结论跟引擎算的一致、写死在首页的那几个数没有过期。 */

import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DOCS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs');

let fails = 0;
const ok = (name, cond, extra) => {
  if (!cond) fails++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${extra ? ' — ' + extra : ''}`);
};

function load(rel, scripts) {
  const html = fs.readFileSync(path.join(DOCS, rel, 'index.html'), 'utf8');
  const errors = [];
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://design.azi36.com/' + rel + '/' });
  const w = dom.window;
  w.addEventListener('error', (e) => errors.push(e.message));
  for (const f of scripts) {
    try { w.eval(fs.readFileSync(path.join(DOCS, f), 'utf8')); }
    catch (e) { errors.push(`${f}: ${e.message}`); }
  }
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  return { w, errors, $: (s) => w.document.querySelector(s), $$: (s) => Array.from(w.document.querySelectorAll(s)) };
}

/* ---------- 数据文件本身 ---------- */

console.log('\ndata.js');
const raw = fs.readFileSync(path.join(DOCS, 'tools/brands/data.js'), 'utf8');
const box = {};
new Function('window', raw)(box);
const DATA = box.AzBrands;

ok('能解析出数组', Array.isArray(DATA) && DATA.length > 0, `${DATA && DATA.length} 条`);
ok('文件标注了是生成的、别手改', /别手改|fetch-brands\.mjs/.test(raw));

const HEX = /^#[0-9a-f]{6}$/;
for (const d of DATA) {
  const fields = ['id', 'name', 'owner', 'note', 'site', 'source', 'checked', 'primary'];
  ok(`${d.name}：字段齐全`, fields.every((f) => d[f]), fields.filter((f) => !d[f]).join(','));
  ok(`${d.name}：主色是合法小写 hex`, HEX.test(d.primary), d.primary);
  ok(`${d.name}：出处是可点的 http 链接`, /^https?:\/\//.test(d.source), d.source);
  ok(`${d.name}：核对日期像个日期`, /^\d{4}-\d{2}-\d{2}$/.test(d.checked), d.checked);
  if (d.ramp) {
    ok(`${d.name}：色阶全是合法 hex`, d.ramp.every((h) => HEX.test(h)));
    ok(`${d.name}：主色确实在自己的色阶里`, d.ramp.includes(d.primary), d.primary + ' / ' + d.ramp.join(' '));
  }
  if (d.semantic) {
    ok(`${d.name}：语义色全是合法 hex`, Object.values(d.semantic).every((h) => HEX.test(h)));
  }
}
ok('没有重名的 id', new Set(DATA.map((d) => d.id)).size === DATA.length);

/* jsdom 会把 style.background 里的 hex 存成 rgb()，比对前先换算 */
const hexToRgbStr = (hex) =>
  `rgb(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)})`;

/* ---------- 页面 ---------- */

console.log('\ntools/brands 页面');
{
  const { w, errors, $, $$ } = load('tools/brands', ['tools/contrast/color.js', 'tools/brands/data.js', 'tools/brands/app.js']);
  const C = w.AzColor;
  ok('脚本没抛错', errors.length === 0, errors.join(' | '));
  ok(`渲染出 ${DATA.length} 张卡`, $$('.bcard').length === DATA.length, String($$('.bcard').length));
  ok('小结已填', /收录 \d+ 套/.test($('#summary').textContent), $('#summary').textContent);
  ok('每张卡都有出处链接', $$('.bcard').every((c) => Array.from(c.querySelectorAll('a')).some((a) => /^https?:/.test(a.href))));

  // 页面上那句「该配白字还是黑字」必须跟引擎算的一致
  const cards = $$('.bcard');
  DATA.forEach((d, i) => {
    const bg = C.parseHex(d.primary);
    const wl = C.apcaLc([255, 255, 255], bg), bl = C.apcaLc([0, 0, 0], bg);
    const useWhite = Math.abs(wl) >= Math.abs(bl);
    const want = useWhite ? '白字' : '黑字';
    const chip = cards[i].querySelector('.bc-chip');
    ok(`${d.name}：结论「${want}」与引擎一致`, chip && chip.textContent === want, chip && chip.textContent);

    const fg = useWhite ? [255, 255, 255] : [0, 0, 0];
    const r = C.wcagRatio(fg, bg);
    const shown = cards[i].querySelector('.bc-vnum').textContent;
    ok(`${d.name}：显示的比值 ${r.toFixed(2)}:1 属实`, shown.indexOf(r.toFixed(2)) === 0, shown);
  });

  /* 快速跳转：一条也不能少，锚点必须真跳得到卡上 */
  const chips = $$('#bnav a');
  ok(`跳转栏有 ${DATA.length} 格`, chips.length === DATA.length, String(chips.length));
  ok('每格都指到一张真实存在的卡',
     chips.every((a, i) => a.getAttribute('href') === '#b-' + DATA[i].id && !!$('#b-' + DATA[i].id)));
  ok('每格的名字跟卡上的一致', chips.every((a, i) => a.textContent === DATA[i].name));
  ok('每格前面摆的是那一家的主色',
     chips.every((a, i) => a.querySelector('i').style.background.replace(/\s/g, '')
       === hexToRgbStr(DATA[i].primary)),
     chips[0].querySelector('i').style.background);

  // 「拿去工作台」的链接得带得动主色
  const go = $('.bc-btn.primary');
  ok('第一张卡的「拿去工作台」带上了主色参数', go.getAttribute('href') === '../contrast/?c=' + DATA[0].primary.slice(1), go.getAttribute('href'));

  // 那句自动统计的结论，数量要对得上
  const notOk = DATA.filter((d) => {
    const bg = C.parseHex(d.primary);
    const wl = C.apcaLc([255, 255, 255], bg), bl = C.apcaLc([0, 0, 0], bg);
    const useWhite = Math.abs(wl) >= Math.abs(bl);
    const fg = useWhite ? [255, 255, 255] : [0, 0, 0];
    return !(C.wcagRatio(fg, bg) >= 4.5 && Math.abs(useWhite ? wl : bl) >= 75);
  });
  const finding = $('#finding').textContent;
  ok(`「有 ${notOk.length} 套差一点」这句是统计出来的，数量对得上`,
     notOk.length === 0 ? /全部达到/.test(finding) : finding.includes(`有 ${notOk.length} 套`), finding);
}

/* ---------- 源文件查看器 ----------
   这一页的卖点是「每条都能点到出处」，所以「点开能看到那一行」这件事得真跑一遍：
   文件用假的（真去取上游会让测试依赖网络），但命中判定、行号、色块、
   ESC 关闭这些都是页面自己的逻辑。 */

console.log('\n源文件查看器');
{
  const first = DATA[0];
  const FAKE = [
    '// 这是一个假的源文件，只给测试用',
    'const blue = {',
    '  6: ' + first.primary.toUpperCase() + ',',   // 故意写成大写：命中判定不该挑大小写
    '};',
    'const unrelated = 1;',
    'const noise = 2;',
    'const filler = 3;',
    'const tail = 4;',
  ].join('\n');

  const html = fs.readFileSync(path.join(DOCS, 'tools/brands/index.html'), 'utf8');
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://design.azi36.com/tools/brands/' });
  const w = dom.window;
  const errors = [];
  let asked = null;
  w.addEventListener('error', (e) => errors.push(e.message));
  w.fetch = (url) => { asked = url; return Promise.resolve({ ok: true, text: () => Promise.resolve(FAKE) }); };
  for (const f of ['tools/contrast/color.js', 'tools/brands/data.js', 'tools/brands/app.js']) w.eval(fs.readFileSync(path.join(DOCS, f), 'utf8'));
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));

  const $ = (s) => w.document.querySelector(s);
  const $$ = (s) => Array.from(w.document.querySelectorAll(s));

  ok('弹窗默认是关着的', $('#srcModal').hidden);

  const link = $('a[data-src]');
  ok('「看源文件」仍然是个真链接，href 指着出处', link && link.getAttribute('href') === first.source, link && link.getAttribute('href'));

  // Ctrl+点：交回浏览器，弹窗不该开
  link.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
  ok('Ctrl+点不接管，仍然走原来的新标签', $('#srcModal').hidden);

  const plain = new w.MouseEvent('click', { bubbles: true, cancelable: true });
  link.dispatchEvent(plain);
  ok('普通左键被接管（阻止了跳转）', plain.defaultPrevented);
  ok('弹窗开了', !$('#srcModal').hidden);
  ok('标题和路径都填上了', $('#srcTitle').textContent.includes(first.name) && $('#srcPath').textContent === first.source);
  ok('确实去取了那个文件', asked === first.source, asked);

  await new Promise((r) => setTimeout(r, 0));

  const rows = $$('#srcBody .cl');
  const hits = $$('#srcBody .cl.hit');
  ok('渲染出了代码行', rows.length > 0, String(rows.length));
  ok('命中一行（大写写法也算）', hits.length === 1, String(hits.length));
  ok('命中的是第 3 行', hits[0] && hits[0].querySelector('.cl-n').textContent === '3', hits[0] && hits[0].querySelector('.cl-n').textContent);
  ok('命中行尾摆了真实色块', hits[0] && hits[0].querySelector('.cl-dot').title === first.primary, hits[0] && hits[0].querySelector('.cl-dot').title);
  ok('统计写了总行数和命中数', /共 8 行，命中 1 行/.test($('#srcStat').textContent), $('#srcStat').textContent);

  // 默认只展开命中那一段：命中第 3 行，前后各 3 行就是 1..6，尾部两行折起来
  ok('默认没铺全文，尾部两行折起来了',
     rows.length === 6 && $$('#srcBody .cl-gap').length === 1 && /中间 2 行/.test($('#srcBody .cl-gap').textContent),
     rows.length + ' 行 / ' + ($('#srcBody .cl-gap') || {}).textContent);
  $('#srcAll').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok('点「看完整文件」铺开全部 8 行', $$('#srcBody .cl').length === 8, String($$('#srcBody .cl').length));

  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  ok('ESC 关掉弹窗', $('#srcModal').hidden);
  ok('关掉后页面滚动恢复', w.document.documentElement.style.overflow === '');
  ok('全程没抛错', errors.length === 0, errors.join(' | '));
}

/* Semi 的源文件整份写成 `--semi-blue-5: 0,100,250;`，只认 hex 会一行都对不上。
   这一条盯着 r,g,b 那种写法也得认，顺便盯着数字边界别放宽。 */
{
  const semi = DATA.filter((d) => d.id === 'semi')[0] || DATA[0];
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(semi.primary.slice(i, i + 2), 16));
  const FAKE = [
    '  --semi-blue-5: ' + r + ',' + g + ',' + b + ';',
    '  --fake-longer: 1' + r + ',' + g + ',' + b + '0;',
  ].join('\n');

  const html = fs.readFileSync(path.join(DOCS, 'tools/brands/index.html'), 'utf8');
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://design.azi36.com/tools/brands/' });
  const w = dom.window;
  w.fetch = () => Promise.resolve({ ok: true, text: () => Promise.resolve(FAKE) });
  for (const f of ['tools/contrast/color.js', 'tools/brands/data.js', 'tools/brands/app.js']) w.eval(fs.readFileSync(path.join(DOCS, f), 'utf8'));
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  const card = Array.from(w.document.querySelectorAll('a[data-src]')).filter((a) => a.dataset.src === semi.id)[0];
  card.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  await new Promise((r2) => setTimeout(r2, 0));
  const hits = Array.from(w.document.querySelectorAll('#srcBody .cl.hit'));
  ok(`${semi.name}：r,g,b 那种写法也算命中`, hits.length === 1, String(hits.length));
  ok('数字两头卡住了，长数字不算', hits.length === 1 && hits[0].querySelector('.cl-n').textContent === '1');
}

/* 取不到文件时不能白屏，得给一条能自己去核的路 */
{
  const html = fs.readFileSync(path.join(DOCS, 'tools/brands/index.html'), 'utf8');
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://design.azi36.com/tools/brands/' });
  const w = dom.window;
  w.fetch = () => Promise.resolve({ ok: false, status: 429 });
  for (const f of ['tools/contrast/color.js', 'tools/brands/data.js', 'tools/brands/app.js']) w.eval(fs.readFileSync(path.join(DOCS, f), 'utf8'));
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  w.document.querySelector('a[data-src]').dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  await new Promise((r) => setTimeout(r, 0));
  const msg = w.document.querySelector('#srcBody .srcm-msg');
  ok('上游 429 时说明了原因', !!msg && /429/.test(msg.textContent), msg && msg.textContent.slice(0, 40));
  ok('并且留了直接打开原文件的链接', !!msg && msg.querySelector('a').href === DATA[0].source);
}

/* ---------- 工作台要接得住 ?c= ---------- */

console.log('\n配色工作台接收 ?c= 参数');
{
  const html = fs.readFileSync(path.join(DOCS, 'tools/contrast/index.html'), 'utf8');
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://design.azi36.com/tools/contrast/?c=0052d9' });
  const w = dom.window;
  const errors = [];
  w.addEventListener('error', (e) => errors.push(e.message));
  w.navigator.clipboard = { writeText: () => Promise.resolve() };
  for (const f of ['tools/contrast/color.js', 'tools/contrast/palette.js', 'tools/contrast/export.js', 'tools/contrast/app.js']) w.eval(fs.readFileSync(path.join(DOCS, f), 'utf8'));
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  ok('?c=0052d9 被接住，主色就是它', w.document.querySelector('#hex').value === '#0052d9', w.document.querySelector('#hex').value);
  ok('色阶里能找到这个色', Array.from(w.document.querySelectorAll('#scaleBrand .sw')).some((n) => n.dataset.copy === '#0052d9'));
  ok('没抛错', errors.length === 0, errors.join(' | '));

  // 乱写的参数不能把页面搞崩
  for (const bad of ['?c=zzz', '?c=', '?c=%%%', '?c=12345678901234']) {
    const d2 = new JSDOM(html, { runScripts: 'outside-only', url: 'https://design.azi36.com/tools/contrast/' + bad });
    const w2 = d2.window;
    const errs = [];
    w2.addEventListener('error', (e) => errs.push(e.message));
    w2.navigator.clipboard = { writeText: () => Promise.resolve() };
    try {
      for (const f of ['tools/contrast/color.js', 'tools/contrast/palette.js', 'tools/contrast/export.js', 'tools/contrast/app.js']) w2.eval(fs.readFileSync(path.join(DOCS, f), 'utf8'));
      w2.document.dispatchEvent(new w2.Event('DOMContentLoaded'));
    } catch (e) { errs.push(e.message); }
    ok(`乱参数 ${bad} 退回默认色且不抛错`,
       errs.length === 0 && w2.document.querySelector('#hex').value === '#016c73',
       errs.join('|') || w2.document.querySelector('#hex').value);
  }
}

/* ---------- 首页写死的那几个数不许过期 ---------- */

console.log('\n首页里写死的数字');
{
  const home = fs.readFileSync(path.join(DOCS, 'index.html'), 'utf8');
  const { w } = load('tools/brands', ['tools/contrast/color.js', 'tools/brands/data.js', 'tools/brands/app.js']);
  const C = w.AzColor;
  const white = C.parseHex('#ffffff');

  for (const [name, hex] of [['TDesign', '#0052d9'], ['Ant Design', '#1677ff'], ['Element Plus', '#409eff']]) {
    const r = C.wcagRatio(white, C.parseHex(hex)).toFixed(2) + ':1';
    ok(`首页上 ${name} 配白字写的是 ${r}`, home.includes(r), r);
  }

  const notOkCount = DATA.filter((d) => {
    const bg = C.parseHex(d.primary);
    const wl = C.apcaLc(white, bg), bl = C.apcaLc([0, 0, 0], bg);
    const useWhite = Math.abs(wl) >= Math.abs(bl);
    const fg = useWhite ? white : [0, 0, 0];
    return !(C.wcagRatio(fg, bg) >= 4.5 && Math.abs(useWhite ? wl : bl) >= 75);
  }).length;
  ok(`首页那句「八套里有五套不达标」跟实际的 ${notOkCount} 套对得上`,
     home.includes(`八套里有${['零', '一', '二', '三', '四', '五', '六', '七', '八'][notOkCount]}套`)
     || home.includes(`有 ${notOkCount} 套`), `实际 ${notOkCount}`);
}

/* 首页配色工作台那张演示卡里的三行数。原来有两行是估的（2.5:1 / 16.1:1），
   跟引擎算的对不上 —— 演示卡也是给人看的数，一样要能复现。 */
console.log('\n首页演示卡里的对比度，跟引擎算的一致');
{
  const home = fs.readFileSync(path.join(DOCS, 'index.html'), 'utf8');
  const C = (() => {
    const g = {};
    new Function('window', fs.readFileSync(
      path.join(DOCS, 'tools', 'contrast', 'color.js'), 'utf8'))(g);
    return g.AzColor;
  })();
  const h = C.parseHex;
  const ROWS = [
    ['正文 · 浅色', '#1c3133', '#ffffff'],
    ['正文 · 深色', '#e7f1f2', '#101116'],
    ['弱化文字 · 浅色', '#73a9ae', '#ffffff'],
  ];
  for (const [name, fg, bg] of ROWS) {
    const r = C.wcagRatio(h(fg), h(bg)).toFixed(2) + ':1';
    const lc = 'Lc ' + Math.round(Math.abs(C.apcaLc(h(fg), h(bg))));
    const row = home.slice(home.indexOf('>' + name + '<'), home.indexOf('>' + name + '<') + 200);
    ok(`${name}：${r} / ${lc}`, row.includes(r) && row.includes(lc), row.replace(/<[^>]+>/g, ' ').trim());
  }
}

console.log(`\n${fails === 0 ? '全部通过' : fails + ' 项不通过'}\n`);
process.exit(fails ? 1 : 0);
