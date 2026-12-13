# Supabase

This directory holds the local configuration for your Supabase project, along with the migrations, functions, and seed data you add over time. Commit it to version control, but leave out local CLI state such as `.temp/` and any file with secrets, like `functions/.env`.

## Hosted migration status

The room storage migration lays out member-scoped snapshots and Realtime
events, versioned dataset storage, and an isolated private authority schema.
The private JSON aggregate is a migration bridge for the existing room engine.
There are no browser write policies. The Realtime table must contain only data
safe for **all** room members, including spectators; send any role-specific view
through an authenticated endpoint instead.

The hosted command endpoint and frontend adapter are not connected yet. The
current app still uses the local Node server. Do not apply this migration to
production until it has been exercised on a development Supabase project and
the command transaction, MTA seed, and authorization tests are ready.

Run `supabase --help` to see what the CLI can do, or read the [local development guide](https://supabase.com/docs/guides/local-development).

[Supabase](https://supabase.com) is an open source Postgres development platform.
