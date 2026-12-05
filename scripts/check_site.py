#!/usr/bin/env python3
"""telson.dev 站点自检：本地链接 / 资源引用 / sitemap 一致性（xml 与人工导航地图双向比对）/ SEO 元数据 / 页内锚点 / 跨页锚点 / 重复 id / 图片 alt / og:image 取值 / 新窗口 rel="noopener" 安全 / 共享脚本 defer 一致性 / favicon 三件套（apple-touch-icon）一致性 / head 基础元信息（html lang、charset、viewport）/ h1 唯一性（每页恰好一个 <h1>）/ 跨页 <title> 唯一性（不同页不得同名）/ canonical 取值与自引用（绝对 http(s) URL、本站域名、指向页面自身）/ 跨页 meta description 唯一性（不同页面不得使用相同描述）/ 文档头守护（无 UTF-8 BOM、<!doctype html> 必须是首个非空白标记）/ 标题层级递进守护（首个标题必须是 <h1>，h1-h6 按文档顺序不得跳级）/ head 元信息取值守护（charset 必须 utf-8、viewport 必须含 width=device-width、lang 符合 BCP-47 基本形态）。
head 单例标签守护（<title>、<meta charset>、meta description、meta viewport 不得重复，canonical 与 og:url 至多一个，防模板合并产生重复标签被 HTMLParser 静默吞掉）。
混合内容守护（href/src 禁用 http:// 明文链接与 // 协议相对 URL，防混合内容拦截与 file:// 本地打开失效）。
本地链接大小写守护（href/src 相对路径逐组件对照磁盘真实文件名，防 Windows 大小写不敏感文件系统上本地全绿、GitHub Pages 的 Linux 上 404）。

用法（在站点仓库根目录）：
    python scripts/check_site.py            # 检查当前目录
    python scripts/check_site.py --root .   # 指定根目录

退出码：0 = 全部通过；1 = 发现问题（逐条打印）。
零依赖，只用标准库。

顶层 *.html 之外，games/ 等子目录里的嵌套 HTML 同样校验链接、锚点、
基础 SEO 元数据与 JSON-LD（嵌套页不参与 sitemap 收录与工具数比对）。
"""

from __future__ import annotations

import argparse
import re
import sys
import time
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse


def _make_stdio_unicode_safe() -> None:
    """中文 Windows 默认 GBK 控制台编不了 emoji，直接 print 会抛 UnicodeEncodeError。

    启动时把标准流统一切到 UTF-8 并对极端字符降级替换，让本地运行与
    GitHub CI（UTF-8 环境）行为一致；老版本 Python 或异常流类型上静默跳过。
    """
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError):
            pass

LOCAL_SCHEMES = ("", None)
SKIP_PREFIXES = ("http://", "https://", "//", "mailto:", "tel:", "javascript:", "data:")


class PageParser(HTMLParser):
    """收集页面里的链接、资源引用、id、SEO 元数据与缺 alt 的图片。"""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.links: list[tuple[str, str]] = []  # (attr, value)
        self.ids: set[str] = set()
        self.id_occurrences: list[str] = []  # id/锚点 name 按出现顺序记录，set 会把重复 id 静默吞掉
        self.title = ""
        self.meta: dict[str, str] = {}
        self.canonical = ""
        self.img_missing_alt: list[str] = []  # 缺 alt 的 <img> src（alt="" 是合法装饰图，不报）
        self.unsafe_blank_targets: list[str] = []  # target="_blank" 但 rel 缺 noopener 的 <a> href
        self.scripts: list[tuple[str, bool]] = []  # 外部 <script src>：(src, 是否带 defer)
        self.icon_rels: list[str] = []  # <link> 中含 icon 的 rel 值（icon/apple-touch-icon），favicon 三件套守护用
        self.has_charset = False  # 是否声明 <meta charset>，head 基础元信息守护用
        self.charset = ""  # <meta charset> 原值；空串表示缺声明，head 元信息取值守护用
        self.html_lang = ""  # <html lang> 原值；空串表示缺声明，head 基础元信息守护用
        self.h1_count = 0  # <h1> 出现次数，h1 唯一性守护用（每页应恰好一个）
        self.headings: list[int] = []  # 按文档顺序记录的标题级别（1-6），标题层级跳级守护用
        self._in_title = False

    @property
    def duplicate_ids(self) -> list[str]:
        """同一页出现多次的 id/name：重复 id 是非法 HTML，#锚点 跳转到哪个元素会变得不确定。"""
        return sorted(name for name, n in Counter(self.id_occurrences).items() if n > 1)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        d = {k: (v or "") for k, v in attrs}
        if tag == "html":
            self.html_lang = d.get("lang", "").strip()
        if "id" in d:
            self.ids.add(d["id"])
            self.id_occurrences.append(d["id"])
        if "name" in d and tag == "a":
            self.ids.add(d["name"])
            self.id_occurrences.append(d["name"])
        for attr in ("href", "src"):
            if attr in d and d[attr]:
                self.links.append((attr, d[attr]))
        if tag == "img" and "alt" not in d:
            self.img_missing_alt.append(d.get("src", ""))
        if tag == "h1":
            # h1 唯一性守护：只数 <h1> 起始标签，h2-h6 不参与，页面大纲顶级标题应恰好一个
            self.h1_count += 1
        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            # 标题层级守护：记录文档顺序的级别序列，跳级（如 h1 直接 h3）由 check_heading_order 拦截
            self.headings.append(int(tag[1]))
        if tag == "a" and d.get("target", "").lower() == "_blank":
            # 反向标签劫持（tabnabbing）防护：新窗口打开的页面可经 window.opener 改写来源页。
            # 现代浏览器对 target=_blank 默认 noopener，但显式声明兼容旧浏览器；全站外链既已遵守，此检查只做回归守护。
            if "noopener" not in d.get("rel", "").split():
                self.unsafe_blank_targets.append(d.get("href", ""))
        if tag == "script" and d.get("src"):
            # 外部脚本记录是否带 defer；内联脚本无 src，不参与加载约定检查
            self.scripts.append((d["src"], "defer" in d))
        if tag == "title":
            self._in_title = True
        if tag == "meta":
            key = d.get("property") or d.get("name") or ""
            if key and "content" in d:
                self.meta[key] = d["content"]
            if "charset" in d:
                self.has_charset = True
                self.charset = d["charset"].strip()
        if tag == "link":
            rel = d.get("rel", "")
            if rel == "canonical":
                self.canonical = d.get("href", "")
            if "icon" in rel:  # icon / shortcut icon / apple-touch-icon 都收
                self.icon_rels.append(rel)

    def handle_endtag(self, tag: str) -> None:
        if tag == "title":
            self._in_title = False

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title += data


REPO_OPEN = Path(r"D:\Projects\pteropilot")
REPO_PRO = Path(r"D:\Projects\pteropilot-pro")


