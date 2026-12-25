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
-- KPI: verify errors counted once per outbound
SELECT o.date, COUNT(*) AS total,
 SUM(CASE WHEN o.status='SHIPPED' THEN 1 ELSE 0 END) AS shipped,
 SUM(CASE WHEN EXISTS (
 SELECT 1 FROM events e WHERE e.outbound_id=o.id AND e.stage='VERIFY' AND e.status='FAIL'
 ) THEN 1 ELSE 0 END) AS error_orders
FROM outbound o GROUP BY o.date ORDER BY o.date;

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
