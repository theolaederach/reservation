-- Hash of the event last written in the farm's calendar, NULL when it holds no event
ALTER TABLE reservations ADD COLUMN calendar_event_hash CHAR(64) NULL AFTER calendar_sequence;
