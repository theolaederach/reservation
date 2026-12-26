-- Keyed hash of the visitor's network address, used to limit abuse and erased after 24 hours
ALTER TABLE reservations
  ADD COLUMN visitor_hash CHAR(64) NULL AFTER holder_hash,
  ADD INDEX (visitor_hash, created_at);

ALTER TABLE login_codes
  ADD COLUMN visitor_hash CHAR(64) NULL AFTER email,
  ADD INDEX (visitor_hash, created_at);
