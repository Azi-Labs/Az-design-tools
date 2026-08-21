/* 这个文件是 tools/fetch-brands.mjs 生成的，别手改。
   要更新：node tools/fetch-brands.mjs
   每条的 source 就是色值的出处，页面上可以直接点过去核对。
   采集日期：2026-08-22 */

window.AzBrands = [
  {
    "id": "antd",
    "name": "Ant Design",
    "owner": "蚂蚁集团",
    "note": "支付宝及蚂蚁系产品的设计体系，国内用量最大的一套。",
    "site": "https://ant.design",
    "source": "https://raw.githubusercontent.com/ant-design/ant-design/master/components/theme/themes/seed.ts",
    "checked": "2026-08-22",
    "primary": "#1677ff",
    "ramp": null,
    "rampBase": null,
    "semantic": {
      "成功": "#52c41a",
      "警告": "#faad14",
      "错误": "#ff4d4f"
    }
  },
  {
    "id": "tdesign",
    "name": "TDesign",
    "owner": "腾讯",
    "note": "腾讯的企业级设计体系，微信之外的腾讯系产品大量在用。",
    "site": "https://tdesign.tencent.com",
    "source": "https://raw.githubusercontent.com/Tencent/tdesign-common/main/style/web/theme/_light.less",
    "checked": "2026-08-22",
    "primary": "#0052d9",
    "ramp": [
      "#ecf2fe",
      "#d4e3fc",
      "#bbd3fb",
      "#96bbf8",
      "#699ef5",
      "#4787f0",
      "#266fe8",
      "#0052d9",
      "#0034b5",
      "#001f97"
    ],
    "rampBase": 1,
    "semantic": null
  },
  {
    "id": "weui",
    "name": "WeUI",
    "owner": "腾讯 · 微信",
    "note": "微信官方的基础样式库。那个绿色就是从这儿来的。",
    "site": "https://weui.io",
    "source": "https://unpkg.com/weui@2/dist/style/weui.css",
    "checked": "2026-08-22",
    "primary": "#07c160",
    "ramp": null,
    "rampBase": null,
    "semantic": {
      "链接": "#576b95",
      "警示": "#fa5151",
      "提醒": "#fa9d3b"
    }
  },
  {
    "id": "arco",
    "name": "Arco Design",
    "owner": "字节跳动",
    "note": "字节的企业级设计体系，中后台产品线在用。",
    "site": "https://arco.design",
    "source": "https://raw.githubusercontent.com/arco-design/arco-design/main/components/style/theme/color/compiled-colors.less",
    "checked": "2026-08-22",
    "primary": "#165dff",
    "ramp": [
      "#e8f3ff",
      "#bedaff",
      "#94bfff",
      "#6aa1ff",
      "#4080ff",
      "#165dff",
      "#0e42d2",
      "#072ca6",
      "#031a79",
      "#000d4d"
    ],
    "rampBase": 1,
    "semantic": null
  },
  {
    "id": "semi",
    "name": "Semi Design",
    "owner": "字节跳动 · 抖音",
    "note": "抖音前端团队的设计体系，跟 Arco 是字节内部的两套。",
    "site": "https://semi.design",
    "source": "https://raw.githubusercontent.com/DouyinFE/semi-design/main/packages/semi-theme-default/scss/_palette.scss",
    "checked": "2026-08-22",
    "primary": "#0064fa",
    "ramp": [
      "#eaf5ff",
      "#cbe7fe",
      "#98cdfd",
      "#65b2fc",
      "#3295fb",
      "#0064fa",
      "#0062d6",
      "#004fb3",
      "#003d8f",
      "#002c6b"
    ],
    "rampBase": 0,
    "semantic": null
  },
  {
    "id": "element",
    "name": "Element Plus",
    "owner": "饿了么",
    "note": "Vue 生态里用得最多的组件库之一，那个蓝几乎是国内中后台的默认色。",
    "site": "https://element-plus.org",
    "source": "https://raw.githubusercontent.com/element-plus/element-plus/dev/packages/theme-chalk/src/common/var.scss",
    "checked": "2026-08-22",
    "primary": "#409eff",
    "ramp": null,
    "rampBase": null,
    "semantic": {
      "成功": "#67c23a",
      "警告": "#e6a23c",
      "危险": "#f56c6c",
      "信息": "#909399"
    }
  },
  {
    "id": "nutui",
    "name": "NutUI",
    "owner": "京东",
    "note": "京东的移动端组件库，那个红是京东系的标志色。",
    "site": "https://nutui.jd.com",
    "source": "https://raw.githubusercontent.com/jdf2e/nutui/next/src/packages/styles/variables.scss",
    "checked": "2026-08-22",
    "primary": "#fa2c19",
    "ramp": null,
    "rampBase": null,
    "semantic": {
      "渐变末端": "#fa6419"
    }
  },
  {
    "id": "vant",
    "name": "Vant",
    "owner": "有赞",
    "note": "移动端组件库。它的成功色直接用了微信绿，因为大量用在小程序里。",
    "site": "https://vant-ui.github.io",
    "source": "https://raw.githubusercontent.com/youzan/vant/main/packages/vant/src/style/css-variables.less",
    "checked": "2026-08-22",
    "primary": "#1989fa",
    "ramp": null,
    "rampBase": null,
    "semantic": {
      "成功": "#07c160",
      "危险": "#ee0a24",
      "警告": "#ff976a"
    }
  }
];
