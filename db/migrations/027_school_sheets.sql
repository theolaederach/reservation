-- Visits supported by "L'école à la ferme": the class pays a reduced price and the canton pays the farm a fixed amount.
-- Without an amount for the canton, the support is not offered for that length of visit.
ALTER TABLE settings
  ADD COLUMN support_day_pupil_cents INT UNSIGNED NOT NULL DEFAULT 1000,
  ADD COLUMN support_day_canton_cents INT UNSIGNED NULL DEFAULT 30000,
  ADD COLUMN support_half_pupil_cents INT UNSIGNED NOT NULL DEFAULT 500,
  ADD COLUMN support_half_canton_cents INT UNSIGNED NULL,
  -- Starting texts of the preparation sheet, which the farm can change for each visit
  ADD COLUMN sheet_theme VARCHAR(200) NOT NULL DEFAULT 'La ferme et ses animaux',
  ADD COLUMN sheet_goals VARCHAR(300) NOT NULL DEFAULT 'La ferme et ses animaux\nLe corps et ses besoins',
  ADD COLUMN sheet_welcome VARCHAR(200) NOT NULL DEFAULT 'Accueil, découverte de la ferme, sensibilisation aux dangers de la ferme',
  ADD COLUMN sheet_bad_weather VARCHAR(200) NOT NULL DEFAULT 'La ferme et l''école décident ensemble de maintenir, d''adapter ou de reporter la visite.',
  ADD COLUMN sheet_clothing VARCHAR(150) NOT NULL DEFAULT 'Vêtements adaptés à la météo et chaussures fermées';

-- Request of a school. The amounts are copies, so the price announced to the teacher never changes by itself.
CREATE TABLE school_supports (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reservation_id INT UNSIGNED NOT NULL UNIQUE,
  status ENUM('requested', 'accepted', 'refused') NOT NULL DEFAULT 'requested',
  class_cents INT UNSIGNED NOT NULL,
  canton_cents INT UNSIGNED NOT NULL,
  -- Price without the support, used when the farm refuses it
  full_price_cents INT UNSIGNED NOT NULL,
  theme VARCHAR(200) NOT NULL,
  goals VARCHAR(300) NOT NULL,
  -- One step per line
  programme VARCHAR(1000) NOT NULL,
  bad_weather VARCHAR(200) NOT NULL,
  clothing VARCHAR(150) NOT NULL,
  requested_at DATETIME NOT NULL,
  reminder_sent_at DATETIME NULL,
  preparation_sent_at DATETIME NULL,
  statement_sent_at DATETIME NULL,
  INDEX (status),
  FOREIGN KEY (reservation_id) REFERENCES reservations (id) ON DELETE CASCADE
);

-- Sheets as they were sent, and the signed ones. Kept here so database backups include them.
CREATE TABLE school_documents (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reservation_id INT UNSIGNED NOT NULL,
  kind ENUM('preparation', 'statement', 'signed') NOT NULL,
  mime VARCHAR(50) NOT NULL,
  data MEDIUMBLOB NOT NULL,
  created_at DATETIME NOT NULL,
  -- Set when a newer version was sent
  replaced_at DATETIME NULL,
  FOREIGN KEY (reservation_id) REFERENCES reservations (id) ON DELETE CASCADE
);

-- A note changed by the farm is left as it is
UPDATE activities
SET price_note = 'Offre spéciale avec le soutien de la section fribourgeoise de l''École à la ferme, si la sortie entre dans le cadre du PER : 10 CHF par élève la journée, minimum 200 CHF. Demandez-la en réservant, la ferme vous donne ensuite sa réponse.'
WHERE slug = 'excursion-scolaire'
  AND price_note = 'Offre spéciale avec le soutien de la section fribourgeoise de l''École à la ferme, si la sortie entre dans le cadre du PER : 10 CHF par élève la journée, 5 CHF la demi-journée. Contactez-nous pour en bénéficier.';
