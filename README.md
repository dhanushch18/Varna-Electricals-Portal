# Varna Electricals and Plumbing: Shop Management and Billing

Billing (POS), inventory, purchases, customers, suppliers, expenses and reports. Next.js with Supabase (database, login, image storage).

## Set up (once)

1. **Create a project** at [supabase.com](https://supabase.com). Pick the region closest to the shop and save the database password.
2. **Create the database.** Supabase > SQL Editor > New query. Paste all of [supabase/setup.sql](supabase/setup.sql) and press Run. It creates the tables, security rules, functions, image buckets and the 11 starting categories. It adds no sample products, customers or bills.
3. **Add the owner.** Authentication > Users > Add user > Create new user (tick "Auto confirm").
4. **Make the owner an admin.** In the SQL Editor run [supabase/scripts/make_first_admin.sql](supabase/scripts/make_first_admin.sql) after changing the email in it. The result should list that email with role `admin`, active `true`.
5. **Turn off public sign-up.** Authentication > Sign In / Providers > turn off "Allow new users to sign up". (A self-registered account can see nothing until an admin activates it, but there is no reason to allow it.)
6. **Password reset links.** Authentication > URL Configuration: set Site URL to the app address and add `http://localhost:3000/reset-password` (and the live `/reset-password` address) to Redirect URLs.
7. **Add the keys.** Copy `.env.example` to `.env.local` and fill it from Project Settings > API.

```
npm install
npm run dev        # http://localhost:3000
```

Restart `npm run dev` after editing `.env.local`.

**The service role key** can do anything in the database. Keep it only in `.env.local` and in Vercel's environment variables. It is used by one server route, to create users and set passwords.

## First use

1. Settings: address, phone, logo, currency, tax percentage, receipt size.
2. Add suppliers, then products (one by one, or Products > Import).
3. User Management: add the cashiers.

## Using it

- **Billing keys:** F2 search, Enter add (a USB barcode scanner works as is), F4 customer, F9 pay, then Enter or F9 to complete.
- **Bulk import:** `.csv` or `.xlsx` with a header row: `name, sku, barcode, category, brand, unit, purchasePrice, sellingPrice, stock, minStock, description`. `name` and `sku` are required. An existing SKU is updated; its stock is not changed. One bad row cancels the whole import.
- **Photos:** resized to at most 800 px and compressed to about 80 KB before upload. The buckets refuse files over 200 KB.

## Rules enforced by the database

- A repeated submit cannot create a second bill or reduce stock twice.
- Stock cannot go below zero unless enabled in Settings.
- Editing or cancelling a bill puts the old stock back first.
- Refunds reduce any unpaid amount first; damaged items are not restocked.
- Purchases add stock only when marked received, and update the average cost.
- Cashiers cannot read costs, purchases or expenses, change prices or settings, or edit or cancel bills.

## Limits worth knowing

- The app needs an internet connection; it does not bill offline.
- The app loads the shop's records at sign-in and reloads them after each change. This suits a single shop now; after many thousands of bills it will slow down and should be changed to load by date range.
- Stock history on screen covers the latest 3,000 movements. The database keeps all of them.
- Cancelling a received purchase removes its stock but does not recalculate the average cost.
- Held bills are kept on the computer that held them.

## Development

Checks: `npm test`, `npm run typecheck`, `npm run build`. The database tests run `setup.sql` on an in-process Postgres.

```
src/lib/api.ts      every read and write against Supabase
src/lib/store.ts    signed-in session and the loaded data
src/lib/domain/     calculations and reports
src/app/api/users/  server route for user accounts
supabase/           setup.sql (generated from migrations/), scripts/
```

For a later schema change, add a new file in `supabase/migrations/` and run just that file on the live project. Do not run `setup.sql` again.

## Deploy to Vercel

Push to a private Git repository, import it in Vercel, add the three variables from `.env.example`, and deploy. Then add the live address to Supabase's Site URL and Redirect URLs.
# Varna-Electricals-Portal
# Varna-Electricals-Portal
