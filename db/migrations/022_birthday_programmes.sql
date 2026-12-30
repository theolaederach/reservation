-- What one duration of an activity offers. Kept apart from the rates, which are replaced on every save.
-- Without required_options, the customer freely chooses among the programme choices.
CREATE TABLE activity_formulas (
  activity_id INT UNSIGNED NOT NULL,
  duration_minutes SMALLINT UNSIGNED NOT NULL,
  required_options TINYINT UNSIGNED NULL CHECK (required_options BETWEEN 1 AND 4),
  info VARCHAR(300) NULL,
  offers_gift BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (activity_id, duration_minutes),
  FOREIGN KEY (activity_id) REFERENCES activities (id) ON DELETE CASCADE
);

-- Choices that fit together in one duration. The same choice twice means that it fills the duration alone.
CREATE TABLE option_pairs (
  activity_id INT UNSIGNED NOT NULL,
  duration_minutes SMALLINT UNSIGNED NOT NULL,
  first_option_id INT UNSIGNED NOT NULL,
  second_option_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (activity_id, duration_minutes, first_option_id, second_option_id),
  FOREIGN KEY (activity_id, duration_minutes) REFERENCES activity_formulas (activity_id, duration_minutes) ON DELETE CASCADE,
  FOREIGN KEY (first_option_id) REFERENCES activity_options (id) ON DELETE CASCADE,
  FOREIGN KEY (second_option_id) REFERENCES activity_options (id) ON DELETE CASCADE,
  CHECK (first_option_id <= second_option_id)
);

-- True for a choice that only exists at the end of the day, such as the milking
ALTER TABLE activity_options ADD COLUMN ends_at_closing BOOLEAN NOT NULL DEFAULT FALSE;

-- One gift for the whole group, NULL when the formula has none
ALTER TABLE reservations ADD COLUMN gift ENUM('keyring', 'honey') NULL AFTER comment;

-- Past reservations still show the previous choices, so they are only hidden
UPDATE activity_options SET is_active = FALSE
WHERE activity_id = (SELECT id FROM activities WHERE slug = 'anniversaire');

INSERT INTO activity_options (activity_id, label, position, ends_at_closing)
SELECT a.id, o.label, o.position, o.position = 7
FROM activities a JOIN (
  SELECT 1 AS position, 'Brossage et jeux à poney' AS label
  UNION ALL SELECT 2, 'Visite des animaux'
  UNION ALL SELECT 3, 'Balade avec les alpagas'
  UNION ALL SELECT 4, 'Atelier laine (dès 7 ans)'
  UNION ALL SELECT 5, 'Outils anciens (dès 7 ans)'
  UNION ALL SELECT 6, 'Sculpture de ballons'
  UNION ALL SELECT 7, 'Traite des vaches'
) o
WHERE a.slug = 'anniversaire';

INSERT INTO activity_formulas (activity_id, duration_minutes, required_options, info, offers_gift)
SELECT a.id, f.minutes, f.required, f.info, f.minutes = 240
FROM activities a JOIN (
  SELECT 120 AS minutes, 2 AS required, 'Sans goûter.' AS info
  UNION ALL SELECT 180, 2, 'Goûter compris : pop-corn, pommes, jus de pomme, sirop, et thé ou café pour les adultes. Le gâteau est à apporter par vos soins.'
  UNION ALL SELECT 240, 3, 'Goûter compris : pop-corn, pommes, jus de pomme, sirop, et thé ou café pour les adultes. Le gâteau est à apporter par vos soins. Chaque enfant repart avec un cadeau.'
) f
WHERE a.slug = 'anniversaire';

-- The numbers are the positions of the choices above
INSERT INTO option_pairs (activity_id, duration_minutes, first_option_id, second_option_id)
SELECT a.id, p.minutes, x.id, y.id
FROM activities a
JOIN (
  SELECT 120 AS minutes, 1 AS first, 2 AS second
  UNION ALL SELECT 120, 1, 6 UNION ALL SELECT 120, 2, 6
  UNION ALL SELECT 120, 3, 3 UNION ALL SELECT 120, 4, 4 UNION ALL SELECT 120, 5, 5
  UNION ALL SELECT 180, 1, 2 UNION ALL SELECT 180, 2, 3 UNION ALL SELECT 180, 4, 5
  UNION ALL SELECT 180, 1, 6 UNION ALL SELECT 180, 2, 6 UNION ALL SELECT 180, 3, 6
  UNION ALL SELECT 180, 4, 6 UNION ALL SELECT 180, 5, 6
) p
JOIN activity_options x ON x.activity_id = a.id AND x.is_active AND x.position = p.first
JOIN activity_options y ON y.activity_id = a.id AND y.is_active AND y.position = p.second
WHERE a.slug = 'anniversaire';

-- Everything fits together in 4 hours
INSERT INTO option_pairs (activity_id, duration_minutes, first_option_id, second_option_id)
SELECT a.id, 240, x.id, y.id
FROM activities a
JOIN activity_options x ON x.activity_id = a.id AND x.is_active
JOIN activity_options y ON y.activity_id = a.id AND y.is_active AND y.id > x.id
WHERE a.slug = 'anniversaire';

-- The formulas now give these details. A text changed by the farm is left alone.
UPDATE activities
SET description = 'Choisissez la formule de 2, 3 ou 4 heures, puis un programme adapté à sa durée.'
WHERE slug = 'anniversaire'
  AND description = 'Choisissez la formule de 2, 3 ou 4 heures. Le goûter à la ferme est compris dès 3 heures ; le gâteau est à apporter par vos soins. La formule de 4 heures comprend un cadeau souvenir pour chaque enfant.';
