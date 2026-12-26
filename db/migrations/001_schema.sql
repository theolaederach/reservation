-- Slot dates and minutes are local farm time (Europe/Zurich). DATETIME columns are UTC.
-- Amounts are stored in centimes.

CREATE TABLE settings (
  id TINYINT UNSIGNED PRIMARY KEY CHECK (id = 1),
  buffer_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 30,
  slot_step_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 30 CHECK (slot_step_minutes > 0),
  min_notice_hours SMALLINT UNSIGNED NOT NULL DEFAULT 24,
  hold_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 15,
  max_customer_moves TINYINT UNSIGNED NOT NULL DEFAULT 1,
  adults_info TEXT NOT NULL
);

CREATE TABLE age_bands (
  code VARCHAR(20) PRIMARY KEY,
  label VARCHAR(60) NOT NULL,
  min_age TINYINT UNSIGNED NOT NULL,
  max_age TINYINT UNSIGNED NULL
);

CREATE TABLE users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(254) NOT NULL UNIQUE,
  name VARCHAR(120) NULL,
  phone VARCHAR(30) NULL,
  newsletter_opt_in_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP()
);

CREATE TABLE login_codes (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(254) NOT NULL,
  code_hash CHAR(64) NOT NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP(),
  INDEX (email, created_at)
);

CREATE TABLE admin_credentials (
  id TINYINT UNSIGNED PRIMARY KEY CHECK (id = 1),
  password_hash VARCHAR(255) NOT NULL,
  updated_at DATETIME NOT NULL
);

-- user_id is NULL for admin sessions, which use the shared password
CREATE TABLE sessions (
  token_hash CHAR(64) PRIMARY KEY,
  role ENUM('customer', 'admin') NOT NULL,
  user_id INT UNSIGNED NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP(),
  INDEX (expires_at),
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CHECK ((role = 'admin') = (user_id IS NULL))
);

CREATE TABLE activities (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(60) NOT NULL UNIQUE,
  title VARCHAR(120) NOT NULL,
  summary VARCHAR(300) NOT NULL,
  description TEXT NOT NULL,
  photo_path VARCHAR(255) NULL,
  pricing_model ENUM('grid', 'package', 'per_person') NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  position SMALLINT UNSIGNED NOT NULL DEFAULT 0
);

-- One row prices one duration for one range of group sizes.
-- grid: base only. package: base plus supplements. per_person: supplements only.
CREATE TABLE rates (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  activity_id INT UNSIGNED NOT NULL,
  duration_minutes SMALLINT UNSIGNED NOT NULL CHECK (duration_minutes > 0),
  min_people SMALLINT UNSIGNED NOT NULL,
  max_people SMALLINT UNSIGNED NOT NULL,
  max_children SMALLINT UNSIGNED NULL,
  base_cents INT UNSIGNED NOT NULL,
  minimum_cents INT UNSIGNED NOT NULL DEFAULT 0,
  included_children SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  included_adults SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  extra_child_cents INT UNSIGNED NOT NULL DEFAULT 0,
  extra_adult_cents INT UNSIGNED NOT NULL DEFAULT 0,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  notice VARCHAR(200) NULL,
  UNIQUE (activity_id, duration_minutes, min_people),
  FOREIGN KEY (activity_id) REFERENCES activities (id) ON DELETE CASCADE,
  CHECK (min_people >= 1 AND min_people <= max_people)
);

-- Free programme choices, several per booking, without effect on duration or price
CREATE TABLE activity_options (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  activity_id INT UNSIGNED NOT NULL,
  label VARCHAR(120) NOT NULL,
  position SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  FOREIGN KEY (activity_id) REFERENCES activities (id) ON DELETE CASCADE
);

-- Rows without an activity are the farm defaults. An activity with its own rows ignores them.
-- weekday follows ISO 8601: 1 is Monday, 7 is Sunday.
CREATE TABLE opening_hours (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  activity_id INT UNSIGNED NULL,
  weekday TINYINT UNSIGNED NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  start_minute SMALLINT UNSIGNED NOT NULL,
  end_minute SMALLINT UNSIGNED NOT NULL,
  FOREIGN KEY (activity_id) REFERENCES activities (id) ON DELETE CASCADE,
  CHECK (start_minute < end_minute AND end_minute <= 1440)
);

