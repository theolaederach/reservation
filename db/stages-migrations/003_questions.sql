-- Questions of the form, edited in the admin panel. A minimum of 0 makes a question optional
CREATE TABLE questions (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  label       VARCHAR(500)   NOT NULL,
  help        VARCHAR(1000)  NOT NULL DEFAULT '',
  placeholder VARCHAR(300)   NOT NULL DEFAULT '',
  min_length  INT            NOT NULL DEFAULT 20,
  position    INT            NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO questions (label, help, placeholder, position) VALUES
('Avec vos propres mots, qu''avez-vous compris du stage que vous demandez ?',
 'Ce que vous pensez y faire, concrètement, au quotidien.',
 'Décrivez le type de stage, les activités, le rythme attendu…', 1),
('Qu''est-ce qui pourrait être difficile pour vous dans ce stage ?',
 'Le rythme, le travail physique, les tâches salissantes, l''éloignement, la langue… Répondez honnêtement : c''est une question de sécurité, pas un piège.',
 'Physiquement, dans l''organisation, personnellement…', 2),
('Quelles tâches avez-vous déjà réalisées auparavant ?',
 'Soins aux animaux, travail agricole, extérieur… Pour le profil communication : réseaux sociaux, création graphique, gestion de projet.',
 'Par exemple : j''ai nourri des poules, j''ai aidé à la récolte de pommes de terre…', 3),
('Que venez-vous chercher dans ce stage, professionnellement et personnellement ?',
 'La compétence que vous voulez construire, ce que vous voulez en faire après.',
 'Quels sont vos objectifs ? Comment ce stage s''inscrit-il dans votre parcours ?', 4),
('Quelles dates ou quels jours de congé souhaitez-vous poser ?',
 'À indiquer dès maintenant pour que nous puissions nous organiser.',
 'Par exemple : 1 jour par semaine, le dimanche de préférence…', 5),
('Pourquoi la Ferme Les Biolles plutôt qu''un autre stage ?', '',
 'Qu''est-ce qui vous attire dans cette ferme ? Pourquoi maintenant ?', 6);

-- JSON list of { question, answer }, with the question as the candidate read it.
-- NULL for the applications of the former site, whose answers stay in q1_understanding to q6_why_us
ALTER TABLE applications ADD COLUMN answers LONGTEXT NULL;
