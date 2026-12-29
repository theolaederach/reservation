-- Sessions shared by several families, on dates chosen by the farm.
-- session_capacity is NULL for the usual activities, which one group books alone.
ALTER TABLE activities
  MODIFY pricing_model ENUM('grid', 'package', 'per_person', 'family') NOT NULL,
  ADD COLUMN session_capacity SMALLINT UNSIGNED NULL AFTER pricing_model;

-- family: extra_child_cents prices the first two children, and the included adults are free with a child.
-- min_people and max_people then count the people who pay.
ALTER TABLE rates
  ADD COLUMN third_child_cents INT UNSIGNED NULL AFTER extra_child_cents,
  ADD COLUMN next_child_cents INT UNSIGNED NULL AFTER third_child_cents,
  ADD CONSTRAINT family_prices_go_together CHECK ((third_child_cents IS NULL) = (next_child_cents IS NULL));

-- The whole morning of these dates belongs to the activity, even when nobody booked
CREATE TABLE session_dates (
  date DATE PRIMARY KEY,
  activity_id INT UNSIGNED NOT NULL,
  -- Shown to customers
  note VARCHAR(120) NULL,
  FOREIGN KEY (activity_id) REFERENCES activities (id)
);

-- Hidden until the farm adds a photo and dates
INSERT INTO activities (slug, title, summary, description, price_note, pricing_model, session_capacity, is_active, position)
SELECT 'samedi-matin', 'Samedi matin à la ferme',
  'Une expérience complète de 2 heures en famille, un samedi matin par mois durant la belle saison.',
  'Nous approchons et brossons les poneys, l''âne ou les chevaux, puis place aux jeux sur leur dos, de type pony games. Nous rendons ensuite visite à certains animaux, que vous pourrez porter, caresser et nourrir. Plusieurs familles participent ensemble. Prévoyez des vêtements pratiques et des chaussures fermées.',
  NULL, 'family', 20, FALSE, COALESCE(MAX(position), 0) + 1
FROM activities;

INSERT INTO rates
  (activity_id, duration_minutes, min_people, max_people, base_cents, included_adults, extra_child_cents, third_child_cents,
   next_child_cents, extra_adult_cents, is_default)
SELECT id, 120, 1, 7, 0, 2, 4000, 3000, 2000, 4000, TRUE FROM activities WHERE slug = 'samedi-matin';
