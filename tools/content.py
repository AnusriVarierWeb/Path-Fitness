#!/usr/bin/env python3
"""Spreadsheet CMS for the PATH Fitness and Rehab website.

The site stays plain HTML. Editable copy on the home page is tagged with
``data-cms="section.tag.01"`` keys, then exported to a spreadsheet
(``content/site-content.csv`` and ``.xlsx``). After editing the sheet, run
``build`` to write the new copy back into the site.

The CMS manages the home page only. The header, closing call to action and
footer are shared by every page, so edits to those keys are applied everywhere
they appear to keep the site consistent. Copies that exist only on the inner
pages (why, services, programs, assessment, team, visit) are not in the sheet
and cannot be changed from it.

Commands
--------
    python3 tools/content.py export     # rebuild the sheet from the home page
    python3 tools/content.py build      # apply sheet edits to the site
    python3 tools/content.py check      # compare sheet keys with the HTML

Only the inside of tagged elements is replaced. Layout, links, images, scripts
and attributes are never touched, so the design cannot break from a text edit.
"""

from __future__ import annotations

import argparse
import csv
import html
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import cms  # noqa: E402  (local offset-aware scanner)

ROOT = Path(__file__).resolve().parent.parent
MAIN_PAGE = ROOT / "index.html"
# All public pages are scanned so shared header, call to action and footer keys
# can be kept in sync everywhere. Only MAIN_PAGE keys are offered in the sheet.
PAGES = [
    MAIN_PAGE,
    ROOT / "why.html",
    ROOT / "services.html",
    ROOT / "programs.html",
    ROOT / "assessment.html",
    ROOT / "team.html",
    ROOT / "visit.html",
]
SHEET_PAGES = [MAIN_PAGE]
SITE = MAIN_PAGE
SHEET_CSV = ROOT / "content" / "site-content.csv"
SHEET_XLSX = ROOT / "content" / "site-content.xlsx"

# Elements that can hold a single editable piece of copy.
TEXT_TAGS = {
    "h1", "h2", "h3", "h4", "h5", "h6",
    "p", "li", "blockquote", "figcaption",
    "button", "a", "span", "em", "strong", "small",
    "label", "option", "dt", "dd", "th", "td",
}

# Inline children do not stop an element from being one editable unit.
INLINE_TAGS = {
    "a", "span", "em", "strong", "b", "i", "br", "small",
    "sup", "sub", "mark", "u", "code", "time", "abbr", "wbr",
    "img", "svg",
}

# Elements that only group other content.
CONTAINER_TAGS = {
    "html", "body", "main", "header", "footer", "section", "div",
    "article", "aside", "nav", "ul", "ol", "form", "figure",
    "details", "summary", "table", "thead", "tbody", "tfoot", "tr",
    "fieldset", "picture", "video", "audio",
}

# Decorative or machine-owned pieces: never offered as editable copy.
SKIP_TAGS = {"script", "style", "svg", "path", "noscript", "template"}

SKIP_CLASSES = {
    "brand", "brand-mark", "brand-text", "brand-name", "brand-sub",
    "footer-brand", "wa-float", "mobile-bar", "marquee", "lightbox",
    "quiz-shell", "skip-link", "nav-toggle", "scroll-progress",
    "stat-num", "hero-meta", "eyebrow-num", "service-index",
    "problem-num", "process-num", "founder-monogram", "btn-arrow",
    "faq-icon", "hero-meta-dot", "gallery-arrow",
}

SKIP_IDS = {
    "year", "quiz", "quiz-body", "quiz-current", "quiz-total", "quiz-pct",
    "quiz-bar", "lightbox", "lightbox-img", "lightbox-caption",
    "scroll-progress", "nav-toggle",
}

# Spans like "01", "02", "+", "↗" are decoration, not copy.
NUMERIC_TEXT = re.compile(r"^[\s\d+%./:–-]*$")
ARROW_TEXT = re.compile(r"^[\s↗↘←→✕✖×·•+\-–—]*$")

