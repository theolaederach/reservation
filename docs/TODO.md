# TODO

## Before launch

### Mollie

- [x] Payments, webhook, refunds and test mode in the code, tried with the local fake server
- [ ] Create the farm's Mollie account and request cards and TWINT
- [ ] In Mollie, do not enable bank transfer: such a payment stays open for days and would block the slot
- [ ] In Mollie, add `reservations.fermelesbiolles.ch` as an additional domain, otherwise payments may be blocked
- [ ] Try a payment with Mollie's real test mode, then the webhook on a public address
- [ ] Switch Mollie from test to live mode, make one real booking, then refund it

### Hosting

- [ ] Create the `reservations.fermelesbiolles.ch` subdomain with its Node.js site and SSL certificate
- [ ] Create the production database, then `.env.production` with new secrets and `APP_URL` in https
- [ ] Deploy, run `npm run db:migrate`, `npm run invitations:import` and `npm run admin:set-password`
- [ ] Schedule the recurring task every 15 minutes: without it, no reminder leaves
- [ ] Set up backups of both databases and the CV folder, and try to restore one
- [ ] Once online, check that the limits per visitor tell visitors apart (see "Check, then go live" in the README)

### Emails and calendar

- [x] Create the `noreply@fermelesbiolles.ch` mailbox
- [ ] Have the messages of `noreply@` read or forwarded: it also receives the booking notifications
- [x] Set `ADMIN_EMAIL`, then sign in to the admin panel with the real mail server (done locally)
- [ ] Sign in again on the server: without its codes, nobody can open the panel
- [ ] Check that SPF and DKIM are active for the domain, otherwise emails may land in spam
- [ ] Check the 24-hour sending limit of the mail plan, then set `NEWSLETTER_DAILY_LIMIT` well below it
- [ ] Try the cancellation email in the farm's own mail app: sender, Bcc and line breaks
- [x] Create the "Réservations" calendar at Infomaniak and connect it (done locally: reservations copied, calendar read)
- [ ] Remove the test reservations from this calendar, then run `npm run calendar:check` on the server

### Decisions and texts of the farm

- [x] Publish the accepted terms and privacy policy on `/conditions`
- [ ] Settle the points left open in [`legal.md`](legal.md)
- [x] Erase the comments 12 months after the activity, as the privacy policy says
- [ ] Confirm the supplement for extra adults on the riding tour (CHF 20 by default) and its limit of 8 people
- [ ] Confirm that the farm holds the rights to the logo and photos
- [ ] Schools: confirm the free cancellation until 7 days before, and what a late cancellation costs
- [ ] Schools: choose the minimum age for the alpacas. The main site says 6, 7 or 8 years depending on the page
- [ ] Schools: confirm the conditions of the PER offer. The page of the main site mentions 7 classes
- [ ] Schools: ask how much the canton pays for half a day, then type it in the settings. Until then, the support is only offered for a day
- [ ] Schools: get the official logo of L'école à la ferme and the right to use it, then save it as `assets/school/logo.png`
- [ ] Schools: have the farm accept the lines added to `/conditions` about the support of L'école à la ferme
- [ ] Schools: have the canton accept the recreated sheets, and check the text about bad weather with the farm
- [ ] Print a voucher on both sides with the farm's printer, and check the texts of the back with the farm
- [ ] Print the invitations on both sides, cut a sheet, and check the texts and the gallery in `/admin/invitations` with the farm

### Content to enter in the panel

- [ ] Upload the starting photos in the admin panel: until then, deleting or renaming one on the main site removes it from this site too
- [ ] Enter the closures (Christmas, 1 January) and holiday hours: without them, those days can be booked
- [ ] Samedi matin à la ferme: add a photo and the Saturdays of the season, then publish the page. Do not add these Saturdays by hand in the online calendar: an event there stops their bookings
- [ ] Buy a voucher online for Samedi matin à la ferme in test mode, then use it
- [ ] Schools: type the IBAN of the farm and the exact name of the account holder in the settings, then add the photos and publish `/excursion-scolaire` and `/garderie`
- [ ] Schools: scan the QR code of a first invoice with a banking app, without paying it
- [ ] Block existing Calendly appointments by hand in the admin panel
- [ ] Disable the vouchers created in the admin panel for tests
- [ ] Tickets: scan one with the farm's own phone, from a screen and from paper, and allow the camera for the site

### Main site, on launch day

- [ ] Point the booking links to the new pages, for example `/visite/1h30`
- [ ] Link `/evevenements-ponctuels` to `/samedi-matin` instead of Calendly, and update its dates: they are those of 2026, and 18 September was a Friday
- [ ] Replace the pages `/course-d-ecole` and `/ecole-a-la-ferme` with a link to `/excursion-scolaire`, and link `/garderie-parascolaires-passport-vacances` to `/garderie`
- [ ] Replace the old voucher page `/bon` with a link to `/bons/offrir`
- [ ] Update "Paiement comptant ou par TWINT à la fin de l'activité"
- [ ] Update `/anniversaire`: it announces the same activities for 2 and 3 hours, and leaves out the visits: a small one of 1 hour, and a complete one of 2 hours, alone in the 2-hour formula or with one activity in the 4-hour one. The 4-hour formula gives a 250 ml jar of honey to each child. The allowed programmes are those of the panel
- [ ] Remove Calendly

### Moving the internships from `stages.fermelesbiolles.ch`

- [x] Form, admin pages and separate database in this site
- [ ] Back up the old site before freeing its subdomain: database, `uploads/` and `.env`. The CVs only exist in `uploads/`
- [ ] Change the password of the internship database: an old example file contained the real one
- [ ] Copy `uploads/` to a private folder outside the code and set the `STAGES_` variables
- [x] Check that no activity already uses the address `/stages` or `/bons`
- [ ] Run `npm run db:migrate`, then compare the number of applications with the old site
- [ ] Download an old CV from the admin panel, and check that it is refused without a login
- [ ] Update the internship links on the main site and in the published offers
- [x] Erase applications and CVs automatically: 6 months after a refusal, 6 months after the requested period without an answer, 12 months after an accepted internship
- [ ] Back up the internship database and the CVs before the first run of the recurring task: it erases the expired ones for good. Delete this backup and the old site's files once the move is checked

## After V1

### Activities

- [x] Samedi matin à la ferme: several families per session, sibling prices, 2 adults included, vouchers
- [ ] Tout-petits (12-36 months): 1 h for one child, 1 h 30 for siblings
- [ ] Combined pony and visit formulas, prices for 4 people (to confirm above 4):
  - Pony games 30 min + short visit 30 min: 1 h, CHF 80
  - Pony games or forest ride 45 min + visit 45 min: 1 h 30, CHF 120
- [ ] Children's riding lessons (yearly registration)
- [x] School trips and school at the farm, joined into one activity, and childcare groups: paid with an invoice
- [ ] Bachelor and bachelorette parties

### Main site

- [ ] Add the farm's yellow (`#f0f213`) and its wave to the Infomaniac site, if its editor allows a third colour

## Not retained

- Three-gait ride (balade aux 3 allures)
- SMS verification
- Vouchers sent by post
- Payment slip (bulletin de versement) for vouchers
- Automatic refund requested by the customer
