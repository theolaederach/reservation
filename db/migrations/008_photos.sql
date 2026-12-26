-- Photos uploaded in the admin panel, already resized. Kept here so database backups include them.
CREATE TABLE photos (
  id CHAR(36) PRIMARY KEY,
  data MEDIUMBLOB NOT NULL,
  created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP()
);
