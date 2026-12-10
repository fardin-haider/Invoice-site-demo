# Invoice Demo

This is a public, history-free demo copy of Invoice-site. It is separate from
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
  Supabase Auth user. The banner warns visitors that demo data is temporary.
- Never commit `.env` files or service-role/secret keys. Browser builds may use
  only the Supabase URL and publishable/anon key; server-only keys belong in
  the hosting provider's Functions environment.

## Local setup

Requirements: Node.js 22.12 or newer and a dedicated, disposable Supabase
project.

1. Apply the SQL files in `supabase/migrations/` to the demo project in filename
   order. These migrations create the app schema, access policies, and server
   functions; they do not provision demo records or users.
2. Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_ANON_KEY` to the demo project's public settings. Keep the
   service-role key out of `.env` and all browser variables.
3. Install dependencies with `npm ci`, then run `npm run dev`.
4. Create a test user in Supabase Auth and sign in. Use synthetic business,
   client, invoice, and payment details only.

## Seeding and scheduled reset

The seed and reset scripts replace **all app records and uploaded files for the
configured demo owner** with synthetic sample clients, products, issued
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

The app also requires the server-only `SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` variables for its Netlify Functions. Configure those
only in the isolated demo site's Functions environment.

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
