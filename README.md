# telson.dev

个人站点 + 作品集 + 接单入口。纯静态，手写 HTML / CSS / JS，无框架、无构建步骤、无外部依赖（唯一外部请求是 Pteropilot 页的 B 站播放器）。

## 目录

```
telson-dev/
├── index.html          首页：自我介绍 + 精选作品 + 服务概览 + 联系
├── services.html       接单页：服务与报价、流程、交付标准、FAQ
├── pteropilot.html     Pteropilot 项目页（中英双语切换）
├── projects.html       作品集：Pteropilot / 宣传片管线 / 本站 / 我的城市
├── 404.html            404 页
├── robots.txt
├── sitemap.xml
├── games/
│   └── my-city/        小游戏《我的城市》
│       ├── index.html      介绍页：截图、玩法、账号与云端存档入口
│       ├── account.js      注册 / 登录 / 云端存档列表
│       ├── cloud.js        账号与存档 API 客户端（前后端共用）
│       ├── api-config.js   后端地址（同源 /api 或独立域名，只改这一行）
│       └── play/           真正的游戏本体
│           ├── index.html
│           ├── cloud-boot.js   登录态与 ?slot= 云端读档
│           ├── css/style.css
│           └── js/         util / defs / mapgen / render / sim / ui / game / main
└── assets/
    ├── css/style.css   全部样式（单文件）
    ├── js/main.js      导航、滚动动画、复制、双语切换
    └── img/            icon.png / cover.jpg / 宣传片截图 / my-city*.jpg
```

## 本地预览

```powershell
# 任选其一
python -m http.server 8080 --bind 127.0.0.1
# 然后打开 http://127.0.0.1:8080/
```

直接双击 `index.html` 也能看，但本地服务器更接近线上效果（相对路径与 fetch 行为一致）。

> 游戏页（`/games/my-city/`）是静态页 + 可选后端。**没有后端也能玩**（进游戏后用本机存档），
> 有后端才会出现注册/登录与云端存档。想看完整效果，本地按下面「本地跑后端」起服务。

## 本地跑后端（账号 / 云端存档）

```powershell
# 1) 起 API（监听 127.0.0.1:8787，SQLite 落在 ./dev.db）
cd <仓库根>
python ../_ops/backend/app.py --host 127.0.0.1 --port 8787 --db ./dev.db \
    --origins http://127.0.0.1:8099,http://localhost:8099 --insecure-cookie

# 2) 起"静态 + /api 反代"的同源开发服务器（等价于线上 nginx 形态）
cd <仓库根>
python ../_ops/devserver.py --root . --port 8099 --api http://127.0.0.1:8787

# 3) 浏览器打开 http://127.0.0.1:8099/games/my-city/
```

后端只依赖 Python 标准库（`http.server` + `sqlite3` + `hashlib`），服务器上不需要 pip。


## 部署（三选一）

### 方案 A：自己的服务器 + nginx（最省事）

```bash
# 1. 上传（在 Windows PowerShell 里执行）
scp -r D:\Projects\telson-dev\* root@<服务器IP>:/var/www/telson.dev/

# 2. 服务器上写 nginx 配置 /etc/nginx/conf.d/telson.conf
```

```nginx
server {
    listen 80;
    server_name telson.dev www.telson.dev;
    root /var/www/telson.dev;
    index index.html;

    location / {
        try_files $uri $uri/ $uri.html =404;
    }
    error_page 404 /404.html;

    # 静态资源缓存
    location ~* \.(css|js|png|jpg|jpeg|svg|webp)$ {
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    gzip on;
    gzip_types text/css application/javascript application/json image/svg+xml;
}
```

```bash
# 3. HTTPS（需要域名已解析到这台机器）
certbot --nginx -d telson.dev -d www.telson.dev
nginx -t && systemctl reload nginx
```

