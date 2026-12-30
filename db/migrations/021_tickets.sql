-- Set when the farm scans the ticket or marks the arrival by hand, NULL while the ticket can still be used
ALTER TABLE reservations ADD COLUMN arrived_at DATETIME NULL AFTER reschedule_until;
