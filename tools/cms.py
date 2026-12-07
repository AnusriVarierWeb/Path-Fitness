"""Tiny offset-aware HTML scanner used by the content build tools.

The site is hand-written HTML, so instead of reserialising the whole document
(which would rewrite unrelated markup) we record the exact character offsets of
each element and rewrite only the inner content of elements carrying a
``data-cms`` attribute.
"""

from html.parser import HTMLParser
import html as html_lib
import re

VOID = {
    "area", "base", "br", "col", "embed", "hr", "img", "input",
    "link", "meta", "param", "source", "track", "wbr",
}


class Node:
    __slots__ = (
        "tag", "attrs", "start", "start_tag_end", "inner_start",
        "inner_end", "end_tag_start", "end", "parent", "children",
    )

    def __init__(self, tag, attrs, start, start_tag_end, parent):
        self.tag = tag
        self.attrs = dict(attrs)
        self.start = start
        self.start_tag_end = start_tag_end
        self.inner_start = start_tag_end
        self.inner_end = None
        self.end_tag_start = None
        self.end = None
        self.parent = parent
        self.children = []

    def classes(self):
        return (self.attrs.get("class") or "").split()

    def has_class(self, name):
        return name in self.classes()

    def ancestors(self):
        node = self.parent
        while node is not None:
            yield node
            node = node.parent


class _Scanner(HTMLParser):
    def __init__(self, source):
        super().__init__(convert_charrefs=False)
        self.source = source
        self.line_starts = [0]
        for line in source.splitlines(keepends=True):
            self.line_starts.append(self.line_starts[-1] + len(line))
        self.root = Node("#document", [], 0, 0, None)
        self.root.inner_end = len(source)
        self.root.end = len(source)
        self.stack = [self.root]
        self.nodes = []

    def _position(self):
        line, col = self.getpos()
        return self.line_starts[line - 1] + col

    def _open(self, tag, attrs, self_closing=False):
        start = self._position()
        raw = self.get_starttag_text() or ""
        end = start + len(raw)
        node = Node(tag, attrs, start, end, self.stack[-1])
        self.stack[-1].children.append(node)
        self.nodes.append(node)
        if self_closing or tag in VOID:
            node.inner_end = node.end_tag_start = node.end = end
        else:
            self.stack.append(node)
        return node

    def handle_starttag(self, tag, attrs):
        self._open(tag, attrs)

    def handle_startendtag(self, tag, attrs):
        self._open(tag, attrs, self_closing=True)

    def handle_endtag(self, tag):
        position = self._position()
        for index in range(len(self.stack) - 1, 0, -1):
            node = self.stack[index]
            if node.tag != tag:
                continue
            node.inner_end = position
            node.end_tag_start = position
            close = self.source.find(">", position)
            node.end = close + 1 if close != -1 else position + len(tag) + 3
            del self.stack[index:]
            return


def parse(source):
    scanner = _Scanner(source)
    scanner.feed(source)
    scanner.close()
    # Close anything the document left open so offsets stay usable.
    for node in scanner.stack[1:]:
        node.inner_end = node.inner_end or len(source)
        node.end_tag_start = node.end_tag_start or len(source)
        node.end = node.end or len(source)
    return scanner.root, scanner.nodes


def inner_html(source, node):
    return source[node.inner_start:node.inner_end]


def text_of(fragment):
    without_tags = re.sub(r"<[^>]+>", "", fragment)
    return html_lib.unescape(without_tags)


def collapse(text):
    return re.sub(r"\s+", " ", text).strip()


def slugify(text, limit=44):
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return slug[:limit].strip("-") or "text"


def has_ancestor(node, predicate):
    return any(predicate(ancestor) for ancestor in node.ancestors())


def apply_edits(source, edits):
    """edits: iterable of (start, end, replacement)."""
    ordered = sorted(edits, key=lambda item: (item[0], item[1]), reverse=True)
    result = source
    for start, end, replacement in ordered:
        result = result[:start] + replacement + result[end:]
    return result