def check_tool_counts(root: Path, pages: dict) -> list[str]:
    """页面里手写的工具数必须与源码一致（源码仓库不在场时跳过）。

    为什么需要：changelog.html 的计数由 sync_changelog.py 自动生成，但 pro.html /
    index.html 等页面的数字是手写的——工具一多就容易漂移（曾出现站点写「15 个 AI 工具」而实际已 17 个）。
    """
    problems: list[str] = []

    # 开源版：数 @mcp.tool() 装饰器
    server_py = REPO_OPEN / "src" / "pteropilot" / "server.py"
    open_count = None
    if server_py.exists():
        open_count = server_py.read_text(encoding="utf-8").count("@mcp.tool()")
    # Pro：数 TOOL_HANDLERS 字典条目（更准，直接数 "key": _tool_）
    pro_app = REPO_PRO / "app.py"
    pro_count = None
    if pro_app.exists():
        text = pro_app.read_text(encoding="utf-8")
        if "TOOL_HANDLERS" in text:
            segment = text.split("TOOL_HANDLERS", 1)[1]
            pro_count = segment.count(': _tool_')

    checked = 0
    for page, parsed in pages.items():
        if page.name == "404.html":
            continue
        raw = read_with_retry(page)
        if open_count is not None:
            for m in re.finditer(r"([0-9]+) 个 MCP 工具", raw):
                checked += 1
                if int(m.group(1)) != open_count:
                    problems.append(
                        f"[数字] {page.name}: 写「{m.group(1)} 个 MCP 工具」，源码实为 {open_count}"
                    )
        if pro_count is not None:
            for m in re.finditer(r"([0-9]+) 个 AI 工具", raw):
                checked += 1
                if int(m.group(1)) != pro_count:
                    problems.append(
                        f"[数字] {page.name}: 写「{m.group(1)} 个 AI 工具」，Pro 源码实为 {pro_count}"
                    )
        if open_count is not None:
            for m in re.finditer(r"([0-9]+) 个面板工具", raw):
                checked += 1
                if int(m.group(1)) != pro_count:
                    problems.append(
                        f"[数字] {page.name}: 写「{m.group(1)} 个面板工具」，Pro 源码实为 {pro_count}"
                    )

    if open_count is None and pro_count is None:
        print("   （跳过工具数一致性：未找到同级 pteropilot / pteropilot-pro 仓库）")
    elif checked == 0:
        print("   （未在页面中找到工具数表述，跳过）")
    return problems


def read_with_retry(path: Path, attempts: int = 3, delay: float = 0.15) -> str:
    """读取页面文本，容忍 Windows 上偶发的短时占用/杀软扫描导致的读取失败。

    读取失败时明确抛出 ReadError，而不是返回空文本——否则会被当成
    「缺少 <title>」这类 SEO 错误，产生难以复现的误报。
    """
    last: Exception | None = None
    for i in range(attempts):
        try:
            text = path.read_text(encoding="utf-8")
            if text.strip():
                return text
            last = ValueError(f"文件内容为空（{path.name}）")
        except (OSError, ValueError, UnicodeDecodeError) as exc:  # noqa: PERF203
            last = exc
        time.sleep(delay * (i + 1))
    raise SystemExit(f"[read] 无法读取 {path}（已重试 {attempts} 次）：{last}")


def parse_page(path: Path) -> PageParser:
    p = PageParser()
    p.feed(read_with_retry(path))
    p.close()
    return p


def is_local(url: str) -> bool:
    # scheme 大小写不敏感（RFC 3986）：HTTP:// 外链不能误判成本地路径，
    # 否则 Windows 下 pathlib 解析带冒号的伪路径会抛 WinError 123，整个自检直接崩溃
    return not url.lower().startswith(SKIP_PREFIXES)


def resolve_local(root: Path, page: Path, url: str) -> tuple[Path | None, str]:
    """把本地引用解析成目标文件；返回 (target_path, kind)。kind: file|anchor|empty|external。"""
    if url.startswith("#"):
        return None, "anchor"
    clean = url.split("?")[0].split("#")[0]
    if not clean:
        return None, "empty"
    target = (page.parent / clean).resolve()
    return target, "file"


def check_cross_page_anchors(
    root: Path, parsed_pages: dict[Path, PageParser]
) -> list[str]:
    """跨页锚点：a.html#b 除文件存在外，b 必须是目标页真实存在的 id/name。

    同页 #b 由 main() 的页内锚点检查负责；这里只处理带文件名的片段链接
    （站内现有 pro.html#film 这类跳转）。目标不是受解析 HTML（目录、缺失文件）
    时跳过——缺失文件已由链接检查报错，避免同一条坏链报两次。
    """
    problems: list[str] = []
    for page, p in parsed_pages.items():
        label = page.relative_to(root) if page.parent != root else page.name
        for attr, url in p.links:
            if (
                attr != "href"
                or not is_local(url)
                or url.startswith("#")
                or "#" not in url
            ):
                continue
            clean, _, fragment = url.partition("#")
            clean = clean.split("?")[0]
            if not clean or not fragment:
                continue
            target = (page.parent / clean).resolve()
            target_page = parsed_pages.get(target)
            if target_page is not None and fragment not in target_page.ids:
                problems.append(
                    f'[锚点] {label}: href="{url}" 目标页没有对应 id/name'
                )
    return problems


# 两份 sitemap 的约定差异：导航地图页不把自己列为卡片；游戏内页 play/ 有意不进搜索引擎 sitemap
SITEMAP_XML_ONLY_EXPECTED = {"sitemap.html"}
SITEMAP_HTML_ONLY_EXPECTED = {"games/my-city/play/index.html"}


def normalize_sitemap_href(href: str) -> str:
    """把 sitemap 条目的 URL/相对路径规范化为仓库内 POSIX 相对文件路径。

    根 URL（/）与目录 URL（games/my-city/）统一落到对应 index.html，
    让 sitemap.xml 的绝对 URL 与 sitemap.html 的相对 href 可直接比较。
    """
    rel = urlparse(href).path.lstrip("/")
    if not rel:
        return "index.html"
    if rel.endswith("/"):
        rel += "index.html"
    return rel


