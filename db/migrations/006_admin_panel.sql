-- The panel has one shared password, so failures are counted for the whole site
ALTER TABLE admin_credentials
  ADD COLUMN failed_attempts SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN locked_until DATETIME NULL;

-- Grows at each move, so calendar applications replace the previous event
ALTER TABLE reservations
  ADD COLUMN calendar_sequence SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER customer_moves;
