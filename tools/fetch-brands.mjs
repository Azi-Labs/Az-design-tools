/* 从各家设计体系的**源文件**里抓色值，生成 docs/tools/brands/data.js
   跑法：node tools/fetch-brands.mjs

   为什么要有这个脚本，而不是把色值手抄进 HTML：
   ① 手抄必错。一个色值抄错一位，这个站"先给数再给话"的立场就没了。
   ② 各家会改。TDesign 和 Ant Design 都动过主色（#1890ff → #1677ff 就是一次）。
      重跑一次脚本就能看出谁变了，而不是等别人来提 issue。
   ③ 每条都带得走出处。页面上每个色值旁边都能点到它的源文件。

   解析器一律写成"抓不到就报错"，绝不静默跳过 —— 上游改了路径而我们悄悄发布一份
   缺了几条的表，比直接失败糟得多。 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'tools', 'brands', 'data.js');

const rgbHex = (r, g, b) =>
  '#' + [r, g, b].map((v) => Number(v).toString(16).padStart(2, '0')).join('');

const norm = (hex) => {
  let s = hex.trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(s)) s = '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
  if (!/^#[0-9a-f]{6}$/.test(s)) throw new Error('不是合法色值：' + hex);
  return s;
};

/* ---------- 数据源 ---------- */