def check_sitemap_html_consistency(root: Path, xml_rels: set[str]) -> list[str]:
    """sitemap.html（人工导航地图）与 sitemap.xml（机器可读）规范化后双向比对。

    只取 main 里的 card 链接（导航/页脚的整站铬片链接不参与）；两份地图各有
    一处模块常量声明的约定差异，其余页面必须一一对应，新增/改名页面只改一份
    地图时在这里被拦住。
    """
    html_map = root / "sitemap.html"
    if not html_map.exists():
        return [f"[sitemap] 未找到 {html_map.name}，无法与 sitemap.xml 做双向一致性检查"]

    card_hrefs: list[str] = []
    raw = read_with_retry(html_map)
    for tag in re.findall(r"<a\s[^>]*>", raw):
        if not re.search(r'class="[^"]*\bcard\b[^"]*"', tag):
            continue
        m = re.search(r'href="([^"]+)"', tag)
        if not m or not is_local(m.group(1)):
            continue
        card_hrefs.append(m.group(1).split("?")[0].split("#")[0])

    html_paths = {normalize_sitemap_href(h) for h in card_hrefs}
    xml_paths = {normalize_sitemap_href(h) for h in xml_rels}

    problems: list[str] = []
    for rel in sorted((xml_paths - html_paths) - SITEMAP_XML_ONLY_EXPECTED):
        problems.append(f"[sitemap] sitemap.xml 收录了 {rel}，但 sitemap.html 卡片未列出")
    for rel in sorted((html_paths - xml_paths) - SITEMAP_HTML_ONLY_EXPECTED):
        problems.append(f"[sitemap] sitemap.html 卡片列出了 {rel}，但 sitemap.xml 未收录")
    for rel in sorted(html_paths | xml_paths):
        if not (root / rel).exists():
            problems.append(f"[sitemap] 规范化目标 {rel} 在仓库中不存在")
    return problems


def check_og_image_values(
    root: Path, parsed_pages: dict[Path, PageParser], base_url: str
) -> list[str]:
    """og:image 取值校验：必须是绝对 http(s) URL，指向本站的图片本地必须存在。

    SEO 段只查「有没有写 og:image」，这里查「写得对不对」：
    - 微信 / Telegram 等社交爬虫不认相对路径，content="assets/x.jpg" 会静默丢缩略图；
    - 指向本站域名的绝对 URL 要能映射回仓库文件，图片改名/移动后在这里拦住线上破图；
    - 外站域名（CDN/图床）离线无法核验文件，只校验 URL 形态。
    """
    problems: list[str] = []
    base_host = urlparse(base_url).netloc
    for page, p in parsed_pages.items():
        og_image = p.meta.get("og:image")
        if not og_image:
            continue  # 缺 og:image 已由 SEO 检查报出，这里不重复
        label = page.name if page.parent == root else str(page.relative_to(root))
        parsed = urlparse(og_image)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            problems.append(
                f'[SEO] {label}: og:image="{og_image}" 必须是绝对 http(s) URL'
                "（社交爬虫无法解析相对路径，分享会没有缩略图）"
            )
            continue
        if parsed.netloc == base_host:
            rel_path = parsed.path.lstrip("/")
            if not (root / rel_path).exists():
                problems.append(
                    f'[SEO] {label}: og:image 指向本站 {og_image}，'
                    f"但本地文件 {rel_path} 不存在"
                )
    return problems


SHARED_SCRIPT_SUFFIX = "assets/js/main.js"


def check_shared_script_defer(
    root: Path, parsed_pages: dict[Path, PageParser]
) -> list[str]:
    """全站共享脚本 assets/js/main.js 的 <script> 必须显式带 defer（加载约定一致性守护）。

    背景：该脚本被 11 个顶层页与 games/my-city 介绍页共用，曾出现单页漏写 defer、
    其余页面都带的漂移。现状标签都放在 </body> 前，defer 功能上近乎等价，但统一写法
    可在日后有人把标签挪进 <head> 时避免变成阻塞解析的同步脚本。游戏内页 play/ 自带的
    js/main.js 等有序引擎脚本路径不同（不以 assets/js/main.js 结尾），不在匹配范围。
    """
    problems: list[str] = []
    for page, p in parsed_pages.items():
        label = page.name if page.parent == root else str(page.relative_to(root))
        for src, has_defer in p.scripts:
            clean = src.split("?")[0].split("#")[0]
            if clean.endswith(SHARED_SCRIPT_SUFFIX) and not has_defer:
                problems.append(
                    f'[脚本] {label}: 共享脚本 <script src="{src}"> 缺少 defer'
                    "（全站 main.js 加载约定需统一，防止标签移入 head 后阻塞渲染）"
                )
    return problems


def check_apple_touch_icon(root: Path, parsed_pages: dict[Path, PageParser]) -> list[str]:
    """favicon 三件套守护：声明了 rel="icon" 的页面必须同时给 rel="apple-touch-icon"。

    背景：顶层 11 页统一是 icon.svg + icon.png + apple-touch-icon.png 三件套，
    games/my-city 两个嵌套页曾只写前两个，iOS「添加到主屏幕」时只能拿网页截图当图标。
    只检查已声明 favicon 的页面；完全无图标的页面不属于本检查的漂移场景。
    """
    problems: list[str] = []
    for page, p in parsed_pages.items():
        label = page.name if page.parent == root else str(page.relative_to(root))
        rels = set(p.icon_rels)
        if "icon" in rels and "apple-touch-icon" not in rels:
            problems.append(
                f'[图标] {label}: 已声明 rel="icon" 但缺少 rel="apple-touch-icon"'
                "（iOS 添加到主屏幕无图标，全站 favicon 三件套需统一）"
            )
    return problems


def check_head_essentials(root: Path, parsed_pages: dict[Path, PageParser]) -> list[str]:
    """head 基础元信息三件套守护：<html lang> / <meta charset> / viewport 缺一即拦。

    背景：全站 13 个页面（11 顶层 + games/my-city 两嵌套页）统一在 <head> 开头
    声明 lang="zh-CN"、charset 与 viewport。三项分别关系到屏幕阅读器发音与搜索
    引擎语言判定、中文编码不乱码、移动端按设备宽度正常缩放；新页面从模板复制时
    容易漏掉其中一项，这里做纯回归守护（现状全部满足）。
    """
    problems: list[str] = []
    for page, p in parsed_pages.items():
        label = page.name if page.parent == root else str(page.relative_to(root))
        if not p.html_lang:
            problems.append(
                f"[SEO] {label}: <html> 缺少 lang 属性"
                "（影响屏幕阅读器发音与搜索引擎语言判定）"
            )
        if not p.has_charset:
            problems.append(
                f"[SEO] {label}: 缺少 <meta charset> 声明"
                "（未声明编码时中文可能乱码）"
            )
        if "viewport" not in p.meta:
            problems.append(
                f"[SEO] {label}: 缺少 meta viewport"
                "（移动端无法按设备宽度缩放，页面会被当成桌面版缩小显示）"
            )
    return problems


LANG_TAG_RE = re.compile(r"^[a-z]{2,3}(-[a-z0-9]{2,8})*$")


