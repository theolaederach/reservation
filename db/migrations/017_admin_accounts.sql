-- Personal accounts of the panel, opened with a password and a code sent by email.
-- The binary collation keeps look-alike addresses such as "é" and "e" apart.
CREATE TABLE admin_accounts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(254) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  -- True for a password chosen by someone else
  must_change_password BOOLEAN NOT NULL,
  -- True for an account opened on the server for ADMIN_EMAIL. It loses its access when ADMIN_EMAIL changes
  is_main BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP(),
  updated_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP()
);

-- Recent password attempts, for unknown addresses too. Hashes are keyed, rows are erased after 24 hours
CREATE TABLE admin_login_attempts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email_hash CHAR(64) NOT NULL,
  visitor_hash CHAR(64) NULL,
  created_at DATETIME NOT NULL,
  INDEX (email_hash, created_at),
  INDEX (visitor_hash, created_at),
  INDEX (created_at)
);

-- Sessions opened with the former shared password belong to nobody
DELETE FROM sessions WHERE role = 'admin';
ALTER TABLE sessions
  ADD COLUMN admin_id INT UNSIGNED NULL AFTER user_id,
  ADD FOREIGN KEY (admin_id) REFERENCES admin_accounts (id) ON DELETE CASCADE,
  ADD CHECK ((role = 'admin') = (admin_id IS NOT NULL));

-- A code only works where it was requested
ALTER TABLE login_codes
  ADD COLUMN purpose ENUM('customer', 'admin') NOT NULL DEFAULT 'customer' AFTER email;

DROP TABLE admin_credentials;
