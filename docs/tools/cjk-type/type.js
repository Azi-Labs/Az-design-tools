/* ============================================
   中文排版体检 · 引擎
   纯函数，不碰 DOM。挂在 window.AzType 下，file:// 直接打开也能调试。

   这个工具的立场：**大部分中文网页的排版问题，不是审美问题，是参数抄错了。**
   拉丁排版那套数值（行高 1.5、每行 45–75 字符、letter-spacing 收紧）
   是照着拉丁字母的形状调出来的，直接搬到方块字上，每一条的前提都不成立。

   所以这里的每一条都要能说清「拉丁那个数是怎么来的」和「换成汉字之后变成多少」，
   而不是丢一句「中文行高要大一点」。
   ============================================ */

(function (root) {
  'use strict';

  /* ---------- 0. 两个基本比例 ----------
     这两个数是整个工具的地基，也是它跟「凭感觉调」的区别所在。

     拉丁小写字母的主体高度（x-height）大约占 em 框的一半；
     而汉字的字面（实际有墨的方块）大约占 em 框的 86% —— 汉字是要填满格子的，
     这正是它跟拉丁字母最根本的差别。

     ⚠ 这两个都是**随字体变化的约数**，不是常数。界面上也这么标。
     它们的作用是把「中文看着挤」翻译成一个能算的量，不是拿来当精确值用。 */

  const X_HEIGHT = 0.52;     // 拉丁小写字母主体高度 / em，常见西文正文字体的区间是 0.48–0.56
  const CJK_FACE = 0.86;     // 汉字字面 / em，常见中文字体的区间是 0.83–0.90

  /* 行高换算：拉丁在 line-height L 下，两行墨迹之间的空白约是 L − X_HEIGHT。
     要让汉字看上去有同样宽裕的行间，就得让 L − CJK_FACE 等于同一个值。
     于是 L_cjk = L_latin + (CJK_FACE − X_HEIGHT) ≈ L_latin + 0.34。
     1.5 → 1.84，正好落在中文排版一贯的经验区间里 —— 两条路推到同一个数，
     这个模型才可信。 */
  function cjkLineHeight(latinLh) {
    return latinLh + (CJK_FACE - X_HEIGHT);
  }

  const LH_MIN = 1.7;        // 正文行高的下限，低于这个开始发挤
  const LH_MAX = 2.1;        // 高于这个开始散，段落读起来会断成一行一行
  const SIZE_MIN = 16;       // 正文字号下限
  const MEASURE_MIN = 28;    // 每行字数下限（太窄，眼睛频繁回扫）
  const MEASURE_MAX = 42;    // 每行字数上限（太宽，回扫容易串行）

  /* ---------- 1. 中文字体名 ----------
     用来判断 font-family 的顺序。只收确实存在的字体族名，
     宁可漏也不瞎猜 —— 认错一个名字，「西文排前面」这条就会误报。 */

  const CJK_FONTS = [
    'pingfang sc', 'pingfang tc', 'pingfang hk', 'pingfang',
    'microsoft yahei', 'microsoft jhenghei', 'msyh',
    'hiragino sans gb', 'hiragino sans', 'stheiti', 'stsong', 'stkaiti', 'stfangsong',
    'source han sans', 'source han serif', 'noto sans sc', 'noto sans tc',
    'noto serif sc', 'noto sans cjk', 'noto serif cjk',
    'harmonyos sans sc', 'harmonyos sans', 'misans', 'oppo sans', 'oneplus sans',
    'simsun', 'nsimsun', 'simhei', 'kaiti', 'fangsong', 'youyuan', 'lisu',
    'wenquanyi micro hei', 'wenquanyi zen hei', 'droid sans fallback',
    'sarasa gothic sc', 'lxgw wenkai', 'smiley sans',
    '苹方', '微软雅黑', '冬青黑体', '华文黑体', '华文宋体', '华文楷体',
    '思源黑体', '思源宋体', '宋体', '黑体', '楷体', '仿宋', '幼圆', '隶书',
    '鸿蒙黑体', '霞鹜文楷', '得意黑',
  ];

  // 这些不指向具体字形，判顺序的时候要跳过 —— 在中文系统上它们本来就落到中文字体，
  // 把它们算成「西文字体」或「中文字体」都是错的。
  const NEUTRAL_FONTS = [
    'system-ui', '-apple-system', 'blinkmacsystemfont', 'segoe ui',
    'sans-serif', 'serif', 'monospace', 'cursive', 'fantasy', 'ui-sans-serif',
    'ui-serif', 'ui-monospace', 'ui-rounded', 'inherit', 'initial', 'unset',
  ];

  function parseFontFamily(str) {
    if (!str) return [];
    return String(str).split(',').map(function (s) {
      const raw = s.trim().replace(/^["']|["']$/g, '');
      const low = raw.toLowerCase();
      return {
        raw: raw,
        cjk: CJK_FONTS.indexOf(low) >= 0,
        neutral: NEUTRAL_FONTS.indexOf(low) >= 0,
      };
    }).filter(function (f) { return f.raw; });
  }

  /* ---------- 2. CSS 体检 ----------
     每条结论都带三样：查到了什么、该是多少、为什么。
     缺了「为什么」的检查工具没法让人学到东西，下次照样写错。 */

  const LEVELS = { fail: 2, warn: 1, pass: 0 };

  function checkCss(input) {
    const s = input || {};
    const size = Number(s.fontSize) || 16;
    const lh = Number(s.lineHeight) || 1.5;
    const ls = Number(s.letterSpacing) || 0;      // em
    const weight = Number(s.fontWeight) || 400;
    const width = Number(s.measure) || 0;         // 容器宽，px
    const fonts = parseFontFamily(s.fontFamily);
    const out = [];
    const add = function (o) { out.push(o); };

    /* —— 行高 —— */
    const want = cjkLineHeight(1.5);
    if (lh < LH_MIN) {
      add({
        id: 'line-height', level: 'fail', title: '行高按拉丁的数给的',
        found: 'line-height: ' + lh,
        want: 'line-height: ' + LH_MIN + ' ~ ' + want.toFixed(2),
        why: '拉丁正文用 1.5 是舒服的，因为小写字母主体只占 em 框的一半左右（x-height ≈ '
          + X_HEIGHT + '），剩下的半格天然就是行间留白。汉字要把格子填满，字面约占 '
          + CJK_FACE + '。同样 1.5 的行高，实际留白从 ' + (1.5 - X_HEIGHT).toFixed(2)
          + ' em 掉到 ' + (1.5 - CJK_FACE).toFixed(2) + ' em，少了六成。'
          + '要让中文看上去跟拉丁 1.5 一样宽裕，得给到 ' + want.toFixed(2) + '。',
        fix: 'line-height: 1.8;',
      });
    } else if (lh > LH_MAX) {
      add({
        id: 'line-height', level: 'warn', title: '行高放得太开',
        found: 'line-height: ' + lh,
        want: 'line-height: ' + LH_MIN + ' ~ ' + LH_MAX,
        why: '行间比字还占地方的时候，段落会散成互不相干的一条条，'
          + '眼睛找不到「下一行在哪」。中文正文过了 ' + LH_MAX + ' 就开始有这个感觉。',
        fix: 'line-height: 1.8;',
      });
    } else {
      add({
        id: 'line-height', level: 'pass', title: '行高合适',
        found: 'line-height: ' + lh,
        want: LH_MIN + ' ~ ' + LH_MAX,
        why: '汉字字面约占 em 框的 ' + CJK_FACE + '，比拉丁小写字母高出 '
          + (CJK_FACE - X_HEIGHT).toFixed(2) + ' em，所以中文的行高本来就该比拉丁大这么多。',
      });
    }
    // 行高用 px 会挡住继承，标题跟正文没法共用一条规则
    if (s.lineHeightUnit && s.lineHeightUnit !== '') {
      add({
        id: 'line-height-unit', level: 'warn', title: '行高带了单位',
        found: 'line-height: ' + lh + s.lineHeightUnit,
        want: 'line-height: ' + lh + '（不带单位）',
        why: '带单位的行高会把算好的值传给子元素，子元素字号变了行高不跟着变；'
          + '不带单位传的是倍数，标题、脚注各自按自己的字号算。',
        fix: 'line-height: ' + lh + ';',
      });
    }

    /* —— 字号 —— */
    if (size < SIZE_MIN) {
      add({
        id: 'font-size', level: 'fail', title: '正文字号偏小',
        found: 'font-size: ' + size + 'px',
        want: 'font-size: ' + SIZE_MIN + 'px 起',
        why: '同样的字号，汉字要在方块里塞下十几笔，笔画之间的空隙远小于拉丁字母的字腔。'
          + '拉丁 14px 还清楚，中文 14px 已经开始糊。这是经验建议不是规范，'
          + '但正文低于 ' + SIZE_MIN + 'px 基本都会被抱怨。',
        fix: 'font-size: 16px;',
      });
    } else {
      add({
        id: 'font-size', level: 'pass', title: '字号够用',
        found: 'font-size: ' + size + 'px',
        want: SIZE_MIN + 'px 起',
        why: '汉字笔画密，比拉丁字母更吃字号。' + SIZE_MIN + 'px 是中文正文的经验下限。',
      });
    }

    /* —— 字间距 —— */
    if (ls < 0) {
      add({
        id: 'letter-spacing', level: 'fail', title: '字间距是负的',
        found: 'letter-spacing: ' + ls + 'em',
        want: 'letter-spacing: 0 ~ 0.05em',
        why: '收紧字距是拉丁排版的手法：大字号标题的字母之间有天然的视觉缝隙，收一点更紧凑。'
          + '汉字是等宽方块，字面已经贴着格子边，再收就是让笔画互相挤压。'
          + '中文标题要紧凑该换字重或换字体，不是负字距。',
        fix: 'letter-spacing: 0;',
      });
    } else if (ls > 0.12) {
      add({
        id: 'letter-spacing', level: 'warn', title: '字间距放得过大',
        found: 'letter-spacing: ' + ls + 'em',
        want: '0 ~ 0.05em',
        why: '超过 0.1em 之后，字与字的间距接近词与词的间距，句子会读成一个个孤立的字。',
        fix: 'letter-spacing: 0.02em;',
      });
    } else {
      add({
        id: 'letter-spacing', level: 'pass', title: '字间距没问题',
        found: 'letter-spacing: ' + ls + 'em',
        want: '0 ~ 0.05em',
        why: '中文正文给 0 到 0.05em 之间都行；再多会把词拆散，负值则会挤压笔画。',
      });
    }

    /* —— 每行字数 ——
       这一条是中文独有的便宜：汉字就是 1em 宽，所以 max-width 用 em 写，
       数字直接等于每行字数。拉丁字母宽度不定，只能用 ch 近似。 */
    if (width > 0) {
      const cpl = width / size;
      const lo = Math.round(MEASURE_MIN * size), hi = Math.round(MEASURE_MAX * size);
      if (cpl > MEASURE_MAX) {
        add({
          id: 'measure', level: 'fail', title: '一行太多字',
          found: '容器 ' + width + 'px ÷ 字号 ' + size + 'px ≈ 每行 ' + cpl.toFixed(0) + ' 字',
          want: '每行 ' + MEASURE_MIN + '–' + MEASURE_MAX + ' 字（' + lo + '–' + hi + 'px）',
          why: '「每行 45–75 个字符」是拉丁排版的常识，但那说的是 character。'
            + '拉丁一个词平均五六个字母，45–75 字符其实只有十来个词。'
            + '照着数字套成 45–75 个汉字，信息量差了好几倍，一行读完眼睛已经找不到下一行的行首了。',
          fix: 'max-width: ' + MEASURE_MAX + 'em;   /* 汉字就是 1em 宽，这里的数字就是每行字数 */',
        });
      } else if (cpl < MEASURE_MIN) {
        add({
          id: 'measure', level: 'warn', title: '一行太少字',
          found: '每行约 ' + cpl.toFixed(0) + ' 字',
          want: '每行 ' + MEASURE_MIN + '–' + MEASURE_MAX + ' 字',
          why: '行太短，眼睛几乎一直在回扫，读长段落很累。手机上放宽一点没关系，'
            + '桌面端的正文栏别窄于 ' + MEASURE_MIN + ' 字。',
          fix: 'max-width: 36em;',
        });
      } else {
        add({
          id: 'measure', level: 'pass', title: '每行字数舒服',
          found: '每行约 ' + cpl.toFixed(0) + ' 字',
          want: MEASURE_MIN + '–' + MEASURE_MAX + ' 字',
          why: '汉字是等宽的，所以 max-width 写成 em，数字就等于每行字数。'
            + '这是中文排版比拉丁省事的地方，拉丁只能用 ch 近似。',
        });
      }
    }

    /* —— font-family 的顺序 —— */
    const hasCjk = fonts.some(function (f) { return f.cjk; });
    const hasFallback = fonts.some(function (f) { return f.neutral || f.cjk; });
    // 要判的是「具名中文字体排在了具名西文字体前面」，不是「第一个具名的是中文字体」。
    // `system-ui, "PingFang SC", sans-serif` 是正确写法：system-ui 在各系统上本来就
    // 既管西文又能回退到中文，后面跟中文字体只是补兜底 —— 按前一种写法会误报。
    // 只有当中文字体挡在具名西文字体前面时，西文才真的被它接管了。
    const iCjk = fonts.findIndex(function (f) { return f.cjk; });
    const iLatin = fonts.findIndex(function (f) { return !f.cjk && !f.neutral; });
    if (iCjk >= 0 && iLatin >= 0 && iCjk < iLatin) {
      add({
        id: 'font-order', level: 'fail', title: '中文字体排在了西文字体前面',
        found: '「' + fonts[iCjk].raw + '」排在「' + fonts[iLatin].raw + '」前面',
        want: '西文字体在前，中文字体在后',
        why: '浏览器是逐字回退的：第一个字体里有这个字就用它。'
          + '中文字体大多自带一套西文字形，而且通常不好看（宋体的西文尤其明显）。'
          + '把中文字体排在前面，页面上的拉丁字母和阿拉伯数字就全被它接管了。'
          + '反过来排，西文字体里没有汉字，汉字自然落到后面的中文字体，两边都用对。',
        fix: 'font-family: Inter, "PingFang SC", "Microsoft YaHei", sans-serif;',
      });
    } else if (!hasCjk && !hasFallback) {
      add({
        id: 'font-order', level: 'warn', title: '没有中文兜底',
        found: 'font-family: ' + (s.fontFamily || '(空)'),
        want: '末尾至少给一个中文字体或 sans-serif',
        why: '西文字体里没有汉字，一个中文兜底都不给，汉字会落到浏览器的默认字体上，'
          + 'Windows 下常常是宋体，正文用宋体在屏幕上并不好读。',
        fix: 'font-family: Inter, "PingFang SC", "Microsoft YaHei", sans-serif;',
      });
    } else if (iCjk >= 0 && iLatin < 0 && !fonts.some(function (f) { return f.neutral && f.raw.toLowerCase() !== 'sans-serif' && f.raw.toLowerCase() !== 'serif'; })) {
      // 只挂了中文字体，没有任何具名西文字体。顺序上没错，但拉丁字母和数字
      // 会全部用中文字体自带的那套西文字形 —— 宋体、雅黑的西文都相当粗糙。
      add({
        id: 'font-order', level: 'warn', title: '没给西文字体',
        found: '字体栈里只有中文字体：' + fonts.map(function (f) { return f.raw; }).join(', '),
        want: '前面加一个具名西文字体',
        why: '顺序没错，但页面上的拉丁字母和阿拉伯数字会全部落到中文字体自带的那套西文字形上。'
          + '中文字体的西文通常是配角，字宽、字重、间距都跟正文的汉字对不齐，'
          + '中英混排的段落会一眼看出「英文是硬塞进去的」。',
        fix: 'font-family: Inter, "PingFang SC", "Microsoft YaHei", sans-serif;',
      });
    } else {
      add({
        id: 'font-order', level: 'pass', title: '字体顺序正确',
        found: fonts.map(function (f) { return f.raw; }).join(', ') || '(未指定)',
        want: '西文在前、中文在后、留兜底',
        why: '浏览器逐字回退，西文字体在前就只接管它有的那些字，汉字自然落到后面的中文字体。',
      });
    }

    /* —— 字重 —— */
    if (weight < 400) {
      add({
        id: 'font-weight', level: 'fail', title: '正文用了细字重',
        found: 'font-weight: ' + weight,
        want: 'font-weight: 400 起',
        why: '细字重是拉丁排版里很讨好的一招，因为拉丁字母笔画少、线条长。'
          + '汉字在同样的方块里塞十几笔，笔画再细就会在屏幕的次像素渲染里断掉，'
          + '深色模式下更糟：亮字压暗底会产生光晕，把细笔画直接吃掉。',
        fix: 'font-weight: 400;',
      });
    } else if (weight > 400 && weight < 500) {
      add({
        id: 'font-weight', level: 'warn', title: '这个字重多半没有对应的字形',
        found: 'font-weight: ' + weight,
        want: '400 或 500',
        why: '中文字体很少提供 450 这种档位。没有对应字形时浏览器会做机械加粗（faux bold），'
          + '把每一笔往外描一圈，笔画多的字会糊成一团墨。',
        fix: 'font-weight: 500;',
      });
    } else {
      add({
        id: 'font-weight', level: 'pass', title: '字重没问题',
        found: 'font-weight: ' + weight,
        want: '400 起',
        why: '汉字笔画密，比拉丁字母更依赖字重撑住形状，正文别低于 400。',
      });
    }

    /* —— 标点挤压 —— */
    add(s.spacingTrim ? {
      id: 'punct', level: 'pass', title: '声明了标点挤压',
      found: 'text-spacing-trim: ' + s.spacingTrim,
      want: 'text-spacing-trim',
      why: '中文全角标点各占一个整字宽，但左引号、右引号、句号的墨迹只占一半，'
          + '另一半是空的。连着出现时（「。」「，」）会留下大片空洞，声明之后浏览器会把它挤掉。',
    } : {
      id: 'punct', level: 'warn', title: '没做标点挤压',
      found: '未声明 text-spacing-trim',
      want: 'text-spacing-trim: space-first',
      why: '中文全角标点各占一个整字宽，但墨迹通常只占一半。'
        + '「他说：「好。」」这样连着几个标点，中间会空出一大块。'
        + '这条属于渐进增强：不支持的浏览器忽略它，不会有副作用。',
      fix: 'text-spacing-trim: space-first;',
    });

    /* —— word-break —— */
    if (s.wordBreak === 'break-all') {
      add({
        id: 'word-break', level: 'fail', title: 'break-all 会把英文单词拦腰截断',
        found: 'word-break: break-all',
        want: 'overflow-wrap: anywhere',
        why: '汉字本来就能在任意两字之间断行，中文根本不需要 break-all。'
          + '加上它之后，段落里夹的英文单词和网址会从中间被切开，读起来很怪。'
          + '真正想解决的是「超长不断词把容器撑破」，那件事该用 overflow-wrap。',
        fix: 'overflow-wrap: anywhere;',
      });
    }

    /* —— 两端对齐 ——
       这一条跟拉丁排版的直觉正好相反，所以即使是「通过」也要解释一句。 */
    if (s.textAlign === 'justify') {
      add({
        id: 'justify', level: 'pass', title: '两端对齐，中文可以这么用',
        found: 'text-align: justify',
        want: '中文可用',
        why: '拉丁排版忌讳 justify，因为要靠拉大词间距凑齐行宽，容易出现贯穿段落的「白河」。'
          + '汉字是等宽方块，一行本来就基本齐平，微调的量很小，所以中文两端对齐是传统做法。'
          + '注意夹在中间的英文长词仍然可能被拉开，配一句 text-justify 更稳。',
      });
    }

    out.sort(function (a, b) { return LEVELS[b.level] - LEVELS[a.level]; });
    return out;
  }

  /* ---------- 3. 文本体检 ----------
     跟 CSS 无关的一类问题：标点本身写错了。
     AI 生成的中文里这几样几乎必现 —— 因为它是照着英文标点习惯拼出来的。 */

  const HAN = '一-鿿㐀-䶿';
  const HAN_RE = new RegExp('[' + HAN + ']');

  const TEXT_RULES = [
    {
      id: 'half-comma', name: '半角标点混进中文',
      re: new RegExp('[' + HAN + '][,;:!?]|[,;:!?][' + HAN + ']', 'g'),
      why: '中文标点是全角的，占一个整字宽；半角标点只占半格，夹在汉字中间会显得字挤在一起。'
        + '整篇混用两套标点，行与行的节奏也对不上。',
      fix: '把 , ; : ! ? 换成 ，；：！？',
    },
    {
      id: 'half-period', name: '英文句号当中文句号',
      // 汉字后面直接跟句点，且不是小数、不是域名、不是省略号
      re: new RegExp('[' + HAN + ']\\.(?![0-9a-zA-Z.])', 'g'),
      why: '中文句号是「。」。用「.」收尾，一段话读下来每一句都像没说完。',
      fix: '把句尾的 . 换成 。',
    },
    {
      id: 'ellipsis', name: '省略号写法不对',
      re: /\.{3,}|。{2,}|·{3,}/g,
      why: '中文省略号是「……」，两个 U+2026，共占两个字宽、六个点。'
        + '写成三个句点是英文的写法，写成「。。。」是打字习惯，都不是正规写法。',
      fix: '用 …… （两个 …）',
    },
    {
      id: 'dash', name: '破折号写法不对',
      re: /(?<![—-])(?:--|(?<!—)—(?!—))(?![—-])/g,
      why: '中文破折号是「——」，两个 U+2014 连成一条长横，占两个字宽。'
        + '单个「—」长度不够，读起来像连字符；「--」是纯打字机写法。',
      fix: '用 —— （两个 —）',
    },
    {
      id: 'quote', name: '用了直引号',
      re: new RegExp('["\'](?=[' + HAN + '])|(?<=[' + HAN + '])["\']', 'g'),
      why: '直引号 " 是打字机时代的产物，本身没有方向。'
        + '中文该用「」或成对的弯引号“ ”，读者才分得清引文从哪开始、到哪结束。',
      fix: '用 “ ” 或 「 」',
    },
    {
      id: 'ideographic-space', name: '用全角空格排版',
      re: /　/g,
      why: '全角空格常被拿来做首行缩进。它是文本内容，会被复制、被搜索、被朗读软件读出来。'
        + '缩进是排版，应该交给 CSS。',
      fix: 'text-indent: 2em;',
    },
  ];

  function checkText(text) {
    const s = String(text || '');
    const out = [];
    if (!s) return out;
    const hanCount = (s.match(new RegExp('[' + HAN + ']', 'g')) || []).length;
    for (const r of TEXT_RULES) {
      const re = new RegExp(r.re.source, r.re.flags);
      const hits = [];
      let m;
      while ((m = re.exec(s)) !== null) {
        hits.push({ index: m.index, text: m[0] });
        if (m[0].length === 0) re.lastIndex++;
        if (hits.length >= 200) break;
      }
      if (hits.length) {
        out.push({
          id: r.id, name: r.name, count: hits.length, why: r.why, fix: r.fix,
          // 给前后各留几个字，让人一眼认出是哪一处
          samples: hits.slice(0, 5).map(function (h) {
            return s.slice(Math.max(0, h.index - 8), h.index + h.text.length + 8).replace(/\n/g, ' ');
          }),
        });
      }
    }
    // 中英文之间要不要加空格是长期有争议的事，所以单独一档，只报不判
    const noSpace = (s.match(new RegExp('[' + HAN + '][A-Za-z0-9]|[A-Za-z0-9][' + HAN + ']', 'g')) || []).length;
    return { issues: out, hanCount: hanCount, mixedNoSpace: noSpace };
  }

  root.AzType = {
    X_HEIGHT: X_HEIGHT, CJK_FACE: CJK_FACE,
    LH_MIN: LH_MIN, LH_MAX: LH_MAX, SIZE_MIN: SIZE_MIN,
    MEASURE_MIN: MEASURE_MIN, MEASURE_MAX: MEASURE_MAX,
    CJK_FONTS: CJK_FONTS, NEUTRAL_FONTS: NEUTRAL_FONTS,
    TEXT_RULES: TEXT_RULES,
    cjkLineHeight: cjkLineHeight, parseFontFamily: parseFontFamily,
    checkCss: checkCss, checkText: checkText,
  };

})(typeof window !== 'undefined' ? window : globalThis);