def check_head_meta_values(root: Path, parsed_pages: dict[Path, PageParser]) -> list[str]:
    """head 元信息取值守护：charset 必须 utf-8、viewport 必须含 width=device-width、lang 形态合法。

    check_head_essentials 只查「有没有」，本守护查「写得对不对」，与 canonical / og:image
    的两段式分工一致：
    - HTML5 全站文件实际就是无 BOM UTF-8，charset 写成 gb2312 等遗留值会在不做编码嗅探的
      场景直接中文乱码，也与文件真实字节不符；utf8 / utf_8 等等价写法归一化后放行；
    - viewport 缺 width=device-width 时移动端不会按设备宽度布局，页面被当成桌面版整体缩小；
      按逗号拆成 key=value 指令再比对，容忍空格与指令顺序差异；
    - lang 是屏幕阅读器发音与搜索引擎语言判定的依据，模板复制时可能残留非法取值，这里按
      BCP-47 基本形态（主语言 2-3 字母 + 任意个 2-8 位字母数字子标签）拦截，不做完整
      RFC 5646 校验。
    三项均只在「已声明」时校验取值，缺失由 check_head_essentials 报，避免同一条问题报两次。
    全站 13 个页面现状统一为 utf-8 / width=device-width, initial-scale=1 / zh-CN，纯回归守护。
    """
    problems: list[str] = []
    for page, p in parsed_pages.items():
        label = page.name if page.parent == root else str(page.relative_to(root))
        if p.has_charset:
            # 归一化：小写后去掉连字符与下划线，utf-8 / utf8 / utf_8 都视为合法
            normalized = p.charset.lower().replace("-", "").replace("_", "")
            if normalized != "utf8":
                problems.append(
                    f'[SEO] {label}: <meta charset="{p.charset}"> 必须是 utf-8'
                    "（全站文件为无 BOM UTF-8，其他编码会导致中文乱码）"
                )
        viewport = p.meta.get("viewport", "")
        if viewport:
            directives: dict[str, str] = {}
            for part in viewport.split(","):
                if "=" in part:
                    key, _, value = part.partition("=")
                    directives[key.strip().lower()] = value.strip().lower()
            if directives.get("width") != "device-width":
                problems.append(
                    f'[SEO] {label}: meta viewport="{viewport}" 缺少 width=device-width'
                    "（移动端不会按设备宽度布局，页面会被缩小成桌面版）"
                )
        if p.html_lang and not LANG_TAG_RE.match(p.html_lang.lower()):
            problems.append(
                f'[SEO] {label}: <html lang="{p.html_lang}"> 不符合 BCP-47 基本形态'
                "（应为 zh-CN、en 这类语言标签，影响屏幕阅读器发音与搜索引擎语言判定）"
            )
    return problems


def check_single_h1(root: Path, parsed_pages: dict[Path, PageParser]) -> list[str]:
    """h1 唯一性守护：每个页面必须恰好有一个 <h1>（0 个或多个都拦截）。

    背景：<h1> 是页面大纲的顶级标题，屏幕阅读器靠它快速定位主内容，搜索引擎也把
    唯一 h1 作为页面主题的强信号。全站 13 个页面（11 顶层 + games/my-city 两嵌套页）
    现状都恰好一个；新页面从模板复制时容易漏写（0 个）或把区块标题误提成 h1（多个），
    这里做纯回归守护。
    """
    problems: list[str] = []
    for page, p in parsed_pages.items():
        label = page.name if page.parent == root else str(page.relative_to(root))
        if p.h1_count == 0:
            problems.append(
                f"[SEO] {label}: 缺少 <h1>（页面没有顶级标题，"
                "屏幕阅读器无法定位主内容，搜索引擎缺少主题强信号）"
            )
        elif p.h1_count > 1:
            problems.append(
                f"[SEO] {label}: 存在 {p.h1_count} 个 <h1>（每页应恰好一个，"
                "多 h1 会让页面大纲层级含糊，区块标题请用 h2/h3）"
            )
    return problems


def check_heading_order(root: Path, parsed_pages: dict[Path, PageParser]) -> list[str]:
    """标题层级递进守护：按文档顺序标题不得跳级（如 h1 直接到 h3），且首个标题必须是 <h1>。

    背景：屏幕阅读器与搜索引擎靠标题层级构建页面大纲，跳级会让大纲在中间层级断档，
    视障用户无法理解区块归属（axe-core 的 heading-order 规则同理）。h1 唯一性已由
    check_single_h1 守护，这里保证 h1-h6 的递进关系：同级（h2 后接 h2）与回退
    （h3 后回 h2 开新区块）都合法，只拦「当前级别比上一级高出不止一档」。prev 从 0
    起步，所以首个标题不是 h1 时同样按跳级拦截。全站 13 个页面现状全部满足，纯回归守护。
    """
    problems: list[str] = []
    for page, p in parsed_pages.items():
        label = page.name if page.parent == root else str(page.relative_to(root))
        prev = 0
        for level in p.headings:
            if level > prev + 1:
                if prev == 0:
                    problems.append(
                        f"[SEO] {label}: 首个标题是 <h{level}>，页面应以 <h1> 开头"
                        "（标题大纲不能没有顶级标题）"
                    )
                else:
                    problems.append(
                        f"[SEO] {label}: 标题层级跳跃 <h{prev}> → <h{level}>"
                        f"（中间缺 <h{prev + 1}>，屏幕阅读器的页面大纲会断档）"
                    )
            prev = level
    return problems


def check_unique_titles(root: Path, parsed_pages: dict[Path, PageParser]) -> list[str]:
    """跨页 <title> 唯一性守护：不同页面不允许出现完全相同的 <title>。

    背景：<title> 是搜索结果与浏览器标签页的主标题，重复 title 会让搜索引擎难以
    区分页面、稀释关键词，用户在历史记录/书签里也分不清是哪一页。全站 13 个页面
    （11 顶层 + games/my-city 两嵌套页）现状 title 各不相同；新页面从模板复制时最
    容易忘了改 title，这里做纯回归守护。空 title 已由 SEO 段报「缺少 <title>」，
    本守护只对非空 title 去重，避免同一条问题报两次。
    """
    owners: dict[str, list[str]] = {}
    for page, p in parsed_pages.items():
        title = p.title.strip()
        if not title:
            continue
        label = page.name if page.parent == root else str(page.relative_to(root))
        owners.setdefault(title, []).append(label)
    return [
        f"[SEO] <title> 重复：「{title}」同时出现在 {', '.join(labels)}"
        "（每页应有独立 title，重复会稀释搜索关键词并混淆标签页/书签）"
        for title, labels in owners.items()
        if len(labels) > 1
    ]


