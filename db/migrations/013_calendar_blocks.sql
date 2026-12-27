-- Events added by hand in the farm's online calendar, one row per day.
-- Without times, the whole day is closed to customers.
CREATE TABLE calendar_blocks (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_key CHAR(64) NOT NULL,
  date DATE NOT NULL,
  start_minute SMALLINT UNSIGNED NULL,
  end_minute SMALLINT UNSIGNED NULL,
  label VARCHAR(120) NOT NULL,
  -- NULL until the farm knows about the reservations it overlaps
  alerted_at DATETIME NULL,
  INDEX (date),
  CHECK ((start_minute IS NULL AND end_minute IS NULL)
    OR (start_minute IS NOT NULL AND end_minute IS NOT NULL AND start_minute < end_minute AND end_minute <= 1440))
);

-- Last complete reading of the online calendar
ALTER TABLE settings ADD COLUMN calendar_read_at DATETIME NULL;
