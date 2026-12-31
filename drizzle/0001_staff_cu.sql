ALTER TABLE staff_access ADD COLUMN cu_code TEXT CHECK (
 cu_code IS NULL OR cu_code GLOB '[A-Z][0-9][0-9][0-9][0-9][0-9][0-9]'
);
--> statement-breakpoint
CREATE UNIQUE INDEX staff_access_cu_code ON staff_access(cu_code);