def check_unique_descriptions(root: Path, parsed_pages: dict[Path, PageParser]) -> list[str]:
    """跨页 meta description 唯一性守护：不同页面不允许使用完全相同的 description。

    背景：description 是搜索结果里标题下方的摘要片段，Google Search Console 会把
    「重复的元说明」单列成一类问题——搜索引擎难以判断各页差异，点击率被稀释，也
    不利于用户区分页面。全站 13 个页面（11 顶层 + games/my-city 两嵌套页）现状
    description 各不相同；新页面从模板复制时最容易忘了改描述，这里做纯回归守护。
    空 description 已由 SEO 段报「缺少 meta description」，本守护只对非空描述去重，
    避免同一条问题报两次。
    """
    owners: dict[str, list[str]] = {}
    for page, p in parsed_pages.items():
        description = p.meta.get("description", "").strip()
        if not description:
            continue
        label = page.name if page.parent == root else str(page.relative_to(root))
        owners.setdefault(description, []).append(label)
    return [
        f"[SEO] meta description 重复：「{description[:30]}…」同时出现在 {', '.join(labels)}"
        "（每页应有独立 description，重复描述会被 Search Console 告警并稀释搜索点击率）"
        for description, labels in owners.items()
        if len(labels) > 1
    ]


def check_doctype_first(root: Path, parsed_pages: dict[Path, PageParser]) -> list[str]:
    """文档头守护：页面不得带 UTF-8 BOM，且 <!doctype html> 必须是首个非空白标记。

    背景：BOM 或 doctype 之前的任何非空白内容（误贴的文字、残留模板片段）都可能让
    旧浏览器进入怪异模式（quirks mode），盒模型与样式解析整体偏离标准；BOM 还会让
    后端在「输出头之前必须零字节」的场景（set-cookie 等）直接报错。全站 13 个页面
    （11 顶层 + games/my-city 两嵌套页）现状均无 BOM、doctype 在首行，这里做纯
    回归守护，新页面从别处复制时把 BOM/前置内容一起带进来即被拦住。按字节判断而非
    解析后的文本：HTMLParser 会静默吞掉 BOM，文本层根本看不见。
    """
    problems: list[str] = []
    for page in parsed_pages:  # 只用键（页面路径），字节层守护用不上解析结果
        label = page.name if page.parent == root else str(page.relative_to(root))
        raw = page.read_bytes()
        if raw.startswith(b"\xef\xbb\xbf"):
            problems.append(
                f"[HTML] {label}: 文件带 UTF-8 BOM"
                "（BOM 在 doctype 之前可能触发怪异模式，还会破坏后端"
                "「头之前无输出」约束，请另存为无 BOM 的 UTF-8）"
            )
        stripped = raw.lstrip()  # 仅容忍首部空白/空行，其余前置字节都算 doctype 失位
        if not stripped[:15].lower().startswith(b"<!doctype html>"):
            preview = stripped[:40].decode("utf-8", errors="replace")
            problems.append(
                f"[HTML] {label}: <!doctype html> 不是首个非空白标记"
                f"（文档以「{preview}」开头，前置内容可能触发怪异模式，"
                "请把 doctype 放到文件第一行）"
            )
    return problems


def check_canonical_values(
    root: Path, parsed_pages: dict[Path, PageParser], base_url: str
) -> list[str]:
    """canonical 取值与自引用守护：必须是指向本站、指向页面自身的绝对 http(s) URL。

    背景：SEO 段只查「有没有写 canonical」（且仅警告），这里查「写得对不对」：
    - 相对路径 canonical 依赖搜索引擎自行拼接，迁域名/改目录结构时容易拼错，
      Google 官方建议一律使用绝对 URL；
    - 从别的站点或模板复制页面时最容易把外域 canonical 一起带走，等于主动告诉
      搜索引擎「本页是外页的副本」，页面会被移出索引；
    - canonical 必须自引用：两个页面声明同一个 canonical 时搜索引擎只保留其一，
      另一个被静默合并。目录页（index.html）的规范 URL 是目录本身而非 index.html。
    缺 canonical 的页面不在此处理（由 SEO 段的缺失警告负责），避免同一条问题报两次。
    """
    problems: list[str] = []
    base = base_url.rstrip("/")
    base_host = urlparse(base_url).netloc
    for page, p in parsed_pages.items():
        if not p.canonical:
            continue  # 缺 canonical 由 SEO 段警告，这里不重复
        label = page.name if page.parent == root else str(page.relative_to(root))
        parsed = urlparse(p.canonical)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            problems.append(
                f'[SEO] {label}: canonical="{p.canonical}" 必须是绝对 http(s) URL'
                "（相对路径依赖搜索引擎拼接，迁站时易拼错，Google 建议用绝对 URL）"
            )
            continue
        if parsed.netloc != base_host:
            problems.append(
                f'[SEO] {label}: canonical 指向外域「{p.canonical}」'
                f"（本站规范域名是 {base_host}，外域 canonical 会让本页被移出索引）"
            )
            continue
        rel = page.relative_to(root).as_posix()
        if rel.endswith("index.html"):
            expected_path = "/" + rel[: -len("index.html")]  # / 与 /games/my-city/ 这类目录 URL
        else:
            expected_path = "/" + rel
        if parsed.path != expected_path:
            problems.append(
                f'[SEO] {label}: canonical="{p.canonical}" 没有自引用'
                f"（本页规范路径应为 {base}{expected_path}，"
                "多个页面共用一个 canonical 时其余页面会被搜索引擎静默合并）"
            )
    return problems


def check_insecure_urls(root: Path, parsed_pages: dict[Path, PageParser]) -> list[str]:
    """混合内容 / 不安全协议守护：href/src 不得使用 http:// 明文链接或 // 协议相对 URL。

    背景：
    - 站点全站 HTTPS。<script>/<img>/<link> 等子资源若走 http://，浏览器会按
      「混合内容（mixed content）」直接拦截，页面静默丢脚本/样式/图片；可点击的
      http 导航链接则把用户从加密连接降级到明文连接，留下篡改与窃听窗口。
    - 协议相对 URL（//host/path）在 https 页面上虽能继承 https，但本站硬性约定
      双击 index.html 以 file:// 直接运行，此时 // 会被解析成 file://host/path
      而失效；显式写 https:// 可同时兼顾线上与 file:// 两种环境。
    只扫描标签的 href/src 属性，不碰 JSON-LD 文本里的 @context、SVG xmlns 等
    命名空间标识符——它们是标识符而非可加载资源。全站 13 个页面现状零命中，纯回归守护。
    """
    problems: list[str] = []
    for page, p in parsed_pages.items():
        label = page.name if page.parent == root else str(page.relative_to(root))
        for attr, url in p.links:
            clean = url.strip().lower()
            if clean.startswith("http://"):
                problems.append(
                    f'[安全] {label}: {attr}="{url}" 使用明文 http://，'
                    "HTTPS 页面会构成混合内容（子资源被浏览器拦截、导航把用户降级到明文连接），"
                    "应改为 https://"
                )
            elif clean.startswith("//"):
                problems.append(
                    f'[安全] {label}: {attr}="{url}" 是协议相对 URL，'
                    "file:// 本地双击打开时会被解析成 file:// 而失效，协议继承行为也隐晦，"
                    "应显式写 https://"
                )
    return problems


