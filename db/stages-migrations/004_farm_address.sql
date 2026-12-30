-- The farm lies in two localities: show both in the email templates
UPDATE email_templates
SET body = REPLACE(body, 'Les Biolles 7, 1580 Oleyres', 'Les Biolles 7, 1580 Oleyres (1564 Domdidier)')
WHERE body NOT LIKE '%Domdidier%';