> **重要：备案现实（2026-10-24 实测）。**
> 1. `telson.dev` 已解析到阿里云上海服务器 `8.153.14.7`，但访问返回 403，页面标题是 `Non-compliance ICP Filing` —— 被阿里云按未备案拦截。
> 2. **`.dev` 后缀工信部未批准，无法做 ICP 备案**（.dev / .app / .io / .me / .ai 等都不行）。所以这台大陆服务器**永远无法**直接托管 telson.dev。
>
> 结论：telson.dev 只能放在**境外主机**（Cloudflare Pages、香港/新加坡 VPS、GitHub Pages 等），这时完全不需要备案。
> 如果坚持用这台上海服务器，就必须换一个可备案的后缀（.com / .cn / .top / .xyz 等），再用家长的身份做个人备案。

### 方案 B：Cloudflare Pages（免费、免备案、自带 HTTPS）

1. 把本目录推到一个 GitHub 仓库
2. Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git
3. 构建命令留空，输出目录填 `/`（纯静态）
4. 绑定自定义域名 `telson.dev`，DNS 由 Cloudflare 托管即可

### 方案 C：阿里云 OSS / 腾讯云 COS 静态托管

上传整个目录，开启静态网站功能，把域名 CNAME 到桶域名。同样受备案约束（大陆节点）。

## 改内容时改哪里

| 想改什么 | 改哪里 |
| --- | --- |
| 报价、服务项 | `services.html` 里的 `.card` 区块 |
| 联系方式 | 全站搜 `2361034217` |
| 首页文案 | `index.html` 的 hero 与 section |
| Pteropilot 信息 | `pteropilot.html`（版本、功能、配置） |
| 颜色 / 字号 | `assets/css/style.css` 顶部 `:root` 变量 |
| 双语文本 | 元素上的 `data-zh` / `data-en` 属性 |

## 设计约定

- 品牌色：青 `#2fd9ff`、紫 `#8a5cff`、底色 `#06090f`
- 字体：系统字体栈（不加载外部字体，避免国内加载慢）
- 动画：`IntersectionObserver` 滚动渐入，尊重 `prefers-reduced-motion`
- 图片：都要有 `alt`，非首屏加 `loading="lazy"`

## 自检清单（改完跑一遍）

```powershell
# 自动化检查（本地链接/资源、页内锚点、sitemap 一致性、SEO 元数据、og:image 取值、JSON-LD；加 --live 再查线上部署）
python scripts/check_site.py
python scripts/check_site.py --live
```

- [ ] `check_site.py` 退出码 0（本地 + 线上都通过）
- [ ] 浏览器控制台无报错
- [ ] 390px / 768px / 1440px 三档没有横向滚动条
- [ ] 手机端菜单能展开
- [ ] Pteropilot 页「中文 / EN」切换正常，刷新后保持
- [ ] 所有站内链接 200，没有 404
- [ ] 复制按钮点击后变「已复制」

## 已验证（2026-10-24）

- 4 个页面 + 404：控制台无本站报错（仅 B 站播放器自身警告）
- 站内链接全部 200，无破图，图片均有 alt
- 390 / 768 / 1440 三档无页面级横向溢出
- 滚动动画 9/9 触发；复制按钮正常；双语切换 + localStorage 持久化正常
- 首页零外部请求；Pteropilot 页仅 B 站 iframe

## 图标（原创）

图标为程序生成的手绘 SVG，概念：**蝎尾**——`telson` 在生物学里既指蝎子的**尾节**（藏毒针的那一节），也指虾蟹的尾扇。

造型：一条由粗到细的五段尾巴，从底部抬起、绕过右侧与顶部，末端毒针向下钩起；青→蓝→紫渐变，带霓虹外发光、管状高光，以及一圈 **2.8 宽的深靛紫描边**（深色底像光晕、浅色底像轮廓，小尺寸更抓眼）。**透明背景，无底板、无边框**，主体约占画布 92%（高 59/64），光学居中。

- `assets/img/icon.svg` — 图标主体：**透明底、无底板无边框**的蝎尾（favicon 主用）
- `assets/img/mark.svg` — 与 icon.svg 同源（页头 logo 用，26px）
- `assets/img/icon.png`（512）与 `assets/img/apple-touch-icon.png`（180）— 由 `icon.svg` 栅格化导出
- `assets/img/pteropilot-icon.png` — Pteropilot 产品图标（项目页展示用）