-- Replaces the regular hours of every activity on one date
CREATE TABLE special_hours (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  date DATE NOT NULL,
  start_minute SMALLINT UNSIGNED NOT NULL,
  end_minute SMALLINT UNSIGNED NOT NULL,
  INDEX (date),
  CHECK (start_minute < end_minute AND end_minute <= 1440)
);

CREATE TABLE closures (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  date_from DATE NOT NULL,
  date_to DATE NOT NULL,
  label VARCHAR(120) NOT NULL,
  CHECK (date_from <= date_to)
);

-- Slots blocked by hand in the admin panel
CREATE TABLE blocks (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  date DATE NOT NULL,
  start_minute SMALLINT UNSIGNED NOT NULL,
  end_minute SMALLINT UNSIGNED NOT NULL,
  reason VARCHAR(200) NULL,
  INDEX (date),
  CHECK (start_minute < end_minute AND end_minute <= 1440)
);

-- One row per date, locked while the calendar of that date changes
CREATE TABLE calendar_days (
  date DATE PRIMARY KEY
);

CREATE TABLE reservations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  public_id CHAR(36) NOT NULL UNIQUE,
  activity_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NULL,
  status ENUM('hold', 'awaiting_payment', 'confirmed', 'to_reschedule', 'cancelled', 'released') NOT NULL,
  date DATE NOT NULL,
  start_minute SMALLINT UNSIGNED NOT NULL,
  end_minute SMALLINT UNSIGNED NOT NULL,
  holder_hash CHAR(64) NULL,
  hold_expires_at DATETIME NULL,
  babies SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  children SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  teens SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  adults SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  seniors SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  price_cents INT UNSIGNED NOT NULL,
  customer_moves TINYINT UNSIGNED NOT NULL DEFAULT 0,
  reschedule_until DATE NULL,
  comment TEXT NULL,
  terms_accepted_at DATETIME NULL,
  reminder_sent_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP(),
  INDEX (date, status),
  INDEX (holder_hash, status),
  FOREIGN KEY (activity_id) REFERENCES activities (id),
  FOREIGN KEY (user_id) REFERENCES users (id),
  CHECK (start_minute < end_minute AND end_minute <= 1440)
);

CREATE TABLE reservation_options (
  reservation_id INT UNSIGNED NOT NULL,
  option_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (reservation_id, option_id),
  FOREIGN KEY (reservation_id) REFERENCES reservations (id) ON DELETE CASCADE,
  FOREIGN KEY (option_id) REFERENCES activity_options (id)
);

-- mollie_id is NULL for a payment made at the farm
CREATE TABLE payments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reservation_id INT UNSIGNED NOT NULL,
  mollie_id VARCHAR(64) NULL UNIQUE,
  status VARCHAR(20) NOT NULL,
  amount_cents INT UNSIGNED NOT NULL,
  refunded_cents INT UNSIGNED NOT NULL DEFAULT 0,
  is_test BOOLEAN NOT NULL,
  created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP(),
  updated_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP(),
  FOREIGN KEY (reservation_id) REFERENCES reservations (id),
  CHECK (refunded_cents <= amount_cents)
);

-- Reserved for a later version, not used by the application
CREATE TABLE vouchers (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  initial_cents INT UNSIGNED NOT NULL,
  balance_cents INT UNSIGNED NOT NULL,
  expires_on DATE NOT NULL,
  created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP(),
  CHECK (balance_cents <= initial_cents)
);

CREATE TABLE voucher_uses (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  voucher_id INT UNSIGNED NOT NULL,
  reservation_id INT UNSIGNED NOT NULL,
  amount_cents INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP(),
  FOREIGN KEY (voucher_id) REFERENCES vouchers (id),
  FOREIGN KEY (reservation_id) REFERENCES reservations (id)
);
