CREATE TABLE pms_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  author_cu TEXT,
  barcode TEXT NOT NULL,
  work_date TEXT NOT NULL,
  outbound_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  shipment_no TEXT,
  waybill TEXT NOT NULL,
  location TEXT NOT NULL,
  virtual_tote TEXT NOT NULL,
  physical_tote TEXT NOT NULL,
  pick_cu TEXT NOT NULL,
  pack_cu TEXT NOT NULL,
  stage TEXT NOT NULL CHECK(stage IN ('PICK','PACK')),
  issue TEXT NOT NULL,
  code TEXT NOT NULL,
  note TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(author_id, request_id)
);
--> statement-breakpoint
CREATE INDEX pms_product_history ON pms_records(barcode, id DESC);