META_FIELDS = [
    ("seo.title", "SEO", "<title>",
     "Browser tab and Google title. Keep it under about 60 characters."),
    ("seo.description", "SEO", 'meta[name="description"]',
     "Search result summary. Keep it under about 160 characters."),
    ("seo.og_title", "SEO", 'meta[property="og:title"]',
     "Title shown when the site is shared on social apps."),
    ("seo.og_description", "SEO", 'meta[property="og:description"]',
     "Description shown when the site is shared on social apps."),
    ("seo.og_image_alt", "SEO", 'meta[property="og:image:alt"]',
     "Describes the share image for screen readers."),
]

CSV_COLUMNS = ["key", "section", "element", "text", "note"]

# Each group becomes its own tab in the .xlsx workbook, in page order.
# A CSV file cannot hold tabs, so it stays a single flat table.
SHEET_GROUPS = [
    ("Header & Hero", {"header", "top"}),
    ("Stats", {"stats"}),
    ("Explore PATH", {"explore"}),
    ("Final CTA & Footer", {"final-cta", "footer"}),
    ("SEO", {"SEO"}),
]
GUIDE_SHEET = "How to edit"


# --------------------------------------------------------------------------- #
# Keys
# --------------------------------------------------------------------------- #

def slug(value: str) -> str:
    value = re.sub(r"[^a-zA-Z0-9]+", "-", value.strip().lower()).strip("-")
    return value or "page"


def section_key(node) -> str:
    for ancestor in node.ancestors():
        if ancestor.tag == "section":
            ident = ancestor.attrs.get("id")
            if ident:
                return slug(ident)
            classes = [c for c in ancestor.classes() if c != "reveal"]
            return slug("-".join(classes) or "section")
        if ancestor.tag == "header":
            return "header"
        if ancestor.tag == "footer":
            return "footer"
    return "page"


def element_label(node) -> str:
    classes = [c for c in node.classes() if c != "reveal"]
    label = node.tag + ("." + ".".join(classes) if classes else "")
    if classes or node.parent is None:
        return label
    parent = node.parent
    parent_classes = [c for c in parent.classes() if c != "reveal"]
    parent_label = parent.tag + (
        "." + ".".join(parent_classes) if parent_classes else ""
    )
    if parent_label in {"html", "body", "main"}:
        return label
    return f"{label} (in {parent_label})"


def is_skipped(node) -> bool:
    if node.tag in SKIP_TAGS:
        return True
    if node.attrs.get("aria-hidden") == "true":
        return True
    if node.attrs.get("id") in SKIP_IDS:
        return True
    if set(node.classes()) & SKIP_CLASSES:
        return True
    if node.attrs.get("data-count"):
        return True
    return False


def is_decorative_text(node, inner: str) -> bool:
    """True for short label spans such as "01" or "↗"."""
    if node.tag != "span" or "<" in inner:
        return False
    text = cms.collapse(html.unescape(cms.text_of(inner)))
    if not text:
        return True
    if len(text) <= 3 and (NUMERIC_TEXT.match(text) or ARROW_TEXT.match(text)):
        return True
    return False


def has_block_child(node) -> bool:
    return any(child.tag not in INLINE_TAGS for child in node.children)


def protected_child(child) -> bool:
    if child.tag in {"svg", "img", "picture", "video", "audio"}:
        return True
    if child.attrs.get("aria-hidden") == "true":
        return True
    if child.attrs.get("id") in SKIP_IDS:
        return True
    if set(child.classes()) & SKIP_CLASSES:
        return True
    if child.attrs.get("data-count"):
        return True
    return False


def clean_cms(source: str) -> str:
    """Remove a previous annotation so annotate is safe to re-run."""
    source = re.sub(r'<span data-cms="[^"]*">(.*?)</span>', r"\1",
                    source, flags=re.S)
    source = re.sub(r'\s+data-cms="[^"]*"', "", source)
    return source


