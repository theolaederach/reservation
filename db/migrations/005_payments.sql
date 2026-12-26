-- Lets a customer who left the payment page go back to it
ALTER TABLE payments ADD COLUMN checkout_url VARCHAR(500) NULL AFTER status;

-- Set when each email leaves, so a retry never sends it twice
ALTER TABLE reservations
  ADD COLUMN confirmation_sent_at DATETIME NULL AFTER reminder_sent_at,
  ADD COLUMN farm_notified_at DATETIME NULL AFTER confirmation_sent_at;
