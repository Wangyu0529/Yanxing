"""Convert a compatible daily-record workbook into a local history JSON file.

The workbook path is supplied explicitly so personal spreadsheets are never
implicitly read from a checkout.
"""
from datetime import timedelta
import argparse
import json
from pathlib import Path


def convert(workbook: Path, output: Path) -> None:
    try:
        import openpyxl
    except ImportError as exc:
        raise SystemExit("此工具需要 openpyxl，请先安装后重试") from exc
    sheet = openpyxl.load_workbook(workbook, read_only=True).active
    origin = sheet["AM2"].value.date()
    days = {}
    for index, row in enumerate(sheet.iter_rows(min_row=3, values_only=True), 3):
        if len(row) <= 30 or row[30] is None:
            continue
        day = str(origin + timedelta(days=row[0] - 1))
        entry = {
            "archive": True,
            "weight": row[4],
            "sleep": row[7],
            "restHR": row[10],
            "steps": row[11],
            "nutrition": {
                "kcal": sum(n or 0 for n in row[21:25]),
                "protein": row[30] + row[31],
            },
        }
        if row[6]:
            entry["waist"] = row[6]
        if row[12] and row[12] != "无":
            entry["legacyStrength"] = row[12]
        if row[15]:
            entry["distance"] = row[15]
            if row[14]:
                entry["minutes"] = row[14]
        days[day] = {key: value for key, value in entry.items() if value is not None}
    output.write_text(json.dumps({"version": 1, "days": days}, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("workbook", type=Path, help="个人每日记录工作簿")
    parser.add_argument("-o", "--output", type=Path, default=Path("历史记录.json"))
    args = parser.parse_args()
    convert(args.workbook, args.output)
    print(f"已写入 {args.output}")
