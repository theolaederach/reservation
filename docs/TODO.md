# TODO

## Before launch

- [ ] Create the farm's Mollie account and request cards and TWINT
- [ ] In Mollie, do not enable bank transfer: such a payment stays open for days and would block the slot
- [ ] In Mollie, add `reservation.fermelesbiolles.ch` as an additional domain, otherwise payments may be blocked
- [ ] Try a payment with Mollie's real test mode, then the webhook on a public address
- [ ] Create the `noreply@fermelesbiolles.ch` mailbox, and have its messages read or forwarded: it also receives the booking notifications
- [ ] Set `ADMIN_EMAIL`, then sign in to the admin panel with the real mail server: without its codes, nobody can open the panel
- [ ] Check the 24-hour sending limit of the mail plan, then set `NEWSLETTER_DAILY_LIMIT` well below it
- [ ] Try the cancellation email in the farm's own mail app: sender, Bcc and line breaks
- [ ] Create the `reservation.fermelesbiolles.ch` subdomain
- [ ] Validate [`legal.md`](legal.md) with the farm
- [ ] Confirm the supplement for extra adults on the riding tour (CHF 20 by default) and its limit of 8 people
- [ ] Confirm that the farm holds the rights to the logo and photos
- [ ] Upload the starting photos in the admin panel: until then, deleting or renaming one on the main site removes it from this site too
- [ ] Enter the closures (Christmas) and holiday hours: without them, those days can be booked
- [ ] Replace the placeholder on `/conditions` with the validated texts, and validate the voucher rules already published there
- [ ] Once online, check that the limits per visitor tell visitors apart (see "Check, then go live" in the README)
- [ ] Create the "Réservations" calendar at Infomaniak and run `npm run calendar:check` on the server
- [ ] Block existing Calendly appointments by hand in the admin panel
- [ ] Point the main site's booking links to the new pages, for example `/visite/1h30`
- [ ] Samedi matin à la ferme: add a photo and the Saturdays of the season, then publish the page
- [ ] On the main site, link `/evevenements-ponctuels` to `/samedi-matin`, and update its dates: they are those of 2026, and 18 September was a Friday
- [ ] Do not add these Saturdays by hand in the online calendar: an event there stops their bookings
- [ ] Replace the main site's old voucher page `/bon` with a link to `/bons/offrir`
- [ ] Update "Paiement comptant ou par TWINT à la fin de l'activité" on the main site
- [ ] Print a voucher on both sides with the farm's printer, and check the texts of the back with the farm
- [ ] Disable the vouchers created in the admin panel for tests
- [ ] Switch Mollie from test to live mode
- [ ] Remove Calendly

### Moving the internships from `stages.fermelesbiolles.ch`

- [ ] Back up the old site before freeing its subdomain: database, `uploads/` and `.env`. The CVs only exist in `uploads/`
- [ ] Change the password of the internship database: an old example file contained the real one
- [ ] Copy `uploads/` to a private folder outside the code and set the `STAGES_` variables
- [ ] Check that no activity already uses the address `/stages` or `/bons`
- [ ] Run `npm run db:migrate`, then compare the number of applications with the old site
- [ ] Download an old CV from the admin panel, and check that it is refused without a login
- [ ] Update the internship links on the main site and in the published offers
- [ ] Decide with the farm how long applications and CVs are kept, then delete the older ones

## After V1

### Activities

- [ ] Tout-petits (12-36 months): 1 h for one child, 1 h 30 for siblings
- [ ] Combined pony and visit formulas, prices for 4 people (to confirm above 4):
  - Pony games 30 min + short visit 30 min: 1 h, CHF 80
  - Pony games or forest ride 45 min + visit 45 min: 1 h 30, CHF 120
- [ ] Children's riding lessons (yearly registration)
- [ ] School trips and school at the farm
- [ ] After-school groups and holiday passes
- [ ] Bachelor and bachelorette parties

## Not retained

- Three-gait ride (balade aux 3 allures)
- SMS verification
- Vouchers sent by post
- Payment slip (bulletin de versement) for vouchers
- Automatic refund requested by the customer
