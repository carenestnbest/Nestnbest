# Nestnbest backend

Node.js + Express + PostgreSQL API for the Nestnbest website.

## What you need

- Node.js 20 or newer
- PostgreSQL 14 or newer (installed locally, or a free hosted database such as Neon or Supabase)

## First-time setup (PowerShell)

```powershell
cd backend
npm install
Copy-Item .env.example .env
```

Open `.env` and set:

- `DATABASE_URL` — your PostgreSQL connection string
- `JWT_SECRET` — a long random string. Generate one with:
  `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

Create the database (skip this if you use a hosted database):

```powershell
psql -U postgres -c "CREATE DATABASE nestnbest"
```

Create the tables:

```powershell
npm run migrate
```

## Run

```powershell
npm run dev
```

The API runs on http://localhost:5000. Check it at http://localhost:5000/api/health.

Run the website in a second PowerShell window:

```powershell
cd frontend
npm install
npm run dev
```

The website (http://localhost:5173) forwards every `/api` call to the backend.

## Testing OTP without SMS or email

With `OTP_DEV_MODE=true` (the default in development) every verification code and
password reset link is printed in the backend window, and also in the browser
console (F12). No message is really sent until an email (SMTP) and SMS provider are
configured. Dev mode is always off when `NODE_ENV=production`.

## API (feature 1: accounts and login)

| Method | Route | What it does |
| --- | --- | --- |
| GET | `/api/health` | Server and database check |
| POST | `/api/auth/otp/send` | Send a 6-digit code by email, SMS or WhatsApp |
| POST | `/api/auth/otp/verify` | Check a code |
| POST | `/api/auth/register` | Create an account (buyer, owner, builder, consultant) and sign in |
| POST | `/api/auth/login` | Sign in with email and password |
| POST | `/api/auth/logout` | Sign out |
| GET | `/api/auth/me` | The signed-in user |
| POST | `/api/auth/forgot-password` | Email a password reset link |
| POST | `/api/auth/reset-password` | Set a new password using the link |

The login session is kept in an httpOnly cookie, so browser JavaScript cannot read it.

## API (feature 2: post property)

Only owners, builders and consultants can post. A new listing is saved as "in review"
and is hidden from the public until it is approved.

| Method | Route | What it does |
| --- | --- | --- |
| POST | `/api/properties` | Create a listing (send `saveAsDraft: true` to keep it as a draft) |
| GET | `/api/properties` | Public search over live listings (filters in the address, 12 per page) |
| GET | `/api/properties/cities` | Cities with live listings |
| GET | `/api/properties/experts` | Builders and consultants with live listings |
| GET | `/api/properties/:id/similar` | Up to 3 similar live listings |
| GET | `/api/properties/mine` | My listings with counts by status |
| GET | `/api/properties/:id` | One listing. Not-live listings are visible only to the owner and staff |
| PUT | `/api/properties/:id` | Edit a listing. It goes back to "in review" |
| POST | `/api/properties/:id/status` | `submit` a draft, `mark_sold` / `mark_rented` a live listing, or `relist` a closed one |
| DELETE | `/api/properties/:id` | Delete a listing and its photos |
| POST | `/api/properties/:id/images` | Upload photos (form fields: `images`, `category`) |
| DELETE | `/api/properties/:id/images/:imageId` | Delete one photo |

## API (feature 5: enquiries)

All of these need a signed-in user. One account can contact 15 new listings in 24 hours.

| Method | Route | What it does |
| --- | --- | --- |
| GET | `/api/properties/:id/contact` | What this user has already done on the listing |
| POST | `/api/properties/:id/contact` | Show the owner's phone number (`via`: `phone` or `whatsapp`) and record a lead |
| POST | `/api/properties/:id/enquiries` | Send an enquiry (`message`, optional `name` and `phone`). The owner is emailed |
| POST | `/api/properties/:id/report` | Report a listing (`reason`, optional `details`) |

Leads inbox for listers, and the website's own forms:

| Method | Route | What it does |
| --- | --- | --- |
| GET | `/api/leads` | My leads, with counts by `status` (new, contacted, visit_planned, closed, lost) |
| PATCH | `/api/leads/:id` | Change a lead's `status` or private `notes` |
| POST | `/api/contact` | Contact page or job application (public, 10 per hour per visitor) |
| POST | `/api/newsletter` | Newsletter sign-up (public) |
| GET | `/api/admin/messages` | Contact messages for the team, by `status` (new, handled, all) |
| POST | `/api/admin/messages/:id/status` | Mark a message handled or new |

Photos must be JPG, PNG or WebP, up to 5 MB each, 10 per upload and 20 per listing.
They are saved in `backend/uploads` and served from `/uploads/...`. Back this folder up;
it is not part of git. To move to cloud storage later, only `src/services/storage.js` changes.

Listing statuses: `draft`, `in_review`, `live`, `rejected`, `sold`, `rented`, `expired`.

## Admin panel (feature 3)

Staff roles cannot be chosen at sign-up. To create the first admin, sign up on the website
with the account you want, then run:

```powershell
npm run make-admin -- someone@example.com
```

Add `moderator` at the end to create a moderator instead. Sign out and in again, and the
admin panel opens at `/admin`. Moderators review listings; only admins manage users.

| Method | Route | What it does |
| --- | --- | --- |
| GET | `/api/admin/stats` | Counts of listings by status and users by role |
| GET | `/api/admin/properties` | Listings by `status` (default `in_review`), with `search` and `page` |
| GET | `/api/admin/properties/:id` | One listing with its owner and review history |
| POST | `/api/admin/properties/:id/approve` | Make a listing live |
| POST | `/api/admin/properties/:id/reject` | Reject with a `reason` the owner sees |
| GET | `/api/admin/users` | Users by `role`, with `search` and `page` (admin only) |
| POST | `/api/admin/users/:id/status` | Suspend or reactivate a user (admin only) |

Every approval, rejection and suspension is recorded in the `admin_actions` table. The owner
is emailed when a listing is approved or rejected (printed in the console until SMTP is set).

## Tests

The tests need their own empty database, because they delete all rows in it.

```powershell
psql -U postgres -c "CREATE DATABASE nestnbest_test"
$env:TEST_DATABASE_URL="postgres://postgres:YOUR_PASSWORD@localhost:5432/nestnbest_test"
npm test
```

## Folder layout

```
backend/
  src/
    server.js            starts the server
    app.js               Express app and routes
    config.js            reads .env
    db/pool.js           database connection
    db/migrate.js        runs the SQL files in db/migrations
    db/migrations/       one .sql file per database change
    routes/              API routes, one file per feature
    scripts/             command-line helpers (make-admin)
    middleware/          login check, error handling
    services/            OTP, email/SMS, tokens, photo storage
  uploads/               property photos (created automatically, not in git)
  test/                  automated tests
