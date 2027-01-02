-- What a programme choice contains, shown in a small window. Without a text, the choice has no information button
ALTER TABLE activity_options
  ADD COLUMN details VARCHAR(1000) NULL,
  ADD COLUMN photo_url VARCHAR(500) NULL;

-- Starting texts, from the farm's main site. A choice renamed by the farm is left without one
UPDATE activity_options o
JOIN activities a ON a.id = o.activity_id
JOIN (
  SELECT 'anniversaire' AS slug, 'Brossage et jeux à poney' AS label, 'img_20210507_172610_9-1.jpg' AS photo,
    'Les enfants approchent et brossent les poneys, puis jouent sur leur dos : pony games jusqu''à 10 ans, voltige dès 8 ans. Casques fournis, un casque de vélo convient aussi. Chaussures fermées obligatoires.' AS details
  UNION ALL SELECT 'anniversaire', 'Petite visite des animaux (1 h)', 'img_20240715_151101_275-1.jpg',
    'Une rencontre avec quelques animaux de la ferme, choisis selon l''âge et les envies du groupe. Les enfants peuvent les caresser et les nourrir. Prévoyez des vêtements pratiques et des chaussures fermées.'
  UNION ALL SELECT 'anniversaire', 'Visite complète de la ferme (2 h)', '2027/img_20261125_091523.jpg',
    'Le grand tour de la ferme, qui compte plus de 20 espèces d''animaux à découvrir, à caresser et à nourrir. Vous visitez aussi l''étable, avec ses vaches et son robot de traite. Prévoyez des vêtements pratiques et des chaussures fermées.'
  UNION ALL SELECT 'anniversaire', 'Balade avec les alpagas', 'img_3559-2.jpg',
    'Faites connaissance avec Gummibär, Scotty et Haribo : leur caractère, leur pelage, leur comportement. Les enfants les mènent ensuite à tour de rôle en forêt ou dans les prés. Idéal dès 8 ans pour les bons marcheurs ; la promenade est plus courte pour les plus jeunes. Chaussures fermées et vêtements adaptés à la météo.'
  UNION ALL SELECT 'anniversaire', 'Atelier laine (dès 7 ans)', '82511250_10158191573310739_7893066699295948800_o-1.jpg',
    'De la toison au fil : les enfants touchent la laine brute, lavée et cardée, puis essaient le cardage et le filage. Ils fabriquent un bracelet par torsade. L''atelier se passe à l''intérieur.'
  UNION ALL SELECT 'anniversaire', 'Outils anciens (dès 7 ans)', 'img_3605.jpg',
    'Un petit voyage dans le temps : les enfants découvrent des outils et des ustensiles d''autrefois, et la vie à la campagne en photos et en récits. L''activité se passe à l''intérieur.'
  UNION ALL SELECT 'anniversaire', 'Sculpture de ballons', '72192c9c-1a57-4f26-ac46-58.jpg',
    'Nous sculptons pour chaque enfant un animal en ballon, parfois avec son aide. Chacun repart avec le sien. Pour tous les âges.'
  UNION ALL SELECT 'excursion-scolaire', 'Animaux de la ferme', 'lapin-3.jpg',
    'De la 1H à la 4H : les classes d''animaux, leurs cris, leur habitat et leur alimentation. De la 5H à la 11H : la domestication, et la différence entre animal de rente et animal de compagnie. Les élèves caressent, portent et nourrissent ensuite les animaux. Environ 2 heures.'
  UNION ALL SELECT 'excursion-scolaire', 'Poneys, chevaux et âne', 'img_20250909_1723401-1.jpg',
    'Comportement, parties du corps, habitat et alimentation, avec les origines du cheval dès la 5H (1 heure). En option : approche, brossage et jeux sur les poneys ou les chevaux (1h30 de plus).'
  UNION ALL SELECT 'excursion-scolaire', 'Basse-cour', 'poules_1704974017-2.jpg',
    'Le monde des volailles : comportement, parties du corps, habitat et alimentation. Dès la 5H : les différents œufs et l''histoire de la poule, de l''Asie à l''Europe. Environ 1 heure.'
  UNION ALL SELECT 'excursion-scolaire', 'Famille de la vache (dès la 3H)', 'img_3580-3.jpg',
    'L''alimentation, la digestion et les produits de la vache (1 heure). En option : fabrication et dégustation de beurre (30 minutes de plus), ou beurre et pierre de lait dès la 5H (1 heure de plus).'
  UNION ALL SELECT 'excursion-scolaire', 'Alpagas', 'img_3559-2.jpg',
    'Leur famille, leur alimentation et la douceur de leur pelage. Dès la 5H : leur origine andine, leur adaptation au froid et la tonte. Puis promenade en forêt ou dans les prés. De 1 heure à 1h30.'
  UNION ALL SELECT 'excursion-scolaire', 'Laine et mouton (dès la 3H)', '82511250_10158191573310739_7893066699295948800_o-1.jpg',
    'Les élèves pratiquent le cardage et le filage, et créent un bracelet par torsade (1h30). Dès la 5H, ils découvrent aussi l''origine du mouton, ses races et les usages de la laine (2 heures).'
  UNION ALL SELECT 'excursion-scolaire', 'Outils et matériaux anciens (dès la 5H)', 'img_3605.jpg',
    'Les élèves cherchent le nom et l''utilité de matériaux et d''outils anciens (30 minutes). Un jeu les compare ensuite aux outils d''aujourd''hui (1 heure en tout).'
  UNION ALL SELECT 'excursion-scolaire', 'Plantes aromatiques', NULL,
    'Les élèves découvrent des plantes aromatiques et médicinales, et leurs odeurs. Environ 30 minutes.'
  UNION ALL SELECT 'garderie', 'Animaux de la ferme', 'lapin-3.jpg',
    'Les enfants portent, caressent et nourrissent les animaux : lapins, poules, moutons, chèvres et d''autres. Au moins 1 heure, ou 2h30 pour voir tous les animaux.'
  UNION ALL SELECT 'garderie', 'Équitation : approche, brossage et jeux', 'img_20250909_1723401-1.jpg',
    'Approche et brossage des poneys, des chevaux ou de l''âne, pour découvrir leur comportement et leurs besoins. Puis jeux sur leur dos et à côté d''eux, pour la coordination et la confiance. Au moins 1h15. Chaussures fermées obligatoires.'
  UNION ALL SELECT 'garderie', 'Balade avec les alpagas', 'img_3559-2.jpg',
    'Découverte de leur pelage, de leur caractère et de leur comportement, puis promenade en forêt ou dans les prés. Au moins 1 heure. Chaussures fermées.'
  UNION ALL SELECT 'garderie', 'Atelier laine', '82511250_10158191573310739_7893066699295948800_o-1.jpg',
    'Visite aux alpagas, ou aux moutons et aux chèvres Mohair, puis découverte des toisons. Les enfants essaient le cardage et le filage, et fabriquent un bracelet par torsade. Au moins 1h30. Idéal pour les cycles 2 et 3.'
  UNION ALL SELECT 'garderie', 'Outils anciens', 'img_3605.jpg',
    'Un petit voyage dans le temps : les enfants découvrent par des jeux quelques outils d''autrefois et les métiers de l''époque. Au moins 1 heure. Idéal pour les cycles 2 et 3.'
) t ON t.slug = a.slug AND t.label = o.label
SET o.details = t.details, o.photo_url = CONCAT('https://www.fermelesbiolles.ch/data/files/', t.photo)
WHERE o.is_active;