几何由 `_telson-dev-qa/gen_scorpion_icon.js` 用参数方程生成（螺旋 + 分段 + 毒针），视觉中心已校准到画布中心（四边留白 2.4–4.5 / 64，未触边、无裁切）。

**改图标**：编辑 `gen_scorpion_icon.js` 的参数（回转角度、半径、段数、锥度）或直接改两个 SVG，然后用无头 Chrome 重新导出 PNG（`raster_icon.js`，需 `D:\Projects\pteropilot\promo\src` 下的 puppeteer-core）。

## 修复记录（2026-10-24 第二轮）

**问题**：部分复制按钮点击无反应；「发送邮件」按钮点击无效。

**根因**：

1. 邮件入口用的是 `mailto:` 链接，机器没有配置邮件客户端时点击就是「什么都不发生」——这不是站点 bug，但体验上等于坏了。
2. 复制成功/失败原本没有可见反馈，且 toast 用 CSS 入场动画，浏览器在自动化/后台标签页会延迟启动动画（实测延迟约 700ms），期间透明度为 0，看起来像「点了没反应」。

**修复**：

- 全站移除 `mailto:`（0 处残留）。邮箱、QQ 改为纯文本展示（`user-select: all`）+「复制」按钮，点击后浮层提示「已复制：xxx」。
- toast 改为**立即可见**（去掉入场动画），并改为单例（连续点击不会叠出多个浮层），失败时明确提示「复制失败，请手动选中」。
- 复制按钮扩大点击区域（最小 30px 高），移动端 `touch-action: manipulation`，并加 `:active` 反馈。
- 「复制邮箱地址」大按钮保留在接单页首屏与联系区。

**复测结果**：4 个页面 × 桌面(1440) / 手机(390) × 全部 10 个复制按钮 = **20 次点击全部通过**（toast 可见、单例计数=1、无横向溢出）；`mailto:` 与 QQ 跳转链接均为 0。
## 视觉细节（第二轮升级）

| 效果 | 做法 | 文件 |
| --- | --- | --- |
| **顶部网格背景** | 网格只铺在页面最上方（`height: min(780px, 92vh)`），向下用 mask 渐隐；超出部分不再有网格 | `style.css` `.bg-grid` |
| **指针高亮网格** | `<canvas class="grid-canvas">` 同步绘制：距指针 240px 内的竖线/横线按距离平方加粗、提亮，并叠加一层青色光晕；指针移开即恢复 | `main.js` `gridField()` |
| **渐变标题流动变色** | `h1 em` 用 300% 宽的渐变 + `background-clip: text`，`background-position` 11s 循环平移，颜色持续流动 | `style.css` `h1 em` / `@keyframes gradient-pan` |
| **卡片光斑** | 鼠标在卡片上移动时写入 `--mx/--my`，卡片叠加跟随指针的径向青色高光 | `main.js` + `.card::after` |
| **顶部滚动进度条** | 2px 渐变线，随滚动比例增长 | `.scroll-progress` |
| **首屏浮动** | 首页/项目页的框架图 7.5s 缓慢上下浮动 | `@keyframes hero-float` |
| **终端打字** | 首屏 `$ uvx pteropilot` 逐字打出来，带闪烁光标 | `[data-type]` |

**降级策略**：`prefers-reduced-motion: reduce` 时关闭渐变流动、浮动、打字与指针高亮（网格静态渲染）；JS 未执行时 `body.has-canvas` 不生效，回退为纯 CSS 网格。

**性能**：网格绘制不依赖 `requestAnimationFrame` 循环，只在 `pointermove` 时同步重绘（约 40 条线，单帧 < 1ms），静止时不占 CPU。

**验证（2026-10-24 第三轮）**：

