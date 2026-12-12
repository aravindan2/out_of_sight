# Hosted Google sign-in

Google sign-in is an optional hosted identity feature. Local guest mode does
not use Supabase OAuth. A deploy with missing Supabase URL or publishable key
does not attempt hosted auth; provider availability is determined by the
configured Supabase project, not by the frontend.

## Supabase setup

For the selected non-production or production project:

1. Enable anonymous sign-ins in Supabase Auth so guest play still works.
2. Configure Google under **Authentication → Sign In / Providers** with the
   Google OAuth client ID and client secret stored in Supabase only.
3. Configure the project Site URL and the exact application origins under
   **Authentication → URL Configuration → Redirect URLs**. Include the local
   development origin when testing locally. The application returns to its
   current same-origin path and preserves only a validated room code or
   spectator invite query parameter.
4. Enable identity linking for the project if anonymous users should be able
   to use **LINK GOOGLE ACCOUNT**. Supabase's `linkIdentity` associates the
   Google identity with the current anonymous user; the app does not silently
   fall back to a different account if linking is disabled or fails.

The browser uses only `VITE_SUPABASE_URL` and
`VITE_SUPABASE_PUBLISHABLE_KEY`. Never put the Google client secret, Supabase
service-role key, or another server secret in a `VITE_` variable.

## Guest identity and account switching

The preferred action links Google to the current anonymous Supabase identity,
which preserves its user ID and therefore can preserve room memberships when
the backend associates memberships with that ID. This depends on project
configuration and backend support; no hosted OAuth success is assumed without
those settings.

**Switch to a separate Google account** is a separate, confirmed action. It
signs out the guest identity, clears its browser-side game session identifiers,
and starts Google OAuth. Anonymous room memberships do not transfer to the
Google account. The confirmation warns about existing rooms; users should
link Google first if they need to retain access. Signing out of a linked
Google account does not delete its memberships.

Provider-disabled, redirect-allowlist, and identity-linking errors are shown
in the UI. They do not disable local development or the guest-only hosted
flow. The OAuth callback is handled by Supabase JS's PKCE code exchange and
session restoration.

## Location readiness

The home screen's optional location readiness control is independent of
Google sign-in and virtual station check-ins. It performs a one-shot browser
permission/readiness check only; it does not send or save coordinates and
does not affect gameplay.
