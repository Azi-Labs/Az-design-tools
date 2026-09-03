/* 中文排版体检。
   两件事：
   ① 引擎的判断和数字对不对（行高的换算是这个工具的立论，必须钉死）；
   ② 页面在 jsdom 里真跑一遍 —— 拖滑杆、点预设、粘文本，看渲染出来的东西对不对。 */

import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'docs', 'tools', 'cjk-type');

let fails = 0;
const ok = (name, cond, extra) => {
  if (!cond) fails++;
  console.log(`${cond ? '  ok  ' : ' FAIL '}${name}${extra ? ' — ' + extra : ''}`);
};
const near = (name, got, want, tol) =>
  ok(`${name}：${Number(got).toFixed(4)}（期望 ${want} ±${tol}）`, Math.abs(got - want) <= tol);

/* ---------- 引擎 ---------- */

const T = (() => {
  const g = {};
  new Function('window', fs.readFileSync(path.join(DIR, 'type.js'), 'utf8'))(g);
  return g.AzType;
})();

console.log('\n行高换算：这个工具的立论，数得对得上');
{
  // 拉丁 1.5 的行间留白是 1.5 − x-height；要让汉字有同样的留白，
  // 就得补上「汉字字面 − 拉丁 x-height」这个差。整套推导只有这一步。
  near('汉字比拉丁多占的那一截', T.CJK_FACE - T.X_HEIGHT, 0.34, 0.001);
  near('拉丁 1.5 换成中文', T.cjkLineHeight(1.5), 1.84, 0.001);
  near('拉丁 1.6 换成中文', T.cjkLineHeight(1.6), 1.94, 0.001);
  // 推出来的数落在中文排版一贯的经验区间里，这个模型才站得住 ——
  // 两条独立的路推到同一处，不是巧合。
  ok('推导结果落在经验区间 1.7–2.1 内', T.cjkLineHeight(1.5) >= T.LH_MIN && T.cjkLineHeight(1.5) <= T.LH_MAX);
  ok('两个比例都标成了约数，不是常数', T.X_HEIGHT > 0.4 && T.X_HEIGHT < 0.6 && T.CJK_FACE > 0.8 && T.CJK_FACE < 0.95);
}

console.log('\nfont-family 的顺序');
{
  const parse = T.parseFontFamily;
  const f1 = parse('Inter, "PingFang SC", sans-serif');
  ok('认得出哪些是中文字体', f1[1].cjk === true && f1[0].cjk === false);
  ok('generic 和 system-ui 算中性，不参与顺序判定',
     parse('system-ui, -apple-system, Inter').every((f) => f.raw !== 'Inter' ? f.neutral : !f.neutral));
  ok('中文字体名（中文写法）也认得', parse('"微软雅黑"')[0].cjk === true);
  ok('引号会被剥掉', parse('"PingFang SC"')[0].raw === 'PingFang SC');

  const bad = T.checkCss({ fontFamily: '"PingFang SC", Inter, sans-serif' })
    .find((r) => r.id === 'font-order');
  ok('中文排前面判 fail', bad.level === 'fail', bad.title);
  ok('  并说清了理由是「浏览器逐字回退」', /逐字/.test(bad.why));
  const good = T.checkCss({ fontFamily: 'Inter, "PingFang SC", sans-serif' })
    .find((r) => r.id === 'font-order');
  ok('西文排前面判 pass', good.level === 'pass');
  const none = T.checkCss({ fontFamily: 'Inter' }).find((r) => r.id === 'font-order');
  ok('一个中文兜底都不给会提醒', none.level === 'warn', none.title);
  // 只挂中文字体：顺序上没错，但拉丁字母会用中文字体自带的那套西文字形
  const noLatin = T.checkCss({ fontFamily: '"PingFang SC", sans-serif' }).find((r) => r.id === 'font-order');
  ok('只有中文字体会提醒补西文字体', noLatin.level === 'warn' && noLatin.title === '没给西文字体', noLatin.title);
  // system-ui 打头、后面跟中文字体，是很常见也很正确的写法，不能误报
  const sys = T.checkCss({ fontFamily: 'system-ui, "PingFang SC", sans-serif' })
    .find((r) => r.id === 'font-order');
  ok('system-ui 打头不算「中文排前面」', sys.level === 'pass', sys.title);
}