```

## Going live

- Set `NODE_ENV=production`, a strong `JWT_SECRET`, and `CLIENT_URLS` to the website address.
- Set the SMTP values so emails are really sent, and connect an SMS provider in `src/services/notifier.js`.
- In the frontend, set `VITE_API_URL` to the backend address.

## Buyer account (feature 6)

All need a signed-in user. Every role has an account page at `/account`.

| Method and path | What it does |
| --- | --- |
| `GET /api/me/shortlist/ids` | Ids of saved listings (fills in the hearts) |
| `GET /api/me/shortlist` | Saved listings, newest first; `available: false` once a listing is no longer live |
| `PUT /api/me/shortlist/:propertyId` | Save a live listing (up to 200) |
| `DELETE /api/me/shortlist/:propertyId` | Remove it |
| `GET /api/me/enquiries` | Listings this person contacted; never includes the lister's status or notes |
| `GET /api/me/recent` | Last 12 live listings opened while signed in |
| `DELETE /api/me/recent` | Clear that history |
| `PATCH /api/me/profile` | Change first, middle and last name |
| `POST /api/me/password` | `{ currentPassword, newPassword }` |
| `POST /api/me/delete` | `{ password }` deletes the account with its listings, photos, shortlist and enquiries; not for team accounts |

## Admin tools (feature 8)

| Method and path | Who | What it does |
| --- | --- | --- |
| `POST /api/admin/properties/:id/take-down` | admin, moderator | `{ reason }` takes a live listing off the site (it becomes rejected with the reason), emails the owner, closes its open reports |
| `POST /api/admin/properties/:id/delete` | admin | `{ reason }` deletes a listing and its photos for good, emails the owner |
| `PUT /api/properties/:id` | admin | Editing someone else's listing keeps its status and is recorded as `property.edit` |
| `GET /api/admin/reports?status=open` | admin, moderator | Reports from users, oldest first while open |
| `POST /api/admin/reports/:id/resolve` | admin, moderator | `{ action: 'dismiss' }` or `{ action: 'take_down', reason }` |
| `GET /api/meta/locations` | everyone | Active cities, launch cities first, with their localities |
| `GET /api/admin/locations` | admin | Every city, hidden ones too, with locality ids and live listing counts |
| `POST /api/admin/cities`, `PATCH /api/admin/cities/:id`, `DELETE /api/admin/cities/:id` | admin | Add, rename, mark as launch city, hide, remove |
| `POST /api/admin/cities/:id/localities`, `DELETE /api/admin/localities/:id` | admin | `{ names: [...] }` adds localities; names already there are skipped |

### Listing expiry

A live listing expires `LISTING_DAYS` (default 60) days after it was published. The server checks at start-up and
every hour, sets the status to `expired` and emails the owner. The owner renews it from the dashboard
(`POST /api/properties/:id/status` with `{ action: 'renew' }`), which makes it live again at once for another period.

## Search engines, link previews and running as one server (feature 7)

| Address | What it does |
| --- | --- |
| `GET /robots.txt` | Keeps `/api`, `/admin`, `/dashboard`, `/account`, `/post-property` and `/auth` out of search engines |
| `GET /sitemap.xml` | The fixed pages and every live listing |

When `frontend/dist` exists (built with `npm run build` in the `frontend` folder), this server also serves the
website. Each page is sent with its own title, description, canonical address and preview picture; listing pages
also carry structured data (`RealEstateListing`), and a listing that is not live answers 404. So in production only
this one server is needed:

```
cd frontend && npm run build
cd ../backend && npm start        # website and API on http://localhost:5000
```

Set `APP_URL` to the public address (for example `https://www.nestnbest.com`): the sitemap, canonical addresses and
preview pictures use it. Restart the server after every new build. During development nothing changes: run
`npm run dev` in both folders and open http://localhost:5173.

