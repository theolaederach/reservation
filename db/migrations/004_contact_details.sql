-- Details typed by the customer, copied to their user account once the email is verified.
-- A reservation with a user_id has a verified email.
ALTER TABLE reservations
  ADD COLUMN contact_name VARCHAR(120) NULL AFTER user_id,
  ADD COLUMN contact_email VARCHAR(254) NULL AFTER contact_name,
  ADD COLUMN contact_phone VARCHAR(30) NULL AFTER contact_email,
  ADD COLUMN wants_newsletter BOOLEAN NOT NULL DEFAULT FALSE AFTER contact_phone;
