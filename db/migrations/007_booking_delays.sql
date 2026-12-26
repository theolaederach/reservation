-- Booking and moving have separate deadlines
ALTER TABLE settings
  MODIFY COLUMN min_notice_hours SMALLINT UNSIGNED NOT NULL DEFAULT 12,
  ADD COLUMN move_notice_hours SMALLINT UNSIGNED NOT NULL DEFAULT 4 AFTER min_notice_hours;

UPDATE settings SET min_notice_hours = 12;
