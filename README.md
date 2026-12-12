# Out of Sight — local virtual prototype

## Run locally

```sh
npm install
npm run dev
```

Open the Vite URL (normally `http://localhost:5173`) in separate browser profiles/windows. Continue as a guest, then create or join a six-character room. The local authoritative service listens on port 8787; Vite proxies `/api`. Guest session tokens are server-issued, stored in the browser, and hashed in the local room store. Room state persists in `data/rooms.json`; keep it private and do not commit it because it contains private room state and session records. The home page lists rooms for rejoining, and invite URLs open directly into a room. To run only the service, use `npm run server`.

### Join from another device on your LAN

Run `npm run dev` on the host computer and find its private LAN IPv4 address (for example, `192.168.1.20`). On the phone or second computer, open `http://192.168.1.20:5173`; both devices must be on the same trusted network. Allow inbound TCP ports 5173 (Vite) and 8787 (authority) through the host firewall. The development server binds to `0.0.0.0`; do not forward these ports from your router or expose them to the public internet. Invite links use the address you opened the app with. Clipboard access may be denied on plain-HTTP LAN origins; manually share/type the six-character room code or invite URL instead. Clipboard and other browser features can require HTTPS/secure contexts; the loopback `localhost` origin is treated specially by browsers. Phone/touch behavior should be checked on the actual target device; automated browser tests do not constitute physical-device verification.

### Local data, reset, and backup

The default `data/rooms.json` contains room snapshots, guest session records, and credentials (session tokens are stored hashed). Treat it as private; do not share it or check it into source control. Stop the server before copying this file for a consistent backup. To reset all local rooms and guest sessions, stop the server and remove `data/rooms.json` (for example `rm data/rooms.json`), then restart. This is a destructive reset. For a separate disposable dataset, start the authority with `DATA_DIR=/path/to/private-data npm run server`; the combined `npm run dev` command uses the same environment variable. Guest credentials are local to this server and browser storage: there is no cloud account or account recovery. Clearing browser storage loses that browser's session key.

The implemented path includes a guest login, home/rejoin, hosted lobby with presence checks, and a fixed equal hider rotation through the room roster. Each completed round reveals the station, outcome, score, and clue list; room standings accumulate across rounds. Hider turns reset candidates, clues and manual areas without leaving the room. The game also includes preset Radar/Direction/Transit questions, explicit virtual station check-ins, soft polygon area deductions/undo, private hider hand, mutual capture confirmation, and event polling/reconnect. Questions are computed by the server; hiders see an ordered private-role-safe clue feed and do not manually answer. Hard clue candidates and undoable manual exclusions are kept separate. Commands are serialized by Node's event loop, idempotent per player command ID, and persisted before acknowledgment.

## Station dataset and spatial behavior

`public/data/stations.json` is a checked-in snapshot from the official MTA Subway Stations and Complexes dataset on data.ny.gov (Socrata ID `5f5g-n3cz`). It contains 424 unique complexes in Manhattan, Brooklyn, Queens and the Bronx; Staten Island Railway records are excluded. Refresh and validate it with `npm run data:mta`. Coordinates are EPSG:4326, and dataset attribution/version metadata travels with each room snapshot. Online basemap tiles are © OpenStreetMap contributors and served by CARTO; map tile availability is independent of the local station/game data and APIs. The station layer and tile attribution are shown in the map footer.

Replay records a public candidate/exclusion snapshot at each server-generated room event and draws it against the currently loaded station dataset. These snapshots contain station IDs only, never the hider target or private location. Events written before snapshots were introduced, including existing persisted rooms, do not have historical geographic state; the replay labels that state unavailable instead of reconstructing it from today's room state. This prototype does not retain historical copies of MTA datasets, so an event whose snapshot dataset version differs from the loaded version is shown without a map. Dataset pinning/recovery and migration of older room histories are not implemented; refresh the source snapshot only when that limitation is acceptable.

The virtual hider selects an official station-complex center (not an arbitrary hiding point). Radar truth uses great-circle distance in meters. Candidate filtering conservatively treats each complex as a 500 m zone: a station is retained if its zone could intersect the answer region. Direction uses conservative local meter-to-degree bounds; transit filters by the official complex service list. These are safe candidate supersets, not exact cumulative spatial clipping. Manual polygon vertices are validated server-side and select station centers inside the polygon; boundary points count as inside. Browser preview and server application share the same boundary-inclusive geometry function. The Leaflet map fits real coordinates, supports pan/zoom/touch and fit-to-area, draws candidate 500 m circles and clue/manual-area overlays, and uses a dark OpenStreetMap/CARTO street basemap when online. If tiles are unavailable, station gameplay remains available over the offline fallback; this is not for navigation.

Radar and Direction require the seeker to explicitly check in at the selected virtual reference station; Transit does not. Check-ins are simulated, not GPS-verified. Questions have a shared five-second cooldown and an eight-question cap. That budget and the dedicated clue history are stored independently from the capped general event log.

## Capture, scoring, and cards

In endgame, the hider sees a six-digit server-generated code for 60 seconds. The seeker submits it to request capture; the hider must confirm. A request expires after 30 seconds and the code rotates; the hider may dispute and void the round. Unresolved endgame at the 120-second seeking deadline is void/unranked. A regular seeking deadline awards a capped 120-second survival score; capture score is server-measured elapsed seeking seconds. The single implemented card, Signal Jam, is earned on accepted questions and blocks seeker questions for 60 seconds. Questions also have a five-second shared cooldown.

## Important prototype limits

This remains virtual simulation, not physical gameplay. Station center is used as the hidden point; physical check-ins/GPS verification, arbitrary within-zone points and exact cumulative geometry remain unimplemented. Capture codes rely on players sharing/entering them honestly; no proximity proof is claimed.

The local JSON store is a practical no-Docker/no-cloud fallback, not a production database. Guest sessions are local server credentials, not cloud identities or production-grade authentication. Do not expose this server to the public internet. Whop is not integrated: no sandbox credentials or verified webhook are available, and the prototype does not claim payment or entitlement verification. Supabase/Whop/deployment configuration requires separate credentials and setup.

Run `npm test` for the persistent multiplayer regression suite; it launches isolated local server and Vite instances and checks proxy create/join, privacy, official dataset fields, meter radar/direction/transit answers, exact-boundary behavior, conservative zone preservation, invalid-question budget handling, polygon validation/boundary/ownership/undo, Signal Jam, capped event history vs clue budget, capture confirmation, disputes, deadline void, server scoring, durable guest sessions, lobby restrictions, automatic result disclosure, hider rotation, standings, and restart persistence. Run `npx playwright install chromium` once, then `npm run test:browser` for repeatable two-context browser acceptance, invite join, round result, rejoin, missing-tile resilience, 320 px layout, keyboard focus and reduced-motion coverage. The browser suite uses its own `.playwright-data` store and short test-only round deadline; do not use it as real gameplay data. `npm run build` runs the TypeScript check and production Vite build.

Safety: simulated play only; do not use this board for navigation or play near tracks, traffic, or while moving.
