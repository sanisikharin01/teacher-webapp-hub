#!/usr/bin/env python3
"""
generate_xlsx.py — Styled Excel (.xlsx) generator & verifier for Teacher Web App Hub.

Supports:
  1) Build mode:
     python3 scripts/generate_xlsx.py <schema_or_settings.json> <output.xlsx>
  2) Verify mode:
     python3 scripts/generate_xlsx.py --verify <schema_or_settings.json>

Accepts both:
  - Standard app/master `schema.json` (with top-level `sheets` array)
  - `data/settings-standard.json` (generates clean Template_Base_WebApp.xlsx with "ตั้งค่า" sheet)
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import tempfile
from pathlib import Path
from typing import Any

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation


DEFAULT_HEADER_BG = "#1E3A8A"
DEFAULT_HEADER_FG = "#FFFFFF"
DEFAULT_FONT_NAME = "Sarabun"


def normalize_hex_color(color: str | None, fallback: str) -> str:
    raw = (color or fallback).strip().lstrip("#").upper()
    if len(raw) == 3:
        raw = "".join(ch * 2 for ch in raw)
    if len(raw) != 6 or any(ch not in "0123456789ABCDEF" for ch in raw):
        return fallback.lstrip("#").upper()
    return raw


def px_to_excel_width(px: float | int, header_text: str = "") -> float:
    """Convert Google Sheets pixel column width to Excel character width."""
    estimated = float(px) / 7.0
    min_from_header = max(12.0, len(header_text) * 1.15 + 4.0)
    return round(min(70.0, max(min_from_header, estimated)), 1)


def normalize_schema_document(data: dict[str, Any]) -> list[dict[str, Any]]:
    """
    Normalize either a multi-sheet `schema.json` or `data/settings-standard.json`
    into a unified list of sheet specifications.
    """
    if isinstance(data.get("sheets"), list) and len(data["sheets"]) > 0:
        sheets: list[dict[str, Any]] = []
        for idx_s, raw in enumerate(data["sheets"]):
            if not isinstance(raw, dict):
                raise ValueError(
                    f"schema.json 'sheets[{idx_s}]' must be an object with 'name' and 'headers', got {type(raw).__name__}"
                )
            rows = raw.get("rows")
            if rows is None:
                rows = raw.get("defaultRows")
            if rows is None:
                rows = raw.get("sampleRows")
            if rows is None:
                rows = []

            raw_validations = raw.get("validations", [])
            clean_validations = (
                [v for v in raw_validations if isinstance(v, dict)]
                if isinstance(raw_validations, list)
                else []
            )
            raw_row_vals = raw.get("rowValidations", {})
            clean_row_vals = raw_row_vals if isinstance(raw_row_vals, dict) else {}

            sheets.append(
                {
                    "name": str(raw["name"]),
                    "headerBg": raw.get("headerBg", DEFAULT_HEADER_BG),
                    "headerFontColor": raw.get("headerFontColor", DEFAULT_HEADER_FG),
                    "freezeRows": int(raw.get("freezeRows", 1)),
                    "headers": list(raw.get("headers", [])),
                    "columnWidths": list(raw.get("columnWidths", [])),
                    "validations": clean_validations,
                    "rowValidations": clean_row_vals,
                    "rows": list(rows),
                }
            )
        return sheets

    # Handle data/settings-standard.json (single settings template)
    if "sheetName" in data and isinstance(data.get("fields"), list):
        rows = []
        row_validations: dict[str, list[str]] = {}
        for field in data["fields"]:
            key = str(field.get("key", "")).strip()
            rows.append(
                [
                    key,
                    str(field.get("label", "")),
                    str(field.get("defaultValue", "")),
                    str(field.get("description", "")),
                ]
            )
            options = field.get("options")
            if isinstance(options, list) and len(options) > 0:
                row_validations[key] = [str(opt) for opt in options]

        return [
            {
                "name": str(data.get("sheetName", "ตั้งค่า")),
                "headerBg": data.get("headerBg", DEFAULT_HEADER_BG),
                "headerFontColor": data.get("headerFontColor", DEFAULT_HEADER_FG),
                "freezeRows": int(data.get("freezeRows", 1)),
                "headers": list(data.get("headers", ["key", "label", "value", "description"])),
                "columnWidths": list(data.get("columnWidths", [180, 220, 280, 360])),
                "validations": [],
                "rowValidations": row_validations,
                "rows": rows,
            }
        ]

    raise ValueError(
        "Unsupported JSON schema format: expected top-level 'sheets' array or 'sheetName' + 'fields'."
    )


def build_workbook(schema_data: dict[str, Any]) -> tuple[Workbook, list[dict[str, Any]]]:
    sheets_spec = normalize_schema_document(schema_data)
    wb = Workbook()

    thin_side = Side(style="thin", color="CBD5E1")
    header_border = Border(
        left=thin_side, right=thin_side, top=thin_side, bottom=Side(style="medium", color="0F172A")
    )
    data_border = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)
    zebra_fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")

    for idx, spec in enumerate(sheets_spec):
        ws = wb.active if idx == 0 else wb.create_sheet(title=spec["name"])
        ws.title = spec["name"]

        headers: list[str] = spec["headers"]
        header_bg = normalize_hex_color(spec.get("headerBg"), DEFAULT_HEADER_BG)
        header_fg = normalize_hex_color(spec.get("headerFontColor"), DEFAULT_HEADER_FG)
        freeze_rows = max(0, int(spec.get("freezeRows", 1)))

        header_fill = PatternFill(start_color=header_bg, end_color=header_bg, fill_type="solid")
        header_font = Font(name=DEFAULT_FONT_NAME, size=11, bold=True, color=header_fg)
        header_align = Alignment(horizontal="center", vertical="center", wrap_text=True)

        body_font = Font(name=DEFAULT_FONT_NAME, size=11, bold=False, color="0F172A")
        key_font = Font(name=DEFAULT_FONT_NAME, size=11, bold=True, color="1E293B")
        body_align = Alignment(horizontal="left", vertical="center", wrap_text=True)
        center_align = Alignment(horizontal="center", vertical="center", wrap_text=True)

        # Write header row
        ws.row_dimensions[1].height = 30
        for col_idx, header_text in enumerate(headers, start=1):
            cell = ws.cell(row=1, column=col_idx, value=header_text)
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = header_align
            cell.border = header_border

        # Freeze panes (freezeRows=1 => A2)
        if freeze_rows > 0:
            ws.freeze_panes = f"A{freeze_rows + 1}"

        # Column widths
        col_widths = spec.get("columnWidths", [])
        for col_idx, header_text in enumerate(headers, start=1):
            col_letter = get_column_letter(col_idx)
            if col_idx - 1 < len(col_widths) and col_widths[col_idx - 1]:
                width = px_to_excel_width(col_widths[col_idx - 1], str(header_text))
            else:
                width = max(16.0, len(str(header_text)) * 1.2 + 6.0)
            ws.column_dimensions[col_letter].width = width

        # Populate rows
        num_cols = len(headers)
        rows = spec.get("rows", [])
        for row_offset, raw_row in enumerate(rows):
            excel_row = 2 + row_offset
            ws.row_dimensions[excel_row].height = 24
            padded = list(raw_row[:num_cols])
            while len(padded) < num_cols:
                padded.append("")

            for col_idx, val in enumerate(padded, start=1):
                cell = ws.cell(row=excel_row, column=col_idx, value=val)
                cell.font = key_font if (spec["name"] == "ตั้งค่า" and col_idx == 1) else body_font
                cell.alignment = center_align if isinstance(val, (int, float)) else body_align
                cell.border = data_border
                if row_offset % 2 == 1:
                    cell.fill = zebra_fill

        # Column-level dropdown validations
        for rule in spec.get("validations", []):
            col_num = rule.get("column") or rule.get("colIndex")
            values = rule.get("values") or rule.get("list")
            if not col_num or not isinstance(values, list) or len(values) == 0:
                continue
            escaped = ",".join(str(v).replace('"', '""') for v in values)
            dv = DataValidation(type="list", formula1=f'"{escaped}"', allow_blank=True)
            dv.promptTitle = "เลือกค่าที่กำหนด"
            dv.prompt = f"กรุณาเลือกจากรายการ: {', '.join(str(v) for v in values)}"
            ws.add_data_validation(dv)
            col_letter = get_column_letter(int(col_num))
            start_row = int(rule.get("startRow", 2))
            end_row = start_row + int(rule.get("numRows", 500)) - 1
            dv.add(f"{col_letter}{start_row}:{col_letter}{end_row}")

        # Row-level dropdown validations for "ตั้งค่า" sheet (e.g. SEMESTER, ALLOW_PUBLIC)
        row_validations = spec.get("rowValidations", {})
        if spec["name"] == "ตั้งค่า" and row_validations and len(rows) > 0:
            for row_offset, raw_row in enumerate(rows):
                key = str(raw_row[0]).strip() if raw_row else ""
                options = row_validations.get(key)
                if isinstance(options, list) and len(options) > 0:
                    escaped = ",".join(str(v).replace('"', '""') for v in options)
                    dv = DataValidation(type="list", formula1=f'"{escaped}"', allow_blank=False)
                    ws.add_data_validation(dv)
                    dv.add(f"C{2 + row_offset}")

        # Auto-filter on header row for multi-column sheets
        if num_cols > 0:
            last_col_letter = get_column_letter(num_cols)
            last_row_idx = max(1, 1 + len(rows))
            ws.auto_filter.ref = f"A1:{last_col_letter}{last_row_idx}"

    return wb, sheets_spec


def generate_xlsx(schema_path: Path, output_path: Path) -> list[dict[str, Any]]:
    with schema_path.open("r", encoding="utf-8") as fh:
        schema_data = json.load(fh)

    wb, sheets_spec = build_workbook(schema_data)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(output_path)
    return sheets_spec


def verify_schema(schema_path: Path) -> None:
    tmp_fd, tmp_name = tempfile.mkstemp(prefix="verify_teacher_hub_", suffix=".xlsx", dir="/tmp")
    os.close(tmp_fd)
    tmp_path = Path(tmp_name)

    try:
        sheets_spec = generate_xlsx(schema_path, tmp_path)
        wb = load_workbook(tmp_path)

        expected_names = [s["name"] for s in sheets_spec]
        actual_names = wb.sheetnames
        if actual_names != expected_names:
            raise AssertionError(
                f"Sheet names mismatch: expected {expected_names}, got {actual_names}"
            )
        if "ตั้งค่า" not in actual_names:
            raise AssertionError('Required sheet "ตั้งค่า" is missing from generated workbook')

        for spec in sheets_spec:
            ws = wb[spec["name"]]
            expected_headers = spec["headers"]
            actual_headers = [ws.cell(row=1, column=i + 1).value for i in range(len(expected_headers))]
            if actual_headers != expected_headers:
                raise AssertionError(
                    f'Sheet "{spec["name"]}" header mismatch: expected {expected_headers}, got {actual_headers}'
                )

            expected_freeze = f"A{int(spec.get('freezeRows', 1)) + 1}" if int(spec.get("freezeRows", 1)) > 0 else None
            if ws.freeze_panes != expected_freeze:
                raise AssertionError(
                    f'Sheet "{spec["name"]}" freeze_panes mismatch: expected {expected_freeze}, got {ws.freeze_panes}'
                )

            first_header = ws.cell(row=1, column=1)
            if not first_header.font or not first_header.font.bold:
                raise AssertionError(f'Sheet "{spec["name"]}" header font is not bold')

            expected_rows = 1 + len(spec.get("rows", []))
            if ws.max_row != expected_rows:
                raise AssertionError(
                    f'Sheet "{spec["name"]}" row count mismatch: expected {expected_rows}, got {ws.max_row}'
                )

        print(f"Verified {schema_path}: {len(sheets_spec)} sheets ({', '.join(actual_names)})")
        for spec in sheets_spec:
            print(
                f"  - {spec['name']}: {len(spec['headers'])} cols, "
                f"{len(spec['rows'])} data rows, freeze=A{int(spec.get('freezeRows', 1)) + 1}"
            )
        print("VERIFIED OK")
    finally:
        if tmp_path.exists():
            tmp_path.unlink()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Generate or verify styled .xlsx workbooks from Teacher Web App Hub JSON schemas."
    )
    parser.add_argument(
        "--verify",
        action="store_true",
        help="Generate a temporary .xlsx in /tmp, verify structure/styles, then delete it.",
    )
    parser.add_argument("schema", help="Path to schema.json or data/settings-standard.json")
    parser.add_argument("output", nargs="?", help="Output .xlsx path (required unless --verify)")
    args = parser.parse_args(argv)

    schema_path = Path(args.schema).resolve()
    if not schema_path.exists():
        print(f"Error: schema file not found: {schema_path}", file=sys.stderr)
        return 1

    try:
        if args.verify:
            verify_schema(schema_path)
            return 0

        if not args.output:
            print("Error: output .xlsx path is required unless --verify is passed.", file=sys.stderr)
            return 2

        output_path = Path(args.output).resolve()
        sheets_spec = generate_xlsx(schema_path, output_path)
        print(
            f"Generated {output_path} ({len(sheets_spec)} sheets: "
            f"{', '.join(s['name'] for s in sheets_spec)})"
        )
        return 0
    except Exception as exc:  # noqa: BLE001
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