const SOURCES = [
  {
    id: 'antd',
    name: 'Ant Design',
    owner: '蚂蚁集团',
    note: '支付宝及蚂蚁系产品的设计体系，国内用量最大的一套。',
    site: 'https://ant.design',
    url: 'https://raw.githubusercontent.com/ant-design/ant-design/master/components/theme/themes/seed.ts',
    parse(src) {
      const pick = (key) => {
        const m = src.match(new RegExp(key + ":\\s*'(#[0-9a-fA-F]{3,8})'"));
        if (!m) throw new Error('没抓到 ' + key);
        return norm(m[1]);
      };
      return {
        primary: pick('colorPrimary'),
        semantic: {
          成功: pick('colorSuccess'),
          警告: pick('colorWarning'),
          错误: pick('colorError'),
        },
      };
    },
  },
  {
    id: 'tdesign',
    name: 'TDesign',
    owner: '腾讯',
    note: '腾讯的企业级设计体系，微信之外的腾讯系产品大量在用。',
    site: 'https://tdesign.tencent.com',
    url: 'https://raw.githubusercontent.com/Tencent/tdesign-common/main/style/web/theme/_light.less',
    parse(src) {
      const ramp = [];
      for (let i = 1; i <= 10; i++) {
        const m = src.match(new RegExp('--td-brand-color-' + i + ':\\s*(#[0-9a-fA-F]{6})'));
        if (!m) throw new Error('没抓到 brand-color-' + i);
        ramp.push(norm(m[1]));
      }
      // 主色是第 8 级，不是中间那级 —— 这是 TDesign 自己在 _light.less 里指定的
      const ref = src.match(/--td-brand-color:\s*var\(--td-brand-color-(\d+)\)/);
      if (!ref) throw new Error('没抓到主色指向哪一级');
      return { primary: ramp[Number(ref[1]) - 1], ramp, rampBase: 1 };
    },
  },
  {
    id: 'weui',
    name: 'WeUI',
    owner: '腾讯 · 微信',
    note: '微信官方的基础样式库。那个绿色就是从这儿来的。',
    site: 'https://weui.io',
    url: 'https://unpkg.com/weui@2/dist/style/weui.css',
    parse(src) {
      const first = (name) => {
        const m = src.match(new RegExp('--weui-' + name + ':\\s*(#[0-9a-fA-F]{6})'));
        if (!m) throw new Error('没抓到 --weui-' + name);
        return norm(m[1]);
      };
      return {
        primary: first('BRAND'),
        semantic: { 链接: first('LINK'), 警示: first('RED'), 提醒: first('ORANGE') },
      };
    },
  },
  {
    id: 'arco',
    name: 'Arco Design',
    owner: '字节跳动',
    note: '字节的企业级设计体系，中后台产品线在用。',
    site: 'https://arco.design',
    url: 'https://raw.githubusercontent.com/arco-design/arco-design/main/components/style/theme/color/compiled-colors.less',
    parse(src) {
      const ramp = [];
      for (let i = 1; i <= 10; i++) {
        const m = src.match(new RegExp('--arcoblue-' + i + ':\\s*(\\d+),\\s*(\\d+),\\s*(\\d+)'));
        if (!m) throw new Error('没抓到 arcoblue-' + i);
        ramp.push(rgbHex(m[1], m[2], m[3]));
      }
      return { primary: ramp[5], ramp, rampBase: 1 };   // arcoblue-6 是主色
    },
  },
  {
    id: 'semi',
    name: 'Semi Design',
    owner: '字节跳动 · 抖音',
    note: '抖音前端团队的设计体系，跟 Arco 是字节内部的两套。',
    site: 'https://semi.design',
    url: 'https://raw.githubusercontent.com/DouyinFE/semi-design/main/packages/semi-theme-default/scss/_palette.scss',
    parse(src) {
      const ramp = [];
      for (let i = 0; i <= 9; i++) {
        const m = src.match(new RegExp('--semi-blue-' + i + ':\\s*(\\d+),\\s*(\\d+),\\s*(\\d+)'));
        if (!m) throw new Error('没抓到 semi-blue-' + i);
        ramp.push(rgbHex(m[1], m[2], m[3]));
      }
      return { primary: ramp[5], ramp, rampBase: 0 };   // blue-5 是 --semi-color-primary
    },
  },
  {
    id: 'element',
    name: 'Element Plus',
    owner: '饿了么',
    note: 'Vue 生态里用得最多的组件库之一，那个蓝几乎是国内中后台的默认色。',
    site: 'https://element-plus.org',
    url: 'https://raw.githubusercontent.com/element-plus/element-plus/dev/packages/theme-chalk/src/common/var.scss',
    parse(src) {
      const pick = (key) => {
        const m = src.match(new RegExp("'" + key + "':\\s*\\(\\s*'base':\\s*(#[0-9a-fA-F]{6})"));
        if (!m) throw new Error('没抓到 ' + key);
        return norm(m[1]);
      };
      return {
        primary: pick('primary'),
        semantic: { 成功: pick('success'), 警告: pick('warning'), 危险: pick('danger'), 信息: pick('info') },
      };
    },
  },
  {
    id: 'nutui',
    name: 'NutUI',
    owner: '京东',
    note: '京东的移动端组件库，那个红是京东系的标志色。',
    site: 'https://nutui.jd.com',
    url: 'https://raw.githubusercontent.com/jdf2e/nutui/next/src/packages/styles/variables.scss',
    parse(src) {
      const m = src.match(/\$primary-color:\s*(#[0-9a-fA-F]{6})/);
      if (!m) throw new Error('没抓到 $primary-color');
      const end = src.match(/\$primary-color-end:\s*(#[0-9a-fA-F]{6})/);
      return {
        primary: norm(m[1]),
        semantic: end ? { 渐变末端: norm(end[1]) } : undefined,
      };
    },
  },
  {
    id: 'vant',
    name: 'Vant',
    owner: '有赞',
    note: '移动端组件库。它的成功色直接用了微信绿，因为大量用在小程序里。',
    site: 'https://vant-ui.github.io',
    url: 'https://raw.githubusercontent.com/youzan/vant/main/packages/vant/src/style/css-variables.less',
    parse(src) {
      const pick = (name) => {
        const m = src.match(new RegExp('--van-' + name + ':\\s*(#[0-9a-fA-F]{6})'));
        if (!m) throw new Error('没抓到 --van-' + name);
        return norm(m[1]);
      };
      return {
        primary: pick('blue'),
        semantic: { 成功: pick('green'), 危险: pick('red'), 警告: pick('orange') },
      };
    },
  },
];

/* ---------- 跑 ---------- */

const stamp = process.env.BRANDS_DATE || new Date().toISOString().slice(0, 10);
const out = [];
let bad = 0;

for (const s of SOURCES) {
  process.stdout.write(`拉 ${s.name} … `);
  try {
    const res = await fetch(s.url, { redirect: 'follow' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const text = await res.text();
    const got = s.parse(text);
    out.push({
      id: s.id, name: s.name, owner: s.owner, note: s.note,
      site: s.site, source: s.url, checked: stamp,
      primary: got.primary,
      ramp: got.ramp || null,
      rampBase: got.rampBase ?? null,
      semantic: got.semantic || null,
    });
    console.log(`${got.primary}${got.ramp ? `（含 ${got.ramp.length} 级色阶）` : ''}`);
  } catch (e) {
    bad++;
    console.log('失败 —— ' + e.message);
  }
}

if (bad) {
  console.log(`\n${bad} 个源没抓到。数据文件没动 —— 宁可用旧的，也别发一份缺条目的表。\n`);
  process.exit(1);
}

const body = `/* 这个文件是 tools/fetch-brands.mjs 生成的，别手改。
   要更新：node tools/fetch-brands.mjs
   每条的 source 就是色值的出处，页面上可以直接点过去核对。
   采集日期：${stamp} */

window.AzBrands = ${JSON.stringify(out, null, 2)};
`;

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, body, 'utf8');
console.log(`\n写好了 ${out.length} 条 → docs/tools/brands/data.js\n`);
