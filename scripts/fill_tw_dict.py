#!/usr/bin/env python3
"""补齐 main.js 的 TW_DICT：把页面里漏翻的纯文本节点补进繁体映射。

背景：页面上有两种文案——
  1. 带 ``data-zh`` 属性的元素：已有 ``data-zh-tw``，切换时直接换属性；
  2. **纯文本节点**（没有属性）：靠 main.js 的 ``DICT``（简→英）精确匹配翻译。
     繁体模式用 ``TW_DICT``（简→繁），但只有原来在 DICT 里出现过的键才被生成，
     于是「DICT 里没有的纯文本」在繁体模式下会露出简体。

本脚本扫描所有页面的文本节点，找出「含汉字、且 TW_DICT 没有对应键」的文本，
用 OpenCC 生成繁体后追加进 main.js 的 TW_DICT。

用法：
    python scripts/fill_tw_dict.py --dry-run   # 只报告会补多少条
    python scripts/fill_tw_dict.py             # 写入 main.js
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path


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


ROOT = Path(__file__).resolve().parent.parent
MAIN_JS = ROOT / "assets" / "js" / "main.js"
PAGES = [
    "index.html", "projects.html", "services.html", "pteropilot.html",
    "pro.html", "pro-guide.html", "tutorial.html", "changelog.html", "404.html",
]

HAN_RE = re.compile(r"[\u4e00-\u9fff]")
# 太长的不当作单个节点（可能是整段合并）
MIN_LEN, MAX_LEN = 4, 400

# 与 main.js 的 TreeWalker 保持一致：这些标签内的文本不经过 DICT/TW_DICT 翻译
SKIP_TAGS = {"script", "style", "code", "pre", "textarea"}
# 运行时 TreeWalker 只遍历 document.body，<head> 子树（title/meta 等）不参与文本
# 翻译；采集器若把 head 内文本也算进来，会把 <title> 文案生成成运行时永不可达的死词条。
NON_BODY_TAGS = {"head"}


class _TextNodeCollector(HTMLParser):
    """按浏览器 DOM 文本节点的方式收集页面文案。

    旧实现用 ``<[^>]+>`` 正则剥标签，属性值里一旦含嵌套标签（如
    ``data-zh='...<code>...</code>...'``），正则会在属性内部的 ``>``
    处提前截断，把 ``data-zh-tw="`` 之类属性碎片当成文本节点，生成
    运行时永远命中不了的死词条。这里改用标准库 HTMLParser，并用栈
    模拟 main.js 里 TreeWalker 的 FILTER_REJECT 规则。
    """

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        # 栈元素：(标签名, 该子树是否整体跳过)
        self._stack: list[tuple[str, bool]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr_names = {name for name, _ in attrs}
        skipped = (
            tag in SKIP_TAGS
            or tag in NON_BODY_TAGS
            or ("data-zh" in attr_names and "data-en" in attr_names)
        )
        self._stack.append((tag, skipped))

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        # void 元素（<br>/<img> 等）没有文本内容，无需入栈
        return

    def handle_endtag(self, tag: str) -> None:
        # 容错：弹到最近的同名开标签为止，避免个别非规范嵌套错位
        for i in range(len(self._stack) - 1, -1, -1):
            if self._stack[i][0] == tag:
                del self._stack[i:]
                return

    def handle_data(self, data: str) -> None:
        if not any(skipped for _, skipped in self._stack):
            self.parts.append(data)


def norm(s: str) -> str:
    return re.sub(r"\s+", "", s)


def collect_text_segments() -> set[str]:
    segs: set[str] = set()
    for name in PAGES:
        p = ROOT / name
        if not p.exists():
            continue
        parser = _TextNodeCollector()
        parser.feed(p.read_text(encoding="utf-8"))
        parser.close()
        # 带 data-zh/data-en 的元素由 main.js 直接换 innerHTML，其内部文本
        # 节点运行时会被 TreeWalker 整体跳过，这里同样不收集，避免产生死词条；
        # 元素外的兄弟文本（如 <dd>/<td> 里的纯文本）在闭合后照常收集。
        for seg in parser.parts:
            seg = seg.strip()
            if MIN_LEN <= len(seg) <= MAX_LEN and HAN_RE.search(seg):
                segs.add(seg)
    return segs


_JS_UNESCAPE = {"n": "\n", "r": "\r", "t": "\t", "'": "'", '"': '"', "\\": "\\"}


def js_escape(s: str) -> str:
    """转义成单引号 JS 字符串字面量内容。

    文本节点可能跨行（HTML 源码里的换行与缩进），直接写入会让单引号字符串
    出现裸换行，浏览器与 node --check 都按 SyntaxError 处理；统一转成
    \n 等转义序列，运行时由 JS 解析回真实换行，norm() 再忽略空白匹配。
    """
    return (
        s.replace("\\", "\\\\")
        .replace("'", "\\'")
        .replace("\n", "\\n")
        .replace("\r", "\\r")
        .replace("\t", "\\t")
    )


def js_unescape(s: str) -> str:
    """js_escape 的逆操作：把源码里的转义序列还原成真实字符。"""
    return re.sub(r"\\(.)", lambda m: _JS_UNESCAPE.get(m.group(1), m.group(1)), s)


def existing_tw_keys(js: str) -> set[str]:
    m = re.search(r"var TW_DICT = \{(.*?)\n    \};", js, re.S)
    if not m:
        return set()
    body = m.group(1)
    keys = re.findall(r"^\s*'((?:[^'\\]|\\.)*)':", body, re.M)
    return {js_unescape(k) for k in keys}


def main() -> int:
    ap = argparse.ArgumentParser(description="补齐 TW_DICT（繁体纯文本映射）")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    try:
        from opencc import OpenCC
    except ImportError:
        sys.exit("❌ 需要 opencc：uv pip install opencc-python-reimplemented")

    cc = OpenCC("s2twp")
    js = MAIN_JS.read_text(encoding="utf-8")
    have = {norm(k) for k in existing_tw_keys(js)}

    segs = collect_text_segments()
    missing = []
    for s in sorted(segs):
        if norm(s) in have:
            continue
        tw = cc.convert(s)
        if tw == s:
            continue
        missing.append((s, tw))

    print(f"页面上纯文本片段：{len(segs)} 条")
    print(f"TW_DICT 已有：{len(have)} 条")
    print(f"待补：{len(missing)} 条")
    for s, tw in missing[:12]:
        print(f"  简: {s[:52]}")
        print(f"  繁: {tw[:52]}")

    if not missing:
        return 0
    if args.dry_run:
        print("\n（dry-run，未写入）")
        return 0

    # 追加到 TW_DICT 末尾
    m = re.search(r"(var TW_DICT = \{)(.*?)(\n    \};)", js, re.S)
    if not m:
        sys.exit("❌ 找不到 TW_DICT 定义")
    body = m.group(2)
    lines = []
    for s, tw in missing:
        kq = js_escape(s)
        tq = js_escape(tw)
        lines.append(f"      '{kq}': '{tq}',")
    new_body = body + "\n" + "\n".join(lines)
    js = js[:m.start(2)] + new_body + js[m.end(2):]
    MAIN_JS.write_text(js, encoding="utf-8")
    print(f"\n✅ 已补 {len(missing)} 条进 TW_DICT")
    return 0


if __name__ == "__main__":
    _make_stdio_unicode_safe()
    sys.exit(main())
