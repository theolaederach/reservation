-- Email prepared for the farm's own mail app when it cancels a period.
-- {date}, {heures} and {lien} are replaced when the email is prepared.
ALTER TABLE settings
  ADD COLUMN cancellation_subject VARCHAR(150) NOT NULL DEFAULT 'Votre activité à la Ferme Les Biolles est annulée',
  ADD COLUMN cancellation_body TEXT NOT NULL DEFAULT 'Bonjour,

Nous devons malheureusement annuler les activités prévues à la ferme : {date}, {heures}.

Votre réservation reste valable. Vous pouvez choisir une autre date en ligne, pendant 12 mois :
{lien}

Connectez-vous avec l''adresse courriel de votre réservation. Vous pouvez aussi répondre à ce message.

Nous vous prions de nous excuser pour ce contretemps et nous réjouissons de vous accueillir bientôt.

Alexandra Läderach
Ferme Les Biolles';

-- queued_at is NULL for a draft
CREATE TABLE newsletters (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  subject VARCHAR(150) NOT NULL,
  body TEXT NOT NULL,
  button_label VARCHAR(60) NULL,
  button_url VARCHAR(500) NULL,
  photo_id CHAR(36) NULL UNIQUE,
  photo MEDIUMBLOB NULL,
  created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP(),
  queued_at DATETIME NULL,
  CHECK ((button_label IS NULL) = (button_url IS NULL)),
  CHECK ((photo_id IS NULL) = (photo IS NULL))
);

-- One row per subscriber. claimed_at is set just before the sending and removed when it fails.
CREATE TABLE newsletter_deliveries (
  newsletter_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  claimed_at DATETIME NULL,
  sent_at DATETIME NULL,
  PRIMARY KEY (newsletter_id, user_id),
  INDEX (claimed_at),
  FOREIGN KEY (newsletter_id) REFERENCES newsletters (id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);
