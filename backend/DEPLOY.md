# Putting Nestnbest online

This is the checklist for the day the site goes on the internet. It does not depend on which
hosting company is used. Work through it from top to bottom.

The whole site runs as **one program** (the `backend` folder). After the website is built, that
program also serves the website pages, so there is only one thing to host.

## 1. What is needed before starting

| Needed | Who provides it | Notes |
| --- | --- | --- |
| A domain name | The company | For example `nestnbest.com` |
| A server or hosting plan that runs Node.js 20 or newer | The company | It must give the site an `https://` address |
| A PostgreSQL database (version 14 or newer) | The company | Often part of the hosting plan |
| An email service with SMTP details | The company | Host, port, login, password, sender address |
| A place for photos that survives updates | Hosting | A normal disk folder is enough to start |

Never send passwords, database addresses or email passwords in chat or email. They are typed
only into the `.env` file on the server, or into the hosting company's "environment variables" page.

## 2. First installation

Run these on the server, in this order.

```bash
# 1. Get the code
git clone https://github.com/carenestnbest/Nestnbest.git
cd Nestnbest

# 2. Build the website pages
cd frontend
npm ci
npm run build

# 3. Install the server
cd ../backend
npm ci --omit=dev

# 4. Settings: copy the template, then fill in every <...> value
cp .env.production.example .env
nano .env

# 5. Create the database tables
npm run migrate

# 6. Check that nothing is missing
npm run check-live

# 7. Start the site
npm start
```

Then make the first admin. Open the site in a browser and **sign up** with the admin's own email
like any other user. After that, on the server (in a second window):

```bash
cd Nestnbest/backend
npm run make-admin -- person@your-domain.com
```

`npm run check-live` prints a list. Every **FAIL** line must be fixed before real visitors arrive.
**WARN** lines are things to look at. It never prints a password.

On a hosting platform with a dashboard instead of a command line (Render, Railway and similar),
the same things are entered as: build command `cd frontend && npm ci && npm run build && cd ../backend && npm ci --omit=dev`,
start command `cd backend && npm run migrate && npm start`, and the values of `.env.production.example`
as environment variables.

### Keeping it running

`npm start` stops when the window closes. On your own server, use a process manager so the site
restarts by itself:

```bash
npm install -g pm2
pm2 start "npm start" --name nestnbest --cwd /path/to/Nestnbest/backend
pm2 save
pm2 startup
```

### The https address

The site must be reached over `https://`. The login cookie is only sent over a secure address,
so over plain `http://` nobody can stay logged in. Hosting platforms do this by themselves. On
your own server, put Caddy or Nginx in front of the program and let it get a free certificate.
The program listens on the port in `PORT` (5000).

## 3. Check the live site

Do these on the real address, in a normal browser.

1. The home page opens, and the address bar shows the padlock.
2. Register a new account. The verification email arrives, with the Nestnbest header.
3. Log in as the admin. Turn on **two-step login** in Account → Profile and keep the backup codes.
4. Post a listing with photos as an owner, approve it as the admin, and find it in the search.
5. As a buyer, send an enquiry. The owner receives the email, and it appears in Dashboard → Leads.
6. Use "Forgot Password?". The reset email arrives and the link works.
7. Open `https://your-domain/sitemap.xml` and `https://your-domain/robots.txt`. Both show text.
8. Open a wrong address such as `https://your-domain/abc`. The "not found" page appears.
9. Open the site on a phone.

Then repeat the full test list from the launch plan on the live address.

## 4. Before real users arrive

- Delete every test account and test listing (Admin → Users and Admin → Listings), or start with an empty database.
- Check the company facts on the site: phone, email, address, RERA number, social links.
- Read the Privacy, Terms and Help pages once more. The legal pages need a lawyer's check.
- Set up the city list and localities in Admin → Cities.
- Add the real listings and publish at least one blog article.
- Submit `https://your-domain/sitemap.xml` in Google Search Console.

## 5. Backups

The database holds users, listings, leads and everything else. Photos are files in the uploads folder. Project brochures are files in the `private` folder beside it (`backend/private`, or `PRIVATE_DIR`). The web server must never give out the `private` folder directly: brochures are handed over only by the backend, after sign-in.
Both need copies kept **somewhere other than the server itself**.

```bash
cd backend
npm run backup
```

This saves a compressed copy of the database in `backend/backups` and keeps the newest 14.
It needs PostgreSQL's `pg_dump` program on the server. Many hosted databases also make their own
daily backups; switch that on as well.

To run it every night at 2 am on a Linux server:

```bash
crontab -e
# add this line:
0 2 * * * cd /path/to/Nestnbest/backend && npm run -s backup >> backups/backup.log 2>&1
```

Copy the `backend/backups` folder, the uploads folder and the `private` folder to another place regularly (another
server, or cloud storage). A backup that sits only on the same disk is lost together with it.

### Bringing a backup back

First, a test that changes nothing. It loads the newest backup into a separate test database and prints how many
accounts, listings, photos and leads arrived, beside what the website has now:

```bash
npm run restore
```

Do this once before launch, and again every few weeks: a backup that was never restored is only a hope.

To go back to a backup for real (after data was lost or damaged):

```bash
npm run restore -- backups/nestnbest-2027-01-05-02-00-00.sql.gz --into nestnbest_restored
```

This makes a new database called `nestnbest_restored` and fills it. It never writes into the database the website is
using. When the printed numbers look right, change `DATABASE_URL` in `.env` so it ends with `/nestnbest_restored`, and
restart the website. Put the copy of the uploads folder and the `private` folder back too: photos are files.

The command needs PostgreSQL's `psql` program and a database login that may create a database. On hosting where the
database login cannot do that, make an empty database in the hosting panel and load the backup by hand:

```bash
gunzip -c backups/nestnbest-2027-01-05-02-00-00.sql.gz | psql "postgres://user:password@host:5432/the_empty_database"
```

## 6. Installing a new version later

```bash
cd Nestnbest
git pull
cd frontend && npm ci && npm run build
cd ../backend && npm ci --omit=dev
npm run backup
npm run migrate
pm2 restart nestnbest
npm run check-live
```

Take the backup **before** `npm run migrate`, so there is a way back if something goes wrong.

## 7. If something goes wrong

| What you see | Likely reason |
| --- | --- |
| The site does not open at all | The program is not running (`pm2 status`), or the domain does not point to the server yet |
| Pages open but nobody can log in | The address is `http://` instead of `https://`, or `APP_URL` / `CLIENT_URLS` do not match the real address |
| "bad_origin" errors when saving anything | Neither `APP_URL` nor `CLIENT_URLS` contains the exact address in the browser's address bar |
| No emails arrive | SMTP values are wrong; `npm run check-live` tests the email login |
| Photos disappear after an update | `UPLOAD_DIR` points inside a folder that the update replaces |
| An admin lost their phone and backup codes | Another admin: Admin → Users → Reset. Otherwise `npm run two-step-off -- person@your-domain.com` |

`https://your-domain/api/health` answers `{"status":"ok"}` while the program and the database are both working.
