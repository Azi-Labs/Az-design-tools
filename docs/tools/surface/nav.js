/* 质感这一站的左栏导航。
   只有这一份：每个专题页都从这里渲染左栏，总览页的卡片也按它的顺序排。
   加专题 = 在这里补一行 + 建 docs/tools/surface/<slug>/index.html，
   tools/test-surface.mjs 会核对每条都指向真实存在的页面、每个目录都在名单里，
   tools/check.mjs 会核对每个专题页都引了这份数据。

   分组是按「这是哪一类东西」分的，不是按重要程度：
   材质 = 颜色怎么落到一层东西上；形状 = 几何；令牌 = 把散值收成变量。 */

(function (root) {
  'use strict';

  root.AzSurfaceNav = {
    title: '质感',
    groups: [
      {
        name: '材质',
        items: [
          { slug: 'opacity', title: '透明度', blurb: '半透明压在底上实际是什么色、够不够对比度，以及禁用态为什么不能用 opacity' },
          { slug: 'glass', title: '毛玻璃', blurb: '后面滚过什么内容你控制不了，按最坏情况算：蒙层至少多不透明，字才稳过线' },
          { slug: 'gradient', title: '渐变', blurb: '字压在渐变上最难读的是哪一点，以及 sRGB 插值为什么中段会发灰' },
          { slug: 'shadow', title: '阴影', blurb: '元素边上那一圈实际有多浓、看不看得见；深色底上阴影失效，改用明度分层' },
          { slug: 'divider', title: '分割线', blurb: '只问一件事：看得见吗。浅色深色两套底各自要多深的线' },
        ],
      },
      {
        name: '形状',
        items: [
          { slug: 'radius', title: '圆角', blurb: '嵌套的规矩只有一条：内径 = 外径 − 间距。再给一套刻度，整站只用这几个数' },
        ],
      },
      {
        name: '令牌',
        items: [
          { slug: 'audit', title: '令牌体检', blurb: '粘一段 CSS，数一数圆角、阴影、透明度、z-index、字号、颜色各有几种' },
        ],
      },
    ],
  };

})(typeof window !== 'undefined' ? window : globalThis);
