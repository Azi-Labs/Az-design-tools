#!/usr/bin/env node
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
  ].join('\n'));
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