## Security rules (4 Jan check)

- **Request origin.** Any request that changes something (`POST`, `PUT`, `PATCH`, `DELETE`) is refused with 403 `bad_origin`
  when its `Origin` header is another website. Allowed origins are `CLIENT_URLS`, `APP_URL` and the server's own address.
- **Login cookie.** `httpOnly`, `secure` in production, `SameSite=Lax` (set `COOKIE_SAMESITE=none` only if the website and
  API are on different domains).
- **Password change or reset** signs out every other device (`users.sessions_valid_from`).
- **Login throttle.** 10 wrong passwords for one email in 15 minutes lock that email's login for the rest of the window,
  on top of the per-address limit. Changing the password and deleting the account are limited to 10 tries per 15 minutes.
- **Flood limit.** 1500 API requests per address per 5 minutes.
- **Posting limit.** `LISTINGS_PER_DAY` (default 20) new listings per account in 24 hours; admins are not limited.
- **Content security policy** allows scripts only from the site itself.
- `npm audit` reports 0 known vulnerabilities in both folders (28 Dec 2026).

## Visit booking (feature 9)

All need a signed-in user. Dates and times are India time; visits are between 8:00 am and 8:00 pm, from one hour ahead up to 30 days ahead.

| Method and path | Who | What it does |
| --- | --- | --- |
| `POST /api/properties/:id/visits` | buyer | `{ date: 'YYYY-MM-DD', time: 'HH:MM', note? }` asks to see a live listing. One open visit per buyer and listing; the buyer is added to the lister's leads |
| `GET /api/properties/:id/visits/mine` | buyer | This user's open visit for the listing, or `null` |
| `GET /api/visits/mine` | buyer | Visits this user asked for |
| `GET /api/visits/received` | lister | Visits on this user's listings, with `waiting` = requests not yet answered |
| `PATCH /api/visits/:id` | both | `{ action, note?, date?, time? }` |

