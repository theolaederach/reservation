-- Starting content. Everything here is meant to be edited later in the admin panel.

INSERT INTO settings (id, adults_info) VALUES
  (1, 'Les adultes participent aussi à l''activité et demandent la même attention. Seuls les enfants de moins de 1 an ne sont pas comptés.');

INSERT INTO age_bands (code, label, min_age, max_age) VALUES
  ('babies', 'Moins de 1 an', 0, 0),
  ('children', 'Enfants', 1, 12),
  ('teens', 'Adolescents', 13, 17),
  ('adults', 'Adultes', 18, 64),
  ('seniors', 'Seniors', 65, NULL);

-- Wednesday, Friday and Saturday, 10:00-12:00 and 13:30-18:30
INSERT INTO opening_hours (weekday, start_minute, end_minute) VALUES
  (3, 600, 720), (3, 810, 1110),
  (5, 600, 720), (5, 810, 1110),
  (6, 600, 720), (6, 810, 1110);

INSERT INTO activities (id, slug, title, summary, description, pricing_model, position) VALUES
  (1, 'visite', 'Visite de la ferme', 'Plus de 20 espèces d''animaux vous attendent : vaches, chèvres, lapins, poules, chevaux et bien d''autres.', 'Découvrez l''habitat, l''alimentation et les besoins des animaux, et créez un lien en les nourrissant et en les caressant. Prévoyez des vêtements pratiques et des chaussures fermées.', 'grid', 1),
  (2, 'jeux', 'Jeux à poney', 'Une expérience ludique avec nos poneys, nos chevaux ou notre âne, dans un cadre sécurisé.', 'Nous préparons ensemble les poneys, puis place aux jeux dans le parc : pony games jusqu''à 10 ans, voltige dès 8 ans. Casques fournis. Chaussures fermées obligatoires.', 'grid', 2),
  (3, 'balade', 'Balade équestre', 'Nous brossons, sellons et bridons ensemble les poneys, le cheval ou l''âne, puis partons en balade en forêt.', 'Balade au pas pour les enfants et les débutants. La préparation est comprise dans la durée. Une heure convient à la mini-Shetland ou à l''âne ; pour le cheval, choisissez au moins 1h15. Les adultes accompagnants tiennent les équidés. Casques fournis. Chaussures fermées obligatoires.', 'package', 3),
  (4, 'alpagas', 'Balade avec les alpagas', 'Gummibär, Scotty et Haribo vous emmènent en balade le temps de découvrir leur univers.', 'Une randonnée en forêt d''environ 40 minutes, adaptée aux enfants bons marcheurs dès 8 ans. Pour les plus jeunes, la promenade peut être plus courte.', 'grid', 4),
  (5, 'atelier-laine', 'Atelier laine', 'Du mouton et de l''alpaga à la pelote : cardage, filage et fabrication d''un bracelet.', 'Touchez différentes fibres, découvrez la tonte et le tri, puis essayez le cardage et le filage. Dès 8 ans.', 'grid', 5),
  (6, 'atelier-outils', 'Atelier outils d''autrefois', 'Remontez le temps à la découverte des outils et ustensiles du siècle passé.', 'Apprenez à reconnaître des outils d''autrefois et découvrez la vie rurale d''hier en photos et en récits. Dès 8 ans.', 'grid', 6),
  (7, 'atelier-etable', 'Atelier étable et pierre de lait', 'Rencontrez nos vaches dans une étable moderne et transformez leur lait en objet.', 'Observez le robot de traite et les autres technologies de l''étable, puis façonnez votre objet en pierre de lait. Dès 8 ans.', 'grid', 7),
  (8, 'anniversaire', 'Anniversaire à la ferme', 'Pour les enfants dès 5 ans : des rires, des animaux, des découvertes et des souvenirs qui durent.', 'Choisissez la formule de 2, 3 ou 4 heures. Le goûter à la ferme est compris dès 3 heures ; le gâteau est à apporter par vos soins. La formule de 4 heures comprend un cadeau souvenir pour chaque enfant.', 'package', 8);

INSERT INTO rates (activity_id, duration_minutes, min_people, max_people, base_cents, is_default, notice) VALUES
  (1, 60, 1, 4, 8000, TRUE, NULL), (1, 90, 1, 4, 12000, FALSE, NULL), (1, 120, 1, 4, 16000, FALSE, NULL),
  (1, 60, 5, 10, 10000, TRUE, NULL), (1, 90, 5, 10, 15000, FALSE, NULL), (1, 120, 5, 10, 20000, FALSE, NULL),
  (1, 60, 11, 20, 12000, FALSE, NULL), (1, 90, 11, 20, 18000, FALSE, NULL),
  (1, 120, 11, 20, 24000, TRUE, 'Durée minimale conseillée : 2 heures'), (1, 180, 11, 20, 36000, FALSE, NULL),
  (2, 60, 1, 4, 8000, TRUE, NULL), (2, 75, 1, 4, 10000, FALSE, NULL), (2, 90, 1, 4, 12000, FALSE, NULL), (2, 120, 1, 4, 16000, FALSE, NULL),
  (2, 60, 5, 10, 10000, TRUE, NULL), (2, 90, 5, 10, 15000, FALSE, NULL), (2, 120, 5, 10, 20000, FALSE, NULL),
  (2, 60, 11, 20, 12000, TRUE, NULL), (2, 90, 11, 20, 18000, FALSE, NULL), (2, 120, 11, 20, 24000, FALSE, NULL),
  (4, 60, 1, 4, 8000, TRUE, NULL), (4, 60, 5, 10, 10000, TRUE, NULL),
  (5, 90, 1, 4, 12000, TRUE, NULL), (5, 90, 5, 10, 15000, TRUE, NULL),
  (6, 60, 1, 4, 8000, TRUE, NULL), (6, 60, 5, 10, 10000, TRUE, NULL), (6, 60, 11, 15, 12000, TRUE, NULL),
  (7, 90, 1, 4, 12000, TRUE, NULL), (7, 90, 5, 10, 15000, TRUE, NULL), (7, 90, 11, 15, 18000, TRUE, NULL);

INSERT INTO rates (activity_id, duration_minutes, min_people, max_people, max_children, base_cents, included_children, included_adults, extra_child_cents, extra_adult_cents, is_default) VALUES
  (3, 60, 1, 8, 4, 8000, 4, 2, 0, 2000, TRUE),
  (3, 75, 1, 8, 4, 10000, 4, 2, 0, 2000, FALSE),
  (3, 90, 1, 8, 4, 12000, 4, 2, 0, 2000, FALSE),
  (3, 120, 1, 8, 4, 16000, 4, 2, 0, 2000, FALSE),
  (8, 120, 1, 20, NULL, 16000, 10, 2, 1500, 1500, TRUE),
  (8, 180, 1, 17, NULL, 29000, 10, 2, 2000, 2000, FALSE),
  (8, 240, 1, 17, NULL, 49000, 10, 2, 3000, 3000, FALSE);

INSERT INTO activity_options (activity_id, label, position) VALUES
  (8, 'Programme standard : poneys et animaux', 1),
  (8, 'Atelier laine et outils anciens (dès 7 ans)', 2),
  (8, 'Balade avec les alpagas', 3),
  (8, 'Sculpture de ballons', 4);
