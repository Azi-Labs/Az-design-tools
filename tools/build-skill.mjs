/* 把颜色引擎打包成一个自带依赖的 skill：node tools/build-skill.mjs

   为什么要打包而不是让 skill 去读 docs/ 里的文件：
   这个 skill 是要被人复制到**别的项目**里用的，那边没有本仓库。
   所以引擎必须跟着走一份。但源头只有 docs/tools/contrast/ 那三个文件，
   这里只做拼接，不做第二份实现 —— 网页和命令行算出来必须一模一样。 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'docs', 'tools', 'contrast');
const OUT = path.join(ROOT, 'skill', 'az-design-color');

fs.mkdirSync(OUT, { recursive: true });

/* ---------- lib.mjs：三层引擎拼一起 ---------- */

const PARTS = ['color.js', 'palette.js', 'export.js'];
const lib = [
  '/* 这个文件是 tools/build-skill.mjs 生成的，别手改。',
  '   源头是 docs/tools/contrast/ 下的 ' + PARTS.join('、') + '，',
  '   改那边再重新生成：node tools/build-skill.mjs */',
  '',
  ...PARTS.map((f) => `/* ======== ${f} ======== */\n` + fs.readFileSync(path.join(SRC, f), 'utf8')),
  '',
  'export const AzColor = globalThis.AzColor;',
  'export const AzPalette = globalThis.AzPalette;',
  'export const AzExport = globalThis.AzExport;',
  '',
].join('\n');
fs.writeFileSync(path.join(OUT, 'lib.mjs'), lib, 'utf8');

/* ---------- palette.mjs：命令行 ---------- */