Actions: the lister can `confirm`, `propose` (another date and time), `decline` and, after the visit time, `complete`;
the buyer can `accept` a proposed time and `cancel`. Both sides are emailed at each step. The buyer is shown the
lister's phone number only once the visit is confirmed. A confirmed visit sets the lead to "Visit planned".

## Photo processing (feature 10)

Every uploaded photo is redrawn with `sharp` before it is saved:

- the hidden camera data (GPS position, phone model, date) is removed
- it is turned upright, shrunk to at most 1920 px on its longer side, and saved as JPG
- a small copy (at most 640 px) is saved beside it as `<name>-s.jpg` for cards; the API returns it as `thumbUrl` and
  cards use it as `coverImage`
- a file that is not a real JPG, PNG or WebP image, or is damaged, is refused

Photos uploaded before this was added are cleaned with `npm run reprocess-photos` (safe to run again).

## PIN code lookup (feature 11)

`GET /api/meta/pincode/201301` returns `{ pincode, city, district, state, localities }` for the post-property form.

- PIN codes of the launch area are stored in the `pincodes` table (migration 012) and answered at once.
- Any other PIN code is asked from India Post's public service (`api.postalpincode.in`) once, with a 5-second limit,
  and then remembered in the same table.
- India Post knows districts, not cities. The district is used as the city, Delhi's districts become "Delhi", and for
  Gautam Buddha Nagar PIN codes that are not in our list the city is left empty for the owner to type.
- 400 `invalid_pincode`, 404 `pincode_not_found`, 503 `lookup_unavailable` (the form then asks the owner to type).
- To correct or add a PIN code: `INSERT INTO pincodes (pincode, city, district, state, source) VALUES (...)`.

## Saved searches and alerts (feature 12)

All need a signed-in user. A search is saved as the search page's address after the `?`, without `page` and `sort`.

| Method and path | What it does |
| --- | --- |
| `GET /api/me/searches` | Saved searches with `newCount` = live listings added since the search was last opened |
| `POST /api/me/searches` | `{ name, query }` saves a search (up to 20); the same search again only renames it |
| `PATCH /api/me/searches/:id` | `{ name?, alerts? }` |
| `POST /api/me/searches/:id/seen` | Resets `newCount` |
| `DELETE /api/me/searches/:id` | Removes it |

**Alerts.** The server checks at start-up and every hour. For each search with alerts on that was not emailed in the
last 24 hours, it emails the listings added since the last email (five titles and a link to the rest). A day with
nothing new sends nothing.

## Compare properties (feature 13)

`GET /api/properties/compare?ids=<id>,<id>,<id>` returns up to three live listings in full, in the order asked, without
contact details. It needs no login, so a comparison link (`/compare?ids=...`) can be shared. Listings that are no
longer live are left out.

## Builder projects (feature 14)

A project page groups a builder's listings. Builders, consultants and admins create projects; like listings, a project
is `in_review` until the team approves it, and editing a live project sends it back to review.

| Method and path | Who | What it does |
| --- | --- | --- |
| `GET /api/projects?city=&stage=&q=&page=` | everyone | Live projects, newest first, with `listingCount` |
| `GET /api/projects/:id` | everyone | A live project with its live listings; the lister and the team see any status |
| `GET /api/projects/mine` | lister | Own projects, plus own listings (to attach) |
| `POST /api/projects`, `PUT /api/projects/:id`, `DELETE /api/projects/:id` | lister | Create, edit (back to review), delete (listings are kept) |
| `PUT /api/projects/:id/listings` | lister | `{ propertyIds }` sets exactly which of the lister's listings belong to the project |
| `POST /api/projects/:id/images`, `DELETE /api/projects/:id/images/:imageId` | lister | Up to 12 photos, cleaned and resized like listing photos |
| `GET /api/admin/projects?status=in_review` | admin, moderator | Review queue |
| `POST /api/admin/projects/:id/decision` | admin, moderator | `{ action: 'approve' }`, or `{ action: 'reject' \| 'take_down', reason }` |

