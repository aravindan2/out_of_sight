# Out of Sight — local virtual prototype

## Run locally

```sh
npm install
npm run dev
```

Open the Vite URL (normally `http://localhost:5173`) in two separate browser profiles/windows. Create a room in one and join its six-character code in the other. The local authoritative service listens on port 8787; Vite proxies `/api`. Room state persists in `data/rooms.json`. Keep that file private and do not commit it; it contains hider targets and player IDs. To run only the service, use `npm run server`.

The implemented path is create/join, server-assigned seeker/hider roles, private hide selection, simulated radar, shared guesses/check-ins, soft deductions/undo, private hider card hand, endgame, and event polling/reconnect. Commands are serialized by Node's event loop, idempotent per player command ID, and persisted before acknowledgment. Public state omits the target until endgame; only the hider projection includes it. Event sequence numbers support reconnect via a fresh snapshot.

## Important prototype limits

This is virtual simulation, not physical gameplay. The map's positions are intentionally schematic and are **not** verified MTA station geography. Radar distances are simulated board units and must not be interpreted as actual 500 m station zones. No suitable official station dataset was verified/available locally during implementation, so no fabricated coordinates are represented as official. Physical-mode location checks, GPS verification, robust spatial polygons, question cooldown, deadline enforcement, dispute handling, rotations, card balancing and endgame code exchange need implementation before real-world play.

The local JSON store is a practical no-Docker/no-cloud fallback, not a production database. There is no authentication beyond unguessable local player tokens and room membership. Do not expose this server to the public internet. Whop is not integrated: no sandbox credentials or verified webhook are available, and the prototype does not claim payment or entitlement verification. Supabase/Whop/deployment configuration requires separate credentials and setup.

Safety: simulated play only; do not use this board for navigation or play near tracks, traffic, or while moving.
