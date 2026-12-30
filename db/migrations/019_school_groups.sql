-- Activities for schools and childcare groups. They are confirmed at once and paid later with an invoice.
-- children_per_adult is NULL when one adult is enough. min_notice_hours is NULL to follow the settings.
ALTER TABLE activities
  ADD COLUMN audience ENUM('public', 'school', 'childcare') NOT NULL DEFAULT 'public' AFTER session_capacity,
  ADD COLUMN min_notice_hours SMALLINT UNSIGNED NULL AFTER audience,
  ADD COLUMN children_per_adult TINYINT UNSIGNED NULL AFTER min_notice_hours;

-- Most programme choices for this duration, NULL for no limit
ALTER TABLE rates ADD COLUMN max_options TINYINT UNSIGNED NULL AFTER is_default;

-- Account that receives the payments of the invoices
ALTER TABLE settings
  ADD COLUMN invoice_iban VARCHAR(34) NULL,
  ADD COLUMN invoice_creditor VARCHAR(70) NOT NULL DEFAULT 'Alexandra Läderach';

-- Organisation behind a reservation, with the address of its invoice
CREATE TABLE reservation_groups (
  reservation_id INT UNSIGNED PRIMARY KEY,
  organisation VARCHAR(70) NOT NULL,
  street VARCHAR(70) NOT NULL,
  postal_code VARCHAR(10) NOT NULL,
  city VARCHAR(35) NOT NULL,
  reference VARCHAR(60) NULL,
  -- Swiss school years, such as "5H, 6H"
  grades VARCHAR(60) NULL,
  FOREIGN KEY (reservation_id) REFERENCES reservations (id) ON DELETE CASCADE
);

-- Extras and discounts added by the farm. The price of the reservation already contains them.
CREATE TABLE reservation_lines (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reservation_id INT UNSIGNED NOT NULL,
  label VARCHAR(120) NOT NULL,
  amount_cents INT NOT NULL,
  FOREIGN KEY (reservation_id) REFERENCES reservations (id) ON DELETE CASCADE
);

CREATE TABLE invoice_counters (
  year SMALLINT UNSIGNED PRIMARY KEY,
  last_number INT UNSIGNED NOT NULL
);

-- An invoice never changes: a correction creates another one that replaces it
CREATE TABLE invoices (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  number VARCHAR(20) NOT NULL UNIQUE,
  reservation_id INT UNSIGNED NOT NULL,
  status ENUM('issued', 'replaced', 'cancelled') NOT NULL DEFAULT 'issued',
  replaces_number VARCHAR(20) NULL,
  amount_cents INT UNSIGNED NOT NULL,
  -- Copies of the lines, the address and the account at the time of issue
  content JSON NOT NULL,
  issued_on DATE NOT NULL,
  due_on DATE NOT NULL,
  farm_alerted_at DATETIME NULL,
  reminder_sent_at DATETIME NULL,
  INDEX (status, due_on),
  FOREIGN KEY (reservation_id) REFERENCES reservations (id)
);

-- Hidden until the farm types its IBAN, then publishes the pages
INSERT INTO activities
  (slug, title, summary, description, price_note, pricing_model, audience, min_notice_hours, children_per_adult, is_active, position)
SELECT 'excursion-scolaire', 'Excursion scolaire',
  'Une demi-journée ou une journée à la ferme pour votre classe, avec les animaux et des ateliers au choix.',
  'Vos élèves découvrent la ferme avec leurs 5 sens, en lien avec le Plan d''études romand (PER). Choisissez les thèmes qui vous intéressent : nous adaptons le programme au degré de la classe et à vos horaires de bus.

Collations sur demande, à indiquer dans le message : dégustation de laits (2 CHF par personne, minimum 40 CHF), beurre, pain et verre de lait (5 CHF, minimum 100 CHF), ou pommes, pop-corn, jus de pomme et sirops (5 CHF, minimum 100 CHF).

Prévoyez des vêtements adaptés à la météo et des chaussures fermées.',
  'Offre spéciale avec le soutien de la section fribourgeoise de l''École à la ferme, si la sortie entre dans le cadre du PER : 10 CHF par élève la journée, 5 CHF la demi-journée. Contactez-nous pour en bénéficier.',
  'package', 'school', 168, NULL, FALSE, COALESCE(MAX(position), 0) + 1