def _path_case_matches(path: Path) -> bool:
    """路径每个组件的大小写都与磁盘上的真实名字一致时返回 True。

    Windows/macOS 文件系统大小写不敏感：pathlib.exists() 对 Assets/x.PNG 与
    assets/x.png 都会返回真，但 GitHub Pages 跑在大小写敏感的 Linux 上，本地
    自检全绿的链接部署后可能直接 404。这里不 resolve（resolve 会把书写大小写
    规范化成磁盘大小写，反而看不见漂移），改为从根开始逐组件对照目录项做
    大小写敏感核对；任一级目录或文件没有精确同名条目即返回 False。
    """
    path = path.absolute()
    cur = Path(path.anchor)
    for part in path.relative_to(path.anchor).parts:
        if part == ".":
            continue
        if part == "..":
            cur = cur.parent
            continue
        try:
            entries = {child.name for child in cur.iterdir()}
        except OSError:
            return False
        if part not in entries:
            return False
        cur = cur / part
    return True


def check_local_link_case(root: Path, parsed_pages: dict[Path, PageParser]) -> list[str]:
    """本地链接大小写守护：href/src 的相对路径大小写必须与仓库真实文件名逐组件一致。

    背景：开发机是 Windows（NTFS 大小写不敏感），<a href="Projects.HTML"> 这类
    链接本地双击与 check_site 的 exists() 都能通过；但站点部署在 GitHub Pages 的
    Linux 容器上，文件系统大小写敏感，错一个字母就是线上 404。CI 在 ubuntu 上
    虽能以「目标不存在」拦下，本地却要等到 push 后才发现，本守护让本地自检提前
    对齐 Linux 行为。只核对 exists() 已通过的本地引用（真缺失时由链接检查报错，
    不重复报），跳过外链/mailto/纯锚点等非文件引用。全站现状零命中，纯回归守护。
    """
    problems: list[str] = []
    for page, p in parsed_pages.items():
        label = page.name if page.parent == root else str(page.relative_to(root))
        for attr, url in p.links:
            if not is_local(url):
                continue
            clean = url.split("?")[0].split("#")[0]
            if not clean:
                continue  # 纯锚点/空链接，没有文件路径可核对
            written = page.parent / clean
            if not written.exists() or _path_case_matches(written):
                continue
            problems.append(
                f'[链接] {label}: {attr}="{url}" 路径大小写与磁盘真实文件名不一致'
                "（Windows 本地能打开，但 GitHub Pages 的 Linux 文件系统大小写敏感，"
                "部署后会 404；请按仓库里的真实大小写书写）"
            )
    return problems


# head 单例标签守护用的文本层正则：HTMLParser 遇到重复标签只保留最后一个值，
# 解析结果里根本看不到重复，只能像文档头守护一样回到原始文本计数
_TITLE_TAG_RE = re.compile(r"<title(?:\s|>)", re.IGNORECASE)
_CHARSET_META_RE = re.compile(r"<meta\b[^>]*\bcharset\b", re.IGNORECASE)
_CANONICAL_LINK_RE = re.compile(
    r"""<link\b[^>]*\brel\s*=\s*['"]?canonical['"]?""", re.IGNORECASE
)
_OG_URL_META_RE = re.compile(
    r"""<meta\b[^>]*\bproperty\s*=\s*['"]og:url['"]""", re.IGNORECASE
)
_DESCRIPTION_META_RE = re.compile(
    r"""<meta\b[^>]*\bname\s*=\s*['"]description['"]""", re.IGNORECASE
)
_VIEWPORT_META_RE = re.compile(
    r"""<meta\b[^>]*\bname\s*=\s*['"]viewport['"]""", re.IGNORECASE
)


def check_singleton_head_tags(root: Path, parsed_pages: dict[Path, PageParser]) -> list[str]:
    """head 单例标签守护：<title>/<meta charset>/meta description/meta viewport 与 canonical/og:url 均不得重复出现。

    背景：模板合并或复制粘贴页面时可能把同一个 head 标签带进来两份。HTMLParser
    对重复 <title>、重复 meta 只保留最后一次赋值，解析层的所有 SEO 检查都会被
    静默骗过：
    - 两个 <title> 属非法 HTML，浏览器与搜索引擎各自取舍，标签页标题和主题信号不确定；
    - 两个 charset 声明冲突时编码解析行为不可预期，中文可能乱码；
    - 两个 canonical 会让搜索引擎忽略全部 canonical 或任选其一，页面可能被移出索引
      （check_canonical_values 的自引用守护也建立在「只有一个 canonical」的前提上）；
    - 两个 og:url 同理，让 og:url 与 canonical 一致性检查的口径变得含糊；
    - 两个 meta description 时 HTMLParser 只留最后一个，跨页 description 唯一性守护
      与 SEO 缺失检查都会被静默骗过，搜索引擎可能取到错误摘要；
    - 两个 meta viewport 时浏览器同样只取其一，缩放/适配行为不可预期。
    缺 title/charset/description/viewport 的情况已由 head 基础元信息与 SEO 检查报缺失，
    本守护只拦「多于一个」，不重复报同一条问题。全站 13 个页面（11 顶层 + games/my-city
    两嵌套页；404 有意无 canonical/og:url）现状各标签均为 0 或 1 个，纯回归守护。
    """
    problems: list[str] = []
    for page in parsed_pages:
        label = page.name if page.parent == root else str(page.relative_to(root))
        raw = read_with_retry(page)
        if len(_TITLE_TAG_RE.findall(raw)) > 1:
            problems.append(
                f"[HTML] {label}: 存在多个 <title>（非法 HTML，浏览器与搜索引擎"
                "对重复标题取舍不一，标签页标题与主题信号会不确定，请只保留一个）"
            )
        if len(_CHARSET_META_RE.findall(raw)) > 1:
            problems.append(
                f"[HTML] {label}: 存在多个 <meta charset> 声明"
                "（编码声明冲突时解析行为不可预期，中文可能乱码，请只保留一个 utf-8 声明）"
            )
        if len(_CANONICAL_LINK_RE.findall(raw)) > 1:
            problems.append(
                f'[SEO] {label}: 存在多个 rel="canonical"'
                "（重复 canonical 会被搜索引擎忽略或任选，页面可能被移出索引，请只保留自引用的那个）"
            )
        if len(_OG_URL_META_RE.findall(raw)) > 1:
            problems.append(
                f'[SEO] {label}: 存在多个 property="og:url"'
                "（重复 og:url 会让分享链接口径含糊，并干扰与 canonical 的一致性检查，请只保留一个）"
            )
        if len(_DESCRIPTION_META_RE.findall(raw)) > 1:
            problems.append(
                f'[SEO] {label}: 存在多个 <meta name="description">'
                "（重复描述只有最后一个生效，且会骗过跨页 description 唯一性守护，请只保留一个）"
            )
        if len(_VIEWPORT_META_RE.findall(raw)) > 1:
            problems.append(
                f'[HTML] {label}: 存在多个 <meta name="viewport">'
                "（重复 viewport 浏览器只取其一，缩放与移动端适配行为不可预期，请只保留一个）"
            )
    return problems


