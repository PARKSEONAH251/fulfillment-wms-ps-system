"""Analyze the exported WMS snapshot using Python and SQLite only."""
import argparse
import json
import math
import sqlite3
from pathlib import Path

parser = argparse.ArgumentParser(description="상품 작업 행, 배송 주문, PS 업무 지표")
parser.add_argument("snapshot", type=Path, nargs="?", default=Path("wms-demo.json"))
parser.add_argument("--hours", type=float, help="선택 기간 전체의 PS 투입 인시")
parser.add_argument("--period", help="한 작업일(YYYY-MM-DD) 또는 all. 생략 시 일별 및 전체 출력")
parser.add_argument("--json", action="store_true", help="기계 판독용 JSON 출력")
args = parser.parse_args()
if args.hours is not None and (not math.isfinite(args.hours) or args.hours <= 0):
    parser.error("--hours는 0보다 큰 수여야 합니다.")
path = args.snapshot
records = json.loads(path.read_text(encoding="utf-8"))
db = sqlite3.connect(":memory:")
db.executescript(Path(__file__).with_name("schema.sql").read_text(encoding="utf-8"))
for r in records:
    db.execute("INSERT OR IGNORE INTO products VALUES (?,?,?)",(r["sku"],r["barcode"],r["name"]))
    db.execute("INSERT INTO outbound VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",(r["id"],r["sku"],r["outSku"],r["date"],r["qty"],r["status"],r["tote"],r["zone"],r["minutes"],r["orderId"],r["tracking"],r["destination"],r["deliveryService"],r["line"],r["pickerName"],r["outboundFormat"],r["workType"],r["pickFloor"],r["packingWork"],r["packingStation"],r["pickLocation"],r["motion"],r["motionCheckpoint"],r["motionReason"],r["motionTime"]))
    for e in [r["assignment"], *[e for e in r["events"] if e["stage"] != "SHIP"], r["labelPrint"], *[e for e in r["events"] if e["stage"] == "SHIP"]]:
        db.execute("INSERT INTO events(outbound_id,stage,status,worker,time,reason,worker_name,work_area) VALUES (?,?,?,?,?,?,?,?)",(r["id"],e["stage"],e["status"],e["worker"],e["time"],e["reason"],e["workerName"],e["workArea"]))
    if r["status"] == "HOLD":
        db.execute("INSERT INTO ps_snapshot VALUES (?,?,?)",
                   (r["id"], r.get("psStatus", "OPEN"), r.get("psDurationMs")))
db.commit()
db.row_factory = sqlite3.Row
period = args.period or "all"
rows = [dict(r) for r in db.execute(
    "SELECT * FROM kpi_summary WHERE (? IS NULL OR period=?) ORDER BY period",
    (args.period, args.period))]
if not rows:
    parser.error("선택한 기간에 상품 작업 행이 없습니다.")
for row in rows:
    # Hours are scoped to a single period. Do not reuse the grand total on daily rows.
    hours = args.hours if row["period"] == period else None
    row["ps_hours"] = hours
    row["ps_uph"] = db.execute("SELECT ROUND(? / ?,1)", (row["ps_units"], hours)).fetchone()[0]

if args.json:
    print(json.dumps(rows, ensure_ascii=False, allow_nan=False))
else:
    def show(value):
        return "—" if value is None else str(value)

    def report(title, keys):
        print("\n" + title)
        print(" | ".join(keys))
        for row in rows:
            print(" | ".join(show(row[k]) for k in keys))

    report("상품 검증 · 출고 번호 기준", list(rows[0])[:12])
    report("배송 주문 · 주문 번호 기준", ["period", *list(rows[0])[12:19]])
    report("PS 업무 · 직접 중단 상품 기준", ["period", *list(rows[0])[19:]])
    print("\n오류 원인 | 상품 작업 행 | 배송 주문")
    for reason in db.execute("""
        SELECT e.reason, COUNT(DISTINCT o.id), COUNT(DISTINCT o.order_id)
        FROM events e JOIN outbound o ON o.id=e.outbound_id
        WHERE e.stage='VERIFY' AND e.status='FAIL' AND (?='all' OR o.date=?)
        GROUP BY e.reason ORDER BY 2 DESC, e.reason
    """, (period, period)):
        print(*reason, sep=" | ")
    print("원인별 주문은 여러 원인에 중복될 수 있습니다. 전체는 주문 번호 기준으로 집계합니다.")