FROM activities;

INSERT INTO activities
  (slug, title, summary, description, price_note, pricing_model, audience, min_notice_hours, children_per_adult, is_active, position)
SELECT 'garderie', 'Garderie, activités parascolaires & passeport vacances',
  'Des activités avec les animaux pour les groupes d''enfants, de 1h30 à 3h.',
  'Choisissez jusqu''à 3 activités pour votre groupe. Les accompagnants participent activement : il faut au moins 1 adulte pour 8 enfants.

Les enfants apportent leur goûter. Indiquez-nous dans le message les besoins particuliers, par exemple une mobilité réduite.

Prévoyez des vêtements adaptés à la météo et des chaussures fermées.',
  NULL, 'package', 'childcare', 168, 8, FALSE, COALESCE(MAX(position), 0) + 1
FROM activities;

-- 15 CHF per pupil for half a day and 25 for a day, with a minimum of 20 pupils
INSERT INTO rates
  (activity_id, duration_minutes, min_people, max_people, max_children, base_cents, included_children, extra_child_cents, is_default, max_options)
SELECT a.id, d.minutes, 1, 90, 30, d.cents, 20, d.extra, d.minutes = 120, d.options
FROM activities a JOIN (
  SELECT 120 AS minutes, 30000 AS cents, 1500 AS extra, 2 AS options
  UNION ALL SELECT 180, 30000, 1500, 2
  UNION ALL SELECT 240, 50000, 2500, 4
  UNION ALL SELECT 300, 50000, 2500, 4
) d WHERE a.slug = 'excursion-scolaire';

-- 80 CHF per hour for 15 children, then 8 CHF per hour and per child
INSERT INTO rates
  (activity_id, duration_minutes, min_people, max_people, max_children, base_cents, included_children, extra_child_cents, is_default, max_options)
SELECT a.id, d.minutes, 1, 90, 30, d.cents, 15, d.extra, d.minutes = 120, 3
FROM activities a JOIN (
  SELECT 90 AS minutes, 12000 AS cents, 1200 AS extra
  UNION ALL SELECT 120, 16000, 1600
  UNION ALL SELECT 150, 20000, 2000
  UNION ALL SELECT 180, 24000, 2400
) d WHERE a.slug = 'garderie';

INSERT INTO activity_options (activity_id, label, position)
SELECT a.id, o.label, o.position FROM activities a JOIN (
  SELECT 'Animaux de la ferme' AS label, 1 AS position
  UNION ALL SELECT 'Poneys, chevaux et âne', 2
  UNION ALL SELECT 'Basse-cour', 3
  UNION ALL SELECT 'Famille de la vache (dès la 3H)', 4
  UNION ALL SELECT 'Alpagas', 5
  UNION ALL SELECT 'Laine et mouton (dès la 3H)', 6
  UNION ALL SELECT 'Outils et matériaux anciens (dès la 5H)', 7
  UNION ALL SELECT 'Plantes aromatiques', 8
) o WHERE a.slug = 'excursion-scolaire';

INSERT INTO activity_options (activity_id, label, position)
SELECT a.id, o.label, o.position FROM activities a JOIN (
  SELECT 'Animaux de la ferme' AS label, 1 AS position
  UNION ALL SELECT 'Équitation : approche, brossage et jeux', 2
  UNION ALL SELECT 'Balade avec les alpagas', 3
  UNION ALL SELECT 'Atelier laine', 4
  UNION ALL SELECT 'Outils anciens', 5
) o WHERE a.slug = 'garderie';

-- Tuesday to Friday 9:00-17:00 for schools, Tuesday to Saturday 9:00-18:30 for childcare
INSERT INTO opening_hours (activity_id, weekday, start_minute, end_minute)
SELECT a.id, w.weekday, 540, IF(a.audience = 'school', 1020, 1110)
FROM activities a JOIN (SELECT 2 AS weekday UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6) w
WHERE a.audience = 'childcare' OR (a.audience = 'school' AND w.weekday < 6);