def check_nested_pages(root: Path, nested_pages: dict[Path, PageParser]) -> tuple[list[str], list[str]]:
    """子目录 HTML（games/my-city 介绍页与游戏内页）的链接 / 锚点 / SEO / JSON-LD / 图片 alt 检查。

    顶层流程绑定 sitemap.xml 收录与工具数比对：嵌套页有意不进 sitemap
    （介绍页以目录 URL 收录、游戏内页不收录），也不写工具数，所以单独成检，
    复用同一套解析与路径规则；相对路径由 resolve_local 按页面自身目录解析。
    """
    import json

    errors: list[str] = []
    warnings: list[str] = []
    for page, p in nested_pages.items():
        rel = page.relative_to(root)
        for dup in p.duplicate_ids:
            errors.append(f'[锚点] {rel}: id/name="{dup}" 在同一页重复定义')
        if not p.title.strip():
            errors.append(f"[SEO] {rel}: 缺少 <title>")
        if "description" not in p.meta:
            errors.append(f"[SEO] {rel}: 缺少 meta description")
        if not p.canonical:
            warnings.append(f"[SEO] {rel}: 缺少 canonical")
        if "og:title" not in p.meta:
            warnings.append(f"[SEO] {rel}: 缺少 og:title")
        if "og:description" not in p.meta:
            warnings.append(f"[SEO] {rel}: 缺少 og:description")
        if "og:url" in p.meta and p.canonical and p.meta["og:url"] != p.canonical:
            errors.append(
                f"[SEO] {rel}: og:url 与 canonical 不一致"
                f"（og:url={p.meta['og:url']}，canonical={p.canonical}）"
            )
        for src in p.img_missing_alt:
            errors.append(f'[a11y] {rel}: 图片缺少 alt 属性（src="{src}"）')
        for href in p.unsafe_blank_targets:
            errors.append(
                f'[安全] {rel}: target="_blank" 链接缺少 rel="noopener"'
                f'（href="{href}"，存在反向标签劫持 tabnabbing 风险）'
            )
        for attr, url in p.links:
            if not is_local(url):
                continue
            target, kind = resolve_local(root, page, url)
            if kind == "file":
                if not target.exists():
                    errors.append(f'[链接] {rel}: {attr}="{url}" 目标不存在')
            elif kind == "anchor" and attr == "href" and len(url) > 1 and url[1:] not in p.ids:
                errors.append(f'[锚点] {rel}: href="{url}" 页内没有对应 id/name')
        raw = read_with_retry(page)
        for m in re.finditer(
            r'<script type="application/ld\+json">(.*?)</script>', raw, re.S
        ):
            try:
                json.loads(m.group(1))
            except json.JSONDecodeError as e:
                errors.append(f"[JSON-LD] {rel}: 解析失败 {e}")
    return errors, warnings


