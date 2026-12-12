# Deployment and hosted acceptance

## Current deployment boundary

Netlify builds and serves the Vite frontend (`dist`). When configured with a
Supabase URL and publishable key, the frontend uses Supabase Auth and `game-api`;
local development can still use the Node `/api` service. A passing build does
not verify OAuth, invitation redirects, or multiplayer through a production
Netlify URL. The Supabase migration and backend status are tracked separately in
[`../supabase/README.md`](../supabase/README.md).

## Netlify configuration and environment isolation

Connect the repository to Netlify and use the committed `netlify.toml` build
settings. Configure separate Supabase development projects for deploy previews
and branch deploys; never use production credentials or data for previews.
Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in Netlify's
Deploy Previews and Branch Deploys contexts only when the hosted adapter is
ready. These are build-time frontend settings; never put a service-role key or
other server secret in a `VITE_` variable.

Netlify config in this repository does not create or apply Supabase projects,
provision databases, run migrations, or deploy edge functions. No production
deployment is automated here.

## CI gates

Pull requests and pushes to `main` run `npm ci`, the existing Node regression
suite, the TypeScript/Vite production build, and the existing local Playwright
browser acceptance suite. The browser suite launches its own local server and
uses the isolated `.playwright-data` store. It is not a hosted test.

The separate **Hosted acceptance (manual)** workflow runs a read-only health
probe against the configured edge function. In GitHub Actions configure:

- Repository variable `HOSTED_GAME_API_URL`: the full `game-api` function URL.
- Repository secret `HOSTED_SUPABASE_PUBLISHABLE_KEY`: the publishable/anon key
  for a non-production test project.

The probe sends the edge contract `POST { "path": "/api/health", "method":
"GET", "body": null }` and includes the publishable key in standard Supabase
headers. It creates no room and intentionally sends no gameplay mutation. If
either setting is absent, Playwright reports the hosted test as skipped with a
reason; it does not silently pass as a successful hosted check. A configured
but unavailable or incompatible endpoint fails. Do not use a service-role key.

Configure the hosted workflow only against a disposable development project.
A successful health probe does not replace a full guest room and reconnect
test or a browser test of Google OAuth. No credentials are printed or included
in test output.
