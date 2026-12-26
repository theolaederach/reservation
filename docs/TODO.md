# TODO

## Before launch

- [ ] Create the farm's Mollie account and request cards and TWINT
- [ ] In Mollie, do not enable bank transfer: such a payment stays open for days and would block the slot
- [ ] In Mollie, add `reservation.fermelesbiolles.ch` as an additional domain, otherwise payments may be blocked
- [ ] Try a payment with Mollie's real test mode, then the webhook on a public address
- [ ] Create the `reservation@fermelesbiolles.ch` mailbox
- [ ] Create the `reservation.fermelesbiolles.ch` subdomain
- [ ] Validate [`legal.md`](legal.md) with the farm
- [ ] Confirm the supplement for extra adults on the riding tour (CHF 20 by default) and its limit of 8 people
- [ ] Confirm that the farm holds the rights to the logo and photos
- [ ] Keep the photos used here on the main site: deleting or renaming one there removes it from this site too
- [ ] Enter the closures (Christmas) and holiday hours: without them, those days can be booked
- [ ] Replace the placeholder on `/conditions` with the validated texts
- [ ] Limit how many emails one visitor can trigger (each address is already limited to 5 codes per hour)
- [ ] Limit how many slots one visitor can hold in a short time
- [ ] Send the 48-hour reminder from the recurring task
- [ ] Provide a private iCalendar feed for the farm
- [ ] Delete expired sessions, codes and holds from the recurring task
- [ ] Edit activities, prices and usual hours in the admin panel
- [ ] Block existing Calendly appointments by hand in the admin panel
- [ ] Point the main site's booking links to the new pages, for example `/visite/1h30`
- [ ] Update "Paiement comptant ou par TWINT à la fin de l'activité" on the main site
- [ ] Switch Mollie from test to live mode
- [ ] Remove Calendly

## After V1

### Vouchers

The V1 database schema must allow for vouchers, without any visible feature.

- [ ] Create, edit, delete and extend vouchers in the admin panel
- [ ] Show their state: valid, used or expired
- [ ] Apply a voucher during checkout and keep the remaining balance
- [ ] Default validity: 2 years, for all activities
- [ ] Automate voucher creation, including online sales

### Activities

- [ ] Tout-petits (12-36 months): 1 h for one child, 1 h 30 for siblings
- [ ] Samedi matin à la ferme: several families per session, sibling prices, 2 adults included
- [ ] Children's riding lessons (yearly registration)
- [ ] School trips and school at the farm
- [ ] After-school groups and holiday passes
- [ ] Bachelor and bachelorette parties

### Newsletter

- [ ] Send campaigns to subscribers from the admin panel
- [ ] Add an unsubscribe link to every campaign

## Not retained

- Three-gait ride (balade aux 3 allures)
- SMS verification
- Automatic refund requested by the customer
