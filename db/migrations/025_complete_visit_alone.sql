-- The complete visit lasts 2 hours, so it fills the shortest birthday alone. A pair with itself means alone
INSERT IGNORE INTO option_pairs (activity_id, duration_minutes, first_option_id, second_option_id)
SELECT a.id, f.duration_minutes, o.id, o.id
FROM activities a
JOIN activity_formulas f ON f.activity_id = a.id AND f.duration_minutes = 120
JOIN activity_options o ON o.activity_id = a.id AND o.is_active AND o.label = 'Visite complète de la ferme (2 h)'
WHERE a.slug = 'anniversaire';