# --------------------------------------------------------------------------- #
# Annotate
# --------------------------------------------------------------------------- #

def annotate() -> None:
    raise SystemExit(
        "The site pages are already annotated. Add data-cms keys by hand "
        "to the page you are editing."
    )


# --------------------------------------------------------------------------- #
# Sheet reading / writing
# --------------------------------------------------------------------------- #

def read_meta(source: str) -> list[dict[str, str]]:
    rows = []
    title = re.search(r"<title>(.*?)</title>", source, re.S | re.I)
    values = {
        "seo.title": html.unescape(cms.collapse(title.group(1))) if title else "",
    }
    for key, section, label, note in META_FIELDS:
        if key == "seo.title":
            continue
        attr = "name" if label.startswith('meta[name') else "property"
        name = re.search(r'\[(?:name|property)="([^"]+)"\]', label).group(1)
        match = re.search(
            rf'<meta\s+{attr}="{re.escape(name)}"\s+content="(.*?)"\s*/?>',
            source, re.S | re.I,
        )
        values[key] = html.unescape(match.group(1)) if match else ""
    for key, section, label, note in META_FIELDS:
        rows.append({
            "key": key,
            "section": section,
            "element": label,
            "text": values.get(key, ""),
            "note": note,
        })
    return rows


def read_body(source: str) -> list[dict[str, str]]:
    _, nodes = cms.parse(source)
    rows = []
    for node in nodes:
        key = node.attrs.get("data-cms")
        if not key:
            continue
        inner = source[node.inner_start:node.inner_end]
        value = re.sub(r"\s+", " ", inner).strip()
        note = ""
        if re.search(r"<(em|strong|br|span)\b", value):
            note = "Inline tags are preserved; edit only the words."
        rows.append({
            "key": key,
            "section": section_key(node),
            "element": element_label(node),
            "text": value,
            "note": note,
        })
    return rows


def collect_rows() -> list[dict[str, str]]:
    rows = read_meta(SITE.read_text(encoding="utf-8"))
    seen: dict[str, dict[str, str]] = {}
    for path in SHEET_PAGES:
        source = path.read_text(encoding="utf-8")
        for row in read_body(source):
            key = row["key"]
            if key in seen:
                # Defensive: one page should never repeat a key with different
                # text, otherwise edits would be ambiguous.
                if seen[key]["text"] != row["text"]:
                    raise SystemExit(
                        f"Duplicate key with different text in {path.name}: {key}"
                    )
                continue
            seen[key] = row
    return rows + list(seen.values())


def write_csv(rows: list[dict[str, str]]) -> None:
    SHEET_CSV.parent.mkdir(parents=True, exist_ok=True)
    with SHEET_CSV.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=CSV_COLUMNS)
        writer.writeheader()
        writer.writerows(rows)


def safe_sheet_title(name: str) -> str:
    name = re.sub(r"[:\\/?*\[\]]", " ", name).strip()
    return (name or "Sheet")[:31]


def group_rows(rows: list[dict[str, str]]) -> list[tuple[str, list[dict[str, str]]]]:
    lookup = {
        section: name
        for name, sections in SHEET_GROUPS
        for section in sections
    }
    buckets: dict[str, list[dict[str, str]]] = {
        name: [] for name, _ in SHEET_GROUPS
    }
    other: list[dict[str, str]] = []
    for row in rows:
        name = lookup.get(row["section"])
        if name is None:
            other.append(row)
        else:
            buckets[name].append(row)
    groups = [
        (name, buckets[name]) for name, _ in SHEET_GROUPS if buckets[name]
    ]
    if other:
        groups.append(("Other", other))
    return groups