Prices are stored in rupees (`price_min`, `price_max`). A listing shows `project: { id, name }` once its project is live.
Project pages are in the sitemap and get their own title, description and preview picture.

## Project enquiries and user management (29 Dec)

| Method and path | Who | What it does |
| --- | --- | --- |
| `GET /api/projects/:id/enquiry` | signed-in user | Whether this user already asked about the project |
| `POST /api/projects/:id/enquiries` | signed-in user | `{ message, name?, phone? }` creates or changes a lead for the builder. Counts toward `CONTACTS_PER_DAY` |
| `POST /api/admin/users/:id/role` | admin | `{ role }` changes a user's role at once |
| `POST /api/admin/users/:id/delete` | admin | `{ reason }` deletes a user with their listings, projects and photos |

A project lead has `project_id` set and `property_id` empty; `GET /api/leads` returns it with `project: { id, name, status }`.
An admin cannot change or delete their own account or another admin's.

## Verifying after sign-up, reminders (29 Dec)

| Method and path | What it does |
| --- | --- |
| `POST /api/me/verify/send` | `{ channel: 'email' \| 'phone' }` sends a 6-digit code to the account's own email or phone |
| `POST /api/me/verify` | `{ channel, code }` marks that email or phone as verified |

**`REQUIRE_VERIFIED=true`** (off by default) makes posting a listing, creating a project, enquiring, viewing a phone
number and booking a visit answer 403 `verification_required` until the account has a verified email or phone.
Team accounts are never blocked. Switch it on only once SMTP is set, or users cannot receive their code.

**Reminders** (checked at start-up and every hour, `src/services/reminders.js`):

- three days before a live listing expires, one email to the lister per publish period
- within 24 hours before a confirmed visit, one email each to the buyer and the lister; moving the visit re-arms it

## In-app notifications (29 Dec)

Every alert that is emailed is also saved for the bell in the site header, so people see it even while real email is
not set up. `sendEmail({ ..., notify: { link, title?, body? } })` in `src/services/notifier.js` saves the notification
for the account that owns the email address. One-time codes and password reset links are never saved as notifications.

| Method and path | What it does |
| --- | --- |
| `GET /api/me/notifications?page=1` | Latest notifications (20 a page) with `unread` and `total` |
| `POST /api/me/notifications/read` | `{ ids: [...] }` or `{ all: true }`; returns the new `unread` count |

Notified events: new enquiry (listing or project), every visit step and the visit reminder, listing and project
approved / not approved / taken down / removed / expired / expiring soon, and new matches for a saved search.
Each account keeps its latest 200.


## Listing statistics (29 Dec)

- Migration `018_listing_stats.sql` adds `property_daily_views` (one row per listing per India-time day). `properties.views` is still the all-time total.
- `GET /api/properties/:id/stats` (owner of the listing, or staff) returns the last 30 days: `days[{date, views, contacts}]`, `totals {views, contacts, enquiries, phoneViews, whatsapp, visits, shortlisted, allTimeViews}` and `countedSince`.
- Daily counting starts when this update is installed, so earlier views appear only in the all-time total.

## Downloads for Excel (29 Dec)

- `GET /api/leads/export.csv?status=` — the signed-in lister's own leads.
- `GET /api/admin/users/export.csv` and `GET /api/admin/properties/export.csv` — admin role only; each download is written to `admin_actions` (`export.users`, `export.properties`).
- Files are CSV with a byte-order mark (opens in Excel), at most 5000 rows, dates in India time. Cells that start with `= + - @` get a leading apostrophe so Excel never runs them as formulas. No password data is included.

## Blog (29 Dec)

