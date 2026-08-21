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
