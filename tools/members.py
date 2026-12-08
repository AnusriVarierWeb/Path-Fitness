#!/usr/bin/env python3
"""Sync the owner membership board from the local workbook.

The owner dashboard at demo/owner.html ships with a seed file so it works
without a backend. Keep content/members.xlsx as the working copy of the sheet,
then rebuild the seed and CSV.

Usage
  python3 tools/members.py build   # xlsx -> content/members.csv + assets/js/members-seed.js
  python3 tools/members.py seed    # csv -> assets/js/members-seed.js

Columns are matched by header name, so the order can change. Do not rename the
tabs or the headers in the workbook.
"""

from __future__ import annotations

import csv
import json
import sys
from datetime import date, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
XLSX = ROOT / "content" / "members.xlsx"
CSV = ROOT / "content" / "members.csv"
SEED = ROOT / "assets" / "js" / "members-seed.js"

HEADERS = {
    "Member ID": "id",
    "Member Name": "name",
    "Membership Type": "type",
    "Trainer / Coach": "coach",
    "Join Date": "joinDate",
    "Expiry Date": "expiryDate",
    "Monthly Fee": "fee",
    "Amount Paid": "paid",
    "Balance Due": "balance",
    "Status": "status",
    "Renewal": "renewal",
    "Payment": "payment",
    "Mobile": "mobile",
    "Last Visit": "lastVisit",
    "Notes": "notes",
    "Email": "email",
    "Next Follow-up": "nextFollowUp",
    "Last Contact": "lastContact",
}

FIELDS = list(HEADERS.values())
DATE_FIELDS = {"joinDate", "expiryDate", "lastVisit", "nextFollowUp", "lastContact"}
NUMBER_FIELDS = {"fee", "paid", "balance"}
BROKEN = {"#REF!", "#N/A", "#VALUE!", "#DIV/0!", "#NAME?"}


def iso(value):
    if isinstance(value, datetime):
        return value.date().isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, str):
        text = value.strip()
        if not text or text in BROKEN:
            return None
        if len(text) >= 10 and text[4] == "-" and text[7] == "-":
            return text[:10]
    return None


def number(value):
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        text = value.strip().replace(",", "").replace("₹", "")
        if not text or text in BROKEN:
            return None
        try:
            return float(text)
        except ValueError:
            return None
    return None


def text(value):
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    value = str(value).strip()
    return "" if value in BROKEN else value


def clean(field, value):
    if field in DATE_FIELDS:
        return iso(value)
    if field in NUMBER_FIELDS:
        return number(value)
    if field == "id":
        parsed = number(value)
        return int(parsed) if parsed is not None else None
    return text(value)


def read_xlsx():
    try:
        from openpyxl import load_workbook
    except ImportError:
        sys.exit("openpyxl is not installed. Run: pip3 install openpyxl")

    if not XLSX.exists():
        sys.exit(f"Missing {XLSX.relative_to(ROOT)}")

    workbook = load_workbook(XLSX, read_only=True, data_only=True)
    if "Members" not in workbook.sheetnames:
        sys.exit("The workbook needs a tab named Members")

    rows = list(workbook["Members"].iter_rows(values_only=True))
    if not rows:
        sys.exit("The Members tab is empty")

    header = [text(cell) for cell in rows[0]]
    lookup = {}
    for index, title in enumerate(header):
        field = HEADERS.get(title)
        if field:
            lookup[field] = index

    if "name" not in lookup or "id" not in lookup:
        sys.exit("The Members tab needs Member ID and Member Name headers")

    members = []
    for raw in rows[1:]:
        cells = list(raw) + [None] * (len(header) - len(raw))
        if not any(text(cell) for cell in cells):
            continue
        member = {}
        for field, index in lookup.items():
            member[field] = clean(field, cells[index] if index < len(cells) else None)
        if not member.get("id") or not member.get("name"):
            continue
        for field in FIELDS:
            member.setdefault(field, None if field in DATE_FIELDS or field in NUMBER_FIELDS else "")
        member.setdefault("followUps", [])
        members.append(member)

    members.sort(key=lambda item: item["id"])
    return members


def read_csv():
    if not CSV.exists():
        sys.exit(f"Missing {CSV.relative_to(ROOT)}")
    with CSV.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        members = []
        for row in reader:
            member = {}
            for field in FIELDS:
                member[field] = clean(field, row.get(field))
            if member.get("id") and member.get("name"):
                member["followUps"] = []
                members.append(member)
    members.sort(key=lambda item: item["id"])
    return members


def write_csv(members):
    with CSV.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=FIELDS)
        writer.writeheader()
        for member in members:
            writer.writerow({field: ("" if member.get(field) is None else member.get(field)) for field in FIELDS})


def write_seed(members):
    payload = json.dumps(members, indent=2, ensure_ascii=False)
    SEED.write_text(
        "/* Generated by tools/members.py from content/members.xlsx.\n"
        "   This seed ships with the public demo. Edit the workbook, then run\n"
        "   python3 tools/members.py build to refresh it. */\n"
        "window.PATH_MEMBERS_SEED = " + payload + ";\n",
        encoding="utf-8",
    )


def main(argv):
    command = argv[1] if len(argv) > 1 else "build"
    if command in ("build", "xlsx"):
        members = read_xlsx()
        write_csv(members)
        write_seed(members)
        print(f"wrote {CSV.relative_to(ROOT)} and {SEED.relative_to(ROOT)} from {len(members)} members")
    elif command == "seed":
        members = read_csv()
        write_seed(members)
        print(f"wrote {SEED.relative_to(ROOT)} from {len(members)} members")
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv)