console.log('\n把拉丁参数原样套过来，每一条都要被点出来');
{
  const res = T.checkCss({
    fontSize: 14, lineHeight: 1.5, letterSpacing: -0.01, fontWeight: 300,
    measure: 960, fontFamily: '"Microsoft YaHei", Arial, sans-serif', wordBreak: 'break-all',
  });
  const by = (id) => res.find((r) => r.id === id);
  for (const id of ['line-height', 'font-size', 'letter-spacing', 'measure', 'font-order', 'font-weight', 'word-break']) {
    ok(`${id} 判 fail`, by(id) && by(id).level === 'fail', by(id) ? by(id).title : '这条没出现');
  }
  ok('没做标点挤压会提醒', by('punct').level === 'warn');
  ok('报告按严重程度排序，fail 在最前', res[0].level === 'fail');
  ok('每条都给了「查到什么 → 该是多少 → 为什么」',
     res.every((r) => r.found && r.want && r.why && r.why.length > 20));
  ok('要改的每一条都附了能直接粘的 CSS', res.filter((r) => r.level !== 'pass').every((r) => r.fix));

  // 行高那条要把算式摊开，不能只丢一句「中文行高要大一点」
  ok('行高那条把拉丁的数是怎么来的说清了',
     /x-height/.test(by('line-height').why) && /1\.84/.test(by('line-height').why));
  // 每行字数那条的要害是「45–75 说的是 character 不是汉字」
  ok('每行字数那条点破了 character 不等于汉字', /character/.test(by('measure').why));
  ok('  并给出 em 写法（汉字 1 个正好 1em）', /em/.test(by('measure').fix));
}

console.log('\n写对了的一份，不该被挑毛病');
{
  const res = T.checkCss({
    fontSize: 17, lineHeight: 1.8, letterSpacing: 0.01, fontWeight: 400,
    measure: 36 * 17, fontFamily: 'Inter, "PingFang SC", sans-serif',
    spacingTrim: 'space-first', textAlign: 'justify',
  });
  ok('一条 fail 都没有', res.every((r) => r.level !== 'fail'),
     res.filter((r) => r.level !== 'pass').map((r) => r.title).join('、') || '全过');
  // 中文两端对齐是传统做法，跟拉丁的忌讳正相反 —— 这条不能误判成问题
  const j = res.find((r) => r.id === 'justify');
  ok('中文两端对齐判为可用，并说明了跟拉丁相反', j.level === 'pass' && /白河|拉丁/.test(j.why));
}

console.log('\n行高单位');
{
  const r = T.checkCss({ lineHeight: 1.8, lineHeightUnit: 'px' }).find((x) => x.id === 'line-height-unit');
  ok('行高带单位会提醒', r && r.level === 'warn');
  ok('  理由是继承', /子元素/.test(r.why));
  ok('不带单位就不提', !T.checkCss({ lineHeight: 1.8 }).some((x) => x.id === 'line-height-unit'));
}

console.log('\n标点体检');
{
  const t = T.checkText('他说:"好." 这件事--我想想...大概3个item吧。　缩进');
  const id = (k) => t.issues.find((i) => i.id === k);
  for (const k of ['half-comma', 'half-period', 'ellipsis', 'dash', 'quote', 'ideographic-space']) {
    ok(`认出 ${k}`, !!id(k), id(k) ? `${id(k).name} ×${id(k).count}` : '没认出来');
  }
  ok('每条都带了上下文样例', t.issues.every((i) => i.samples.length && i.samples[0].length > 3));
  ok('数了汉字', t.hanCount > 5, String(t.hanCount));
  ok('中英文之间没空格会单独报数', t.mixedNoSpace >= 2, String(t.mixedNoSpace));

  // 不能误伤
  const clean = T.checkText('这是一段没有问题的中文，标点都是全角的；破折号——省略号……引号“对”。');
  ok('写对的中文一条都不报', clean.issues.length === 0,
     clean.issues.map((i) => i.name).join('、'));
  ok('小数点不算错', T.checkText('这个值是 3.14 左右。').issues.length === 0);
  ok('域名里的点不算错', T.checkText('去 design.azi36.com 看看。').issues.length === 0);
  ok('正规省略号不算错', T.checkText('后面还有很多……').issues.length === 0);
  ok('正规破折号不算错', T.checkText('这件事——说来话长。').issues.length === 0);
  ok('空文本不崩', Array.isArray(T.checkText('').length ? [] : []));
}

