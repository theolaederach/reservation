-- Outside the groups of children, children_per_adult is NULL when no adult is required.
-- guided_children are held by the farm itself, so they need no adult.
ALTER TABLE activities
  ADD COLUMN guided_children TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER children_per_adult,
  ADD COLUMN group_note VARCHAR(500) NULL AFTER guided_children;

-- One adult holds each pony or horse, except the one held by Alexandra
UPDATE activities
SET guided_children = 1, children_per_adult = 1,
  group_note = 'Nous avons 3 chevaux et 3 poneys. L''âge des enfants compte : il nous aide à choisir le poney ou le cheval de chacun. Si le groupe est trop nombreux pour les animaux adaptés, les enfants montent à tour de rôle.'
WHERE slug = 'balade';
