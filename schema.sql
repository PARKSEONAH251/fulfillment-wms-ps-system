-- SQLite-compatible relational model for synthetic WMS data.
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS products (
 sku TEXT PRIMARY KEY, barcode TEXT NOT NULL, name TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode);
CREATE TABLE IF NOT EXISTS outbound (
 id TEXT PRIMARY KEY, sku TEXT NOT NULL REFERENCES products(sku),
 out_sku TEXT NOT NULL UNIQUE,
 date TEXT NOT NULL, qty INTEGER NOT NULL CHECK(qty > 0),
 status TEXT NOT NULL CHECK(status IN ('SHIPPED','HOLD','ORDER_HOLD','IN_PROGRESS','PLANNED')),
 tote TEXT NOT NULL, zone TEXT NOT NULL, minutes INTEGER,
 order_id TEXT NOT NULL, tracking TEXT NOT NULL, destination TEXT NOT NULL, delivery_service TEXT NOT NULL, line TEXT NOT NULL,
 picker_name TEXT NOT NULL, outbound_format TEXT NOT NULL, work_type TEXT NOT NULL, pick_floor INTEGER NOT NULL CHECK(pick_floor IN (4,6)), packing_work TEXT NOT NULL, packing_station TEXT NOT NULL, pick_location TEXT NOT NULL,
 motion TEXT NOT NULL CHECK(motion IN ('MOVING','STOPPED','DONE','PLANNED')), motion_checkpoint TEXT NOT NULL, motion_reason TEXT NOT NULL, motion_time TEXT
);
CREATE INDEX IF NOT EXISTS idx_outbound_sku ON outbound(sku);
CREATE INDEX IF NOT EXISTS idx_outbound_tote ON outbound(tote);
CREATE INDEX IF NOT EXISTS idx_outbound_tracking ON outbound(tracking);
CREATE INDEX IF NOT EXISTS idx_outbound_order ON outbound(order_id);
CREATE TABLE IF NOT EXISTS events (
 event_id INTEGER PRIMARY KEY, outbound_id TEXT NOT NULL REFERENCES outbound(id),
 stage TEXT NOT NULL, status TEXT NOT NULL, worker TEXT, time TEXT, reason TEXT, worker_name TEXT, work_area TEXT
);
CREATE INDEX IF NOT EXISTS idx_events_outbound ON events(outbound_id);
-- Local analysis only. PS events are reduced to status and elapsed time before export.
CREATE TABLE IF NOT EXISTS ps_snapshot (
 outbound_id TEXT PRIMARY KEY REFERENCES outbound(id),
 status TEXT NOT NULL CHECK(status IN ('OPEN','WORKING','DONE')),
 duration_ms INTEGER CHECK(duration_ms >= 0)
);

-- Each outbound line contributes at most once. Insert events in workflow order.
CREATE VIEW IF NOT EXISTS kpi_items AS
WITH first_fail AS (
 SELECT outbound_id, MIN(event_id) AS first_id,
        MAX(reason IS '바코드 미인식') AS barcode
 FROM events WHERE stage='VERIFY' AND status='FAIL' GROUP BY outbound_id
)
SELECT o.id, o.date, o.order_id, o.status, o.qty, o.minutes,
       f.first_id IS NOT NULL AS failed, COALESCE(f.barcode,0) AS barcode,
       EXISTS (SELECT 1 FROM events e WHERE e.outbound_id=o.id AND e.stage='VERIFY'
               AND e.event_id>f.first_id AND e.status IN ('FAIL','PASS')) AS retried,
       EXISTS (SELECT 1 FROM events e WHERE e.outbound_id=o.id AND e.stage='VERIFY'
               AND e.event_id>f.first_id AND e.status='PASS') AS recovered,
       CASE WHEN o.status='HOLD' THEN COALESCE(p.status,'OPEN') END AS ps_status,
       CASE WHEN o.status='HOLD' AND p.status='DONE' THEN p.duration_ms END AS ps_ms
FROM outbound o LEFT JOIN first_fail f ON f.outbound_id=o.id
LEFT JOIN ps_snapshot p ON p.outbound_id=o.id;

-- A retry can succeed while another item still blocks the order.
CREATE VIEW IF NOT EXISTS kpi_orders AS
SELECT date, order_id, MAX(failed) AS affected, MIN(status='SHIPPED') AS shipped,
       MAX(status IN ('HOLD','ORDER_HOLD')) AS held
FROM kpi_items GROUP BY date,order_id;