- 5 页 × 桌面/手机 = 10 项全部通过：canvas 已绘制、CSS 网格已隐藏、进度条存在、无横向溢出、无 JS 报错
- 指针高亮实测：同一区域最大 alpha `29 → 141`（靠近指针）→ `29`（移开）→ `140`（再靠近）
- 渐变标题：`animation-name: gradient-pan`，背景位置实测 `59.09% → 92.72%`
- 滚动进度条：顶部 `0%` → 滚动一半 `67.74%`
- 终端打字：完成后文本为 `uvx pteropilot`，光标已移除
## 仓库与在线预览

- 仓库：https://github.com/telson-dev/telson.dev
- GitHub Pages（自动构建，推送即更新）：https://telson-dev.github.io/telson.dev/

### 日常更新流程（⚠️ 不用 git push —— 走 Git Data API）

本机到 github.com 的 `git push` 在国内网络**不可用**（TCP 被拦），因此推送统一走
GitHub **Git Data API**（本地脚本 `D:\Projects\_telson-dev-qa\push_repo.py`：
blob → tree(base = 远端 main 的 tree) → commit → PATCH ref）。

```powershell
cd D:\Projects\telson-dev
git add -A
git commit -m "更新：说明改了什么"

# 推送（用 API，不覆盖远端其它文件：base 取远端树，只改列出的文件）
$env:GH_TOKEN = "<GitHub token>"
$env:COMMIT_MSG = "更新：说明改了什么"
python D:\Projects\_telson-dev-qa\push_repo.py 'telson-dev/telson.dev' index.html assets/css/style.css
Remove-Item Env:GH_TOKEN, Env:COMMIT_MSG
```

推送后 GitHub Pages 自动重新构建（约 1 分钟），刷新线上即可看到。

**本地 ↔ 远端一致性（重要）**：
- 远端是权威：API 提交不会自动同步回本地，所以**本地仓库可能落后于远端**（典型：
  `assets/downloads/pteropilot-pro-lite.exe` 33MB 的 Lite 镜像只在远端、本地不入库，
  对账见 `git ls-files` 与远端 tree 的差异）。
- 因此**不要用整树强制推送**（`git push --force` 之类）；一律用上面的 API 脚本
  （base = 远端 tree，不会删掉远端独有文件）。
- 二进制大文件（安装包/exe）放远端（API 推送），不入本地库；`.gitignore` 已忽略
  `assets/downloads/*.exe`。

### 绑定自定义域名 telson.dev（可选，以后做）

1. 在仓库根目录新建文件 `CNAME`，内容一行：`telson.dev`
2. 域名 DNS 添加记录：`CNAME  telson.dev → telson-dev.github.io`
3. 仓库 Settings → Pages → Custom domain 填 `telson.dev` → 开启 Enforce HTTPS
4. **注意**：GitHub Pages 在中国大陆访问时快时慢；如果要稳定，建议改用 Cloudflare Pages（连同一个仓库即可）

> 目前不建议立刻绑定：`telson.dev` 现在指向阿里云服务器（未备案被 403），DNS 不改会互相打架。等确定主机方案再改。
## 全站中英切换（2026-10-25）

导航栏右侧有「中 / EN」开关，**所有页面**通用，选择记忆在 `localStorage`，跨页生效，标题也会切换。

实现（`assets/js/main.js`）：

1. `data-zh` / `data-en` 属性：适合含内联标签（链接、加粗、代码）的段落，切换时替换 `innerHTML`。
2. **词表** `DICT`：适合纯文本节点。匹配时**忽略全部空白**（`norm()` 去掉所有 `\s`），所以 HTML 里的换行与缩进不影响匹配。
3. 复制按钮的提示文案随语言切换（`Copied` / `Email copied`）。
4. 页面标题由 `<body data-title-zh data-title-en>` 提供。

**改文案时注意**：新增纯中文句子 → 在 `DICT` 里加一条（键为中文原文，值为英文）；含链接的段落 → 用 `data-zh` / `data-en` 属性。

**静态资源版本号**：`index.html` 等页面里 `style.css?v=20261025c`、`main.js?v=20261025c`，改完 CSS/JS 记得 bump，否则浏览器可能吃旧缓存。