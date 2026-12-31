-- True for an activity whose customers can print invitations
ALTER TABLE activities ADD COLUMN offers_invitations BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE activities SET offers_invitations = TRUE WHERE slug = 'anniversaire';

-- Every text around the invitations. The panel changes them, the codes are listed in lib/invitations/texts.ts
CREATE TABLE invitation_texts (
  code VARCHAR(40) PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT INTO invitation_texts (code, value) VALUES
  ('card_title', 'Invitation à mon anniversaire'),
  ('card_birthday', '{prénom} fête ses {âge} ans !'),
  ('card_birthday_no_age', '{prénom} fête son anniversaire !'),
  ('card_message', 'Viens fêter mon anniversaire à la ferme, au milieu des animaux. On va bien s''amuser !'),
  ('card_guest', 'Pour'),
  ('card_date', 'Date'),
  ('card_time', 'Heure'),
  ('card_place', 'Lieu'),
  ('card_programme', 'Au programme'),
  ('card_reply', 'Réponse'),
  ('card_reply_date', 'avant le {date}'),
  ('card_reply_phone', 'au {téléphone}'),
  ('card_advice', 'Prendre de bonnes chaussures et une tenue adaptée à la météo.'),
  ('back_contact', 'CONTACT'),
  ('back_farm', 'À LA FERME'),
  ('back_activities', 'Visites de la ferme\nPromenades à poney\nAnniversaires'),
  ('back_map', 'Venir à la ferme'),
  ('back_website', 'Réservation en ligne : {site}'),
  ('page_title', 'Vos cartons d''invitation'),
  ('page_intro', 'Remplissez ces quelques lignes, puis imprimez vos cartons. La date, l''heure et le programme viennent de votre réservation.'),
  ('page_privacy', 'Ce que vous écrivez ici sert seulement à créer le PDF. Rien n''est enregistré.'),
  ('page_print', 'Imprimez en recto verso, en retournant la feuille sur le bord long, à 100 %. Coupez ensuite chaque feuille au milieu : vous obtenez 2 cartons A5.'),
  ('page_submit', 'Créer le PDF'),
  ('reservation_text', 'Invitez les copains : créez vos cartons d''invitation avec les photos de la ferme.'),
  ('reservation_button', 'Créer les invitations'),
  ('mail_confirmation', 'Invitez les copains : créez et imprimez vos cartons d''invitation.'),
  ('mail_moved', 'Si vos cartons d''invitation sont déjà imprimés, ils portent l''ancienne date. Vous pouvez en créer de nouveaux.'),
  ('mail_button', 'Créer les invitations');

-- Gallery offered to the customers. The images are with the other photos of the panel
CREATE TABLE invitation_photos (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  photo_id CHAR(36) NOT NULL UNIQUE,
  alt VARCHAR(120) NOT NULL,
  position SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  FOREIGN KEY (photo_id) REFERENCES photos (id) ON DELETE CASCADE
);

-- Programme choices illustrated by each photo
CREATE TABLE invitation_photo_options (
  invitation_photo_id INT UNSIGNED NOT NULL,
  option_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (invitation_photo_id, option_id),
  FOREIGN KEY (invitation_photo_id) REFERENCES invitation_photos (id) ON DELETE CASCADE,
  FOREIGN KEY (option_id) REFERENCES activity_options (id) ON DELETE CASCADE
);