/* ---------- 页面 ---------- */

console.log('\n页面在 jsdom 里真跑一遍');
{
  const html = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true,
    url: 'https://design.azi36.com/tools/cjk-type/' });
  const w = dom.window;
  w.navigator.clipboard = { writeText: () => Promise.resolve() };
  for (const f of ['type.js', 'app.js']) w.eval(fs.readFileSync(path.join(DIR, f), 'utf8'));
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  const $ = (s) => w.document.querySelector(s);
  const $$ = (s) => Array.from(w.document.querySelectorAll(s));

  ok('控件渲染出来了', $$('#ctrls .ty-f').length >= 6, String($$('#ctrls .ty-f').length));
  ok('开关渲染出来了', $$('#checks input').length === 4);
  ok('预设按钮有三组', $$('#presets button').length === 3);
  ok('默认就是「AI 常见写法」，一进来就有话可说',
     $$('#report .ty-item.fail').length >= 5, String($$('#report .ty-item.fail').length));
  ok('两栏预览都填了字', $$('#prevBad p').length === 3 && $$('#prevGood p').length === 3);

  // 左栏是参照系，必须永远钉在拉丁那套数上，否则两边一起变就看不出差别
  ok('左栏永远是拉丁的 1.5', $('#prevBad').style.lineHeight === '1.5');

  // 点「中文正文该有的样子」，报告应该转绿
  $$('#presets button')[2].dispatchEvent(new w.Event('click', { bubbles: true }));
  ok('点了正确预设之后一条 fail 都没有', $$('#report .ty-item.fail').length === 0,
     $$('#report .ty-item.fail h4').map((n) => n.textContent).join('、'));
  ok('  右栏跟着变成了 1.8', $('#prevGood').style.lineHeight === '1.8', $('#prevGood').style.lineHeight);
  ok('  控件也同步了', $('#r-lineHeight').value === '1.8');

  // 拖行高滑杆
  const lh = $('#r-lineHeight');
  lh.value = '1.4';
  lh.dispatchEvent(new w.Event('input', { bubbles: true }));
  ok('把行高拖到 1.4，立刻报 fail',
     $$('#report .ty-item.fail h4').some((n) => /行高/.test(n.textContent)));
  ok('  右栏预览也真的变了', $('#prevGood').style.lineHeight === '1.4');

  // 导出的 CSS
  const css = $('#cssOut').textContent;
  ok('导出的 CSS 里有 line-height / max-width / font-family',
     /line-height:/.test(css) && /max-width:/.test(css) && /font-family:/.test(css));
  ok('  max-width 用 em，注释说明了「数字就是每行字数」', /max-width: \d+em/.test(css) && /每行字数/.test(css));
  ok('  行高的来历写进了注释', /em 框/.test(css));
  ok('  深色规则是成对的（属性 + 媒体查询）',
     /:root\[data-theme="dark"\]/.test(css) && /prefers-color-scheme: dark/.test(css));
  ok('  没有占位没有 undefined', !/undefined|TODO|XXX/.test(css));

  // 标点区
  ok('标点区默认就有例子可看', $$('#textOut .ty-item').length >= 4,
     String($$('#textOut .ty-item').length));
  $('#textIn').value = '这是一段没有问题的中文，标点都是全角的。';
  $('#textIn').dispatchEvent(new w.Event('input', { bubbles: true }));
  ok('换成写对的文本，问题清空', $$('#textOut .ty-item').length === 0);
  ok('  并且说了一句「标点没问题」', /标点没问题/.test($('#textOut').textContent));

  /* 合成一份报告：两栏切着看，顶上那句总结要把两边合起来说。
     这是这次改版的重点，光看得见不算数，得真切一次。 */
  ok('默认停在 CSS 参数那一栏',
     $('#tabCss').getAttribute('aria-selected') === 'true' && $('#paneCss').hidden === false
     && $('#paneText').hidden === true);

  $('#tabText').dispatchEvent(new w.Event('click', { bubbles: true }));
  ok('切到标点栏：另一栏收起来', $('#paneText').hidden === false && $('#paneCss').hidden === true);
  ok('  aria-selected 跟着换', $('#tabText').getAttribute('aria-selected') === 'true'
     && $('#tabCss').getAttribute('aria-selected') === 'false');
  $('#tabCss').dispatchEvent(new w.Event('click', { bubbles: true }));
  ok('切得回来', $('#paneCss').hidden === false && $('#paneText').hidden === true);

  // 标签上的计数要跟各自栏里的条目对得上
  const nFail = $$('#report .ty-item.fail').length;
  ok(`CSS 那格的计数跟报告里的 fail 数一致（${nFail}）`,
     nFail ? $('#tabCssN').textContent === nFail + ' 要改' : /全过|可改/.test($('#tabCssN').textContent),
     $('#tabCssN').textContent);
  ok('标点全过时那一格写「全过」', $('#tabTextN').textContent === '全过', $('#tabTextN').textContent);

  // 顶上那句总结把两边合起来
  const lead = $('#repLead').textContent;
  ok('总结一句话里两边都提到了', /CSS 参数/.test(lead) && /标点/.test(lead), lead);

  // 没粘中文的时候，标点那边要说清「还没查」，不能装作全过
  $('#textIn').value = '';
  $('#textIn').dispatchEvent(new w.Event('input', { bubbles: true }));
  ok('清空文本框：标点那格写「未查」，总结也照说',
     $('#tabTextN').textContent === '未查' && /还没查/.test($('#repLead').textContent),
     $('#tabTextN').textContent + ' / ' + $('#repLead').textContent);

  ok('导出那一栏的行数写出来了', /^共 \d+ 行$/.test($('#cssLines').textContent), $('#cssLines').textContent);
  ok('  行数跟代码框里的对得上',
     $('#cssLines').textContent === '共 ' + $('#cssOut').textContent.split('\n').length + ' 行');
  ok('  样式里给代码框限了高', /\.ty-css\s*\{[^}]*max-height/.test(html));
}