- Migration `019_blog.sql` adds `blog_posts`. Cover photos are saved under `uploads/blog/<id>/` in two sizes.
- Public: `GET /api/blog?category=&search=&page=` and `GET /api/blog/:slug` (published articles only).
- Admin panel (admin and moderator): `GET/POST /api/admin/blog`, `GET/PATCH /api/admin/blog/:id`, `POST /api/admin/blog/:id/status`, `POST /api/admin/blog/:id/cover`; `DELETE /api/admin/blog/:id` is admin only.
- An article needs a cover photo to be published. Its address (`/blog/<slug>`) is fixed once it has been published.
- Article text is plain text: `## ` starts a heading, `- ` a bullet point, an empty line a new paragraph. It is never treated as HTML.
- Published articles are in `/sitemap.xml` and get their own title, description and share image.

## Activity log (29 Dec)

- `GET /api/admin/activity?group=all|listings|projects|users|blog|downloads&page=` — admin role only. Reads `admin_actions`, newest first, with the staff member's name and the name of the listing, project, user or article (empty when it has since been deleted).
- Publishing, unpublishing and deleting a blog article are now logged too (`blog.publish`, `blog.unpublish`, `blog.delete`).

## Price-drop alerts (29 Dec)

- Migration `020_price_drops.sql` adds `properties.shown_price`: the price buyers last saw while the listing was live.
- `services/priceDrops.js` `checkPriceDrop(id)` runs when a listing is approved and when the team edits a live listing. If the price is at least 1% lower than `shown_price`, everyone who has the listing in their shortlist (except its owner) gets an email and a bell notification.
- Changing a listing between sale and rent clears `shown_price`, so a rent is never compared with a sale price.

## Area pages (29 Dec)

- Pages `/property-in/<city>` and `/property-in/<city>/<locality>` for the cities and localities in the admin panel's Cities tab.
- `GET /api/areas` (launch cities with the localities that have live listings), `GET /api/areas/:city`, `GET /api/areas/:city/:locality`.
- Counts and listings come from the same search as the search page. A locality is now matched as whole words everywhere, so "Sector 6" no longer also finds "Sector 62".
- `/sitemap.xml` lists a city or locality page only when it has a live listing; an empty one is marked noindex.

## Two-step login (29 Dec)

- Optional for every account, meant for admins and moderators. After the password, sign-in asks for a 6-digit code from an authenticator app (TOTP, RFC 6238), or one of eight one-time backup codes.
- Migration `021_two_step.sql`; new package `qrcode` (run `npm install` in `backend`).
- `POST /api/auth/login` answers `{ twoStep: true, ticket }` instead of signing in; `POST /api/auth/login/two-step { ticket, code }` finishes it. The ticket lasts 5 minutes.
- Settings: `GET /api/me/two-step`, `POST /api/me/two-step/setup`, `/enable { code }`, `/disable { password, code }`.
- The key is stored encrypted (with a key derived from `JWT_SECRET`, so changing `JWT_SECRET` means everyone sets two-step login up again); backup codes are stored as hashes. A code cannot be used twice; five wrong codes lock the second step for 15 minutes.
- Lost phone and backup codes: another admin clicks Reset in Admin → Users (`POST /api/admin/users/:id/two-step-off`, logged), or on the server run `npm run two-step-off -- person@example.com`.

## Notification settings (30 Dec)

- Migration `024_notification_settings.sql` adds `users.notifications_off` (entries like `searches.email`, `leads.bell`).
- Kinds: `leads`, `visits`, `listings`, `searches`, `prices`. `sendEmail({ notify: { kind } })` skips the email or the bell entry when the person switched it off.
- Always sent (no kind): one-time codes, password resets, and a listing or project rejected, taken down or removed by the team.
- `GET /api/me/notification-settings`, `PUT /api/me/notification-settings { off: [...] }`.

## Buyer requirements (30 Dec)