def write_xlsx(rows: list[dict[str, str]]) -> None:
    try:
        from openpyxl import Workbook
        from openpyxl.styles import Alignment, Font, PatternFill
        from openpyxl.utils import get_column_letter
    except ImportError:
        print("openpyxl not installed: wrote the CSV only.")
        print("Install it with: pip3 install openpyxl")
        return

    workbook = Workbook()
    workbook.remove(workbook.active)

    header_fill = PatternFill("solid", fgColor="0E0D0B")
    header_font = Font(color="F2A93B", bold=True, size=10)
    widths = {"key": 30, "section": 14, "element": 26, "text": 96, "note": 34}

    groups = group_rows(rows)
    for title, group in groups:
        sheet = workbook.create_sheet(safe_sheet_title(title))
        for column, name in enumerate(CSV_COLUMNS, start=1):
            cell = sheet.cell(row=1, column=column, value=name)
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = Alignment(vertical="center")
        for index, name in enumerate(CSV_COLUMNS, start=1):
            sheet.column_dimensions[get_column_letter(index)].width = widths[name]
        for row_index, row in enumerate(group, start=2):
            for column, name in enumerate(CSV_COLUMNS, start=1):
                cell = sheet.cell(row=row_index, column=column, value=row[name])
                cell.alignment = Alignment(vertical="top", wrap_text=True)
                if name == "key":
                    cell.font = Font(name="Menlo", size=9, color="77746D")
                if name == "section":
                    cell.font = Font(size=9, color="9A5B08")
        sheet.freeze_panes = "A2"
        sheet.auto_filter.ref = f"A1:E{len(group) + 1}"
        sheet.sheet_view.showGridLines = False

    guide = workbook.create_sheet(GUIDE_SHEET)
    guide.column_dimensions["A"].width = 104
    lines = [
        ("PATH website content", True),
        ("", False),
        ("Each topic has its own tab at the bottom of this workbook.", False),
        ("This sheet updates the home page and the shared header, closing", False),
        ("call to action and footer that appear on every page.", False),
        ("Edit only the Text column. Do not change keys or delete the How to edit tab.", False),
        ("", False),
        ("1.  Click a topic tab and edit the Text column.", False),
        ("2.  Save this .xlsx file in the same place.", False),
        ("3.  In Terminal, from the website folder, run:", False),
        ("        python3 tools/content.py build", False),
        ("4.  Refresh the site. Done.", False),
        ("", False),
        ("Rules", True),
        ("-  Do not save this workbook as CSV: a CSV cannot hold topic tabs.", False),
        ("-  The CSV file is a flat backup and can still be edited, but it has no tabs.", False),
        ("-  Keep tags like <em>, <strong> or <br> if they already appear in a cell.", False),
        ("-  Do not change the key column.", False),
        ("-  The inner pages are not managed here. Edit their HTML directly.", False),
        ("-  To change the WhatsApp number, address, images or quiz questions, see README.md.", False),
        ("-  To refresh this workbook from the site, run: python3 tools/content.py export", False),
        ("-  To check that every row still matches the site, run: python3 tools/content.py check", False),
        ("", False),
        ("Re-running the export replaces this workbook, so keep edits in the .xlsx or", False),
        ("ask for a backup first.", False),
    ]
    for offset, (text, bold) in enumerate(lines, start=1):
        cell = guide.cell(row=offset, column=1, value=text)
        cell.alignment = Alignment(wrap_text=False)
        if bold:
            cell.font = Font(bold=True, size=13 if offset == 1 else 11,
                             color="0E0D0B")
    guide.sheet_view.showGridLines = False

    workbook.save(SHEET_XLSX)


def export_sheet() -> None:
    rows = collect_rows()
    write_csv(rows)
    write_xlsx(rows)
    print(f"Exported {len(rows)} rows")
    print(f"  {SHEET_CSV.relative_to(ROOT)}")
    if SHEET_XLSX.exists():
        print(f"  {SHEET_XLSX.relative_to(ROOT)}")


