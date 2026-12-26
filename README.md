# Ferme Les Biolles: booking site

Online booking and payment for the activities of [Ferme Les Biolles](https://www.fermelesbiolles.ch), served from `reservation.fermelesbiolles.ch`. The interface is in French.

> **Status: in development.** Visitors can choose an activity, a group and a slot, hold it for 15 minutes and verify their email with a code. Payments, confirmation emails and the admin panel do not exist yet. Everything marked _(planned)_ describes the agreed target and does not work today. Remove each mark when the feature lands.

Related documents:

- [`docs/TODO.md`](docs/TODO.md): launch checklist and features postponed after V1
- [`docs/legal.md`](docs/legal.md): draft terms and privacy policy, to be validated by the farm

## Stack

| Part | Choice |
| --- | --- |
| Application | Next.js 16, React 19, TypeScript, Tailwind CSS 4 |
| Database | MariaDB |
| Payments | Mollie: cards, then TWINT _(planned)_ |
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
| `npm run db:migrate` | Apply database migrations |
| `npm run admin:set-password` | Set the admin panel password _(planned)_ |

### Local database and mailbox

Requires Docker.

```bash
cp .env.example .env.local
docker compose up -d --wait
npm run db:migrate
npm test
```

No email is really sent during development: read them on <http://localhost:8025>.

The tests erase `reservation_test`, never the development database. `docker compose down` stops the database and keeps its data.

### Code layout

| Path | Content |
| --- | --- |
| `app/`, `components/` | Pages, booking form and availability API |
| `db/migrations/` | SQL files, applied once in name order. Never edit one that has been deployed |
| `lib/auth/` | Login codes and sessions |
| `lib/mail/` | Email content and sending |
| `lib/booking/` | Prices, available slots, holds, payment states and moves |
| `lib/db/` | Database connection and migrations |
| `tests/` | Unit tests, and booking tests against MariaDB |

## Configuration

Use `.env.local` for development and `.env.production` on the server. Git ignores both. Never commit a real key. `MOLLIE_API_KEY`, `MAIL_NOTIFY` and `CRON_SECRET` are _(planned)_.

| Variable | Example | Purpose |
| --- | --- | --- |
| `APP_URL` | `https://reservation.fermelesbiolles.ch` | Public URL, used in emails and Mollie callbacks |
| `DATABASE_URL` | `mysql://user:password@host:3306/reservation` | MariaDB connection. URL-encode special characters in the password |
| `MOLLIE_API_KEY` | `test_...` or `live_...` | The prefix selects test or live mode |
| `SMTP_HOST`, `SMTP_PORT` | From the Infomaniak Manager | Mail server |
| `SMTP_USER`, `SMTP_PASSWORD` | `reservation@fermelesbiolles.ch` | Mailbox credentials |
| `MAIL_FROM` | `reservation@fermelesbiolles.ch` | Sender address |
| `MAIL_NOTIFY` | Farm mailbox | Receives booking notifications |
| `SESSION_SECRET` | Output of `openssl rand -hex 32` | Protects sessions and login codes |
| `CRON_SECRET` | Output of `openssl rand -hex 32` | Protects the scheduled task URL |

The admin password is not an environment variable: only its hash is stored, in the database.

### Test mode _(planned)_

With a `test_` key, no money moves and a banner on every page says that the site is in test mode. Mollie calls the webhook in test mode too, so the site needs a public URL. Use a staging deployment or a tunnel to receive webhooks during development.

## Deploying to Infomaniak

### 1. Create the site

1. In the Infomaniak Manager, open the web hosting, then **Ajouter** > **Node.js**.
2. Choose an LTS version of Node.js, 22.18 or later.
3. Assign the subdomain `reservation.fermelesbiolles.ch`.
4. Choose the custom method and import the code from Git, SSH, SFTP or a ZIP archive.
5. Enable the SSL certificate.

### 2. Create the database and mailbox _(planned)_

1. Create a MariaDB database and a user limited to that database.
2. Create the `reservation@fermelesbiolles.ch` mailbox.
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
| Build command | `npm ci --include=dev && npm run build` |
| Start command | `npm start` |
| Port | The one assigned by the Manager, passed to the app as `PORT` |

`--include=dev` is needed because the build uses Tailwind CSS and TypeScript, which are development dependencies.

Run the build, then start the application from the dashboard.

### 5. Initialise the data _(planned)_

Over SSH, in the execution folder:

```bash
npm run db:migrate
npm run admin:set-password
```

### 6. Schedule the recurring task _(planned)_

In the Manager, open **Outils avancés** > **Planificateur de tâches** and call this URL every 15 minutes, the minimum on shared hosting:

```text
https://reservation.fermelesbiolles.ch/api/cron?token=<CRON_SECRET>
```

It sends the 48-hour reminders and cleans up expired data. Slot availability does not depend on it: expired holds are ignored on each request.

### 7. Check, then go live _(planned)_

1. In test mode, try a successful, a failed and an abandoned payment, then a move and an admin refund.
2. Check that the confirmation and reminder emails arrive.
3. Complete the launch checklist in [`docs/TODO.md`](docs/TODO.md).
4. Replace the Mollie key with the `live_` key and restart the application.
5. Make one real booking, then refund it.

## Updating

1. Back up the database.
2. Set the build command to `git pull && npm ci --include=dev && npm run build` if the site was imported from Git, or upload the new files.
3. Run the build from the Manager.
4. Run `npm run db:migrate`.
5. Restart the application and check the logs.

To roll back, check out the previous commit, rebuild and restart. Restore the backup only if a migration must be undone: it also erases bookings made since the backup.

## Backups _(planned)_

```bash
mariadb-dump --single-transaction -h <host> -u <user> -p <database> > backup.sql
```

Backups contain customer data. Store them outside the web folder, restrict access and test a restore before launch.

## Troubleshooting

| Problem | Check |
| --- | --- |
| The site does not start | Runtime console, Node.js version, and that the app uses the assigned port |
| The build cannot find Tailwind CSS | `--include=dev` is present in the build command |
| Payments stay pending _(planned)_ | `APP_URL` is public and uses HTTPS, and the webhook appears in the logs |
| Emails do not arrive _(planned)_ | SMTP credentials, SPF, DKIM and the spam folder |

## References

- [Infomaniak: create a Node.js site](https://www.infomaniak.com/fr/support/faq/2537/creer-un-site-nodejs-chez-infomaniak)
- [Infomaniak: configure a Node.js site](https://www.infomaniak.com/fr/support/faq/2535/web-hosting-nodejs-modify-a-sites-configuration-in-manager)
- [Infomaniak: task scheduler](https://www.infomaniak.com/en/support/faq/2161/schedule-tasks-on-your-web-hosting)
- [Mollie: testing](https://docs.mollie.com/docs/testing)
