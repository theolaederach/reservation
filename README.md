# Ferme Les Biolles: booking site

Online booking and payment for the activities of [Ferme Les Biolles](https://www.fermelesbiolles.ch), served from `reservations.fermelesbiolles.ch`. The interface is in French. The site also receives the internship applications, at `/stages`.

> **Status: in development.** Visitors can choose an activity, a group and a slot, hold it for 15 minutes and verify their email with a code. They pay with Mollie and receive a confirmation with a calendar file. The admin panel manages reservations, refunds, the calendar, activity pages, prices, hours and delays. Customers can see and move their bookings. A reminder leaves 48 hours before the activity. Everything marked _(planned)_ describes the agreed target and does not work today. Remove each mark when the feature lands.

Related documents:

- [`docs/TODO.md`](docs/TODO.md): launch checklist and features postponed after V1
- [`docs/legal.md`](docs/legal.md): status of the terms and privacy policy, whose texts are in `lib/legal.ts`

## Stack

| Part | Choice |
| --- | --- |
| Application | Next.js 16, React 19, TypeScript, Tailwind CSS 4 |
| Database | MariaDB |
| Payments | Mollie: cards and TWINT |
| Email | SMTP: Infomaniak in production, Mailpit locally |
| Hosting | Infomaniak Node.js hosting |

## Local development

Requires Node.js 22.18 or later, which runs the TypeScript scripts directly.

```bash
npm ci
npm run dev
```

The site runs on <http://localhost:3000>. It needs the local database described below.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run lint` | Check the code |
| `npm run build` | Create the production build |
| `npm start` | Serve the production build |
| `npm run typecheck` | Check the types |
| `npm test` | Run the tests, with the local database started |
| `npm run fake:mollie` | Start the local fake payment server |
| `npm run db:migrate` | Apply database migrations |
| `npm run invitations:import` | Copy the starting photos of the invitations from the main site. Does nothing once the gallery has photos |
| `npm run calendar:check` | Add, read, then remove test events in the farm's calendar |
| `npm run admin:set-password` | Create the main admin account (`ADMIN_EMAIL`) or replace its password, which also closes its sessions |

### Local database and mailbox

Requires Docker.

```bash
cp .env.example .env.local
docker compose up -d --wait
npm run db:migrate
npm test
```

Without `SMTP_HOST`, no email is really sent: they go to the local fake server (Mailpit). Read them on <http://localhost:8025>.

The databases `stages` and `stages_test` hold the internships. They are created with the volume: if yours is older, run `docker/init.sql` once with the root account of the container, whose generated password is in `docker compose logs db`.

The tests erase `reservation_test` and `stages_test`, never the development databases. `docker compose down` stops the database and keeps its data.

### Code layout

| Path | Content |
| --- | --- |
| `app/`, `components/` | Pages, booking form and availability API |
| `db/migrations/` | SQL files, applied once in name order. Never edit one that has been deployed |
| `db/stages-migrations/` | Same, for the internship database |
| `lib/stages/` | Internship applications: form rules, periods, CVs and email templates |
| `lib/admin/` | Admin panel: reservations, calendar, activities, photos and settings |
| `lib/auth/` | Login codes, sessions, admin accounts and passwords |
| `lib/payments/` | Mollie calls and payment results |
| `lib/invoices/` | Invoices of schools and childcare groups: numbers, PDF with the Swiss QR bill, and reminders |
| `lib/vouchers/` | Codes, value, purchase and state of the vouchers. `pdf.ts` draws the printed voucher |
| `lib/tickets/` | Tickets of the reservations: QR code, PDF and email attachments. The scans are in `lib/admin/tickets.ts` |
| `lib/invitations/` | Birthday invitations: texts, gallery, form rules, PDF and email button |
| `lib/ticket-sheet.ts` | Page layout shared by the printed ticket, voucher and invitation |
| `lib/farm-sheet.ts` | Back side with the map of the farm, shared by the voucher and the invitation |
| `assets/vouchers/` | Logo of the printed voucher and ticket |
| `assets/invitations/` | Previews of the invitation styles, shown in the form |
| `lib/wave.ts` | Curve of the farm's yellow and green wave, shared by the site and the printed voucher |
| `lib/mail/` | Email content and sending |
| `lib/newsletter/` | Subscriptions, drafts and sending of the newsletters |
| `lib/farm-calendar/` | Reservations copied to the farm's online calendar |
| `lib/booking/` | Prices, available slots, holds, payment states and moves |
| `lib/db/` | Database connection and migrations |
| `tests/` | Unit tests, and booking tests against MariaDB |

## Configuration

Use `.env.local` for development and `.env.production` on the server. Git ignores both. Never commit a real key. 

| Variable | Example | Purpose |
| --- | --- | --- |
| `APP_URL` | `https://reservations.fermelesbiolles.ch` | Public URL, used in emails and Mollie callbacks |
| `DATABASE_URL` | `mysql://user:password@host:3306/reservation` | MariaDB connection. URL-encode special characters in the password |
| `MOLLIE_API_KEY` | `test_...` or `live_...` | The prefix selects test or live mode |
| `MOLLIE_API_URL` | Leave unset | Local fake server only, refused with a live key |
| `SMTP_HOST`, `SMTP_PORT` | From the Infomaniak Manager | Mail server. Required in production: without `SMTP_HOST`, emails go to the fake server on `127.0.0.1:1025` |
| `SMTP_USER`, `SMTP_PASSWORD` | `noreply@fermelesbiolles.ch` | Mailbox credentials |
| `ADMIN_EMAIL` | Your own address | Main account of the admin panel, the only one that manages the others |
| `MAIL_FROM` | `noreply@fermelesbiolles.ch` | Sender address, which also receives the notifications for the farm. Someone must read this mailbox. Answers from customers go to the farm's own address |
| `NEWSLETTER_DAILY_LIMIT` | `100` | Optional: most newsletter emails in 24 hours, 100 by default |
| `CALDAV_URL` | Full address of one calendar | Optional: farm calendar that receives the reservations and blocks slots |
| `CALDAV_USER`, `CALDAV_PASSWORD` | `AB12345` and an application password | Calendar credentials |
| `STAGES_DB_USER`, `STAGES_DB_PASSWORD`, `STAGES_DB_NAME` | From the Infomaniak Manager | Internship database, separate from the reservations. Write the password as it is, between single quotes if it contains `#`, `$` or spaces |
| `STAGES_DB_HOST` | `host` or `host:3306` | Optional: same server as `DATABASE_URL` by default |
| `STAGES_CV_DIR` | `/full/path/stages-cv` | Private folder for the CVs, outside the code and the web folder. Without it, an application with a CV is refused |
| `SESSION_SECRET` | Output of `openssl rand -hex 32` | Protects sessions and login codes |
| `CRON_SECRET` | Output of `openssl rand -hex 32` | Protects the scheduled task URL |

Admin passwords are not environment variables: only their hashes are stored, in the database.

### Test on a phone

Connect the phone to the same network and open the `Network` address shown by `npm run dev`, such as `http://192.168.1.20:3000`. Restart `npm run dev` after changing network. To pay from the phone, set `APP_URL` in `.env.local` to that same address and run `npm run fake:mollie`. Then use this address on the computer too, because cookies are not shared with `localhost`. A firewall must allow TCP ports 3000 and 4010 from the local network.

### Customer area

At `/mes-reservations`, customers sign in with their email and a code. They can move a booking once, up to 4 hours before, or choose a new date after a cancellation by the farm. The answer is the same for an unknown address, so nobody can check who booked.

### Tickets

Each confirmed reservation has one ticket for the whole group, except schools and childcare groups, which have an invoice. Its QR code holds the address of the reservation. Customers find it on that page and in the emails (confirmation, new date or activity, reminder), with a PDF.

The farm scans it at the top of `/admin`. A ticket of the day records the arrival at once, and a second scan says when it was used. A ticket for another day needs a confirmation. The page of a reservation can also record or erase an arrival. A new date chosen by the farm makes the ticket valid again. An ordinary QR code app only opens the customer's page and never records anything.

Browsers only open the camera on HTTPS or `localhost`: the `http://192.168…` address of the development server cannot scan. `tailscale serve 3000` gives a private HTTPS address.

### Birthday invitations

After booking a birthday, customers fill in their invitations at `/reservation/<id>/invitations`, from their reservation or from the email. They choose one of four styles and get a PDF with two A5 cards on each A4 sheet, printed on both sides. The date, time and programme come from the reservation. What customers type only serves to create the PDF: it is neither stored nor logged.

The farm changes the texts and the gallery in `/admin/invitations`. Only activities with `offers_invitations` have invitations.

### Vouchers

Customers buy a voucher for an activity at `/bons/offrir`, and use its code at `/bons`. The farm creates others in `/admin/bons`: activity vouchers, or discounts in CHF.

- A voucher works once. The customer pays any extra online, and gets nothing back when the booking costs less.
- An activity voucher guarantees its formula: a later price increase costs nothing.
- The state "used" is never stored: it comes from the reservation that refers to the voucher. An expired hold therefore gives it back.
- When a reservation is cancelled for good, the admin chooses whether the voucher works again.
- To change the activity, the customer contacts the farm. The reservation page of the panel only offers activities of the same value.
- A voucher bought in Mollie's test mode is refused in live mode. Discounts and vouchers created in the panel are not: disable the ones made for tests before going live.

### Saturday mornings

Several families share the activity `/samedi-matin`, from 9:30 to 11:30 on the Saturdays chosen in `/admin/samedis`. The times are fixed in `lib/booking/sessions.ts`.

- **Morning:** no other activity starts before 13:30 on these dates, even when nobody booked or when the page is hidden. Their calendars say so, with the free seats.
- **Price:** CHF 40 for each of the first two children, 30 for the third, 20 from the fourth. Two adults per family are free with at least one child of 1 year or more, the others pay CHF 40. A group has 7 paying people at most.
- **Seats:** 20 per Saturday. Free adults take a seat, babies do not. No form of the site asks for babies. Unfinished bookings keep their seats until they expire.
- **Adding a date:** refused while another activity is booked before 13:30. A date with families cannot be removed: cancel it first in `/admin/annulation`.
- **Closed days and blocks:** one that overlaps the session stops its bookings, including an event added by hand in the online calendar.
- **Admin:** a ticked box accepts more people than the seats, or a larger group with a typed price.

### Schools and childcare groups

`/excursion-scolaire` and `/garderie` are for organisations. Their `audience` in the `activities` table changes the form, the payment and the section of the home page.

- **Booking:** two numbers instead of age bands, 30 children at most, 7 days of notice, and a limited number of programme choices. The organisation and the address of the invoice are required.
- **Payment:** none online. The reservation is confirmed at once, and the invoice leaves by email with a Swiss QR bill. It is due 30 days after the visit at the latest, or 10 days after a correction made later.
- **Before publishing:** type the IBAN in `/admin/reglages`. A QR-IBAN is refused, since the references use the ISO 11649 format.
- **Corrections:** on the page of the reservation, the farm changes the number of people, or adds a line such as a snack or a discount. An invoice never changes: a new one replaces it, with its own number. Moving the visit does the same.
- **Following the payments:** the site cannot see bank transfers, so the farm marks each invoice as paid. An overdue one appears in "À traiter", and the farm gets an email. After 10 days, the customer gets one reminder.
- **Moves and cancellations:** through the farm only. When it cancels, it chooses whether the invoice stays due.
- **Limit:** 5 unpaid visits to come per customer. Vouchers are refused.
- **Support of L'école à la ferme:** see below.
- **Special hours:** a period for the whole farm also replaces the hours of these activities. Add a period of the same length for them alone to keep them open.

### Sheets of "L'école à la ferme"

A school can ask for this support when it books. The code is in `lib/school/`, the amounts and starting texts in `/admin/reglages`.

- **Price:** a day (4 h or more) costs the class 10 CHF per pupil, for 20 pupils at least, and the canton pays the farm 300 CHF. Without an amount for the canton, the support is not offered for that length: this is the case of half a day until the farm types it.
- **Answer of the farm:** the visit is confirmed at once, but the invoice waits. The request is in the notification email and in "À traiter", and the farm gets one reminder after 3 days. Accepting sends the reduced invoice with the preparation sheet, refusing sends the usual invoice. The answer can change until the invoice is paid.
- **Statement:** the recurring task sends it the day after the visit, from 8:00. The teacher fills it in by hand, and the farm adds the signed copy on the page of the reservation.
- **Changes:** a move or a correction sends the corrected sheet with the new invoice.
- **Copies:** every sheet is kept in the `school_documents` table as it was sent, for 10 years after the visit, so the database backups include them. A sheet that could not leave is not kept.
- **Logo:** put the official one in `assets/school/logo.png`. Until then, the name is written as text.

### Farm calendar

Each confirmed reservation is copied to an online calendar over CalDAV, with the customer's details. A move updates the event, a cancellation removes it. The copy happens right after each change, and the recurring task repeats what failed.

1. In Infomaniak Calendar, create a calendar only for the reservations, such as "Réservations".
2. Get its full CalDAV address, the user name (such as `AB12345`) and, with two-factor authentication, an application password. See [Infomaniak's guide](https://www.infomaniak.com/fr/support/faq/2046/synchroniser-contacts-calendriers-thunderbird-app-desktop-en-carddavcaldav).
3. Set the three `CALDAV_` variables, run `npm run calendar:check`, then restart the application.

Upcoming reservations are added at the next run of the recurring task. Then add the same Infomaniak calendar to Thunderbird or a phone.

An event added by hand in this calendar blocks the site for every activity:

- An event with times blocks that period, plus the usual margin before and after.
- An all-day event closes the day to customers. The admin can still add a reservation.
- Repeated events work. An event marked as "available" blocks too, a cancelled one does not.

The recurring task reads the calendar over the next 13 months, and **Synchroniser maintenant** in `/admin/agenda` does it at once. When an event overlaps a confirmed reservation, the reservation stays valid and `MAIL_FROM` receives one email. If the calendar cannot be read, the known blocks stay active.

Reservations only go one way: changing or deleting a copied event does not change the reservation. Use the admin panel.

### Newsletter

Customers subscribe with the optional box of a booking, or at `/newsletter`, linked in the footer. That page asks for an email and a code, and also accepts people who never booked. Every newsletter contains a signed unsubscribe link. Changing `SESSION_SECRET` breaks the links of newsletters already sent.

The recurring task sends 25 newsletter emails at most per run, and `NEWSLETTER_DAILY_LIMIT` in 24 hours. Infomaniak limits each mailbox, depending on the mail plan ([limits](https://www.infomaniak.com/fr/support/faq/2065/comprendre-les-limites-de-mails-sortants)). Confirmations and login codes use the same mailbox, so keep a margin. A failed email is tried 3 times.

### Internships

Candidates apply at `/stages`, in 5 steps. The rules in `lib/stages/validation.ts` run in the browser and again on the server. The farm receives a notification at `MAIL_FROM` and the candidate a confirmation.

Applications live in their own database, which the former site `stages.fermelesbiolles.ch` also used. If it is down, `/stages` shows the farm's contact details and the reservations keep working. `npm run db:migrate` updates both databases, and leaves out the internships when no `STAGES_DB_` variable is set.

CVs are files in `STAGES_CV_DIR`, and only the admin can download them. The database holds their names only.

The recurring task erases applications for good, with their CVs: 6 months after a refusal, 6 months after the end of the requested period without an answer, and 12 months after the end of an accepted internship. The delays are in `lib/stages/retention.ts`, and `/conditions` shows them. Refusals made before this rule count from the day of the migration.

### Limits against abuse

| Limit | Per visitor | Per email address |
| --- | --- | --- |
| Login codes | 10 per hour | 1 per minute, 5 per hour, counted apart for customers and admins |
| Wrong admin passwords | 20 per hour | 10 in 15 minutes |
| Held slots | 3 at once, 10 per hour | |
| Unpaid visits of a school or a childcare group | | 5 to come |
| Internship applications | 5 per hour | |

A visitor is recognised by the last address of the `X-Forwarded-For` header, written by the hosting proxy. Only a keyed hash is stored, and the recurring task erases it after 24 hours. Without a public address, as in local development, the limits per visitor do not apply.

### Admin panel

Set `ADMIN_EMAIL`, choose its password with `npm run admin:set-password`, then open `/admin`. Each login asks for the address, the password and a code sent by email.

- **Session:** it ends when the browser closes, and after 12 hours at most. With "Rester connecté", it lasts 7 days. Some browsers keep the session when they restore their tabs.
- **Accounts:** only the main account can open `/admin/comptes`, where it creates and deletes the others. It chooses a temporary password and passes it on, since the site sends no message. The new admin must replace it at the first login.
- **Forgotten password:** the main account gives a new temporary one. For the main account itself, run the command again.
- **Block:** 10 wrong passwords block the address for 15 minutes, known or not, without affecting the others. Open sessions keep working. A new password removes the block.
- **Changing `ADMIN_EMAIL`:** restart the application. The former main account loses its access at once. The new address becomes the main account, after the command if it has no account yet.
- **Mail server down:** nobody can open a new admin session, but open ones keep working. There is no way around the code.


- **Réservations** (`/admin`): latest visit first, 20 per page. "À venir" starts with the next visit. Green is coming, yellow is not paid yet, blue needs an action, red is cancelled and grey is past. A past visit still unpaid stays yellow. The other lists use the same colours, defined in `components/status-badge.tsx`.
- **Invitations** (`/admin/invitations`): every text of the birthday invitations, and the photos offered to customers. A photo linked to a choice of the programme comes first when it is booked.
- **Activités** (`/admin/activites`): texts, address, photo, prices, durations, accepted ages, required adults, programme and own hours of each activity. With a programme, a grid sets the choices that fit together in each duration, the text and the gift of the formula, the long choices that count for two, and the choices of the evening. Each choice has a description and a photo, which customers open with the information button. A new page such as `/traite` stays hidden until it has a rate and is published. An activity that has reservations can be hidden, not deleted.
- **Agenda** (`/admin/agenda`): events of the online calendar, blocked slots, closed days and special hours. Special hours replace a whole week between two dates, for every activity or only some. When two periods overlap, the shortest wins.
- **Samedis matin** (`/admin/samedis`): dates of the shared activity, a note for customers such as "Avec les poussins", and the seats taken. Prices and limits are on the page of the activity.
- **Annulation** (`/admin/annulation`): blocks a period, for example when the farmer is ill, and lets the ticked customers choose another date within 12 months. The site sends no email: a button opens the mail app of the device with the text ready and the customers in Bcc.
- **Stages** (`/admin/stages`): internship applications, CVs, notes and status. Accepting one that overlaps another period asks for a second confirmation. Accepting or refusing sends no email: a button opens the mail app with the template ready. `/admin/stages/periodes` blocks periods for internships only, with a label that everyone can see, `/admin/stages/questions` edits, adds, orders and deletes the questions of the form, and `/admin/stages/modeles` edits the templates. Each application keeps the questions as the candidate read them.
- **Newsletter** (`/admin/newsletter`): drafts with a text, a photo and a button, preview, test and sending to subscribers.
- **Bannissements** (`/admin/bannissements`): people refused for online reservations and internship applications. The same name, email or phone is enough; case, accents, word order and the phone format do not matter. Leave a common name empty, since a namesake would be refused too. The message they read can be edited. Buying a voucher, moving a reservation and signing in stay possible, and upcoming reservations stay valid: the page lists them. In the panel, a ticked box allows a reservation anyway.
- **Réglages** (`/admin/reglages`): text of the cancellation email, usual hours, booking and move deadlines, margin between bookings, hold time and account of the invoices. Keep the terms in line with these delays.

Uploaded photos are resized, stripped of their metadata and stored in the database, so its backups include them. When adding a page folder under `app/`, add its name to `RESERVED_SLUGS` in `lib/admin/activities.ts`: a test checks it.

### Test mode

With a `test_` key, no money moves. A banner on every page and `[TEST]` in emails say so.

Two ways to test payments locally:

- **Fake server (default):** run `npm run fake:mollie` next to `npm run dev`. Its payment page lets you pay, refuse, cancel or expire. It accepts any key that starts with `test_`.
- **Mollie's real test mode:** put your own `test_` key in `.env.local` and remove `MOLLIE_API_URL`. Mollie cannot call `localhost`, so the webhook is left out and the result is read when the customer comes back to the site.

## Deploying to Infomaniak

### 1. Create the site

1. In the Infomaniak Manager, open the web hosting, then **Ajouter** > **Node.js**.
2. Choose an LTS version of Node.js, 22.18 or later.
3. Assign the subdomain `reservations.fermelesbiolles.ch`.
4. Choose the custom method and import the code from Git, SSH, SFTP or a ZIP archive.
5. Enable the SSL certificate.

### 2. Create the database and mailbox _(planned)_

1. Create a MariaDB database and a user limited to that database, with the read, write and admin rights: `npm run db:migrate` creates and alters tables.
2. Create the `noreply@fermelesbiolles.ch` mailbox.
3. Check that SPF and DKIM are active for the domain, otherwise emails may land in spam.

### 3. Add the configuration _(planned)_

Create `.env.production` next to `package.json` over SSH or SFTP, then restrict its access:

```bash
chmod 600 .env.production
```

Start with a Mollie `test_` key.

### 4. Set the commands

In the site's advanced settings, **Node.js** tab:

| Setting | Value |
| --- | --- |
| Execution folder | Folder that contains `package.json` |
| Build command | `rm -rf .next && npm ci --include=dev && npm run build` |
| Start command | `npm start` |
| Port | The one assigned by the Manager, passed to the app as `PORT` |

`--include=dev` is needed because the build uses Tailwind CSS and TypeScript, which are development dependencies.

`rm -rf .next` avoids mixing two builds. `npm run build` ends with a check of the files that each page needs, and fails when one is missing.

Stop the application, run the build, then start it from the dashboard.

If a page is empty and the logs say `The client reference manifest for route … does not exist`, files are missing from the build. Run `npm run build:check` over SSH to list them, check the free disk space, then build again.

### 5. Initialise the data _(planned)_

Over SSH, in the execution folder:

```bash
npm run db:migrate
npm run admin:set-password
```

The second command needs `ADMIN_EMAIL`. Until it has run, nobody can open the admin panel. This also applies when updating a version that had one shared password.

### 6. Schedule the recurring task

In the Manager, open **Outils avancés** > **Planificateur de tâches** and call this URL every 15 minutes, the minimum on shared hosting:

```text
https://reservations.fermelesbiolles.ch/api/cron?token=<CRON_SECRET>
```

It checks payments whose webhook was lost and sends missing confirmations. It also sends each customer a reminder 48 hours before the activity, except when they booked or moved it later than that, and the sheets of the supported schools. Newsletters leave last. It also deletes expired sessions, login codes after 1 hour, unpaid reservations and vouchers after 30 days, the comments of reservations 12 months after the activity, also in the farm calendar, and the sheets of the schools after 10 years. Slot availability does not depend on it: expired holds are ignored on each request.

### 7. Check, then go live _(planned)_

1. In test mode, try a successful, a failed and an abandoned payment, then a move and an admin refund. Buy a voucher and use it.
2. Check that the confirmation and reminder emails arrive.
3. Hold a slot from two different networks, such as Wi-Fi and mobile data. `SELECT COUNT(DISTINCT visitor_hash) FROM reservations` must return 2. With 1, all visitors share the same limits: do not go live. With 0, the limits do not apply.
4. Complete the launch checklist in [`docs/TODO.md`](docs/TODO.md).
5. Replace the Mollie key with the `live_` key and restart the application.
6. Make one real booking, then refund it.

## Updating

1. Back up both databases and the CV folder.
2. Set the build command to `git pull && rm -rf .next && npm ci --include=dev && npm run build` if the site was imported from Git, or upload the new files.
3. Stop the application, then run the build from the Manager.
4. Run `npm run db:migrate`.
5. Start the application and check the logs.

To roll back, check out the previous commit, rebuild and restart. Restore the backup only if a migration must be undone: it also erases bookings made since the backup.

## Backups _(planned)_

```bash
mariadb-dump --single-transaction -h <host> -u <user> -p <database> > backup.sql
```

Run it for both databases, `reservation` and `stages`, and copy the `STAGES_CV_DIR` folder: the CVs are not in the database.

Backups contain customer and candidate data. Store them outside the web folder, restrict access and test a restore before launch.

## Troubleshooting

| Problem | Check |
| --- | --- |
| The site does not start | Runtime console, Node.js version, and that the app uses the assigned port |
| The build cannot find Tailwind CSS | `--include=dev` is present in the build command |
| `Payment could not start` with `ECONNREFUSED 127.0.0.1:4010` in development | Start the fake server with `npm run fake:mollie` |
| Payments stay pending | `APP_URL` is public and uses HTTPS, the logs show no webhook error, and the recurring task runs |
| "Le compte principal n'est pas configuré" on `/admin/connexion` | `ADMIN_EMAIL` is set to a complete address, then restart the application |
| Emails do not arrive _(planned)_ | SMTP credentials, SPF, DKIM and the spam folder |

## References

- [Infomaniak: create a Node.js site](https://www.infomaniak.com/fr/support/faq/2537/creer-un-site-nodejs-chez-infomaniak)
- [Infomaniak: configure a Node.js site](https://www.infomaniak.com/fr/support/faq/2535/web-hosting-nodejs-modify-a-sites-configuration-in-manager)
- [Infomaniak: task scheduler](https://www.infomaniak.com/en/support/faq/2161/schedule-tasks-on-your-web-hosting)
- [Mollie: testing](https://docs.mollie.com/docs/testing)

## License

Copyright © 2026 Théo Laederach. All rights reserved.

The code is public for reference only. The name, logo, texts and photos belong to Ferme Les Biolles.
