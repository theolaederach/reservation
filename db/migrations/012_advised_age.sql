-- Age bands no longer overlap
UPDATE age_bands SET max_age = 7 WHERE code = 'children';
UPDATE age_bands SET max_age = 17 WHERE code = 'teens';

-- Younger children can still book, but the form advises against it
ALTER TABLE activities ADD COLUMN advised_age TINYINT UNSIGNED NULL AFTER excluded_ages;
UPDATE activities SET advised_age = 5 WHERE slug = 'anniversaire';
