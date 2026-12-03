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
