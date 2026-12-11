# Invoice Site

This is a public, history-free sample copy of Invoice-site. It is separate from
the private production repository and contains no production database, account,
environment file, or credentials. The app handles sensitive financial records:
use synthetic data only.

## Important

- Never connect this copy to the production Supabase project or production
  hosting environment.
- A separate Supabase project and hosting site are required. No backend or
  public demo account is configured in this repository yet.
- Keep public sign-ups disabled. Create only test users in the isolated demo
  project, and reset its sample data regularly.
- The scheduled GitHub Actions workflow resets the dedicated demo owner's app
  records and uploaded logos/receipts daily at 03:17 UTC. It preserves the
  Supabase Auth user. The small footer note tells visitors sample data resets
  nightly.
- Never commit `.env` files or service-role/secret keys. Browser builds may use
  only the Supabase URL and publishable/anon key; server-only keys belong in
  the hosting provider's Functions environment.
- Demo sign-in credentials are intentionally public browser configuration:
  use only a dedicated, low-privilege demo account containing synthetic data.

## Local setup

Requirements: Node.js 22.12 or newer and a dedicated, disposable Supabase
project.

1. Apply the SQL files in `supabase/migrations/` to the demo project in filename
   order. These migrations create the app schema, access policies, and server
   functions; they do not provision demo records or users.
2. Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_ANON_KEY` to the demo project's public settings. To enable
   guest access, set `VITE_DEMO_MODE=true` and provide `VITE_DEMO_EMAIL` and
   `VITE_DEMO_PASSWORD` for the dedicated demo account. These values are
   included in the browser build; they are not suitable for real or privileged
   accounts.
3. Install dependencies with `npm ci`, then run `npm run dev`.
4. Create a test user in Supabase Auth. Sign in normally, or choose **Continue
   as guest** when guest mode is enabled. Guest sessions are signed out after
   20 minutes; visitors can restart from the session-ended screen.

The app is branded **Invoice Site**. Its only sample-data reminder is the small
footer note “Sample data, resets nightly.”

## Seeding and scheduled reset

The Node.js seed and reset commands replace **all app records and uploaded files
for the configured demo owner** with synthetic sample clients, products, issued
invoices, payments, and expenses. They preserve the Auth user. Use a dedicated
test account only; never point them at production or an account containing
anything you need to keep.

Set these variables in the process environment (or in an untracked local
`.env` file):

- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` for the isolated demo project.
- `VITE_SUPABASE_ANON_KEY` (publishable or legacy anon key) and
  `DEMO_OWNER_EMAIL` / `DEMO_OWNER_PASSWORD` for its dedicated test user.
- `DEMO_PROJECT_REF`, `DEMO_OWNER_ID`, and `DEMO_RESET_CONFIRM`. The project
  ref must match the Supabase URL host, the owner ID must match the test user,
  and the reset confirmation must exactly match the project ref.

Run `npm run demo:seed` to replace the owner's data with the sample records;
`npm run demo:reset` performs the same clear-and-reseed operation. Never put a
service-role key in a `VITE_` variable or commit real environment values.

To enable nightly resets, add these GitHub Actions repository secrets for the
dedicated demo project: `DEMO_SUPABASE_URL`, `DEMO_SUPABASE_ANON_KEY`,
`DEMO_SUPABASE_SERVICE_ROLE_KEY`, `DEMO_PROJECT_REF`, `DEMO_OWNER_ID`,
`DEMO_OWNER_EMAIL`, and `DEMO_OWNER_PASSWORD`. The workflow runs daily at
03:17 UTC and can also be started manually. It requires the demo schema
migrations to be installed first.

### SQL sample data

The Supabase Auth user used for sample records must have app metadata
`demo_data_owner: true`. Running `npm run demo:seed` with the environment above
sets this marker on the configured owner. Do not mark more than one user.

Run `supabase/seed.sql` once in the demo project's SQL Editor. It installs a
private, non-API seed routine and inserts six months of synthetic clients,
products, invoices, payments/refund history, and expenses. Sample invoices
include paid, partial, overdue, and fully refunded payment cases.
`supabase/reset.sql` clears
and reseeds the same owner's application rows and invoice counter; run it
after `seed.sql` has installed the routine. Both scripts resolve the unique
marked Auth user's ID themselves and fail unless it matches the transaction's
authenticated-user setting. They never delete Auth users. Uploaded Storage
objects are retained by the SQL scripts; use `npm run demo:reset` to also clear
the owner's uploaded files.

The app also requires the server-only `SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` variables for its Netlify Functions. Configure those
only in the isolated demo site's Functions environment.

For a deployed site, configure `VITE_DEMO_MODE`, `VITE_DEMO_EMAIL`, and
`VITE_DEMO_PASSWORD` in the site's build environment. Vite embeds all three in
the public JavaScript bundle at build time. Enable demo mode only for the
isolated demo project and account; keep sign-ups disabled and use synthetic
records only. The client enforces the 20-minute sign-out timer; it is not a
server-side session revocation guarantee.

## Deployment

The included `netlify.toml` configures the app for Netlify, including its
Functions. Create a separate Netlify site connected to this repository and use
only the dedicated demo Supabase project. Configure the public `VITE_` variables
for builds and the two server-only variables for Functions. Do not copy
production environment variables or connect this site to a production project.

This repository alone does not publish a working hosted demo. Hosting and a
separate Supabase project must be provisioned and configured first.

## Checks

- `npm test`
- `npm run build`

The build includes a check for privileged key markers and server-only
environment variables in browser output.
