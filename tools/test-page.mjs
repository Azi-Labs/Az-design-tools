/* 把工作台页面真的在 DOM 里跑一遍：加载真实 HTML + 真实脚本，
   然后模拟用户操作，检查渲染结果。 */
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'tools', 'contrast');
const html = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');

const errors = [];
const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://design.azi36.com/tools/contrast/' });
const w = dom.window;
w.addEventListener('error', (e) => errors.push('window error: ' + e.message));
// jsdom 没有剪贴板，补一个假的，不然复制那条路会走进 fallback 里的 execCommand
w.navigator.clipboard = { writeText: (t) => { w.__copied = t; return Promise.resolve(); } };

for (const f of ['color.js', 'palette.js', 'export.js', 'app.js']) {
  try { w.eval(fs.readFileSync(path.join(DIR, f), 'utf8')); }
  catch (e) { errors.push(`${f} 执行抛错: ${e.message}`); }
}
w.document.dispatchEvent(new w.Event('DOMContentLoaded'));

let fails = 0;
const ok = (name, cond, extra) => {
  if (!cond) fails++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${extra ? ' — ' + extra : ''}`);
};
const $ = (s) => w.document.querySelector(s);
const $$ = (s) => Array.from(w.document.querySelectorAll(s));

console.log('\n首次渲染');
ok('脚本没抛错', errors.length === 0, errors.join(' | '));
ok('品牌色阶渲染出 11 格', $$('#scaleBrand .sw').length === 11);
ok('中性色阶渲染出 11 格', $$('#scaleNeutral .sw').length === 11);
ok('双查表渲染出 9 行', $$('#pairsBody tr').length === 9);
ok('每行两列（浅色 / 深色）', $$('#pairsBody tr').every((tr) => tr.querySelectorAll('td').length === 2));
ok('下拉框共 16 个（8 个可选角色 × 2 套）', $$('#pairsBody select').length === 18, `实际 ${$$('#pairsBody select').length}`);
ok('预览区两块都有内容', $('#pvLight').children.length > 0 && $('#pvDark').children.length > 0);
ok('hex 输入框已填', $('#hex').value === '#016c73', $('#hex').value);
ok('OKLCH 标注已填', /^oklch\(/.test($('#bigAlt').textContent), $('#bigAlt').textContent);

console.log('\n锚点：输入色必须出现在自己的色阶里');
{
  const hexes = $$('#scaleBrand .sw').map((n) => n.dataset.copy);
  ok('色阶里能找到 #016c73', hexes.includes('#016c73'), hexes.join(' '));
  ok('有且只有一个锚点标记', $$('#scaleBrand .sw-anchor').length === 1);
}

console.log('\n导出的 CSS');
{
  const css = $('#css').textContent;
  ok('含浅色块 :root {', css.includes(':root {'));
  ok('含手动开关的深色块', css.includes(':root[data-theme="dark"] {'));
  ok('含跟随系统的深色块', css.includes('@media (prefers-color-scheme: dark)') && css.includes(':root:not([data-theme="light"])'));
  // 主站 CLAUDE.md 的铁律：两条深色规则内容必须逐行一致
  const grab = (re) => (css.match(re) || [''])[0].match(/--[a-z0-9-]+:\s*#[0-9a-f]{6};/g) || [];
  const attr = grab(/:root\[data-theme="dark"\] \{[\s\S]*?\n\}/);
  const media = grab(/:root:not\(\[data-theme="light"\]\) \{[\s\S]*?\n  \}/);
  ok('两条深色规则逐行一致（主站铁律）', attr.length > 0 && attr.join('|') === media.join('|'),
     `属性版 ${attr.length} 条 / 媒体查询版 ${media.length} 条`);
  ok('九个语义变量都导出了', ['--bg', '--surface', '--text', '--text-2', '--text-3', '--border', '--brand', '--brand-text', '--link'].every((v) => css.includes(v + ':')));
  ok('没有把变量名写成未替换的占位', !/undefined|NaN|null/.test(css));
}

console.log('\n默认搭配应当是达标的');
{
  const sum = $('#summary').textContent;
  ok('小结里没有「不达标」', !sum.includes('不达标'), sum);
  console.log('       小结：' + sum);
  const fail = $$('#pairsBody .bd-fail');
  ok('表里没有红色徽标', fail.length === 0, fail.map((n) => n.textContent).join(', '));
}

console.log('\n改主色：敲一个新 hex');
{
  $('#hex').value = '#c81e3a';
  $('#hex').dispatchEvent(new w.Event('input', { bubbles: true }));
  const hexes = $$('#scaleBrand .sw').map((n) => n.dataset.copy);
  ok('色阶跟着换了', hexes.includes('#c81e3a'), hexes.join(' '));
  ok('导出的 CSS 也跟着换了', $('#css').textContent.includes('#c81e3a'));
  ok('预览重渲染了', $('#pvLight').children.length > 0);
}

console.log('\n回归：一个字符一个字符地敲 #1e40d8');
{
  // 这条盯的是真实发生过的 bug：#abc 三位简写也是合法色，敲到第三个字符
  // （#1e4）就已经能解析成 #11ee44，于是色阶当场跳色，输入框里的字还被回写掉。
  $('#hex').value = '#016c73';
  $('#hex').dispatchEvent(new w.Event('change', { bubbles: true }));
  const before = $$('#scaleBrand .sw').map((n) => n.dataset.copy).join('');

  // jsdom 没有真实焦点行为，手动把 activeElement 指过去
  $('#hex').focus();
  const typed = '#1e40d8';
  let jumped = null, rewritten = null;
  for (let i = 1; i <= typed.length; i++) {
    const sofar = typed.slice(0, i);
    $('#hex').value = sofar;
    $('#hex').dispatchEvent(new w.Event('input', { bubbles: true }));
    const now = $$('#scaleBrand .sw').map((n) => n.dataset.copy).join('');
    if (i < typed.length && now !== before && jumped === null) jumped = sofar;
    if ($('#hex').value !== sofar && rewritten === null) rewritten = `"${sofar}" 被回写成 "${$('#hex').value}"`;
  }
  ok(`敲完整之前一次都没跳色`, jumped === null, jumped ? `在 "${jumped}" 就跳了` : '');
  ok('全程输入框内容没被回写', rewritten === null, rewritten || '');
  ok('敲满六位才生效', $$('#scaleBrand .sw').map((n) => n.dataset.copy).includes('#1e40d8'));

  // 三位简写不是不认，是挪到失焦才认
  $('#hex').value = '#abc';
  $('#hex').dispatchEvent(new w.Event('input', { bubbles: true }));
  ok('三位简写在打字期间不生效', !$$('#scaleBrand .sw').map((n) => n.dataset.copy).includes('#aabbcc'));
  $('#hex').blur();
  $('#hex').dispatchEvent(new w.Event('blur', { bubbles: true }));
  ok('失焦后三位简写生效并被规范化成六位', $('#hex').value === '#aabbcc', $('#hex').value);
}

console.log('\n色值格式：切换与粘贴');
{
  $('#hex').value = '#016c73';
  $('#hex').dispatchEvent(new w.Event('change', { bubbles: true }));
  const want = {
    hex: /^#016c73$/,
    rgb: /^rgb\(1 108 115\)$/,
    hsl: /^hsl\([\d.]+ [\d.]+% [\d.]+%\)$/,
    oklch: /^oklch\([\d.]+ [\d.]+ [\d.]+\)$/,
    cmyk: /^cmyk\(\d+% \d+% \d+% \d+%\)$/,
  };
  for (const fmt of Object.keys(want)) {
    const btn = $$('.wb-fmt').find((b) => b.dataset.fmt === fmt);
    btn.dispatchEvent(new w.Event('click', { bubbles: true }));
    ok(`切到 ${fmt.toUpperCase()}：${$('#bigVal').textContent}`, want[fmt].test($('#bigVal').textContent));
    ok(`  ${fmt.toUpperCase()} 按钮被标为选中`, btn.getAttribute('aria-pressed') === 'true');
  }
  const cmykBtn = $$('.wb-fmt').find((b) => b.dataset.fmt === 'cmyk');
  cmykBtn.dispatchEvent(new w.Event('click', { bubbles: true }));
  ok('CMYK 旁边明说了这是朴素换算、不能拿去印刷', /不能拿去印厂对色/.test($('#fmtNote').textContent), $('#fmtNote').textContent);
  ok('选了别的格式时，副行仍给出 hex', /^#[0-9a-f]{6}$/.test($('#bigAlt').textContent), $('#bigAlt').textContent);

  $$('.wb-fmt').find((b) => b.dataset.fmt === 'hex').dispatchEvent(new w.Event('click', { bubbles: true }));
  ok('选 hex 时副行给 oklch', /^oklch\(/.test($('#bigAlt').textContent), $('#bigAlt').textContent);

  for (const [paste, want2] of [['rgb(30, 64, 216)', '#1e40d8'], ['hsl(0 100% 50%)', '#ff0000']]) {
    $('#hex').value = paste;
    $('#hex').dispatchEvent(new w.Event('input', { bubbles: true }));
    ok(`粘 ${paste} 进去认得出 → ${want2}`, $$('#scaleBrand .sw').map((n) => n.dataset.copy).includes(want2));
  }
  $('#hex').value = '#016c73';
  $('#hex').dispatchEvent(new w.Event('change', { bubbles: true }));
}

console.log('\n敲到一半的残缺输入不该把界面搞崩');
{
  const before = $$('#scaleBrand .sw').map((n) => n.dataset.copy).join('');
  for (const v of ['#', '#c8', '#c81e3', 'zzz', '']) {
    $('#hex').value = v;
    $('#hex').dispatchEvent(new w.Event('input', { bubbles: true }));
  }
  ok('色阶原地不动，没有跳成灰色', $$('#scaleBrand .sw').map((n) => n.dataset.copy).join('') === before);
  ok('过程中没有抛错', errors.length === 0, errors.join(' | '));
}

console.log('\n换某一格的搭配，两边应当同时重算');
{
  $('#hex').value = '#016c73';
  $('#hex').dispatchEvent(new w.Event('input', { bubbles: true }));
  // 把浅色的「正文」故意改成一个浅到不行的色，必须被判不达标
  const row = $$('#pairsBody tr').find((tr) => tr.querySelector('th').textContent === '正文');
  const sel = row.querySelectorAll('select')[0];
  sel.value = 'n200';
  sel.dispatchEvent(new w.Event('change', { bubbles: true }));
  const again = $$('#pairsBody tr').find((tr) => tr.querySelector('th').textContent === '正文');
  ok('浅色正文用 n200 被判不达标', again.querySelectorAll('td')[0].querySelectorAll('.bd-fail').length > 0);
  ok('深色那一列没被误伤', again.querySelectorAll('td')[1].querySelectorAll('.bd-fail').length === 0);
  ok('顶部小结跟着报警', $('#summary').textContent.includes('不达标'), $('#summary').textContent);
  ok('导出的 CSS 用上了新值', $('#css').textContent.includes('--text: ' + again.querySelectorAll('td')[0].querySelector('.r-hex').textContent));

  $('#reset').dispatchEvent(new w.Event('click', { bubbles: true }));
  ok('恢复默认后小结不再报警', !$('#summary').textContent.includes('不达标'), $('#summary').textContent);
}

console.log('\n复制');
{
  // 剪贴板走 Promise，提示语要等一轮微任务才落地
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const sw = $('#scaleBrand .sw');
  const hexSpan = sw.querySelector('.sw-hex');
  const orig = hexSpan.textContent;
  sw.dispatchEvent(new w.Event('click', { bubbles: true }));
  await tick();
  ok('点色块把 hex 送进剪贴板', w.__copied === sw.dataset.copy, `剪贴板=${w.__copied}`);
  ok('色块结构没被提示语冲掉（两个 span 还在）', sw.querySelectorAll('span').length === 2);
  ok('提示语只改了 hex 那一行', hexSpan.textContent !== orig, hexSpan.textContent);

  $('#copyCss').dispatchEvent(new w.Event('click', { bubbles: true }));
  await tick();
  ok('复制 CSS 按钮送出整段', (w.__copied || '').includes(':root[data-theme="dark"]'));
}

console.log('\n滑杆与随机');
{
  $('#sH').value = '150';
  $('#sH').dispatchEvent(new w.Event('input', { bubbles: true }));
  const lch = $('#bigAlt').textContent;
  ok('拖色相滑杆，色相跟着变', /oklch\([\d.]+ [\d.]+ 1[45]\d/.test(lch), lch);
  for (let i = 0; i < 40; i++) $('#rand').dispatchEvent(new w.Event('click', { bubbles: true }));
  ok('随机 40 次没抛错', errors.length === 0, errors.join(' | '));
  ok('随机后色阶仍是 11 格', $$('#scaleBrand .sw').length === 11);
  ok('随机后没有 NaN 漏进 CSS', !/NaN/.test($('#css').textContent));
}

console.log('\n浮动主色台：跟顶上那份必须是同一个 state');
{
  // 显隐靠的是取色区在不在视口里，jsdom 没有布局也没有 IntersectionObserver，
  // 那条路测不了；能测的是「脚本没跑起来时它不许自己冒出来」，以及两边同步。
  ok('HTML 里默认是收着的（脚本没跑就不该冒出来）', /id="dock"[^>]*hidden/.test(html) && /class="wb-dock off"/.test(html));
  ok('脚本接管后交给类名控制（不再是 hidden）', $('#dock').hidden === false);

  // 在浮动台上敲色值，顶上那份和整页都得跟着走
  $('#dockHex').value = '#7048e8';
  $('#dockHex').dispatchEvent(new w.Event('input', { bubbles: true }));
  ok('在浮动台上改色，顶上的输入框跟着变', $('#hex').value === '#7048e8', $('#hex').value);
  ok('浮动台上的色值标注也跟着变', $('#dockVal').textContent === '#7048e8', $('#dockVal').textContent);
  ok('色阶跟着重算', $$('#scaleBrand .sw').map((n) => n.dataset.copy).includes('#7048e8'));

  // 反过来：在顶上改，浮动台跟着走
  $('#hex').value = '#12b886';
  $('#hex').dispatchEvent(new w.Event('input', { bubbles: true }));
  ok('在顶上改色，浮动台跟着变', $('#dockHex').value === '#12b886', $('#dockHex').value);
  ok('两边的滑杆读数一致', $('#dH').value === $('#sH').value && $('#dL').value === $('#sL').value);

  // 浮动台的滑杆也得能改色
  $('#dC').value = '0.05';
  $('#dC').dispatchEvent(new w.Event('input', { bubbles: true }));
  ok('拖浮动台的色度滑杆，主色跟着变', Math.abs(parseFloat($('#cLabel').textContent) - 0.05) < 0.02, $('#cLabel').textContent);

  const before = $('#dockBody').hidden;
  $('#dockFold').dispatchEvent(new w.Event('click', { bubbles: true }));
  ok('折叠按钮能收起来', $('#dockBody').hidden !== before);
  ok('折叠状态写进 aria-expanded', $('#dockFold').getAttribute('aria-expanded') === String(!$('#dockBody').hidden));
  $('#dockFold').dispatchEvent(new w.Event('click', { bubbles: true }));
  ok('再点一下摊开', $('#dockBody').hidden === before);
  ok('全程没抛错', errors.length === 0, errors.join(' | '));
}

console.log('\n导出代码框：限了高，工具条在框上面');
{
  const panel = $('#css').closest('section');
  const kids = Array.from(panel.children).map((n) => n.className || n.tagName);
  ok('「复制」那一排排在代码框前面', kids.indexOf('wb-actions') < kids.indexOf('wb-code'),
     kids.join(' → '));
  ok('行数写出来了', /^共 \d+ 行$/.test($('#cssLines').textContent), $('#cssLines').textContent);
  const lines = $('#css').textContent.split('\n').length;
  ok('行数跟代码框里的对得上', $('#cssLines').textContent === '共 ' + lines + ' 行');
  ok('样式里给代码框限了高', /\.wb-code\s*\{[^}]*max-height/.test(html));
}

console.log('\n极端输入');
{
  for (const v of ['#ffffff', '#000000', '#fefefe', '#010101']) {
    $('#hex').value = v;
    $('#hex').dispatchEvent(new w.Event('input', { bubbles: true }));
    ok(`${v} 不崩、色阶完整、CSS 无 NaN`,
       $$('#scaleBrand .sw').length === 11 && !/NaN|undefined/.test($('#css').textContent) && errors.length === 0);
  }
}

console.log('\n扫一遍色相：自动配色得对各种主色都配得出达标的一套');
{
  // 这是页面上最容易吹过头的一句话。固定一套默认值必然有颜色翻车，
  // 所以这里把色相绕一圈、明暗各取几档，逐个看小结有没有报警。
  const bad = [];
  for (let hi = 0; hi < 24; hi++) {
    for (const [l, c] of [[0.45, 0.20], [0.62, 0.16], [0.75, 0.12], [0.35, 0.10]]) {
      const hex = hexFromOklch(l, c, hi * 15);
      $('#hex').value = hex;
      $('#hex').dispatchEvent(new w.Event('input', { bubbles: true }));
      $('#reset').dispatchEvent(new w.Event('click', { bubbles: true }));   // 重新自动配一套
      const sum = $('#summary').textContent;
      if (sum.includes('不达标')) bad.push(hex + ' → ' + sum);
    }
  }
  ok(`96 个主色（24 色相 × 4 明暗）全部配得出达标搭配`, bad.length === 0,
     bad.length ? bad.slice(0, 5).join(' / ') + (bad.length > 5 ? ` …共 ${bad.length} 个` : '') : '');
  ok('扫完没有抛错', errors.length === 0, errors.join(' | '));
}

console.log('\n首页试色与工作台交接');
{
  const source = fs.readFileSync(path.join(DIR, '..', '..', 'index.html'), 'utf8');
  const home = new JSDOM(source, { runScripts: 'outside-only', url: 'https://design.azi36.com/?c=f08' });
  const view = home.window, page = view.document;
  const engines = [...page.querySelectorAll('script[src^="tools/contrast/"]')];
  for (const engine of engines) {
    view.eval(fs.readFileSync(path.join(DIR, path.basename(engine.src.split('?')[0])), 'utf8'));
  }
  const script = engines.at(-1).nextElementSibling;
  view.eval(script.textContent);
  const field = page.getElementById('hex');
  const buttons = [...page.querySelectorAll('#tones button')];
  ok('短主色可直接分享', field.value === '#FF0088');
  ok('自定义主色只显示换算值，不误标扇面', page.getElementById('needle').style.opacity === '0' &&
    page.getElementById('formula').textContent === view.AzColor.formatColor([255, 0, 136], 'oklch'));
  ok('每一档显示真实编号', buttons.map(b => b.textContent).join() === view.AzColor.STEPS.map(s => s.k).join());
  const paper = page.getElementById('paper'), passage = page.getElementById('passage');
  const checkPaper = (mode, seed) => {
    const {roles} = view.AzPalette.build(view.AzColor.parseHex(seed));
    const {bg, text, link} = roles[mode];
    const fgRgb = view.AzColor.parseHex(text), bgRgb = view.AzColor.parseHex(bg);
    const ratio = view.AzColor.wcagRatio(fgRgb, bgRgb).toFixed(2);
    const lc = Math.round(view.AzColor.apcaLc(fgRgb, bgRgb));
    return paper.style.getPropertyValue('--paper') === bg &&
      paper.style.getPropertyValue('--body-text') === text &&
      paper.style.getPropertyValue('--headline') === link &&
      page.getElementById('scores').textContent === 'WCAG ' + ratio + ':1 · APCA Lc ' + lc &&
      page.querySelector('[data-paper][aria-pressed="true"]').dataset.paper === mode;
  };
  ok('浅底试读沿用工作台正文色，两个对比度读数都跟引擎一致', checkPaper('light', '#f08'));
  passage.value = '试一下自己的字。';
  page.querySelector('[data-paper="dark"]').click();
  ok('换深底后重新计算，保留 APCA 明暗方向', checkPaper('dark', '#f08'));
  page.getElementById('leading').click();
  ok('可改用 1.5 行高', passage.style.lineHeight === '1.5');
  page.getElementById('leading').click();
  ok('可回到 1.84 行高', passage.style.lineHeight === '1.84');
  for (const swatch of page.querySelectorAll('[data-seed]')) {
    swatch.click();
    ok('色卡 ' + swatch.dataset.seed + ' 可联动试读', checkPaper('dark', swatch.dataset.seed) &&
      field.value.toLowerCase() === swatch.dataset.seed && swatch.getAttribute('aria-pressed') === 'true' &&
      page.getElementById('needle').style.transform === 'rotate(' + swatch.style.getPropertyValue('--angle') + ')' &&
      page.querySelectorAll('[data-seed][aria-pressed="true"]').length === 1);
  }
  ok('切换主题、主色和行高不重置试读文字', passage.value === '试一下自己的字。');
  field.value = 'xyz';
  field.dispatchEvent(new view.Event('blur'));
  ok('非法主色有提醒', !page.getElementById('inkError').hidden);
  page.querySelector('[data-seed="#2463e8"]').click();
  const scale = view.AzColor.makeScale(view.AzColor.parseHex('#2463e8'));
  ok('更新后的色阶跟工作台完全相同', buttons.length === scale.length &&
    scale.every(({hex}, i) => buttons[i].dataset.hex.toLowerCase() === hex));
  ok('点工具和主操作都会携带所选颜色', ['carry', 'palette'].every(id =>
    page.getElementById(id).href === 'https://design.azi36.com/tools/contrast/?c=2463e8'));
  let copied;
  view.navigator.clipboard = { writeText: async value => { copied = value; } };
  page.querySelector('#tones [data-anchor]').click();
  ok('主色可复制', copied === '#2463E8');
  home.window.close();
}

function hexFromOklch(l, c, h) {
  const rgb = w.AzColor.oklchToRgb({ l: l, c: c, h: h });
  return w.AzColor.toHex(rgb);
}

console.log(`\n${fails === 0 ? '全部通过' : fails + ' 项不通过'}\n`);
process.exit(fails ? 1 : 0);
