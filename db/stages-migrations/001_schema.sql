-- Schema of the former internship site. Safe on its existing database: tables and templates are kept

SET NAMES utf8mb4;
SET CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS applications (
  id                  INT AUTO_INCREMENT PRIMARY KEY,
  first_name          VARCHAR(100)  NOT NULL,
  last_name           VARCHAR(100)  NOT NULL,
  email               VARCHAR(255)  NOT NULL,
  phone               VARCHAR(50)   NOT NULL,
  address             TEXT          NOT NULL,
  birth_date          DATE          NOT NULL,
  nationality         VARCHAR(100)  NOT NULL,
  mother_tongue       VARCHAR(100)  NOT NULL,
  french_level        VARCHAR(20)   DEFAULT NULL,
  current_situation   VARCHAR(100)  NOT NULL,
  q1_understanding    TEXT          NOT NULL,
  q2_difficulties     TEXT          NOT NULL,
  q3_tasks            TEXT          NOT NULL,
  q4_expectations     TEXT          NOT NULL,
  q5_days_off         VARCHAR(50)   NOT NULL,
  q6_why_us           TEXT          NOT NULL,
  engage_physical     TINYINT(1)    NOT NULL DEFAULT 0,
  engage_rules        TINYINT(1)    NOT NULL DEFAULT 0,
  engage_not_tourist  TINYINT(1)    NOT NULL DEFAULT 0,
  start_date          DATE          NOT NULL,
  end_date            DATE          NOT NULL,
  cv_filename         VARCHAR(255)  DEFAULT NULL,
  cv_original_name    VARCHAR(255)  DEFAULT NULL,
  status              ENUM('pending', 'accepted', 'rejected') NOT NULL DEFAULT 'pending',
  admin_notes         TEXT          DEFAULT NULL,
  gdpr_consent        TINYINT(1)    NOT NULL DEFAULT 0,
  submitted_at        TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_status     (status),
  INDEX idx_dates      (start_date, end_date),
  INDEX idx_submitted  (submitted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS blocked_periods (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  label       VARCHAR(255)  NOT NULL,
  start_date  DATE          NOT NULL,
  end_date    DATE          NOT NULL,
  color       VARCHAR(7)    NOT NULL DEFAULT '#f59e0b',
  created_at  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_dates (start_date, end_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS email_templates (
  type        ENUM('accept', 'reject') NOT NULL PRIMARY KEY,
  subject     VARCHAR(500)  NOT NULL,
  body        TEXT          NOT NULL,
  updated_at  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO email_templates (type, subject, body) VALUES
('accept',
 'Votre candidature de stage à la Ferme les Biolles – Acceptée ✅',
 'Bonjour {PRENOM},

Nous avons bien reçu et examiné votre candidature pour un stage à la Ferme les Biolles.

Nous sommes heureux de vous informer que votre candidature a été ACCEPTÉE pour la période du {DATE_DEBUT} au {DATE_FIN}.

Voici les prochaines étapes :
- Nous vous contacterons prochainement par téléphone pour confirmer les détails pratiques (hébergement, horaires, organisation).
- Merci de nous confirmer par retour de mail que vous êtes toujours disponible et intéressé·e.

En attendant, n''hésitez pas à nous contacter si vous avez des questions.

Nous nous réjouissons de vous accueillir !

Cordialement,
Alexandra Läderach
Ferme les Biolles – Les Biolles 7, 1580 Oleyres
📞 +41 76 822 97 09 | alex.l@fermelesbiolles.ch'
),
('reject',
 'Votre candidature de stage à la Ferme les Biolles',
 'Bonjour {PRENOM},

Nous avons bien reçu et examiné votre candidature pour un stage à la Ferme les Biolles du {DATE_DEBUT} au {DATE_FIN}.

Après examen attentif de votre dossier, nous ne sommes malheureusement pas en mesure de donner une suite favorable à votre candidature pour cette période.

Nous vous remercions de l''intérêt que vous portez à notre ferme et vous souhaitons plein succès dans votre recherche de stage.

Cordialement,
Alexandra Läderach
Ferme les Biolles – Les Biolles 7, 1580 Oleyres
📞 +41 76 822 97 09 | alex.l@fermelesbiolles.ch'
)
ON DUPLICATE KEY UPDATE type = type;