def read_sheet() -> tuple[list[dict[str, str]], str]:
    """Read whichever sheet was edited most recently (Excel or CSV)."""
    use_xlsx = SHEET_XLSX.exists() and (
        not SHEET_CSV.exists()
        or SHEET_XLSX.stat().st_mtime > SHEET_CSV.stat().st_mtime
    )
    if use_xlsx:
        try:
            from openpyxl import load_workbook
            workbook = load_workbook(SHEET_XLSX, read_only=True, data_only=True)
            rows = []
            seen = set()
            for sheet in workbook.worksheets:
                if sheet.title == GUIDE_SHEET:
                    continue
                values = list(sheet.iter_rows(values_only=True))
                if not values:
                    continue
                header = [
                    str(cell).strip() if cell else ""
                    for cell in values[0]
                ]
                header += [""] * (len(CSV_COLUMNS) - len(header))
                if header[: len(CSV_COLUMNS)] != CSV_COLUMNS:
                    # A tab that is not one of the copy tables (for example a
                    # tab added by hand) is skipped instead of failing the run.
                    print(f"Skipping {sheet.title!r}: unexpected columns")
                    continue
                for values_row in values[1:]:
                    # Google Sheets exports pad every tab to 1000 rows, so most
                    # rows arrive empty. Pad short rows, then skip blank ones.
                    padded = list(values_row) + [None] * (
                        len(CSV_COLUMNS) - len(values_row)
                    )
                    record = {
                        column: ("" if padded[index] is None
                                 else str(padded[index]))
                        for index, column in enumerate(CSV_COLUMNS)
                    }
                    key = record["key"].strip()
                    if not key or key == "None":
                        continue
                    record["key"] = key
                    if key in seen:
                        raise ValueError(f"duplicate key {key!r}")
                    seen.add(key)
                    rows.append(record)
            if rows:
                return rows, "xlsx"
            print(f"{SHEET_XLSX.name} is empty; using the CSV instead.")
        except Exception as error:  # noqa: BLE001 - fall back to CSV
            print(f"Could not read {SHEET_XLSX.name} ({error}); using the CSV.")

    if not SHEET_CSV.exists():
        raise SystemExit(
            f"Missing {SHEET_CSV.relative_to(ROOT)}. "
            "Run: python3 tools/content.py export"
        )
    with SHEET_CSV.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames != CSV_COLUMNS:
            raise SystemExit(
                "Unexpected columns. Expected: " + ", ".join(CSV_COLUMNS)
            )
        return list(reader), "csv"


# --------------------------------------------------------------------------- #
# Build
# --------------------------------------------------------------------------- #

def set_meta(source: str, key: str, value: str) -> str:
    # Escape for a double-quoted attribute but keep apostrophes readable.
    escaped = html.escape(value, quote=False).replace('"', "&quot;")
    if key == "seo.title":
        return re.sub(r"<title>.*?</title>", f"<title>{escaped}</title>",
                      source, count=1, flags=re.S | re.I)
    spec = {
        "seo.description": ("name", "description"),
        "seo.og_title": ("property", "og:title"),
        "seo.og_description": ("property", "og:description"),
        "seo.og_image_alt": ("property", "og:image:alt"),
    }[key]
    attr, name = spec
    pattern = re.compile(
        rf'(<meta\s+{attr}="{re.escape(name)}"\s+content=")(.*?)("\s*/?>)',
        re.S | re.I,
    )
    if not pattern.search(source):
        raise SystemExit(f"Could not find the meta tag for {key}")
    return pattern.sub(lambda m: m.group(1) + escaped + m.group(3),
                       source, count=1)