const cli = `#!/usr/bin/env node
/* 从一个主色推出整套配色。
     node palette.mjs <主色> [格式]
   例：
     node palette.mjs '#016c73'            默认出「给 AI 的约束」
     node palette.mjs '#016c73' css
     node palette.mjs 'rgb(1 108 115)' tw4
     node palette.mjs '#1e40d8' check      只看这个色有没有问题

   不联网，不读写任何别的文件。 */

import { AzColor as C, AzPalette, AzExport } from './lib.mjs';

const [, , input, fmtArg] = process.argv;
const FORMATS = AzExport.FORMATS.map((f) => f.key);

if (!input || input === '-h' || input === '--help') {
  console.log([
    '用法：node palette.mjs <主色> [格式]',
    '',
    '主色认 hex / rgb() / hsl() / oklch()，例如 #016c73、"rgb(1 108 115)"。',
    '格式：' + FORMATS.join(' / ') + ' / check',
    '默认 prompt —— 一段能直接粘进跟 AI 的对话里的约束。',
  ].join('\\n'));
  process.exit(input ? 0 : 1);
}

const rgb = C.parseColor(input);
if (!rgb) {
  console.error('认不出这个色：' + input);
  console.error('认 hex / rgb() / hsl() / oklch()，例如 #016c73');
  process.exit(1);
}

const pal = AzPalette.build(rgb);
const fmt = fmtArg || 'prompt';

if (fmt === 'check') {
  const c = pal.crowd;
  console.log('主色 ' + pal.baseHex + '  ' + C.formatColor(rgb, 'oklch'));
  console.log('');
  // 判的是「离那几个默认色号多远」，不是「是不是蓝紫」。
  // 在这一带里但已经调成自己的色，这里是放行的。
  const me = '色相 ' + c.hue.toFixed(0) + '°（' + c.hueName + '）';
  const who = c.nearest.name + ' ' + c.nearest.hex;
  if (c.gray) {
    console.log('· 色度太低，几乎是灰的，撑不起品牌色。');
  } else if (c.level === 'same') {
    console.log('· 撞衫：' + me + '，跟 ' + who + ' 的色差只有 ' + c.distinctness.toFixed(3)
      + ' —— 这不是同一个色系，是同一个色号。');
  } else if (c.level === 'near') {
    console.log('· 撞衫：' + me + '，离 ' + who + ' 色差 ' + c.distinctness.toFixed(3)
      + '。不是同一个色号，但摆在一起会被认成同一个。');
  } else if (c.level === 'band') {
    console.log('· 过关：' + me + '，是在 Tailwind / shadcn 默认色那一带里没错，'
      + '但离最近的 ' + who + ' 也有 ' + c.distinctness.toFixed(3) + ' 的色差 —— 已经调成自己的了。');
  } else {
    console.log('· 过关：' + me + '，离最近的 ' + who + ' 色差 ' + c.distinctness.toFixed(3) + '。');
  }

  const clash = pal.semantic.filter((s) => s.clash);
  if (clash.length) {
    console.log('· 跟语义色撞了：' + clash.map((s) => s.name + '（差 ' + s.gap.toFixed(0) + '°）').join('、')
      + ' —— 用户会分不清"这是个操作"还是"这件事出结果了"。');
  }

  const bad = [];
  for (const mode of ['light', 'dark']) {
    for (const role of AzPalette.ROLES) {
      if (!role.kind || !role.on) continue;
      const j = pal.judge(pal.map[mode][role.key], pal.map[mode][role.on], role.kind, false);
      if (j.level === 'fail') bad.push((mode === 'light' ? '浅色' : '深色') + '/' + role.name);
    }
  }
  console.log(bad.length
    ? '· 自动配出来的搭配里有 ' + bad.length + ' 处不达标：' + bad.join('、')
    : '· 自动配出来的浅深两套全部达标。');

  // 撞上了才给出路，而且给两条 —— 喜欢蓝紫是正当偏好，照抄默认值才是问题。
  if (!c.ok && !c.gray) {
    const ref = AzColor.refineInBand(rgb, 6);
    if (ref.length) {
      console.log('');
      console.log('出路一：不换色系，把它调成你自己的');
      console.log('（这一带很密，往冷转 26° 会落在 blue-500 上 —— 下面每条都是走到真拉开为止）');
      for (const r of ref) {
        console.log('  ' + r.name + '  ' + r.hex + '  ' + r.moved
          + '  ΔE ' + r.distinctness.toFixed(3) + (r.stillInBand ? '·仍在这一带' : '·已出这一带'));
      }
    }
    const sug = C.suggestHues(rgb, 4);
    if (sug.length) {
      console.log('');
      console.log('出路二：换个色相（按「分量不变」排，原色度保得多的在前）');
      for (const s of sug) {
        console.log('  ' + s.hex + '  ' + s.hueName + ' ' + s.hue.toFixed(0) + '°'
          + '  保住原色度 ' + Math.round(s.keepChroma * 100) + '%'
          + '  配' + (s.on === 'white' ? '白字' : '黑字') + ' ' + s.ratio.toFixed(2) + ':1'
          + (s.semanticNear ? '  ⚠ 色相接近「' + s.semanticNear + '」' : ''));
      }
    }
  }
  process.exit(0);
}

const f = AzExport.FORMATS.find((x) => x.key === fmt);
if (!f) {
  console.error('没有这种格式：' + fmt);
  console.error('可选：' + FORMATS.join(' / ') + ' / check');
  process.exit(1);
}
process.stdout.write(f.build(pal));
`;
fs.writeFileSync(path.join(OUT, 'palette.mjs'), cli, 'utf8');

/* ---------- SKILL.md ---------- */

