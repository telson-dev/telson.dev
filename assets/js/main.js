/* telson.dev — tiny progressive-enhancement script (no dependencies) */
(function () {
  'use strict';

  /* ---------- sticky nav ---------- */
  var nav = document.querySelector('.nav');
  if (nav) {
    var onScroll = function () {
      nav.classList.toggle('is-stuck', window.scrollY > 12);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  /* ---------- mobile menu ---------- */
  var toggle = document.querySelector('.nav__toggle');
  var links = document.querySelector('.nav__links');
  if (toggle && links) {
    toggle.addEventListener('click', function () {
      var open = links.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    links.addEventListener('click', function (e) {
      if (e.target.closest('a')) {
        links.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  /* ---------- scroll reveal ---------- */
  var revealables = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && revealables.length) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    revealables.forEach(function (el) { io.observe(el); });
  } else {
    revealables.forEach(function (el) { el.classList.add('is-in'); });
  }

  /* ---------- toast (single instance) ---------- */
  var toastEl = null;
  var toastTimer = null;

  function showToast(text, isError) {
    if (toastEl && toastEl.parentNode) {
      clearTimeout(toastTimer);
      toastEl.parentNode.removeChild(toastEl);
    }
    var el = document.createElement('div');
    el.className = 'toast' + (isError ? ' toast--err' : '');
    el.setAttribute('role', 'status');
    el.textContent = text;
    document.body.appendChild(el);
    toastEl = el;
    toastTimer = setTimeout(function () {
      el.classList.add('is-out');
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
        if (toastEl === el) toastEl = null;
      }, 220);
    }, 1800);
  }

  /* ---------- clipboard ---------- */
  function copyText(text, onOk, onFail) {
    function legacy() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      if (ok) { onOk(); } else { onFail(); }
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(onOk, legacy);
    } else {
      legacy();
    }
  }

  /* ---------- copy buttons ---------- */
  document.querySelectorAll('[data-copy]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var text = btn.getAttribute('data-copy');
      var doneLabel = btn.getAttribute('data-copy-done') || '已复制';
      var isSmall = btn.classList.contains('copy');
      var oldLabel = isSmall ? btn.textContent : null;

      copyText(text, function () {
        showToast(text.length <= 46 ? doneLabel + '：' + text : doneLabel);
        if (isSmall) {
          btn.textContent = doneLabel;
          btn.classList.add('is-done');
          setTimeout(function () {
            btn.textContent = oldLabel;
            btn.classList.remove('is-done');
          }, 1600);
        }
      }, function () {
        showToast('复制失败，请手动选中：' + text, true);
      });
    });
  });

  /* ---------- global language toggle (zh / en) ---------- */
  (function i18n() {
    var toggles = document.querySelectorAll('.lang-toggle [data-lang]');
    if (!toggles.length) return;

    var STORAGE_KEY = 'telson.lang';

    /* 词表：键为页面上出现的原始中文文本（去首尾空白后精确匹配） */
    var DICT = {
      '首页': 'Home',
      '作品': 'Work',
      '接单': 'Services',
      '接单 · 找我干活': 'Hire me',
      '复制': 'Copy',
      '邮箱': 'Email',
      '。': '.',
      '独立开发者 · Independent Developer': 'Independent developer',
      '独立开发者 · AI 工具 / 自动化 / 网页': 'Independent developer · AI tools / automation / websites',
      '了解 Pro →': 'Learn about Pro →',
      '把想法做成': 'Turning ideas into ',
      '能用的软件': 'software that works',
      '我写 AI 工具、自动化脚本和小而美的网页。代表作': 'I build AI tools, automation scripts and small, fast websites. Featured project:',
      '接单 · 说说你的需求': 'Hire me · tell me what you need',
      '看看我做过什么': "See what I've built",
      '自动化': 'Automation',
      '静态站': 'Static sites',
      '精选作品': 'Featured work',
      '开源的 MCP 服务器。不用交出 SSH，也不用登录面板——在对话里说一句话，服务器就动起来了。': 'Open-source MCP server. No SSH, no panel logins — one sentence in chat and your server moves.',
      'v0.2.3 · MIT · 已发布': 'v0.2.3 · MIT · released',
      '用自然语言，管好你的游戏服务器': 'Manage your game servers in plain language',
      '支持 Pterodactyl v1 与 Pelican。服务器列表、电源控制、控制台指令、文件管理、一键备份，全部走面板 API，权限最小化：只读模式和危险操作二次确认默认开启，API Key 永远留在你本机。': 'Works with Pterodactyl v1 and Pelican. Server list, power control, console, file management, one-click backups — all through the panel API with least privilege: read-only mode and confirmation for risky actions on by default, and the API key never leaves your machine.',
      '项目详情 →': 'Project details →',
      '需要人帮你把东西做出来？': 'Need someone to build it?',
      '代码交付、异步沟通、说清楚就干活。小单当天开工，大单先出方案再报价。': 'Code delivered, async communication, clear scope then work. Small jobs start the same day; larger ones get a plan and a quote first.',
      '自动化脚本与爬虫': 'Automation and scraping',
      '把重复劳动交给代码：数据采集、批量处理、定时任务、报表生成、Excel 自动化。': 'Hand repetitive work to code: scraping, batch processing, scheduled tasks, reports, Excel automation.',
      '¥199 起': 'from ¥199',
      '网页与工具站': 'Websites and tools',
      '产品官网、落地页、内部工具。响应式、加载快、直接能上线，源码完整交付。': 'Product sites, landing pages, internal tools. Responsive, fast, ready to ship — full source included.',
      '¥499 起': 'from ¥499',
      'AI / MCP 工具定制': 'AI / MCP tooling',
      '把你的业务接进 Claude、Cursor：MCP Server、Agent 工具链、模型调用与自动化流程。': 'Plug your business into Claude and Cursor: MCP servers, agent toolchains, model calls, automation.',
      '查看完整服务与报价 →': 'See full services and pricing →',
      '关于': 'About',
      '写代码，也写文档。': 'I write code — and docs.',
      '我是 telson，独立开发者。喜欢把 AI 和代码拼在一起，做出真正能用的东西： 有能跑起来的开源项目，有能上线的网站，也有把想法变成 30 秒画面的渲染管线。': "I'm telson, an independent developer. I like putting AI and code together to ship things that work: open-source projects that run, websites that go live, and a render pipeline that turns an idea into a 30-second film.",
      '我更在意「交付出来能不能用」，而不是「代码写了多少行」。 这台网站也是手写的静态站——零框架、零外部依赖、单文件 CSS。': 'I care whether the handover actually works, not how many lines it took. This site is hand-written and static — no framework, no external dependencies, one CSS file.',
      '快速了解': 'Quick facts',
      '开源项目': 'Open source',
      '：Pteropilot（GitHub + PyPI，MIT）': ': Pteropilot (GitHub + PyPI, MIT)',
      '擅长': 'Focus',
      '：Python 自动化、TypeScript 前端、MCP / Agent 工具': ': Python automation, TypeScript front-end, MCP / agent tooling',
      '工作方式': 'How I work',
      '：文字沟通、异步交付、源码全给': ': text only, async delivery, full source',
      '联系': 'Contact',
      '：QQ 邮箱，24 小时内回复': ': QQ email, reply within 24h',
      '看接单说明 →': 'See how hiring works →',
      '有需求？复制邮箱，写封邮件给我。': 'Got something in mind? Copy my email and write to me.',
      '把「要做什么、给谁用、什么时候要」写清楚发过来，我会先回一个方案和报价。 学生项目和开源项目可以聊价格。': "Send what you want built, who it's for and when you need it. I'll reply with a plan and a quote. Student and open-source projects can be negotiated.",

      '接单 · Services': 'Services',
      '把你的需求，': 'Turn your requirements into ',
      '变成能用的代码': 'working code',
      '小工具、脚本、网站、AI 定制——我负责写代码和交付，你负责说清楚要什么。 全程文字沟通、异步交付，源码全部给你，不留后手。': 'Small tools, scripts, websites and AI work — I write and deliver the code, you just say clearly what you need. Text-only, async delivery, full source included, no lock-in.',
      '复制邮箱地址': 'Copy email address',
      '先看报价': 'See pricing',
      '24 小时内回复': 'Reply within 24h',
      '含 2 次修改': '2 revisions included',
      '源码交付': 'Full source',
      '7 天 bug 修复': '7-day bug fixes',
      '服务与报价': 'Services and pricing',
      '做什么，多少钱': 'What I build and what it costs',
      '下面是起步价。实际价格看需求复杂度，先报方案再动手，不会做到一半加价。': 'These are starting prices. Final price depends on complexity; you get a plan and quote first, and no mid-job price hikes.',
      '自动化脚本 / 爬虫 / 数据处理': 'Automation, scraping, data processing',
      '数据采集、批量改名、定时任务、Excel / CSV 自动化、接口对接、报表生成。交付可运行的 Python 脚本与使用说明。': 'Scraping, batch renaming, scheduled jobs, Excel / CSV automation, API integration, reports. You get runnable Python scripts plus docs.',
      '¥199 起 · 通常 1-3 天': 'from ¥199 · usually 1-3 days',
      '网页 / 落地页 / 工具站': 'Websites, landing pages, tools',
      '产品官网、活动落地页、内部工具、文档站。响应式、加载快、无多余依赖，源码与部署说明一起交付。': 'Product sites, campaign pages, internal tools, docs sites. Responsive, fast, no bloat; source and deploy notes included.',
      '¥499 起 · 通常 3-7 天': 'from ¥499 · usually 3-7 days',
      '把业务接进 Claude、Cursor：MCP Server、Agent 工具链、模型调用、自动化工作流。可参考我的开源项目 Pteropilot。': 'Plug your business into Claude and Cursor: MCP servers, agent toolchains, model calls, automation. See my open-source Pteropilot for an example.',
      '¥499 起 · 通常 3-10 天': 'from ¥499 · usually 3-10 days',
      '视频剪辑 / 产品宣传片': 'Video editing, product films',
      '30-60 秒产品短片、动效字幕、配乐。程序化渲染管线保证品牌色、字体、节奏一致（见作品页）。': '30-60s product films, animated captions, original music. A programmatic render pipeline keeps brand colours, type and pacing consistent (see Work).',
      '¥299 起 · 通常 2-5 天': 'from ¥299 · usually 2-5 days',
      '报价说明：': 'Pricing notes: ',
      '小单按件报价；需求不明确时先付定金做原型再定总价； 开源项目、学生项目、非商用项目可以谈价格； 加急按 1.5-2 倍计价。': 'Small jobs are quoted per piece; if scope is unclear, pay a deposit for a prototype before the final price; open-source, student and non-commercial projects are negotiable; rush jobs are charged at 1.5-2x.',
      '流程': 'Process',
      '从发消息到交付': 'From message to delivery',
      '发需求': 'Send the brief',
      '邮件写清：要做什么、给谁用、什么时候要、预算范围。有参考图或现有代码更好。': 'Email what to build, who it is for, when you need it, and your budget. Reference images or existing code help.',
      '报价与确认': 'Quote and confirm',
      '24 小时内回复方案、工期和价格。你确认后开始，需求有疑问会先问清楚。': 'You get a plan, timeline and price within 24h. Work starts after you confirm; anything unclear gets clarified first.',
      '付 50% 定金': 'Pay 50% deposit',
      '支持支付宝 / 微信。定金到账即排期开工，尾款验收后付。': 'Alipay or WeChat. Work is scheduled once the deposit arrives; the rest is paid after acceptance.',
      '开发与交付': 'Build and deliver',
      '阶段性给你看进度；交付可运行源码、仓库或压缩包，附使用与部署说明，含 2 次修改。': 'Progress updates along the way; delivery includes runnable source (repo or archive), usage and deploy notes, and 2 revisions.',
      '验收与售后': 'Acceptance and support',
      '你验收合格后付尾款。交付后 7 天内免费修 bug；新增需求另算。': 'Pay the rest after acceptance. Free bug fixes for 7 days after delivery; new features are quoted separately.',
      '标准': 'Standards',
      '交付清单与边界': 'What you get, what I will not do',
      '你会拿到': 'What you get',
      '可运行的完整源码（不是截图、不是 exe）': 'Complete runnable source (not a screenshot, not an .exe)',
      'README / 使用说明，别人也能看懂': 'README / usage notes anyone can follow',
      '部署或运行指导（需要的话远程协助）': 'Deploy or run guidance (remote help if needed)',
      '7 天内免费修 bug': 'Free bug fixes for 7 days',
      '不接的需求': 'What I will not take',
      '游戏外挂、私服、破解、绕过付费': 'Game cheats, private servers, cracking, paywall bypass',
      '刷量、刷单、代充、养号': 'Fake traffic, fake orders, top-ups, account farming',
      '爬取隐私数据、付费内容、绕过登录': 'Scraping private data or paywalled content, bypassing logins',
      '任何违法违规内容': 'Anything illegal',
      '这几类不接，也不用问价格。': 'I do not take these, so no need to ask for a price.',
      '下单前常问的': 'Common questions',
      '怎么付款？': 'How do I pay?',
      '先付 50% 定金开工，验收后付尾款。支持支付宝、微信、银行转账。小额单（¥100 以下）可以一次付清。': '50% deposit to start, the rest after acceptance. Alipay, WeChat, bank transfer. Jobs under ¥100 can be paid in full up front.',
      '多久能交付？': 'How long does it take?',
      '小脚本 1-3 天，网页 3-7 天，AI 定制 3-10 天。具体以报价时约定的工期为准；加急可谈。': 'Small scripts 1-3 days, websites 3-7 days, AI work 3-10 days. The quoted timeline applies; rush jobs are negotiable.',
      '可以开发票吗？': 'Can you issue an invoice?',
      '目前是个人开发者，暂不提供发票。需要合同可以出简单的书面约定。': 'I am an individual developer, so no formal invoices for now. For contracts I can write a simple agreement.',
      '需求做到一半要改怎么办？': 'What if requirements change halfway?',
      '报价里含 2 次修改。开发中新增的需求按工作量重新报价，不会擅自加钱，也不会白干。': 'The quote includes 2 revisions. New requests during the build are re-quoted by effort — no surprise charges, no free work either.',
      '能帮我上线吗？': 'Can you deploy it?',
      '可以给部署说明；需要远程协助或代部署，按 ¥99 一次性收取（含备案之外的服务器配置，不含域名备案）。': 'Deploy notes are included; remote help or done-for-you deployment is a one-off ¥99 (server setup only, domain registration not included).',
      '怎么沟通？': 'How do we communicate?',
      '以邮件和 QQ 为主，文字沟通、异步回复。复杂需求我会整理成需求清单，避免来回确认。': 'Email and QQ, text only, async replies. For complex work I turn the brief into a checklist to avoid back-and-forth.',
      '把需求发过来': 'Send me the brief',
      '邮件标题写「需求 + 一句话描述」，正文写清做什么、给谁用、什么时候要。 我 24 小时内回复；不合适也会直说。': 'Subject "project + one-line summary", body with what, for whom and when. I reply within 24h — and I will say so plainly if it is not a fit.',
      '先看看作品': 'See the work first',

      '—— 一个开源的 MCP 服务器，让 Claude、Cursor 用一句中文就能管理 Pterodactyl / Pelican 游戏服务器面板。': '— an open-source MCP server that lets Claude and Cursor manage Pterodactyl / Pelican game server panels in plain language.',
      'telson.dev · 手写静态站，无框架无依赖': 'telson.dev · Hand-written static site, no framework, no dependencies',
      '/ 紫': '/ purple',
      '作品 · Work': 'Work',
      '做过的东西': "Things I've built",
      '01 · 开源项目': '01 · Open source',
      '开源的 MCP server：让 Claude、Cursor 用自然语言管理 Pterodactyl / Pelican 游戏服务器。 面板 API 全功能覆盖（电源、控制台、文件、备份），权限最小化设计，API Key 不出本机。': 'Open-source MCP server: Claude and Cursor manage Pterodactyl / Pelican game servers in plain language. Full panel API coverage (power, console, files, backups) with least privilege; the API key never leaves your machine.',
      '30 秒产品宣传片': '30-second product film',
      '整支片子由代码生成：1080P60、1800 帧、分镜与动效全部写成确定性函数， 配乐用纯代码合成（126 BPM，drop 精确落在第 10 秒），全程没有剪辑软件、没有素材库、没有版权风险。': 'The whole film is generated by code: 1080P60, 1800 frames, every shot and animation a deterministic function; music synthesised in pure code (126 BPM, drop exactly at 0:10). No editing suite, no stock library, no licensing risk.',
      '00:01 · 冷开场': '00:01 · Cold open',
      '00:13 · 工具链': '00:13 · Toolchain',
      '00:26 · 收尾': '00:26 · Outro',
      '技术做法': 'How it works',
      '确定性动画': 'Deterministic animation',
      '：单个 HTML 画布，': ': one HTML canvas, ',
      ' 由秒数推导全部画面': ' derives every frame from the time value',
      '帧级渲染': 'Frame-level rendering',
      '：无头 Chrome 逐帧截图 → ffmpeg 编码，可重跑、可复现': ': headless Chrome captures every frame, ffmpeg encodes it — re-runnable and reproducible',
      '代码合成配乐': 'Music from code',
      '：纯 Python 标准库生成，节拍与画面共用同一组常量': ': generated with the Python standard library; beats and visuals share the same constants',
      '程序化质检': 'Programmatic QA',
      '：像素探针检查品牌色、文本边界 lint、60 点亮度扫描': ': pixel probes for brand colours, text-bounds lint, a 60-point luminance sweep',
      '参数': 'Specs',
      '时长 30.000 秒，126 BPM，drop @10s': '30.000 s, 126 BPM, drop @10s',
      '品牌色：青': 'Brand: cyan',
      '纯音乐 + 屏幕字幕，无配音': 'Original music + on-screen captions, no voice-over',
      'B 站观看 ↗': 'Watch on Bilibili ↗',
      '站内播放 →': 'Play here →',
      '你正在看的这台网站。手写 HTML / CSS / JS，没有框架、没有构建步骤、没有外部字体和依赖， 一个': 'The site you are on. Hand-written HTML / CSS / JS — no framework, no build step, no external fonts or dependencies; one ',
      '就能部署。': ' deploys it.',
      '四个页面、一个 CSS 文件、一个 30 行的 JS': 'Four pages, one CSS file, about 30 lines of JS',
      '响应式布局，移动端可读': 'Responsive, readable on mobile',
      '支持中英双语切换（Pteropilot 页）': 'Chinese / English toggle on every page',
      '首屏无外部请求，加载快': 'No external requests on first load',
      '技术栈': 'Stack',
      '零依赖': 'Zero deps',
      '自己写站点的好处：想改哪儿改哪儿，不用跟框架斗智斗勇。': 'Hand-written means you change whatever you want, without fighting a framework.',
      '下一步': 'Next',
      '你也可以有一个这样的东西': 'You could have something like this too',
      '工具、网站、脚本、短片——说清楚你要什么，我来拆成能交付的活。': 'Tools, sites, scripts, films — say what you need and I will break it into deliverable work.',
      '看接单服务 →': 'See services →',
      '复制邮箱': 'Copy email',

      '这个页面': 'This page ',
      '好像被删掉了': 'seems to be gone',
      '地址可能写错了，或者它本来就不存在。回首页或者看看作品吧。': 'The address may be wrong, or it never existed. Head back home or take a look at the work.',
      '回首页': 'Back home',
      '看作品': 'See work'
    };

    /* 繁体文本映射：键为简体原文（norm 忽略空白后整节点精确匹配），只收运行时真正能走到的文本节点；
       data-zh/data-en 元素与 code/pre/textarea 等在 TreeWalker 里被跳过，不收；与 DICT 不要求一一对应 */
    var TW_DICT = {
      '首页': '首頁',
      '接单': '接單',
      '接单 · 找我干活': '接單 · 找我幹活',
      '复制': '複製',
      '邮箱': '郵箱',
      '独立开发者 · Independent Developer': '獨立開發者 · Independent Developer',
      '能用的软件': '能用的軟體',
      '我写 AI 工具、自动化脚本和小而美的网页。代表作': '我寫 AI 工具、自動化指令碼和小而美的網頁。代表作',
      '接单 · 说说你的需求': '接單 · 說說你的需求',
      '看看我做过什么': '看看我做過什麼',
      '自动化': '自動化',
      '静态站': '靜態站',
      '精选作品': '精選作品',
      '开源的 MCP 服务器。不用交出 SSH，也不用登录面板——在对话里说一句话，服务器就动起来了。': '開源的 MCP 伺服器。不用交出 SSH，也不用登入面板——在對話裡說一句話，伺服器就動起來了。',
      'v0.2.3 · MIT · 已发布': 'v0.2.3 · MIT · 已釋出',
      '用自然语言，管好你的游戏服务器': '用自然語言，管好你的遊戲伺服器',
      '支持 Pterodactyl v1 与 Pelican。服务器列表、电源控制、控制台指令、文件管理、一键备份，全部走面板 API，权限最小化：只读模式和危险操作二次确认默认开启，API Key 永远留在你本机。': '支援 Pterodactyl v1 與 Pelican。伺服器列表、電源控制、控制檯指令、檔案管理、一鍵備份，全部走面板 API，許可權最小化：只讀模式和危險操作二次確認預設開啟，API Key 永遠留在你本機。',
      '项目详情 →': '專案詳情 →',
      '需要人帮你把东西做出来？': '需要人幫你把東西做出來？',
      '代码交付、异步沟通、说清楚就干活。小单当天开工，大单先出方案再报价。': '程式碼交付、非同步溝通、說清楚就幹活。小單當天開工，大單先出方案再報價。',
      '自动化脚本与爬虫': '自動化指令碼與爬蟲',
      '把重复劳动交给代码：数据采集、批量处理、定时任务、报表生成、Excel 自动化。': '把重複勞動交給程式碼：資料採集、批次處理、定時任務、報表生成、Excel 自動化。',
      '网页与工具站': '網頁與工具站',
      '产品官网、落地页、内部工具。响应式、加载快、直接能上线，源码完整交付。': '產品官網、落地頁、內部工具。響應式、載入快、直接能上線，原始碼完整交付。',
      'AI / MCP 工具定制': 'AI / MCP 工具定製',
      '把你的业务接进 Claude、Cursor：MCP Server、Agent 工具链、模型调用与自动化流程。': '把你的業務接進 Claude、Cursor：MCP Server、Agent 工具鏈、模型呼叫與自動化流程。',
      '查看完整服务与报价 →': '檢視完整服務與報價 →',
      '关于': '關於',
      '写代码，也写文档。': '寫程式碼，也寫文件。',
      '我是 telson，独立开发者。喜欢把 AI 和代码拼在一起，做出真正能用的东西： 有能跑起来的开源项目，有能上线的网站，也有把想法变成 30 秒画面的渲染管线。': '我是 telson，獨立開發者。喜歡把 AI 和程式碼拼在一起，做出真正能用的東西： 有能跑起來的開源專案，有能上線的網站，也有把想法變成 30 秒畫面的渲染管線。',
      '我更在意「交付出来能不能用」，而不是「代码写了多少行」。 这台网站也是手写的静态站——零框架、零外部依赖、单文件 CSS。': '我更在意「交付出來能不能用」，而不是「程式碼寫了多少行」。 這臺網站也是手寫的靜態站——零框架、零外部依賴、單檔案 CSS。',
      '快速了解': '快速瞭解',
      '开源项目': '開源專案',
      '擅长': '擅長',
      '：Python 自动化、TypeScript 前端、MCP / Agent 工具': '：Python 自動化、TypeScript 前端、MCP / Agent 工具',
      '：文字沟通、异步交付、源码全给': '：文字溝通、非同步交付、原始碼全給',
      '联系': '聯絡',
      '：QQ 邮箱，24 小时内回复': '：QQ 郵箱，24 小時內回覆',
      '看接单说明 →': '看接單說明 →',
      '有需求？复制邮箱，写封邮件给我。': '有需求？複製郵箱，寫封郵件給我。',
      '把「要做什么、给谁用、什么时候要」写清楚发过来，我会先回一个方案和报价。 学生项目和开源项目可以聊价格。': '把「要做什麼、給誰用、什麼時候要」寫清楚發過來，我會先回一個方案和報價。 學生專案和開源專案可以聊價格。',
      '接单 · Services': '接單 · Services',
      '变成能用的代码': '變成能用的程式碼',
      '小工具、脚本、网站、AI 定制——我负责写代码和交付，你负责说清楚要什么。 全程文字沟通、异步交付，源码全部给你，不留后手。': '小工具、指令碼、網站、AI 定製——我負責寫程式碼和交付，你負責說清楚要什麼。 全程文字溝通、非同步交付，原始碼全部給你，不留後手。',
      '复制邮箱地址': '複製郵箱地址',
      '先看报价': '先看報價',
      '24 小时内回复': '24 小時內回覆',
      '源码交付': '原始碼交付',
      '7 天 bug 修复': '7 天 bug 修復',
      '服务与报价': '服務與報價',
      '做什么，多少钱': '做什麼，多少錢',
      '下面是起步价。实际价格看需求复杂度，先报方案再动手，不会做到一半加价。': '下面是起步價。實際價格看需求複雜度，先報方案再動手，不會做到一半加價。',
      '自动化脚本 / 爬虫 / 数据处理': '自動化指令碼 / 爬蟲 / 資料處理',
      '数据采集、批量改名、定时任务、Excel / CSV 自动化、接口对接、报表生成。交付可运行的 Python 脚本与使用说明。': '資料採集、批次改名、定時任務、Excel / CSV 自動化、介面對接、報表生成。交付可執行的 Python 指令碼與使用說明。',
      '网页 / 落地页 / 工具站': '網頁 / 落地頁 / 工具站',
      '产品官网、活动落地页、内部工具、文档站。响应式、加载快、无多余依赖，源码与部署说明一起交付。': '產品官網、活動落地頁、內部工具、文件站。響應式、載入快、無多餘依賴，原始碼與部署說明一起交付。',
      '把业务接进 Claude、Cursor：MCP Server、Agent 工具链、模型调用、自动化工作流。可参考我的开源项目 Pteropilot。': '把業務接進 Claude、Cursor：MCP Server、Agent 工具鏈、模型呼叫、自動化工作流。可參考我的開源專案 Pteropilot。',
      '视频剪辑 / 产品宣传片': '影片剪輯 / 產品宣傳片',
      '30-60 秒产品短片、动效字幕、配乐。程序化渲染管线保证品牌色、字体、节奏一致（见作品页）。': '30-60 秒產品短片、動效字幕、配樂。程式化渲染管線保證品牌色、字型、節奏一致（見作品頁）。',
      '报价说明：': '報價說明：',
      '小单按件报价；需求不明确时先付定金做原型再定总价； 开源项目、学生项目、非商用项目可以谈价格； 加急按 1.5-2 倍计价。': '小單按件報價；需求不明確時先付定金做原型再定總價； 開源專案、學生專案、非商用專案可以談價格； 加急按 1.5-2 倍計價。',
      '从发消息到交付': '從發訊息到交付',
      '发需求': '發需求',
      '邮件写清：要做什么、给谁用、什么时候要、预算范围。有参考图或现有代码更好。': '郵件寫清：要做什麼、給誰用、什麼時候要、預算範圍。有參考圖或現有程式碼更好。',
      '报价与确认': '報價與確認',
      '24 小时内回复方案、工期和价格。你确认后开始，需求有疑问会先问清楚。': '24 小時內回覆方案、工期和價格。你確認後開始，需求有疑問會先問清楚。',
      '支持支付宝 / 微信。定金到账即排期开工，尾款验收后付。': '支援支付寶 / 微信。定金到賬即排期開工，尾款驗收後付。',
      '开发与交付': '開發與交付',
      '阶段性给你看进度；交付可运行源码、仓库或压缩包，附使用与部署说明，含 2 次修改。': '階段性給你看進度；交付可執行原始碼、倉庫或壓縮包，附使用與部署說明，含 2 次修改。',
      '验收与售后': '驗收與售後',
      '你验收合格后付尾款。交付后 7 天内免费修 bug；新增需求另算。': '你驗收合格後付尾款。交付後 7 天內免費修 bug；新增需求另算。',
      '标准': '標準',
      '交付清单与边界': '交付清單與邊界',
      '你会拿到': '你會拿到',
      '可运行的完整源码（不是截图、不是 exe）': '可執行的完整原始碼（不是截圖、不是 exe）',
      'README / 使用说明，别人也能看懂': 'README / 使用說明，別人也能看懂',
      '部署或运行指导（需要的话远程协助）': '部署或執行指導（需要的話遠端協助）',
      '7 天内免费修 bug': '7 天內免費修 bug',
      '游戏外挂、私服、破解、绕过付费': '遊戲外掛、私服、破解、繞過付費',
      '刷量、刷单、代充、养号': '刷量、刷單、代充、養號',
      '爬取隐私数据、付费内容、绕过登录': '爬取隱私資料、付費內容、繞過登入',
      '任何违法违规内容': '任何違法違規內容',
      '这几类不接，也不用问价格。': '這幾類不接，也不用問價格。',
      '下单前常问的': '下單前常問的',
      '怎么付款？': '怎麼付款？',
      '先付 50% 定金开工，验收后付尾款。支持支付宝、微信、银行转账。小额单（¥100 以下）可以一次付清。': '先付 50% 定金開工，驗收後付尾款。支援支付寶、微信、銀行轉賬。小額單（¥100 以下）可以一次付清。',
      '小脚本 1-3 天，网页 3-7 天，AI 定制 3-10 天。具体以报价时约定的工期为准；加急可谈。': '小指令碼 1-3 天，網頁 3-7 天，AI 定製 3-10 天。具體以報價時約定的工期為準；加急可談。',
      '可以开发票吗？': '可以開發票嗎？',
      '目前是个人开发者，暂不提供发票。需要合同可以出简单的书面约定。': '目前是個人開發者，暫不提供發票。需要合同可以出簡單的書面約定。',
      '需求做到一半要改怎么办？': '需求做到一半要改怎麼辦？',
      '报价里含 2 次修改。开发中新增的需求按工作量重新报价，不会擅自加钱，也不会白干。': '報價裡含 2 次修改。開發中新增的需求按工作量重新報價，不會擅自加錢，也不會白乾。',
      '能帮我上线吗？': '能幫我上線嗎？',
      '可以给部署说明；需要远程协助或代部署，按 ¥99 一次性收取（含备案之外的服务器配置，不含域名备案）。': '可以給部署說明；需要遠端協助或代部署，按 ¥99 一次性收取（含備案之外的伺服器配置，不含域名備案）。',
      '怎么沟通？': '怎麼溝通？',
      '以邮件和 QQ 为主，文字沟通、异步回复。复杂需求我会整理成需求清单，避免来回确认。': '以郵件和 QQ 為主，文字溝通、非同步回覆。複雜需求我會整理成需求清單，避免來回確認。',
      '把需求发过来': '把需求發過來',
      '邮件标题写「需求 + 一句话描述」，正文写清做什么、给谁用、什么时候要。 我 24 小时内回复；不合适也会直说。': '郵件標題寫「需求 + 一句話描述」，正文寫清做什麼、給誰用、什麼時候要。 我 24 小時內回覆；不合適也會直說。',
      '—— 一个开源的 MCP 服务器，让 Claude、Cursor 用一句中文就能管理 Pterodactyl / Pelican 游戏服务器面板。': '—— 一個開源的 MCP 伺服器，讓 Claude、Cursor 用一句中文就能管理 Pterodactyl / Pelican 遊戲伺服器面板。',
      'telson.dev · 手写静态站，无框架无依赖': 'telson.dev · 手寫靜態站，無框架無依賴',
      '做过的东西': '做過的東西',
      '01 · 开源项目': '01 · 開源專案',
      '开源的 MCP server：让 Claude、Cursor 用自然语言管理 Pterodactyl / Pelican 游戏服务器。 面板 API 全功能覆盖（电源、控制台、文件、备份），权限最小化设计，API Key 不出本机。': '開源的 MCP server：讓 Claude、Cursor 用自然語言管理 Pterodactyl / Pelican 遊戲伺服器。 面板 API 全功能覆蓋（電源、控制檯、檔案、備份），許可權最小化設計，API Key 不出本機。',
      '30 秒产品宣传片': '30 秒產品宣傳片',
      '整支片子由代码生成：1080P60、1800 帧、分镜与动效全部写成确定性函数， 配乐用纯代码合成（126 BPM，drop 精确落在第 10 秒），全程没有剪辑软件、没有素材库、没有版权风险。': '整支片子由程式碼生成：1080P60、1800 幀、分鏡與動效全部寫成確定性函式， 配樂用純程式碼合成（126 BPM，drop 精確落在第 10 秒），全程沒有剪輯軟體、沒有素材庫、沒有版權風險。',
      '00:01 · 冷开场': '00:01 · 冷開場',
      '00:13 · 工具链': '00:13 · 工具鏈',
      '技术做法': '技術做法',
      '确定性动画': '確定性動畫',
      '：单个 HTML 画布，': '：單個 HTML 畫布，',
      ' 由秒数推导全部画面': ' 由秒數推導全部畫面',
      '帧级渲染': '幀級渲染',
      '：无头 Chrome 逐帧截图 → ffmpeg 编码，可重跑、可复现': '：無頭 Chrome 逐幀截圖 → ffmpeg 編碼，可重跑、可復現',
      '代码合成配乐': '程式碼合成配樂',
      '：纯 Python 标准库生成，节拍与画面共用同一组常量': '：純 Python 標準庫生成，節拍與畫面共用同一組常量',
      '程序化质检': '程式化質檢',
      '：像素探针检查品牌色、文本边界 lint、60 点亮度扫描': '：畫素探針檢查品牌色、文字邊界 lint、60 點亮度掃描',
      '参数': '引數',
      '时长 30.000 秒，126 BPM，drop @10s': '時長 30.000 秒，126 BPM，drop @10s',
      '纯音乐 + 屏幕字幕，无配音': '純音樂 + 螢幕字幕，無配音',
      'B 站观看 ↗': 'B 站觀看 ↗',
      '站内播放 →': '站內播放 →',
      '你正在看的这台网站。手写 HTML / CSS / JS，没有框架、没有构建步骤、没有外部字体和依赖， 一个': '你正在看的這臺網站。手寫 HTML / CSS / JS，沒有框架、沒有構建步驟、沒有外部字型和依賴， 一個',
      '四个页面、一个 CSS 文件、一个 30 行的 JS': '四個頁面、一個 CSS 檔案、一個 30 行的 JS',
      '响应式布局，移动端可读': '響應式佈局，移動端可讀',
      '支持中英双语切换（Pteropilot 页）': '支援中英雙語切換（Pteropilot 頁）',
      '首屏无外部请求，加载快': '首屏無外部請求，載入快',
      '技术栈': '技術棧',
      '零依赖': '零依賴',
      '自己写站点的好处：想改哪儿改哪儿，不用跟框架斗智斗勇。': '自己寫站點的好處：想改哪兒改哪兒，不用跟框架鬥智鬥勇。',
      '你也可以有一个这样的东西': '你也可以有一個這樣的東西',
      '工具、网站、脚本、短片——说清楚你要什么，我来拆成能交付的活。': '工具、網站、指令碼、短片——說清楚你要什麼，我來拆成能交付的活。',
      '看接单服务 →': '看接單服務 →',
      '复制邮箱': '複製郵箱',
      '这个页面': '這個頁面',
      '好像被删掉了': '好像被刪掉了',
      '地址可能写错了，或者它本来就不存在。回首页或者看看作品吧。': '地址可能寫錯了，或者它本來就不存在。回首頁或者看看作品吧。',
      '回首页': '回首頁',
      '「smp 服最近一次备份是什么时候？没有就现在建一个」': '「smp 服最近一次備份是什麼時候？沒有就現在建一個」',
      '「smp 服的 IP 和端口是多少？」': '「smp 服的 IP 和埠是多少？」',
      '「列出我所有服务器和状态」': '「列出我所有伺服器和狀態」',
      '「往 creative 服上传这个插件并重启」': '「往 creative 服上傳這個外掛並重啟」',
      '「看看最近日志有没有崩溃信号」': '「看看最近日誌有沒有崩潰訊號」',
      '「这个服分配的数据库地址和账号是什么？」': '「這個服分配的資料庫地址和賬號是什麼？」',
      '了解 Pro →': '瞭解 Pro →',
      '云同步 · 自动更新': '雲同步 · 自動更新',
      '先只看，再动手': '先只看，再動手',
      '安装门槛': '安裝門檻',
      '把 pteropilot 加进你的 AI 客户端': '把 pteropilot 加進你的 AI 客戶端',
      '更新日志': '更新日誌',
      '独立开发者 · AI 工具 / 自动化 / 网页': '獨立開發者 · AI 工具 / 自動化 / 網頁',
      '用 uvx 一条命令': '用 uvx 一條命令',
      '用自然语言干活': '用自然語言幹活',
      '终身买断': '終身買斷',
      '能力覆盖': '能力覆蓋',
      '需要 AI 客户端': '需要 AI 客戶端',
      '02 · 付费产品': '02 · 付費產品',
      '03 · 视频管线': '03 · 影片管線',
      '05 · 小游戏': '05 · 小遊戲',
      '2.5D 等距沙盘，昼夜会真的黑下来、窗户和路灯亮起；1× 速度 5 分钟一天。\n            经营模式要算账（赤字不能动工），沙盒模式随便造。': '2.5D 等距沙盤，晝夜會真的黑下來、窗戶和路燈亮起；1× 速度 5 分鐘一天。\n            經營模式要算賬（赤字不能動工），沙盒模式隨便造。',
      '4K 下载 ↗': '4K 下載 ↗',
      '五个项目：一个能装进 AI 对话的开源工具，一个带图形界面的付费客户端，一条代码渲染出来的宣传片，\n        一台不靠框架的网站，以及一个能真的玩下去的城市经营游戏。': '五個專案：一個能裝進 AI 對話的開源工具，一個帶圖形介面的付費客戶端，一條程式碼渲染出來的宣傳片，\n        一臺不靠框架的網站，以及一個能真的玩下去的城市經營遊戲。',
      '产品详情 →': '產品詳情 →',
      '体块建筑三面分色，地形整层离屏缓存': '體塊建築三面分色，地形整層離屏快取',
      '你只划区': '你只劃區',
      '内置 AI': '內建 AI',
      '图形界面': '圖形介面',
      '城市经营': '城市經營',
      '存档走 localStorage，3 个手动槽位 + 自动档': '存檔走 localStorage，3 個手動槽位 + 自動檔',
      '打开游戏 →': '開啟遊戲 →',
      '把上面那套开源工具做成双击就能用的 Windows 客户端：不用装 Node、不用改 JSON，\n            标准版（桌面安装）与 Lite（便携版）一套授权。内置 17 个 AI 工具、多服务器总览、\n            自动备份与崩服告警，高危操作要二次确认。': '把上面那套開源工具做成雙擊就能用的 Windows 客戶端：不用裝 Node、不用改 JSON，\n            標準版（桌面安裝）與 Lite（便攜版）一套授權。內建 17 個 AI 工具、多伺服器總覽、\n            自動備份與崩服告警，高危操作要二次確認。',
      '换机直接填同一个码': '換機直接填同一個碼',
      '昼夜用合成图层，静态渐变与投影烘成位图：一帧约 16.5ms': '晝夜用合成圖層，靜態漸變與投影烘成點陣圖：一幀約 16.5ms',
      '河道与海岸线用极坐标 + 角向谐波 + 噪声生成，同种子逐字节一致': '河道與海岸線用極座標 + 角向諧波 + 噪聲生成，同種子逐位元組一致',
      '海中央的一座小岛，大小和形状由地图种子决定。开荒、修路、划住宅商业工业区，通水通电，\n            让市民和开发商自己把楼盖起来；地不够就填海造陆——只能贴着陆地填，越往深海越贵。': '海中央的一座小島，大小和形狀由地圖種子決定。開荒、修路、劃住宅商業工業區，通水通電，\n            讓市民和開發商自己把樓蓋起來；地不夠就填海造陸——只能貼著陸地填，越往深海越貴。',
      '海是边界': '海是邊界',
      '玩法要点': '玩法要點',
      '看夜景截图 ↗': '看夜景截圖 ↗',
      '种子生成': '種子生成',
      '自动备份': '自動備份',
      '连不上？先自检': '連不上？先自檢',
      '配套的宣传片是 45 秒 4K60，三种语言各一版，画面与配乐同样全部由代码生成。': '配套的宣傳片是 45 秒 4K60，三種語言各一版，畫面與配樂同樣全部由程式碼生成。',
      '：住宅区会长出低层住宅楼 → 多层公寓 → 高层住宅': '：住宅區會長出低層住宅樓 → 多層公寓 → 高層住宅',
      '：填海造陆 ¥800 起，每往深海一格 +¥700': '：填海造陸 ¥800 起，每往深海一格 +¥700',
      '：草地 / 沙滩 / 林地 / 缓丘，建设前先开荒': '：草地 / 沙灘 / 林地 / 緩丘，建設前先開荒',
      '：道路必须连到市政厅，缺水缺电的建筑会停摆': '：道路必須連到市政廳，缺水缺電的建築會停擺',
    };

    var COPY_DONE = { '已复制': 'Copied', '邮箱已复制': 'Email copied' };
    var originals = new WeakMap();

    function walkTextNodes(root, fn) {
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: function (node) {
          var parent = node.parentNode;
          if (!parent) return NodeFilter.FILTER_REJECT;
          var tag = parent.nodeName;
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'CODE' || tag === 'PRE' || tag === 'TEXTAREA') {
            return NodeFilter.FILTER_REJECT;
          }
          if (parent.closest && parent.closest('[data-zh][data-en]')) return NodeFilter.FILTER_REJECT;
          if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        }
      });
      var node;
      while ((node = walker.nextNode())) fn(node);
    }

    /* 键匹配忽略全部空白，规避 HTML 里的换行与缩进 */
    var norm = function (s) { return s.replace(/\s+/g, ''); };
    var INDEX = {};
    Object.keys(DICT).forEach(function (k) { INDEX[norm(k)] = DICT[k]; });

    /* 繁体索引：键为简体原文（同样忽略空白） */
    var TW_INDEX = {};
    Object.keys(TW_DICT).forEach(function (k) { TW_INDEX[norm(k)] = TW_DICT[k]; });

    function translateTextNodes(lang) {
      var isEn = lang === 'en';
      var isTw = lang === 'zh-TW';
      walkTextNodes(document.body, function (node) {
        if (!originals.has(node)) originals.set(node, node.nodeValue);
        var zh = originals.get(node);
        if (!isEn && !isTw) { node.nodeValue = zh; return; }
        var lead = (zh.match(/^\s*/) || [''])[0];
        var trail = (zh.match(/\s*$/) || [''])[0];
        var hit = isEn ? INDEX[norm(zh)] : TW_INDEX[norm(zh)];
        if (hit === undefined && isTw) hit = TW_INDEX[norm(zh)];
        node.nodeValue = hit === undefined ? zh : lead + hit + trail;
      });
    }

    function syncCopyButtons(lang) {
      document.querySelectorAll('[data-copy]').forEach(function (btn) {
        var zhLabel = btn.getAttribute('data-copy-done-zh');
        if (zhLabel === null) {
          zhLabel = btn.getAttribute('data-copy-done') || '已复制';
          btn.setAttribute('data-copy-done-zh', zhLabel);
        }
        btn.setAttribute('data-copy-done', lang === 'en' ? (COPY_DONE[zhLabel] || 'Copied') : zhLabel);
      });
    }

    function apply(lang) {
      var isEn = lang === 'en';
      var isTw = lang === 'zh-TW';
      activeLang = lang;
      document.documentElement.lang = isEn ? 'en' : (isTw ? 'zh-Hant-TW' : 'zh-CN');

      document.querySelectorAll('[data-zh][data-en]').forEach(function (el) {
        var attr = isEn ? 'data-en' : (isTw ? 'data-zh-tw' : 'data-zh');
        var value = el.getAttribute(attr);
        // 繁体缺译文时回退简体，避免出现空白
        if (value === null && isTw) value = el.getAttribute('data-zh');
        if (value !== null) el.innerHTML = value;
      });

      translateTextNodes(lang);
      syncCopyButtons(lang);

      var titleZh = document.body.getAttribute('data-title-zh');
      var titleEn = document.body.getAttribute('data-title-en');
      var titleTw = document.body.getAttribute('data-title-tw');
      if (isEn && titleEn) document.title = titleEn;
      else if (isTw) document.title = titleTw || titleZh || document.title;
      else if (titleZh) document.title = titleZh;

      toggles.forEach(function (b) {
        b.setAttribute('aria-pressed', b.getAttribute('data-lang') === lang ? 'true' : 'false');
      });

      syncPromoVideo(lang);

      try { localStorage.setItem(STORAGE_KEY, lang); } catch (e) {}
    }

    // 影片跟着语言换字幕：站点是三语，但嵌的影片原来只有简中版，
    // 切到 English 页面时片子里仍是中文字幕，读起来很割裂。
    // 页面用 data-video-zh / -tw / -en 给出各语言文件，缺哪个就退回简中。
    function syncPromoVideo(lang) {
      var v = document.querySelector('video[data-video-zh]');
      if (!v) return;
      var want = lang === 'en' ? v.getAttribute('data-video-en')
               : lang === 'zh-TW' ? v.getAttribute('data-video-tw')
               : v.getAttribute('data-video-zh');
      if (!want) want = v.getAttribute('data-video-zh');
      var srcEl = v.querySelector('source') || v;
      var now = srcEl.getAttribute('src') || '';
      if (now === want) return;

      // 已经播到一半的话换源后回到同一进度，别把用户丢回片头
      var at = v.currentTime || 0;
      var wasPlaying = !v.paused && !v.ended && at > 0;
      srcEl.setAttribute('src', want);
      v.load();
      if (at > 0) {
        var restore = function () {
          try { v.currentTime = at; } catch (e) {}
          v.removeEventListener('loadedmetadata', restore);
          if (wasPlaying) {
            var pr = v.play();
            if (pr && pr.catch) pr.catch(function () {});
          }
        };
        v.addEventListener('loadedmetadata', restore);
      }
    }

    toggles.forEach(function (b) {
      b.addEventListener('click', function () { apply(b.getAttribute('data-lang')); });
    });

    var saved = null;
    try { saved = localStorage.getItem(STORAGE_KEY); } catch (e) {}
    var activeLang = saved === 'en' ? 'en' : (saved === 'zh-TW' ? 'zh-TW' : 'zh');
    if (saved === 'en' || saved === 'zh-TW') apply(saved);

    /* ---------- 版本号：从 GitHub 拉取 pyproject.toml 解析，失败回退本地默认 ---------- */
    var VERSION_TOKEN_RE = /v\d+\.\d+\.\d+/g;
    function applyVersion(ver) {
      var zh = 'v' + ver + ' · MIT · 已发布';
      var en = 'v' + ver + ' · MIT · released';
      var zhTw = 'v' + ver + ' · MIT · 已釋出';
      Object.keys(DICT).forEach(function (k) {
        if (/^v\d+\.\d+\.\d+ · MIT · /.test(k)) delete DICT[k];
      });
      Object.keys(TW_DICT).forEach(function (k) {
        if (/^v\d+\.\d+\.\d+ · MIT · /.test(k)) delete TW_DICT[k];
      });
      DICT[zh] = en;
      TW_DICT[zh] = zhTw;
      TW_INDEX[norm(zh)] = zhTw;
      document.querySelectorAll('[data-version]').forEach(function (el) {
        if (el.hasAttribute('data-zh') && el.hasAttribute('data-en')) {
          // 更新日志/教程页的语义徽章也挂着 data-version，但文案里没有版本号；
          // 只更新真正含 vX.Y.Z 的徽章，避免把语义文案覆盖成版本号
          if (!/v\d+\.\d+\.\d+/.test(el.getAttribute('data-zh'))) return;
          el.setAttribute('data-zh', zh);
          el.setAttribute('data-en', en);
          el.setAttribute('data-zh-tw', zhTw);
          el.innerHTML = activeLang === 'en' ? en : (activeLang === 'zh-TW' ? zhTw : zh);
        } else {
          el.textContent = el.textContent.replace(VERSION_TOKEN_RE, 'v' + ver);
        }
      });
    }
    function parseVersion(txt) {
      var m = txt.match(/version\s*=\s*["']([^"']+)["']/);
      return m && m[1] ? m[1] : null;
    }
    function loadVersionFromGithub() {
      // 主路：GitHub API（contents 端点返回 base64）；备胎：raw CDN。都失败则保持本地默认。
      fetch('https://api.github.com/repos/telson-dev/pteropilot/contents/pyproject.toml', { cache: 'no-store' })
        .then(function (r) {
          if (!r.ok) throw new Error('http ' + r.status);
          return r.json();
        })
        .then(function (j) {
          var ver = parseVersion(j && j.content ? atob(j.content) : '');
          if (ver) applyVersion(ver);
        })
        .catch(function () {
          return fetch('https://raw.githubusercontent.com/telson-dev/pteropilot/main/pyproject.toml', { cache: 'no-store' })
            .then(function (r) {
              if (!r.ok) throw new Error('http ' + r.status);
              return r.text();
            })
            .then(function (txt) {
              var ver = parseVersion(txt);
              if (ver) applyVersion(ver);
            })
            .catch(function () { /* 两条路都失败：保持本地默认版本号 */ });
        });
    }
    // 页面自带版本源（如 pro.html 内联拉 pro-version.json）时不启动开源版拉取：
    // 两个异步 fetch 竞态时，晚回来的 GitHub 版本会把商业版徽章覆盖成开源版本号 + MIT 字样
    if (!document.querySelector('[data-version-source]')) loadVersionFromGithub();
  })();

  /* ---------- 首页闪烁标语（Minecraft 风格：每次刷新随机一条，点击换一条） ---------- */
  /* 标语写在 assets/splashes.txt 里，一行一条，以 # 开头的行是注释（不会显示）。 */
  (function heroSplash() {
    var el = document.getElementById('hero-splash');
    if (!el) return;
    var SPLASHES = [];
    function pick() {
      if (!SPLASHES.length) return; // 没填标语时保持页面默认，不显示空内容
      var i;
      do {
        i = Math.floor(Math.random() * SPLASHES.length);
      } while (SPLASHES.length > 1 && i === last);
      last = i;
      el.textContent = SPLASHES[i];
    }
    var last = -1;
    fetch('assets/splashes.txt', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.text() : ''; })
      .then(function (txt) {
        // 每行可以是「简体|繁体」；按当前语言取对应写法（没有 | 就原样用）
        var curLang = null;
        try { curLang = localStorage.getItem('telson.lang'); } catch (e) {}
        var useTw = curLang === 'zh-TW';
        SPLASHES = txt.split(/\r?\n/)
          .map(function (s) { return s.trim(); })
          .filter(function (s) { return s && s.charAt(0) !== '#'; })
          .map(function (s) {
            var parts = s.split('|');
            if (parts.length >= 2) return (useTw ? parts[1] : parts[0]).trim();
            return s;
          })
          .filter(function (s) { return !!s; });
        if (!SPLASHES.length) return;
        pick();
        el.addEventListener('click', pick);
      })
      .catch(function () { /* 加载失败则保持页面默认 */ });
  })();

  /* ---------- pointer-reactive grid (top of page only) ---------- */
  (function gridField() {
    var canvas = document.querySelector('.grid-canvas');
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    document.body.classList.add('has-canvas');

    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = 0;
    var H = 0;
    var step = 64;
    var radius = parseFloat(canvas.dataset.radius);
    if (!isFinite(radius)) radius = 240;
    /* 可选的每页配置：data-base / data-hot / data-color / data-hot-color / data-glow / data-glow-alpha */
    var BASE = parseFloat(canvas.dataset.base);
    if (!isFinite(BASE)) BASE = 0.048;
    var HOT = parseFloat(canvas.dataset.hot);
    if (!isFinite(HOT)) HOT = 0.5;
    var GRID_COLOR = canvas.dataset.color || '#8ea2d0';
    var HOT_COLOR = canvas.dataset.hotColor || GRID_COLOR;
    var GLOW_RGB = canvas.dataset.glow || '47,217,255';
    var GLOW_ALPHA = parseFloat(canvas.dataset.glowAlpha);
    if (!isFinite(GLOW_ALPHA)) GLOW_ALPHA = 0.065;
    var pointer = { x: 0, y: 0, on: false };
    var last = { x: 0, y: 0, has: false };

    var mask = document.createElement('canvas');
    var mctx = mask.getContext('2d');
    var shade = document.createElement('canvas');
    var sctx = shade.getContext('2d');

    /* 不透明网格：交叉处不会二次叠加，再用渐变遮罩出亮度 */
    function buildMask(hot) {
      mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      mctx.clearRect(0, 0, W, H);
      mctx.strokeStyle = hot ? HOT_COLOR : GRID_COLOR;
      mctx.lineCap = 'butt';

      for (var x = 0.5; x <= W; x += step) {
        var w = 1;
        if (hot) {
          var dx = Math.abs(x - pointer.x);
          if (dx < radius) {
            var tx = 1 - dx / radius;
            w = 1 + tx * tx * 1.1;
          }
        }
        mctx.lineWidth = w;
        mctx.beginPath();
        mctx.moveTo(x, 0);
        mctx.lineTo(x, H);
        mctx.stroke();
      }

      for (var y = 0.5; y <= H; y += step) {
        var w2 = 1;
        if (hot) {
          var dy = Math.abs(y - pointer.y);
          if (dy < radius) {
            var ty = 1 - dy / radius;
            w2 = 1 + ty * ty;
          }
        }
        mctx.lineWidth = w2;
        mctx.beginPath();
        mctx.moveTo(0, y);
        mctx.lineTo(W, y);
        mctx.stroke();
      }
    }

    function paint() {
      ctx.clearRect(0, 0, W, H);

      if (!pointer.on) {
        buildMask(false);
        ctx.globalAlpha = BASE;
        ctx.drawImage(mask, 0, 0, W, H);
        ctx.globalAlpha = 1;
        return;
      }

      buildMask(true);

      /* 基础网格 */
      ctx.globalAlpha = BASE;
      ctx.drawImage(mask, 0, 0, W, H);
      ctx.globalAlpha = 1;

      /* 指针附近亮度：遮罩叠加，避免交叉点额外变亮 */
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.clearRect(0, 0, shade.width, shade.height);
      sctx.drawImage(mask, 0, 0);
      sctx.globalCompositeOperation = 'destination-in';
      var g = sctx.createRadialGradient(
        pointer.x * dpr, pointer.y * dpr, 0,
        pointer.x * dpr, pointer.y * dpr, radius * 1.7 * dpr
      );
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.4, 'rgba(255,255,255,0.62)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      sctx.fillStyle = g;
      sctx.fillRect(0, 0, shade.width, shade.height);
      sctx.globalCompositeOperation = 'source-over';

      ctx.globalAlpha = HOT;
      ctx.drawImage(shade, 0, 0, W, H);
      ctx.globalAlpha = 1;

      /* 柔光 */
      var glow = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, radius * 1.5);
      glow.addColorStop(0, 'rgba(' + GLOW_RGB + ',' + GLOW_ALPHA + ')');
      glow.addColorStop(1, 'rgba(' + GLOW_RGB + ',0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
    }

    function resize() {
      var rect = canvas.getBoundingClientRect();
      W = Math.max(1, Math.round(rect.width));
      H = Math.max(1, Math.round(rect.height));
      var pw = Math.round(W * dpr);
      var ph = Math.round(H * dpr);
      canvas.width = pw;
      canvas.height = ph;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      mask.width = pw;
      mask.height = ph;
      shade.width = pw;
      shade.height = ph;
      paint();
    }

    window.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch' || reduce) return;
      last.x = e.clientX;
      last.y = e.clientY;
      last.has = true;
      var docY = e.clientY + window.scrollY;
      pointer.x = e.clientX;
      pointer.y = docY;
      pointer.on = docY >= 0 && docY <= H;
      paint();
    }, { passive: true });

    window.addEventListener('pointerleave', function () {
      if (reduce) return;
      pointer.on = false;
      paint();
    });

    window.addEventListener('scroll', function () {
      if (reduce || !last.has) return;
      var docY = last.y + window.scrollY;
      pointer.x = last.x;
      pointer.y = docY;
      pointer.on = docY >= 0 && docY <= H;
      paint();
    }, { passive: true });

    window.addEventListener('resize', resize);
    resize();
    window.setTimeout(resize, 80);
  })();
  /* ---------- card spotlight follows the pointer ---------- */
  document.querySelectorAll('.card, .feature').forEach(function (el) {
    el.addEventListener('pointermove', function (e) {
      var r = el.getBoundingClientRect();
      el.style.setProperty('--mx', Math.round(e.clientX - r.left) + 'px');
      el.style.setProperty('--my', Math.round(e.clientY - r.top) + 'px');
    }, { passive: true });
  });

  /* ---------- scroll progress bar ---------- */
  var progressBar = document.querySelector('.scroll-progress i');
  if (progressBar) {
    var progressTicking = false;
    var updateProgress = function () {
      progressTicking = false;
      var max = document.documentElement.scrollHeight - window.innerHeight;
      var pct = max > 0 ? (window.scrollY / max) * 100 : 0;
      progressBar.style.width = Math.max(0, Math.min(100, pct)).toFixed(2) + '%';
    };
    window.addEventListener('scroll', function () {
      if (progressTicking) return;
      progressTicking = true;
      requestAnimationFrame(updateProgress);
    }, { passive: true });
    window.addEventListener('resize', updateProgress);
    updateProgress();
  }

  /* ---------- terminal typing in the hero card ---------- */
  var typeTarget = document.querySelector('[data-type]');
  if (typeTarget) {
    var fullText = typeTarget.getAttribute('data-type') || '';
    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion || !fullText) {
      typeTarget.textContent = fullText;
    } else {
      var caret = document.createElement('span');
      caret.className = 'caret';
      typeTarget.textContent = '';
      typeTarget.appendChild(caret);
      var charIndex = 0;
      var typeStep = function () {
        if (charIndex >= fullText.length) {
          if (caret.parentNode) caret.parentNode.removeChild(caret);
          return;
        }
        caret.insertAdjacentText('beforebegin', fullText.charAt(charIndex));
        charIndex += 1;
        setTimeout(typeStep, 46 + Math.random() * 70);
      };
      setTimeout(typeStep, 300);
    }
  }

  /* ---------- footer year ---------- */
  var yearEl = document.querySelector('[data-year]');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());
})();
