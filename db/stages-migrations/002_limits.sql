-- Long answers no longer fail, and a keyed hash of the visitor limits abuse
ALTER TABLE applications
  MODIFY q5_days_off TEXT NOT NULL,
  ADD COLUMN visitor_hash CHAR(64) NULL,
  ADD INDEX idx_visitor (visitor_hash, submitted_at);
