/* 全站体检。提交前跑：node tools/check.mjs
   规矩照主站那套来，因为这个站直接用了主站的 style.css 和 site.js，
   同一批坑会原样复现。加了新页面，在 PAGES 里补一行，其余检查自动覆盖。 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs');

/* 质感那一站是「总览 + 若干专题页」，专题页按目录自动收进来：
   加一个专题就是建一个目录，不用回来改这里。 */
const SURFACE_PAGES = fs.readdirSync(path.join(DOCS, 'tools', 'surface'), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => `tools/surface/${d.name}/index.html`)
  .sort();

const PAGES = [
  'index.html',
  'tools/contrast/index.html',
  'tools/brands/index.html',
  'tools/cjk-type/index.html',
  'tools/surface/index.html',
  ...SURFACE_PAGES,
  'posts/index.html',
  'posts/wcag-dark-mode/index.html',
  'posts/cjk-contrast/index.html',
];

const problems = [];
const fail = (page, msg) => problems.push(`${page}：${msg}`);

const read = (rel) => fs.readFileSync(path.join(DOCS, rel), 'utf8');

/* ---------- 1. 每页的 head 必备项 ---------- */

const MUST = [
  [/<html lang="zh-CN">/, '缺 <html lang="zh-CN">'],
  [/<meta charset="UTF-8">/, '缺 charset'],
  [/<meta name="viewport"/, '缺 viewport'],
  [/<title>[^<]+<\/title>/, '缺 title'],
  [/<meta name="description" content="[^"]{10,}"/, '缺 description（或太短）'],
  [/<link rel="canonical" href="https:\/\/design\.azi36\.com\//, '缺 canonical 或域名不对'],
  [/<meta property="og:title"/, '缺 og:title'],
  [/<meta property="og:description"/, '缺 og:description'],
  [/<meta property="og:image"/, '缺 og:image'],
  [/<meta name="twitter:card" content="summary_large_image">/, '缺 twitter 卡片'],
  [/<meta name="theme-color"[^>]*prefers-color-scheme: light/, '缺浅色 theme-color'],
  [/<meta name="theme-color"[^>]*prefers-color-scheme: dark/, '缺深色 theme-color'],
  // 这一句必须在样式表之前内联执行，否则手动选了深色的用户会先闪一下白屏
  [/localStorage\.getItem\("azi-theme"\)/, '缺防白闪的主题预设脚本'],
  [/class="theme-toggle"/, '缺深浅色开关'],
  [/<link rel="icon"/, '缺 favicon'],
  [/class="site-footer"/, '缺页脚'],
];

for (const page of PAGES) {
  const html = read(page);
  for (const [re, msg] of MUST) if (!re.test(html)) fail(page, msg);

  // 主题预设脚本必须排在 style.css 之前
  const iScript = html.indexOf('azi-theme');
  const iCss = html.indexOf('assets/style.css');
  if (iScript > -1 && iCss > -1 && iScript > iCss) fail(page, '防白闪脚本跑到样式表后面去了，会闪白屏');
}

/* ---------- 2. 共享资源的版本号必须全站一致 ----------
   同一个文件被多页引用时，改了内容却漏掉某一页的 ?v=，
   那一页就会从 CDN 拿到旧缓存，跟别的页面长得不一样。

   不写死资源名单：把每页所有带 ?v= 的引用按「指向哪个文件」归堆，
   加了新的共享资源自动纳入检查，不用回来改这里。 */

const versions = new Map();   // 仓库相对路径 -> Map(版本号 -> [页面])
for (const page of PAGES) {
  const dir = path.dirname(path.join(DOCS, page));
  for (const m of read(page).matchAll(/(?:href|src)="([^"?]+)\?v=([^"]+)"/g)) {
    const rel = path.relative(DOCS, path.resolve(dir, m[1])).split(path.sep).join('/');
    if (!versions.has(rel)) versions.set(rel, new Map());
    const byVer = versions.get(rel);
    if (!byVer.has(m[2])) byVer.set(m[2], []);
    byVer.get(m[2]).push(page);
  }
}
for (const [asset, byVer] of versions) {
  if (byVer.size > 1) {
    const detail = [...byVer.entries()].map(([v, ps]) => `v=${v}（${ps.join('、')}）`).join('  vs  ');
    problems.push(`${asset} 的版本号不一致：${detail}`);
  }
}

// 共享的样式和脚本每页都得引，且必须带 ?v=，否则改完没法让缓存失效
for (const page of PAGES) {
  const html = read(page);
  for (const asset of ['style.css', 'site.js']) {
    if (!new RegExp(`assets/${asset.replace('.', '\\.')}\\?v=`).test(html)) {
      fail(page, `没有引用 ${asset}，或者忘了带 ?v=`);
    }
  }
}

/* ---------- 3. 站内链接指向的文件得真的存在 ---------- */

for (const page of PAGES) {
  const html = read(page);
  const dir = path.dirname(path.join(DOCS, page));
  const hrefs = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
  for (const href of hrefs) {
    if (/^(https?:|mailto:|data:|#)/.test(href)) continue;
    const clean = href.split('#')[0].split('?')[0];
    if (!clean) continue;
    const target = path.resolve(dir, clean);
    const asIndex = clean.endsWith('/') || !path.extname(clean)
      ? path.join(target, 'index.html')
      : target;
    if (!fs.existsSync(asIndex) && !fs.existsSync(target)) fail(page, `链接指向不存在的文件：${href}`);
  }
}

/* ---------- 4. 深色规则必须成对 ----------
   一条走属性（手动开关），一条走媒体查询（跟随系统），CSS 没法合成一条。
   只改一处，就会有一半用户看到没改过的样子。 */

for (const page of PAGES) {
  const html = read(page);
  const attrSel = [...html.matchAll(/:root\[data-theme="dark"\]\s+([^\s{,][^{,]*?)\s*\{/g)].map((m) => m[1].trim());
  const mediaSel = [...html.matchAll(/:root:not\(\[data-theme="light"\]\)\s+([^\s{,][^{,]*?)\s*\{/g)].map((m) => m[1].trim());
  for (const sel of attrSel) {
    if (!mediaSel.includes(sel)) fail(page, `深色规则只写了属性那一条，缺媒体查询版：${sel}`);
  }
  for (const sel of mediaSel) {
    if (!attrSel.includes(sel)) fail(page, `深色规则只写了媒体查询那一条，缺属性版：${sel}`);
  }
}

/* ---------- 5. 别把占位文案漏出去 ---------- */

const PLACEHOLDERS = [/lorem ipsum/i, /TODO/, /FIXME/, /待补/, /占位/, /XXX/];
for (const page of PAGES) {
  const html = read(page);
  for (const re of PLACEHOLDERS) if (re.test(html)) fail(page, `有占位文案漏出去了：${re}`);
}

/* ---------- 6. main 的直接子元素只能是 section ----------
   这条是踩出来的：往首页加第三张工具卡时插错了位置，卡片落在
   `</section>` 和下一个 `<section>` 之间，成了 main 的裸子元素。
   HTML 完全合法，链接、版本号、深色规则全过 —— 但页面是坏的：
   卡片上方多出 64px（前一个 section 的下外边距没人吃掉），
   下方的「文章」标题又直接贴到卡片脸上（section 只有下外边距，
   全站靠前一个 section 撑开间距，而卡片不是 section）。

   看不见页面的时候，版式错误只能靠这种结构约束兜住。 */

// 文章页的 main 底下是 <article>，它自带一套版式，也放行。
const MAIN_KIDS = new Set(['section', 'article']);

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img',
  'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

function topLevelChildrenOfMain(html) {
  const body = html.replace(/<!--[\s\S]*?-->/g, '');
  const open = body.search(/<main[\s>]/);
  if (open < 0) return null;
  const from = body.indexOf('>', open) + 1;

  const re = /<(\/?)([a-zA-Z][\w-]*)([^>]*)>/g;
  re.lastIndex = from;
  const kids = [];
  let depth = 0, m;
  while ((m = re.exec(body)) !== null) {
    const [full, slash, tag, attrs] = m;
    const name = tag.toLowerCase();
    if (name === 'main' && slash) break;                 // main 收尾
    if (VOID.has(name) || /\/\s*$/.test(attrs)) continue; // 自闭合不影响层级
    if (slash) { depth--; continue; }
    if (depth === 0) kids.push({ name: name, at: full.slice(0, 60) });
    depth++;
  }
  return kids;
}

for (const page of PAGES) {
  const kids = topLevelChildrenOfMain(read(page));
  if (!kids) { fail(page, '没有 <main>'); continue; }
  if (!kids.length) { fail(page, '<main> 是空的'); continue; }
  for (const k of kids) {
    if (!MAIN_KIDS.has(k.name)) {
      fail(page, `<main> 底下混进了 ${k.name}：${k.at}…`
        + '（版式全靠 section / article 的外边距撑，放外面会多出 64px 又不留下边距）');
    }
  }
}

/* ---------- 7. 正文里的破折号 ----------
   破折号本身没错，但「一句话 —— 一句解释」连着用就是一股 AI 味，
   而这个站的立场恰好是「别写得像 AI 生成的」，自己先犯就说不过去。
   判的是密度不是禁用：正文里超过三个就该回去把它们拆成句子。
   只数正文，代码块和样式里的分隔符不算。 */

const DASH_MAX = 3;
for (const page of PAGES) {
  const prose = read(page)
    .replace(/<(script|style|code|pre)[\s\S]*?<\/\1>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, '');
  const n = (prose.match(/——/g) || []).length;
  if (n > DASH_MAX) fail(page, `正文里有 ${n} 个破折号（上限 ${DASH_MAX}）：连着用「一句话 —— 一句解释」读起来就是 AI 腔，拆成句子`);
}

/* ---------- 8. 导航六项，每页都得全 ----------
   工具直接进了导航，没有「工具」这一层索引页了。六项：
   首页 / 配色 / 色板 / 排版 / 质感 / 专栏。改这里的名单就等于要求所有页面跟上。
   质感那一站自己有左栏，里面的专题不再往这条导航里塞，导航只挂它的总览。

   ⚠ 最后一项主站叫「文章」，这边故意不跟：这个站的导航前四项全是工具，
   「文章」夹在里面会被读成「跟文章有关的工具」（排版那一项本来就干这个）。
   「专栏」不会有这个歧义。

   ⚠ 首页那一项是补上去的：第一版按「首页入口是站标」把它省了，
   结果导航里根本没有回首页的路。站标能点不等于有导航项，别再省。 */

const NAV = ['首页', '配色', '色板', '排版', '质感', '专栏'];
for (const page of PAGES) {
  const nav = read(page).match(/<nav class="site-nav">[\s\S]*?<\/nav>/);
  if (!nav) { fail(page, '缺导航'); continue; }
  for (const name of NAV) {
    if (!nav[0].includes('>' + name + '</a>')) fail(page, `导航里缺「${name}」`);
  }
  // 每一页都该在导航里高亮自己那一项，正好一项
  const active = (nav[0].match(/class="active"/g) || []).length;
  if (active !== 1) fail(page, `导航高亮了 ${active} 项，应该正好一项`);
}

/* 页脚也得留一条回首页的路：文章页读到底的人不会再滚回顶部去点站标。 */
for (const page of PAGES) {
  if (page === 'index.html') continue;
  if (!/>Az-design 首页</.test(read(page))) fail(page, '页脚里没有回首页的链接');
}

/* ---------- 9. 质感站：左栏那份数据和页面对得上 ----------
   左栏由 tools/surface/nav.js 渲染，不写在 HTML 里。所以要盯三件事：
   每个专题页都引了 nav.js / app.js / surface.js / surface.css（漏一个那页就没有左栏）；
   nav.js 里每一条都指向真实存在的目录；每个目录都在 nav.js 里（漏一条那页就没入口）。
   演示和数字对不对由 tools/test-surface.mjs 管。 */

{
  const navSrc = fs.readFileSync(path.join(DOCS, 'tools/surface/nav.js'), 'utf8');
  const g = {};
  new Function('window', navSrc)(g);
  const items = g.AzSurfaceNav.groups.flatMap((x) => x.items);
  const slugs = items.map((it) => it.slug);
  for (const it of items) {
    if (!fs.existsSync(path.join(DOCS, 'tools/surface', it.slug, 'index.html'))) {
      problems.push(`tools/surface/nav.js 里的「${it.title}」指向不存在的目录 ${it.slug}/`);
    }
  }
  for (const page of SURFACE_PAGES) {
    const slug = page.split('/')[2];
    if (!slugs.includes(slug)) fail(page, '这个专题不在 tools/surface/nav.js 里，左栏没有它的入口');
  }
  for (const page of ['tools/surface/index.html', ...SURFACE_PAGES]) {
    const html = read(page);
    for (const asset of ['nav.js', 'app.js', 'surface.js', 'surface.css']) {
      if (!new RegExp(`${asset.replace('.', '\\.')}\\?v=`).test(html)) fail(page, `没有引用 ${asset}，或者忘了带 ?v=`);
    }
    if (!/data-surface-nav/.test(html)) fail(page, '缺左栏导航的容器 data-surface-nav');
  }
}

/* ---------- 10. Pages 部署要的东西 ---------- */

if (!fs.existsSync(path.join(DOCS, '.nojekyll'))) problems.push('docs/.nojekyll 不在，Jekyll 会吞掉下划线开头的文件');
if (!fs.existsSync(path.join(DOCS, 'CNAME'))) problems.push('docs/CNAME 不在，自定义域名会掉');

/* ---------- 结果 ---------- */

if (problems.length) {
  console.log(`\n体检没过，${problems.length} 处：\n`);
  problems.forEach((p) => console.log('  · ' + p));
  console.log('');
  process.exit(1);
}
console.log(`\n体检通过：${PAGES.length} 个页面，head 必备项、资源版本号、站内链接、深色成对、占位文案，都没问题。\n`);
