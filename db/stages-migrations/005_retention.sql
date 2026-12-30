-- Day of the refusal, from which a refused application is kept for a limited time.
-- Earlier refusals have no known date, so their time starts now
ALTER TABLE applications ADD COLUMN rejected_on DATE NULL AFTER status;

UPDATE applications SET rejected_on = CURRENT_DATE, updated_at = updated_at WHERE status = 'rejected';
