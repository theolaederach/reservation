-- Seniors are counted as adults, and a band for 8 to 14 years is added.
-- Older reservations keep their counts: their children were 1 to 12 and their teens 13 to 17.
UPDATE reservations SET adults = adults + seniors WHERE seniors > 0;
ALTER TABLE reservations
  DROP COLUMN seniors,
  ADD COLUMN juniors SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER children;

DELETE FROM age_bands WHERE code = 'seniors';
UPDATE age_bands SET min_age = 1, max_age = 8 WHERE code = 'children';
UPDATE age_bands SET min_age = 15, max_age = 18 WHERE code = 'teens';
UPDATE age_bands SET max_age = NULL WHERE code = 'adults';
INSERT INTO age_bands (code, label, min_age, max_age) VALUES ('juniors', 'Jeunes', 8, 14);

-- Age bands that cannot book the activity online, none by default
ALTER TABLE activities
  ADD COLUMN excluded_ages SET('babies', 'children', 'juniors', 'teens', 'adults') NOT NULL DEFAULT '' AFTER pricing_model;

-- Vaulting starts at 8, unlike the pony games it was sold with, so it gets its own page
INSERT INTO activities (slug, title, summary, description, photo_url, pricing_model, is_active, position)
SELECT 'voltige', 'Voltige', 'Des jeux d''équilibre et d''adresse sur le cheval, dans un cadre sécurisé.',
  'Nous préparons ensemble le cheval, puis place aux jeux dans le parc : attraper un ballon assis, à genoux ou debout sur le cheval. Dès 8 ans. Casques fournis. Chaussures fermées obligatoires.',
  IF(photo_url LIKE '/photos/%', NULL, photo_url), pricing_model, is_active, position
FROM activities WHERE slug = 'jeux' AND NOT EXISTS (SELECT 1 FROM activities WHERE slug = 'voltige');

INSERT INTO rates
  (activity_id, duration_minutes, min_people, max_people, max_children, base_cents, minimum_cents, included_children,
   included_adults, extra_child_cents, extra_adult_cents, is_default, notice)
SELECT v.id, r.duration_minutes, r.min_people, r.max_people, r.max_children, r.base_cents, r.minimum_cents, r.included_children,
  r.included_adults, r.extra_child_cents, r.extra_adult_cents, r.is_default, r.notice
FROM rates r JOIN activities j ON j.id = r.activity_id AND j.slug = 'jeux' JOIN activities v ON v.slug = 'voltige'
WHERE NOT EXISTS (SELECT 1 FROM rates known WHERE known.activity_id = v.id);

UPDATE activities SET description = REPLACE(description, 'pony games jusqu''à 10 ans, voltige dès 8 ans', 'pony games jusqu''à 10 ans')
WHERE slug = 'jeux';

-- Minimum ages given by the farm's main site
UPDATE activities SET excluded_ages = CASE slug
  WHEN 'jeux' THEN 'teens'
  WHEN 'anniversaire' THEN 'babies'
  ELSE 'babies,children'
END
WHERE slug IN ('jeux', 'anniversaire', 'voltige', 'atelier-laine', 'atelier-outils', 'atelier-etable');

-- Weekly hours that replace the usual ones between two dates, both included
CREATE TABLE special_periods (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  date_from DATE NOT NULL,
  date_to DATE NOT NULL,
  label VARCHAR(120) NULL,
  -- When false, only the linked activities are affected
  is_farm_wide BOOLEAN NOT NULL,
  INDEX (date_to),
  CHECK (date_from <= date_to)
);

CREATE TABLE special_period_activities (
  period_id INT UNSIGNED NOT NULL,
  activity_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (period_id, activity_id),
  FOREIGN KEY (period_id) REFERENCES special_periods (id) ON DELETE CASCADE,
  FOREIGN KEY (activity_id) REFERENCES activities (id) ON DELETE CASCADE
);

-- A weekday without a row is closed during the period
CREATE TABLE special_period_hours (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  period_id INT UNSIGNED NOT NULL,
  weekday TINYINT UNSIGNED NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  start_minute SMALLINT UNSIGNED NOT NULL,
  end_minute SMALLINT UNSIGNED NOT NULL,
  FOREIGN KEY (period_id) REFERENCES special_periods (id) ON DELETE CASCADE,
  CHECK (start_minute < end_minute AND end_minute <= 1440)
);

-- Each date that had special hours becomes a period of one day
INSERT INTO special_periods (date_from, date_to, is_farm_wide) SELECT DISTINCT date, date, TRUE FROM special_hours;
INSERT INTO special_period_hours (period_id, weekday, start_minute, end_minute)
SELECT p.id, WEEKDAY(s.date) + 1, s.start_minute, s.end_minute FROM special_hours s JOIN special_periods p ON p.date_from = s.date;
DROP TABLE special_hours;