def build() -> None:
    rows, source_kind = read_sheet()
    allowed_keys = {row["key"] for row in collect_rows()}
    sources = {path: path.read_text(encoding="utf-8") for path in PAGES}

    by_key: dict[str, list[tuple[Path, object]]] = {}
    for path, source in sources.items():
        _, nodes = cms.parse(source)
        for node in nodes:
            key = node.attrs.get("data-cms")
            if key:
                by_key.setdefault(key, []).append((path, node))

    sheet_keys = [row["key"] for row in rows]
    if len(sheet_keys) != len(set(sheet_keys)):
        raise SystemExit("The sheet contains duplicate keys.")

    extra = [key for key in sheet_keys if key not in allowed_keys]
    if extra:
        print("Ignoring rows that are outside the home page CMS:")
        for key in extra[:12]:
            print("  -", key)
        if len(extra) > 12:
            print(f"  ... and {len(extra) - 12} more")
        print("Only the home page keys are applied. Re-export the sheet to tidy it.")

    missing = [
        key for key in allowed_keys
        if key not in by_key and not key.startswith("seo.")
    ]
    if missing:
        print("Home page keys that are missing from the HTML:")
        for key in missing[:12]:
            print("  -", key)
        raise SystemExit("Fix the page markup, or run export to rebuild the sheet.")

    edits_by_page: dict[Path, list[tuple[int, int, str]]] = {
        path: [] for path in PAGES
    }
    meta_rows = []
    changed = 0
    for row in rows:
        key, value = row["key"], row["text"]
        if key not in allowed_keys:
            continue
        if key.startswith("seo."):
            meta_rows.append(row)
            continue
        for path, node in by_key.get(key, []):
            current = sources[path][node.inner_start:node.inner_end]
            if re.sub(r"\s+", " ", current).strip() != value.strip():
                edits_by_page[path].append(
                    (node.inner_start, node.inner_end, value)
                )
                changed += 1

    # Body edits are below <head>, so they do not shift the head offsets used
    # by the meta update that follows.
    for path, edits in edits_by_page.items():
        if edits:
            sources[path] = cms.apply_edits(sources[path], edits)

    for row in meta_rows:
        updated = set_meta(sources[SITE], row["key"], row["text"])
        if updated != sources[SITE]:
            sources[SITE] = updated
            changed += 1

    for path, source in sources.items():
        path.write_text(source, encoding="utf-8")

    if source_kind == "xlsx":
        # Rebuild the CSV from the site, not from the sheet, so a sheet that is
        # missing some keys can never truncate the readable diff.
        write_csv(collect_rows())
        print(f"Applied {changed} change(s) from {SHEET_XLSX.relative_to(ROOT)}")
    else:
        print(f"Applied {changed} change(s) from {SHEET_CSV.relative_to(ROOT)}")
    if changed == 0:
        print("The site pages already match the sheet.")


def check() -> None:
    html_keys: set[str] = set()
    for path in SHEET_PAGES:
        source = path.read_text(encoding="utf-8")
        _, nodes = cms.parse(source)
        html_keys.update(
            node.attrs["data-cms"]
            for node in nodes
            if node.attrs.get("data-cms")
        )
    try:
        sheet_rows, _ = read_sheet()
    except SystemExit as error:
        raise SystemExit(str(error))
    sheet_keys = {row["key"] for row in sheet_rows}
    only_html = sorted(html_keys - sheet_keys)
    only_sheet = sorted(key for key in sheet_keys - html_keys if not key.startswith("seo."))
    print(
        f"home page keys: {len(html_keys)}   "
        f"sheet keys: {len(sheet_keys)}"
    )
    if only_html:
        print("\nIn the site but missing from the sheet:")
        for key in only_html[:20]:
            print("  -", key)
    if only_sheet:
        print("\nIn the sheet but missing from the site:")
        for key in only_sheet[:20]:
            print("  -", key)
    if not only_html and not only_sheet:
        print("Everything matches. Run build to apply edits.")


# --------------------------------------------------------------------------- #
# CLI
# --------------------------------------------------------------------------- #

def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "command",
        choices=["export", "build", "check"],
        help="export: write the sheet | build: apply sheet edits | "
             "check: compare both",
    )
    args = parser.parse_args()
    if args.command == "export":
        export_sheet()
    elif args.command == "build":
        build()
    elif args.command == "check":
        check()


if __name__ == "__main__":
    main()
