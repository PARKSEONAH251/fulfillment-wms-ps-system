"""Run python analyze.py wms-demo.json (Python 3, standard library only).
Optional pandas: pd.read_json('wms-demo.json') then groupby('date').
"""
import json, sqlite3, sys
from pathlib import Path
path = Path(sys.argv[1] if len(sys.argv)>1 else "wms-demo.json")
records = json.loads(path.read_text(encoding="utf-8"))
db = sqlite3.connect(":memory:")
db.executescript(Path(__file__).with_name("schema.sql").read_text(encoding="utf-8"))
for r in records:
    db.execute("INSERT OR IGNORE INTO products VALUES (?,?,?)",(r["sku"],r["barcode"],r["name"]))
    db.execute("INSERT INTO outbound VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",(r["id"],r["sku"],r["outSku"],r["date"],r["qty"],r["status"],r["tote"],r["zone"],r["minutes"],r["orderId"],r["tracking"],r["destination"],r["deliveryService"],r["line"],r["pickerName"],r["outboundFormat"],r["workType"],r["pickFloor"],r["packingWork"],r["packingStation"],r["pickLocation"],r["motion"],r["motionCheckpoint"],r["motionReason"],r["motionTime"]))
    for e in [r["assignment"], *[e for e in r["events"] if e["stage"] != "SHIP"], r["labelPrint"], *[e for e in r["events"] if e["stage"] == "SHIP"]]:
        db.execute("INSERT INTO events(outbound_id,stage,status,worker,time,reason,worker_name,work_area) VALUES (?,?,?,?,?,?,?,?)",(r["id"],e["stage"],e["status"],e["worker"],e["time"],e["reason"],e["workerName"],e["workArea"]))
db.commit()
print("date | requests | shipped | error orders | error rate (%)")
for row in db.execute("""
SELECT date, COUNT(*), SUM(status='SHIPPED'),
 SUM(EXISTS(SELECT 1 FROM events e WHERE e.outbound_id=o.id AND e.stage='VERIFY' AND e.status='FAIL')),
 ROUND(100.0*AVG(EXISTS(SELECT 1 FROM events e WHERE e.outbound_id=o.id AND e.stage='VERIFY' AND e.status='FAIL')),1)
 FROM outbound o GROUP BY date ORDER BY date
"""):
    print(*row, sep=" | ")
print("\nError reason | orders")
for row in db.execute("SELECT reason, COUNT(DISTINCT outbound_id) FROM events WHERE stage='VERIFY' AND status='FAIL' GROUP BY reason ORDER BY 2 DESC"):
    print(*row, sep=" | ")