/* ---------- 写死在页面上的数 ----------
   首页把行高的换算摊在了明面上。这几个数一旦跟引擎对不上就是在骗读者，
   所以拿引擎重算一遍核对，跟 test-brands.mjs 是同一套规矩。 */

console.log('\n首页写死的数，跟引擎算的一致');
{
  const home = fs.readFileSync(path.join(ROOT, 'docs', 'index.html'), 'utf8');
  const f2 = (n) => n.toFixed(2);

  ok(`首页的汉字字面比例 ${T.CJK_FACE}`, home.includes('<strong>' + T.CJK_FACE + '</strong>'));
  ok(`首页的目标行高 ${f2(T.cjkLineHeight(1.5))}`, home.includes('<strong>' + f2(T.cjkLineHeight(1.5)) + '</strong>'));
  ok(`首页「拉丁 1.5 留白 ${f2(1.5 - T.X_HEIGHT)}em」`, home.includes(f2(1.5 - T.X_HEIGHT) + 'em'));
  ok(`首页「汉字 1.5 留白 ${f2(1.5 - T.CJK_FACE)}em」`, home.includes(f2(1.5 - T.CJK_FACE) + 'em'));
  // 补回行高之后，留白必须真的追平拉丁，这是整套推导成立的那一步
  near('补足之后的留白追平拉丁', T.cjkLineHeight(1.5) - T.CJK_FACE, 1.5 - T.X_HEIGHT, 0.0001);
}

console.log(`\n${fails === 0 ? '全部通过' : fails + ' 项不通过'}\n`);
process.exit(fails ? 1 : 0);
