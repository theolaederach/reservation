-- True for a long choice that takes the place of two in a programme, such as the complete visit
ALTER TABLE activity_options ADD COLUMN counts_double BOOLEAN NOT NULL DEFAULT FALSE;

-- The same visit under a clearer name, so it keeps its pairs and its reservations
UPDATE activity_options SET label = 'Petite visite des animaux (1 h)'
WHERE activity_id = (SELECT id FROM activities WHERE slug = 'anniversaire') AND is_active AND label = 'Visite des animaux';

-- Past reservations still show the milking, so it is only hidden
UPDATE activity_options SET is_active = FALSE
WHERE activity_id = (SELECT id FROM activities WHERE slug = 'anniversaire') AND label = 'Traite des vaches';

-- The complete visit comes right after the small one
UPDATE activity_options o
JOIN activity_options small ON small.activity_id = o.activity_id AND small.is_active AND small.label = 'Petite visite des animaux (1 h)'
JOIN activities a ON a.id = o.activity_id AND a.slug = 'anniversaire'
SET o.position = o.position + 1
WHERE o.is_active AND o.position > small.position;

INSERT INTO activity_options (activity_id, label, position, counts_double)
SELECT o.activity_id, 'Visite complète de la ferme (2 h)', o.position + 1, TRUE
FROM activity_options o JOIN activities a ON a.id = o.activity_id
WHERE a.slug = 'anniversaire' AND o.is_active AND o.label = 'Petite visite des animaux (1 h)';

-- Only in 4 hours, with any choice except the small visit
INSERT INTO option_pairs (activity_id, duration_minutes, first_option_id, second_option_id)
SELECT a.id, f.duration_minutes, LEAST(o.id, complete.id), GREATEST(o.id, complete.id)
FROM activities a
JOIN activity_formulas f ON f.activity_id = a.id AND f.duration_minutes = 240
JOIN activity_options complete ON complete.activity_id = a.id AND complete.is_active AND complete.counts_double
JOIN activity_options o ON o.activity_id = a.id AND o.is_active AND o.id <> complete.id
WHERE a.slug = 'anniversaire' AND o.label <> 'Petite visite des animaux (1 h)';

-- 3 hours is ticked when the page opens
UPDATE rates SET is_default = (duration_minutes = 180)
WHERE activity_id = (SELECT id FROM activities WHERE slug = 'anniversaire');

-- The gift is no longer a choice. A text changed by the farm is left alone.
UPDATE activity_formulas
SET info = REPLACE(info, 'Chaque enfant repart avec un cadeau.', 'Chaque enfant repart avec un pot de miel de 250 ml.')
WHERE activity_id = (SELECT id FROM activities WHERE slug = 'anniversaire') AND offers_gift;