const skill = `---
name: az-design-color
description: 从一个主色推出整套无障碍配色（色阶、状态色、语义色、浅深两套），并导出成 CSS 变量 / Tailwind v3·v4 / shadcn-ui / Element Plus / Ant Design / SCSS / Design Tokens。当用户要选主色、配色板、做深色模式、改 UI 配色、检查对比度是否达标，或抱怨界面"很 AI"、"一眼假"、"到处都是蓝紫色"时使用。
---

# 配色

先算，再写。**不要凭印象挑颜色**，这个技能自带一套算好的引擎。

## 怎么用

\`\`\`bash
node <这个技能目录>/palette.mjs '#016c73' check   # 先体检：撞不撞衫、达不达标
node <这个技能目录>/palette.mjs '#016c73' css     # 出 CSS 变量
node <这个技能目录>/palette.mjs '#016c73' tw4     # 出 Tailwind v4 的 @theme
\`\`\`

格式：\`css\` \`tw4\` \`tw3\` \`shadcn\` \`element\` \`antd\` \`scss\` \`tokens\` \`prompt\` \`check\`。
不带格式默认出 \`prompt\`。主色认 hex / \`rgb()\` / \`hsl()\` / \`oklch()\`。

不联网，不读写别的文件。

## 流程

1. **用户给了主色** → 先跑 \`check\`。撞衫或有不达标就如实告诉他，并把替代色摆出来，
   别闷头往下做。
2. **用户没给主色** → 别随手挑一个。问他有没有品牌色；实在没有，
   用 \`check\` 里给的替代色让他选，说明每个的取向。
3. **拿到确定的主色** → 按项目实际用的框架选格式导出。用的是 Tailwind 就给 \`tw4\`/\`tw3\`，
   用 shadcn 就给 \`shadcn\`，都不是就给 \`css\`。
4. 把生成的内容原样写进项目，**不要自己改色值**。要改就改输入的主色重新生成。

## 硬性要求

这几条是生成的代码里已经带好的，你**不能删掉或简化**：

1. **深色规则必须写两遍**：一遍 \`:root[data-theme="dark"]\`，一遍
   \`@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) }\`，两遍逐行一致。
   CSS 没法把这两个选择器合成一条。只写一遍会有一半用户拿到浅色。
2. **焦点环要带 \`outline-offset\`**。WCAG 2.2 要求焦点指示跟相邻颜色有 3:1，
   而环画在按钮外面、中间留一圈页面底色的缝，"相邻"才是页面底。缝没了就不合规。
   永远不要写 \`outline: none\` 而不给替代。
3. **禁用态用给定的禁用色，不要用 \`opacity\`**。半透明叠在不同底色上结果不可控，
   对比度无法保证。
4. **语义色的色相不能动**。红就得是红、绿就得是绿，用户是靠色相认语义的。
   不要为了"跟主色和谐"把危险色调成紫的。
5. **不要新造颜色**。需要更浅或更深的层次时，从同一条色阶里取。

## 别撞衫

Tailwind 和 shadcn/ui 的默认主色在 OKLCH 里挤在色相 **260°–304°** 那一段
（indigo / violet / purple / blue-500 一类）。AI 生成的界面绝大多数是这个色。

**注意分清两件事：** 蓝紫本身没有问题，Stripe、Linear、Discord 都在这一带，用得很漂亮。
有问题的是**照抄那几个具体色号**。直接用 \`#6366f1\`，撞的是同一个色号，不是同一个色系。

所以：

- **不要主动挑这六个色号**：\`#3b82f6\` \`#6366f1\` \`#4f46e5\` \`#8b5cf6\` \`#7c3aed\` \`#a855f7\`。
- 用户想要蓝紫，**就给他蓝紫**，不要劝他换色系。跑 \`check\`，
  它会给出「不换色系、把色调成自己的」那几条（压深 / 降纯 / 墨感 / 偏冷 / 偏暖 / 提亮），
  每条都验过离所有默认色的感知色差 ≥ 0.14。
- 用户没有偏好、也不想留在这一带，\`check\` 的「出路二」给的是换色相的方案，
  按「原色度保得多」排序：换掉的只有色相，颜色的分量不变。
- **判定看的是色差，不是色相。** \`check\` 报 same / near 才是撞衫；
  报 band 说明色在这一带里但已经调开了，这是**过关**，不要再劝用户换。

## 两把尺子

生成的每一组颜色都同时过了两道校验：

- **WCAG 2.1** —— 现行规范，无障碍验收认的是它。
- **APCA** —— WCAG 3 的草案算法，把明暗极性算了进去，深色模式下更贴近实际观感。

两个都过才放行。**如果用户问"为什么不能用某个颜色"，把具体数值告诉他**，
不要只说"对比度不够"。

## 中文

如果项目是中文界面，正文对比度要比拉丁字母再高一档（目标 APCA Lc 90，而不是 75）。
汉字笔画密、单笔细，同样的对比度下更容易糊。这是建议不是规范，
但中文正文别低于 16px、深色模式下别用 300 字重，这两条务必守住。

---

引擎和方法出自 <https://design.azi36.com>，网页版能看到每一组的实际数值。
`;
fs.writeFileSync(path.join(OUT, 'SKILL.md'), skill, 'utf8');

const files = fs.readdirSync(OUT);
console.log('写好 skill/az-design-color/：' + files.join('、'));
console.log('引擎来自 ' + PARTS.join('、') + '，共 ' + lib.split('\n').length + ' 行');