def main() -> int:
    ap = argparse.ArgumentParser(description="telson.dev 站点自检")
    # 默认根目录 = 脚本所在仓库（scripts/ 的上一级），而不是当前工作目录：
    # 用 cwd 会随 shell 位置漂移，扫到别的仓库的 HTML 后产生「缺少 title」这类假报警。
    ap.add_argument(
        "--root",
        default=str(Path(__file__).resolve().parent.parent),
        help="站点根目录（默认脚本所在仓库根目录）",
    )
    ap.add_argument("--live", action="store_true", help="额外检查线上部署（HEAD 每个页面）")
    ap.add_argument("--base-url", default="https://telson.dev", help="线上基础 URL")
    args = ap.parse_args()
    root = Path(args.root).resolve()

    errors: list[str] = []
    warnings: list[str] = []

    html_files = sorted(root.glob("*.html"))
    if not html_files:
        print(f"❌ 在 {root} 下没有找到 *.html")
        return 1

    # 子目录 HTML（目前是 games/my-city/ 下两页）：不参与 sitemap / 工具数比对，
    # 但资源改名或移动后同样需要被拦住，不能静默变成线上 404
    nested_files = sorted(p for p in root.glob("**/*.html") if p.parent != root)

    pages: dict[Path, PageParser] = {}
    for f in html_files:
        pages[f] = parse_page(f)
    # 嵌套页只解析一次：供 check_nested_pages 复用，并作为跨页锚点的目标索引
    nested_pages = {f: parse_page(f) for f in nested_files}
    all_pages = {f.resolve(): p for f, p in pages.items()}
    all_pages.update({f.resolve(): p for f, p in nested_pages.items()})

    # 1) 本地链接 / 资源引用
    checked = 0
    for page, p in pages.items():
        for attr, url in p.links:
            if not is_local(url):
                continue
            target, kind = resolve_local(root, page, url)
            if kind != "file":
                continue
            checked += 1
            if not target.exists():
                errors.append(f"[链接] {page.name}: {attr}=\"{url}\" 目标不存在")

    # 2) 页内锚点（href="#x" 且同页没有 id/name=x）
    for page, p in pages.items():
        for attr, url in p.links:
            if attr != "href" or not url.startswith("#") or len(url) <= 1:
                continue
            anchor = url[1:]
            if anchor not in p.ids:
                errors.append(f"[锚点] {page.name}: href=\"#{anchor}\" 页内没有对应 id/name")

    # 2b) 跨页锚点（foo.html#bar 的 bar 必须是目标页真实 id/name；顶层页与嵌套页互为目标）
    errors.extend(check_cross_page_anchors(root, all_pages))

    # 2c) 重复 id/name（set 去重发现不了；非法 HTML，#锚点 跳转到哪个元素不确定）
    for page, p in pages.items():
        for dup in p.duplicate_ids:
            errors.append(f'[锚点] {page.name}: id/name="{dup}" 在同一页重复定义')

    # 3) sitemap 一致性
    sitemap = root / "sitemap.xml"
    if sitemap.exists():
        sm = read_with_retry(sitemap)
        locs = re.findall(r"<loc>([^<]+)</loc>", sm)
        sm_paths = set()
        for loc in locs:
            u = urlparse(loc)
            rel = u.path.lstrip("/") or "index.html"
            sm_paths.add(rel)
            if not (root / rel).exists():
                errors.append(f"[sitemap] {loc} 对应文件不存在（{rel}）")
        for f in html_files:
            if f.name == "404.html":
                continue
            if f.name not in sm_paths:
                errors.append(f"[sitemap] {f.name} 未收录进 sitemap.xml")
        # 3b) sitemap.html 人工导航地图与 sitemap.xml 双向一致性（目录 URL 规范化后比对）
        errors.extend(check_sitemap_html_consistency(root, sm_paths))
    else:
        warnings.append("[sitemap] 未找到 sitemap.xml")

    # 4) SEO 元数据
    for page, p in pages.items():
        if page.name == "404.html":
            continue
        if not p.title.strip():
            errors.append(f"[SEO] {page.name}: 缺少 <title>")
        if "description" not in p.meta:
            errors.append(f"[SEO] {page.name}: 缺少 meta description")
        if not p.canonical:
            warnings.append(f"[SEO] {page.name}: 缺少 canonical")
        if "og:title" not in p.meta:
            warnings.append(f"[SEO] {page.name}: 缺少 og:title")
        if "og:description" not in p.meta:
            warnings.append(f"[SEO] {page.name}: 缺少 og:description")
        if "og:image" not in p.meta:
            warnings.append(f"[SEO] {page.name}: 缺少 og:image（社交/IM 分享无缩略图）")
        if "og:url" in p.meta and p.canonical and p.meta["og:url"] != p.canonical:
            errors.append(
                f"[SEO] {page.name}: og:url 与 canonical 不一致"
                f"（og:url={p.meta['og:url']}，canonical={p.canonical}）"
            )

    # 4b) 图片可访问性：所有 <img> 必须带 alt（alt="" 表示纯装饰图，合法）
    for page, p in pages.items():
        for src in p.img_missing_alt:
            errors.append(f'[a11y] {page.name}: 图片缺少 alt 属性（src="{src}"）')

    # 4d) 新窗口安全：target="_blank" 的 <a> 必须显式 rel="noopener"（反向标签劫持回归守护）
    for page, p in pages.items():
        for href in p.unsafe_blank_targets:
            errors.append(
                f'[安全] {page.name}: target="_blank" 链接缺少 rel="noopener"'
                f'（href="{href}"，存在反向标签劫持 tabnabbing 风险）'
            )

    # 4e) 共享脚本加载约定：引用 assets/js/main.js 的 <script> 必须带 defer（顶层页 + 嵌套页一起）
    errors.extend(check_shared_script_defer(root, all_pages))

    # 4f) favicon 三件套：声明 rel="icon" 的页面必须带 apple-touch-icon（顶层页 + 嵌套页一起）
    errors.extend(check_apple_touch_icon(root, all_pages))

    # 4g) head 基础元信息三件套：html lang / charset / viewport（顶层页 + 嵌套页一起）
    errors.extend(check_head_essentials(root, all_pages))

    # 4h) h1 唯一性：每个页面恰好一个 <h1>（顶层页 + 嵌套页一起）
    errors.extend(check_single_h1(root, all_pages))

    # 4i) 跨页 title 唯一性：不同页面不得出现相同 <title>（顶层页 + 嵌套页一起）
    errors.extend(check_unique_titles(root, all_pages))

    # 4j) canonical 取值与自引用：绝对 URL、本站域名、指向页面自身（顶层页 + 嵌套页一起）
    errors.extend(check_canonical_values(root, all_pages, args.base_url))

    # 4k) 跨页 meta description 唯一性：不同页面不得使用相同描述（顶层页 + 嵌套页一起）
    errors.extend(check_unique_descriptions(root, all_pages))

    # 4l) 文档头守护：无 UTF-8 BOM 且 <!doctype html> 是首个非空白标记（顶层页 + 嵌套页一起）
    errors.extend(check_doctype_first(root, all_pages))

    # 4m) 标题层级：首个标题必须是 h1，h1-h6 按文档顺序不得跳级（顶层页 + 嵌套页一起）
    errors.extend(check_heading_order(root, all_pages))

    # 4n) head 元信息取值：charset=utf-8 / viewport 含 width=device-width / lang 符合 BCP-47（顶层页 + 嵌套页一起）
    errors.extend(check_head_meta_values(root, all_pages))

    # 4o) 混合内容守护：href/src 不得用 http:// 明文或 // 协议相对 URL（顶层页 + 嵌套页一起）
    errors.extend(check_insecure_urls(root, all_pages))

    # 4p) head 单例标签：title/charset/description/viewport 不得重复，canonical/og:url 至多一个（顶层页 + 嵌套页一起）
    errors.extend(check_singleton_head_tags(root, all_pages))

    # 4q) 本地链接大小写：href/src 路径大小写必须与磁盘真实文件名一致，防 Windows 全绿而 GitHub Pages 的 Linux 上 404（顶层页 + 嵌套页一起）
    errors.extend(check_local_link_case(root, all_pages))

    # 5) 页内 JSON-LD 合法性（能解析即可）
    import json

    for page, p in pages.items():
        raw = page.read_text(encoding="utf-8")
        for m in re.finditer(
            r'<script type="application/ld\+json">(.*?)</script>', raw, re.S
        ):
            try:
                json.loads(m.group(1))
            except json.JSONDecodeError as e:
                errors.append(f"[JSON-LD] {page.name}: 解析失败 {e}")

    nested_errors, nested_warnings = check_nested_pages(root, nested_pages)
    errors.extend(nested_errors)
    warnings.extend(nested_warnings)

    # 4c) og:image 取值校验（顶层页 + 嵌套页一起；存在性由前面的 SEO 段负责）
    errors.extend(check_og_image_values(root, all_pages, args.base_url))

    # 输出
    nested_note = f"，另含子目录 {len(nested_files)} 个嵌套页" if nested_files else ""
    print(f"📄 检查 {len(html_files)} 个页面{nested_note}，本地引用 {checked} 个")

    # 6) 线上部署检查（可选）
    if args.live:
        import time
        import urllib.request

        base = args.base_url.rstrip("/")
        live_urls = [f"{base}/" + rel.lstrip("/") for rel in sorted(sm_paths)]
        live_urls.append(f"{base}/404.html")
        for url in live_urls:
            last_err = None
            for attempt in range(3):  # 重试 3 次，过滤瞬时网络抖动
                try:
                    req = urllib.request.Request(
                        url, method="HEAD", headers={"User-Agent": "check_site"}
                    )
                    with urllib.request.urlopen(req, timeout=20) as r:
                        if r.status != 200:
                            last_err = f"返回 HTTP {r.status}"
                        else:
                            last_err = None
                        break
                except Exception as e:  # noqa: BLE001
                    last_err = str(e)
                    time.sleep(1 + attempt)
            if last_err:
                errors.append(f"[live] {url} 请求失败（重试 3 次）: {last_err}")
        print(f"🌐 线上检查 {len(live_urls)} 个 URL（{base}）")

    for w in warnings:
        print(f"  ⚠️  {w}")


    errors.extend(check_tool_counts(root, pages))
    if errors:
        print(f"\n❌ 发现 {len(errors)} 个问题：")
        for e in errors:
            print(f"  - {e}")
        return 1
    print(f"\n✅ 全部通过（{len(warnings)} 个警告）")
    return 0


if __name__ == "__main__":
    _make_stdio_unicode_safe()
    sys.exit(main())
