-- People whom the farm refuses. One matching detail is enough, and an empty one is never compared.
CREATE TABLE bans (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NULL,
  email VARCHAR(254) NULL,
  phone VARCHAR(30) NULL,
  -- Simplified values used by the comparison, written by lib/bans.ts
  name_key VARCHAR(255) NULL,
  phone_key VARCHAR(20) NULL,
  reason VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP(),
  INDEX (name_key),
  INDEX (email),
  INDEX (phone_key),
  CHECK (name_key IS NOT NULL OR email IS NOT NULL OR phone_key IS NOT NULL),
  CHECK ((name IS NULL) = (name_key IS NULL)),
  CHECK ((phone IS NULL) = (phone_key IS NULL))
);

ALTER TABLE settings
  ADD COLUMN banned_message VARCHAR(300) NOT NULL DEFAULT 'Une erreur s''est produite, veuillez réessayer plus tard';