- Migration `025_requirements.sql`: `requirements` and `requirement_responses`.
- Buyer: `POST /api/requirements`, `GET /api/requirements/mine` (with the answers), `POST /api/requirements/:id/status { status }`, `DELETE /api/requirements/:id`. At most 5 open at a time; a request is shown to listers for 60 days.
- Lister (owner, builder, consultant) and staff: `GET /api/requirements?city=&for=&category=&page=` shows open requests with the buyer's first name only, never their phone or email.
- Lister: `POST /api/requirements/:id/respond { message, propertyId? }`, once per request, 20 a day. The buyer gets the message with the lister's name and phone (email and bell, kind `requirements`).
- Staff can delete any requirement.

## Branded emails (30 Dec)

- `services/emailTemplate.js` `renderEmail({ subject, text, canSwitchOff })` builds the HTML version of every email: Nestnbest header, the text as paragraphs, the first link to our own site as a button, a one-time code in large digits, and a footer.
- `sendEmail` sends both the plain text and the HTML. Everything typed by people is escaped, so it can never become HTML.
- Staff can look at samples at `/api/admin/email-preview` (made-up content).

## Going online (30 Dec)

- `DEPLOY.md` (this folder): the step-by-step checklist for putting the site on the internet, backups, updates and common problems.
- `.env.production.example`: the settings for the live server, with every value explained.
- `npm run check-live`: reads the settings and the database and prints OK / WARN / FAIL lines (production mode, secret, addresses, email login, database updates, admin accounts and two-step login, test accounts, photos folder, built website). It changes nothing and prints no secrets.
- `npm run backup`: saves a compressed copy of the database in `backend/backups` (ignored by git) and keeps the newest 14.

## Business profile (30 Dec)

- Migration `026_business_profile.sql` adds `company_name`, `about`, `rera_number`, `logo_url` to `users`.
- Builders and consultants only: `GET/PUT /api/me/business`, `POST/DELETE /api/me/business/logo`. The logo is saved under `uploads/logos/<user id>/`.
- Shown on `/api/listers/:id`, in the `lister` part of a listing, and on the home page experts. Nothing in it is checked by the team.

## Reviews of builders and consultants (30 Dec)

- Migration `027_reviews.sql`: `lister_reviews` (one per author per lister; `published` or `hidden`).
- `GET /api/listers/:id/reviews?page=` (rating, published reviews, and for the signed-in visitor `mine`, `canReview`, `whyNot`), `POST` (write or replace), `DELETE` (take back).
- Only someone with a lead with that lister may write. Authors are shown as first name and last initial.
- The rating (`{ count, average }`) is also on `/api/listers/:id`, in the `lister` part of a listing and on the home page experts.
- Staff: `GET /api/admin/reviews?status=published|hidden`, `POST /api/admin/reviews/:id/status { status }` (logged as `review.hide` / `review.show`). A hidden review cannot be rewritten by its author.
- The lister is told about a new review by email and in the bell (kind `reviews`).

## Requirement alerts and the staff screen (30 Dec)

- When a requirement is posted, up to 50 listers who have a fitting live listing (same city, kind and purpose, price up to 10% over the budget, enough bedrooms) get an email and a bell entry (kind `requests`). The message says nothing about who the buyer is.
- `GET /api/requirements` now gives each request `myMatches`: how many of the lister's own live listings fit.
- Staff: `GET /api/admin/requirements?page=` lists every requirement with the buyer's name and email and the number of answers. A deletion by staff is logged as `requirement.delete`.

## Unsubscribe link (30 Dec)

- Every email of a kind that can be switched off ends with "To stop emails like this one: <link>" (and a footer link in the HTML version). The link holds a signed pass naming one account and one kind; it has no end date and can do nothing else.
- `GET /api/unsubscribe?token=` only reads (mail programs open links to check them). `POST /api/unsubscribe { token, stop }` stops or restarts that kind of email; it adds or removes `<kind>.email` in `users.notifications_off`.
- Sent emails carry `List-Unsubscribe` and `List-Unsubscribe-Post` headers, so Gmail and Outlook can show their own Unsubscribe button. That call is let through the origin check because it comes from the mail provider.
- Page: `/unsubscribe?token=` (works without logging in, marked noindex).