-- Recompute each ratio from raw counts, including the 'all' period.
CREATE VIEW IF NOT EXISTS kpi_summary AS
WITH items AS (
 SELECT date AS period,* FROM kpi_items UNION ALL SELECT 'all',* FROM kpi_items
), orders_by_period AS (
 SELECT date AS period,order_id,affected,shipped,held FROM kpi_orders
 UNION ALL
 SELECT 'all',order_id,MAX(affected),MIN(shipped),MAX(held) FROM kpi_orders GROUP BY order_id
), shipments AS (
 SELECT period, COUNT(*) AS orders, SUM(affected) AS affected_orders,
        SUM(shipped) AS shipped_orders, SUM(held) AS held_orders
 FROM orders_by_period GROUP BY period
), work AS (
 SELECT period,COUNT(*) AS item_rows,SUM(failed) AS failed_rows,SUM(barcode) AS barcode_rows,
        SUM(retried) AS retried_rows,SUM(recovered) AS recovered_rows,
        SUM(status='SHIPPED') AS shipped_rows,
        SUM(CASE WHEN status='SHIPPED' THEN qty ELSE 0 END) AS shipped_units,
        ROUND(AVG(CASE WHEN status='SHIPPED' THEN minutes END),1) AS avg_ship_min,
        SUM(ps_status IS 'OPEN') AS ps_open,SUM(ps_status IS 'WORKING') AS ps_working,
        SUM(ps_status IS 'DONE') AS ps_done,
        SUM(CASE WHEN ps_status='DONE' THEN qty ELSE 0 END) AS ps_units,
        COUNT(ps_ms) AS ps_timed,ROUND(AVG(ps_ms)/60000.0,1) AS ps_avg_min
 FROM items GROUP BY period
)
SELECT period, item_rows, failed_rows, ROUND(100.0*failed_rows/item_rows,1) AS item_error_pct,
       barcode_rows, ROUND(100.0*barcode_rows/item_rows,1) AS barcode_pct,
       retried_rows,recovered_rows, ROUND(100.0*recovered_rows/NULLIF(retried_rows,0),1) AS retry_success_pct,
       shipped_rows,shipped_units,avg_ship_min,
       orders,affected_orders,ROUND(100.0*affected_orders/orders,1) AS order_error_pct,
       shipped_orders, ROUND(100.0*shipped_orders/orders,1) AS order_ship_pct,
       held_orders, ROUND(100.0*held_orders/orders,1) AS order_hold_pct,
       ps_open,ps_working,ps_done,ps_units,ps_timed,ps_avg_min
FROM work JOIN shipments USING(period);
-- SELECT * FROM kpi_summary ORDER BY period;

-- Simulated outbound tote identity: canonical full identifier only.
CREATE TABLE IF NOT EXISTS simulation_groups (
 id TEXT PRIMARY KEY CHECK(id GLOB 'SIM-TOTE-RORT-001-001-[0-9][0-9][0-9]'),
 arrival_minute INTEGER NOT NULL,
 volume_milli_mk INTEGER NOT NULL CHECK(volume_milli_mk > 0),
 completed_minute INTEGER,
 motion TEXT NOT NULL CHECK(motion IN ('MOVING','STOPPED','DONE','PLANNED'))
);
CREATE TABLE IF NOT EXISTS simulation_attempts (
 attempt_id INTEGER PRIMARY KEY,
 group_id TEXT NOT NULL REFERENCES simulation_groups(id),
 minute INTEGER NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('scan','print')),
 failed INTEGER NOT NULL CHECK(failed IN (0,1))
);
CREATE TABLE IF NOT EXISTS simulation_motion_events (
 event_id INTEGER PRIMARY KEY,
 group_id TEXT NOT NULL REFERENCES simulation_groups(id),
 minute INTEGER NOT NULL,
 motion TEXT NOT NULL CHECK(motion IN ('MOVING','STOPPED','DONE','PLANNED')),
 checkpoint TEXT NOT NULL, reason TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sim_attempt_group ON simulation_attempts(group_id);
CREATE INDEX IF NOT EXISTS idx_sim_motion_group ON simulation_motion_events(group_id);
CREATE VIEW IF NOT EXISTS simulation_tote_display AS
 SELECT id AS full_id, 'RORT-' || substr(id,-3) AS display_id,
 arrival_minute, volume_milli_mk, completed_minute, motion
 FROM simulation_groups;
-- Example lookup: SELECT * FROM simulation_tote_display WHERE display_id = ? OR full_id = ?;

-- Recent outbound UI: use canonical outbound.tote for joins and a compact label for display.
CREATE VIEW IF NOT EXISTS outbound_tote_display AS
 SELECT DISTINCT tote AS full_id,
 CASE WHEN tote LIKE 'SIM-TOTE-RORT-001-001-%' THEN 'RORT-' || substr(tote,-3) ELSE tote END AS display_id
 FROM outbound;

-- Fictional representative order for each received live simulation group.
CREATE TABLE IF NOT EXISTS simulation_demo_orders (
 id TEXT PRIMARY KEY,
 group_id TEXT NOT NULL UNIQUE REFERENCES simulation_groups(id),
 customer_id TEXT NOT NULL, customer_name TEXT NOT NULL,
 delivery_service TEXT NOT NULL, tracking TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS simulation_demo_order_items (
 order_id TEXT NOT NULL REFERENCES simulation_demo_orders(id),
 sku TEXT NOT NULL, barcode TEXT NOT NULL, name TEXT NOT NULL,
 qty INTEGER NOT NULL CHECK(qty > 0), PRIMARY KEY(order_id,sku)
);
