-- The first tables were planned for a balance and never used. A voucher now works once.
-- This check fails when a row exists, which stops the migration before anything is lost.
ALTER TABLE vouchers ADD CONSTRAINT vouchers_must_be_empty CHECK (code IS NULL);
DROP TABLE voucher_uses;
DROP TABLE vouchers;

-- An activity voucher gives a formula (activity, duration, group). A discount voucher gives an amount.
-- Whether it was used is not stored here: the reservations that refer to it tell it.
CREATE TABLE vouchers (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  -- NULL until the voucher is paid
  code CHAR(14) NULL UNIQUE,
  kind ENUM('activity', 'discount') NOT NULL,
  status ENUM('draft', 'awaiting_payment', 'active', 'released') NOT NULL,
  origin ENUM('online', 'on_site', 'gift') NOT NULL,
  disabled_at DATETIME NULL,
  value_cents INT UNSIGNED NOT NULL,
  activity_id INT UNSIGNED NULL,
  duration_minutes SMALLINT UNSIGNED NULL,
  babies SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  children SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  juniors SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  teens SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  adults SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  user_id INT UNSIGNED NULL,
  contact_name VARCHAR(120) NULL,
  contact_email VARCHAR(254) NULL,
  contact_phone VARCHAR(30) NULL,
  wants_newsletter BOOLEAN NOT NULL DEFAULT FALSE,
  recipient_message VARCHAR(300) NULL,
  farm_note TEXT NULL,
  expires_on DATE NULL,
  holder_hash CHAR(64) NULL,
  draft_expires_at DATETIME NULL,
  terms_accepted_at DATETIME NULL,
  confirmation_sent_at DATETIME NULL,
  farm_notified_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP(),
  INDEX (holder_hash, status),
  FOREIGN KEY (activity_id) REFERENCES activities (id),
  FOREIGN KEY (user_id) REFERENCES users (id),
  CHECK ((kind = 'activity') = (activity_id IS NOT NULL)),
  CHECK ((activity_id IS NULL) = (duration_minutes IS NULL)),
  CHECK (status <> 'active' OR (code IS NOT NULL AND expires_on IS NOT NULL))
);

-- A payment belongs to a reservation or to a voucher, never both
ALTER TABLE payments
  MODIFY reservation_id INT UNSIGNED NULL,
  ADD COLUMN voucher_id INT UNSIGNED NULL AFTER reservation_id,
  ADD FOREIGN KEY (voucher_id) REFERENCES vouchers (id),
  ADD CONSTRAINT payment_has_one_owner CHECK ((reservation_id IS NULL) <> (voucher_id IS NULL));

-- price_cents stays the full price, voucher_cents is the part covered by the voucher
ALTER TABLE reservations
  ADD COLUMN voucher_id INT UNSIGNED NULL AFTER price_cents,
  ADD COLUMN voucher_cents INT UNSIGNED NOT NULL DEFAULT 0 AFTER voucher_id,
  -- Set when the farm cancels and lets the customer use the voucher again
  ADD COLUMN voucher_returned BOOLEAN NOT NULL DEFAULT FALSE AFTER voucher_cents,
  ADD FOREIGN KEY (voucher_id) REFERENCES vouchers (id),
  ADD CONSTRAINT voucher_covers_price CHECK (voucher_cents <= price_cents);
