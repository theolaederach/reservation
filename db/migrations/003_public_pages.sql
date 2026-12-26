-- Free text shown under the price table
ALTER TABLE activities ADD COLUMN price_note VARCHAR(300) NULL AFTER description;

-- Photos are served by the farm's main site
ALTER TABLE activities CHANGE photo_path photo_url VARCHAR(500) NULL;

UPDATE activities SET photo_url = CASE slug
  WHEN 'visite' THEN 'https://www.fermelesbiolles.ch/data/files/lapin-3.jpg'
  WHEN 'jeux' THEN 'https://www.fermelesbiolles.ch/data/files/img_20210507_172610_9-1.jpg'
  WHEN 'balade' THEN 'https://www.fermelesbiolles.ch/data/files/img_4277-2.jpg'
  WHEN 'alpagas' THEN 'https://www.fermelesbiolles.ch/data/files/img_3559-2.jpg'
  WHEN 'atelier-laine' THEN 'https://www.fermelesbiolles.ch/data/files/82511250_10158191573310739_7893066699295948800_o-1.jpg'
  WHEN 'atelier-outils' THEN 'https://www.fermelesbiolles.ch/data/files/img_3605.jpg'
  WHEN 'atelier-etable' THEN 'https://www.fermelesbiolles.ch/data/files/2027/img_20261125_091523.jpg'
  WHEN 'anniversaire' THEN 'https://www.fermelesbiolles.ch/data/files/img_20250510_125700.jpg'
END;

UPDATE activities
SET price_note = 'Dès 21 personnes, sur demande et à titre indicatif : 300 CHF pour 2 heures, 450 CHF pour 3 heures.'
WHERE slug = 'visite';
