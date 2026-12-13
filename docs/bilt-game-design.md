# Out of Sight × Bilt

**Final hackathon design · December 12, 2026 · `supabase-hosted-multiplayer` at `57d0dfa`**

## 1. Product and scope

Out of Sight is a platform for hosting in-person NYC subway hunts. A host selects a curated route and shares a room link. A hider locks a station. A seeker follows transit clues, chooses whether to make a neighborhood detour, and meets the hider after a correct station guess.

**The Bilt member problem** is finding a neighborhood stop worth trying while out with friends. A Bilt search result gives the seeker a specific place to consider during the hunt. The detour offers more information at the cost of travel time. The host gets an outing that is ready to run, and a participating business could gain a visit. A completed digital add-on order demonstrates demand for the mission. The demo does not measure incremental merchant sales.

| In the hackathon build | After judging |
| --- | --- |
| One shareable Lower Manhattan route, two players, one round | More routes, route authoring, larger groups, and repeat sessions |
| Hider chooses a truthful free clue. Seeker can solve the hunt with it. | More hider decisions and a third clue |
| One optional mission powered by a live Bilt venue search and a verified guest staging checkout | Merchant onboarding, real fulfillment, and measurement of verified visits and attributable merchant purchases |
| Manual check-ins and in-person capture confirmation | Additional verification if player and merchant feedback warrants it |
| One $1.00 test add-on, with guest checkout clearly labeled as staging | Host pricing, commercial agreements, production checkout, and any Bilt-approved rewards for play |

The gameplay reference is the travel-and-deduction loop in Jet Lag’s NYC Hide + Seek. Out of Sight’s hider clue choice, optional merchant detour, and hosted route format are the design for this build. [Jet Lag’s NYC episodes](https://nebula.tv/jetlag/season-135-hide-seek-nyc/)

## 2. Bilt decision and evidence

**Use the digital route add-on for the submission.** We successfully created and paid a $1.00 test add-on using the sponsor staging client. Use live Member MCP to select a real stop and the paid staging add-on to unlock that stop’s game mission and clue. Keep the app’s roles clear: Bilt supplies a neighborhood discovery result, the staging order is for the Out of Sight add-on, and the venue is the stop featured in the mission. Venue opt-in and a merchant match are open. Only use a live indoor activity where the venue has agreed. If it has not, use a public waypoint near the returned venue and describe the venue as a discovery stop.

| Component | Verified | Implication |
| --- | --- | --- |
| Member MCP OAuth | The participant signed in and consented. The authorized server listed 71 tools. | Use the participant’s own production account through the sponsor client. Seeker and hider still use ordinary Out of Sight identities. |
| Member MCP search | A live read-only `omnisearch` for restaurants near Union Square, Manhattan, succeeded. Results included DIG On 4th, The Ready Cantina, Pranakhon, and Soothr. | Select a usable returned venue. The result verifies discovery and does not establish a venue-specific benefit, permission to host a challenge, or the ability to place a venue order. |
| Staging Checkout | The pinned sponsor setup accepted a server-supplied $1.00 Out of Sight mission add-on. Hosted guest checkout with Bilt’s test card completed. The authenticated session read returned `COMPLETED` and `PAID`, matching the expected session, order, and subtotal and including a checkout payment ID. | Use the same staging flow and server-side verification for the game. No real money moved. The session response did not expose a merchant configuration ID in the test. |
| Combined experience | The two Bilt systems passed separately. The hosted implementation has passed a simulated Edge rehearsal. Live services still need to be exercised together. | The release gate is a full two-phone round in which the application verifies checkout and releases the clue. |

The sponsor guide specifies production Member MCP, guest-only Checkout on one staging merchant, and temporary hackathon MCP access. Production account consent does not make the guest order a Bilt member purchase. Show a member benefit or points only after Bilt confirms support for that exact transaction. The hackathon demo grants no points. If asked what would unlock the commercial version, show the missing link between a venue returned by MCP and a merchant catalog that can fulfill an actual order at that venue. [Bilt Member MCP reference](https://mcp.bilt.com/docs) · [Bilt Checkout SDK quick start](https://developers.bilt.com/docs/#checkout-sdk/description/quick-start) · [EEG/Hack #bilt-track](https://discord.com/channels/1579693277765181472/1581110787446014022)

## 3. Route and rules

### Demo board

Union Square is the seeker’s starting checkpoint. The eight stations below are the hiding board. Use the station IDs from the checked-in MTA snapshot.

| Station | ID | Demo role |
| --- | --- | --- |
| 14 St–Union Sq | `602` | Starting checkpoint |
| Chambers St (1/2/3) | `327` | Candidate |
| Chambers St/WTC/Park Place/Cortlandt St | `624` | Candidate and reference for the free clue |
| Fulton St | `628` | Candidate still in play after both demo clues |
| Wall St (4/5) | `413` | Candidate distinct from the hider’s station |
| Rector St (1) | `329` | Candidate |
| Wall St (2/3) | `333` | Hidden station in the recorded round |
| Broad St | `107` | Candidate and reference for the alternate free clue |
| Bowling Green | `414` | Candidate |

The host starts the timer after the hider has arrived and locked a station and the seeker has checked in at Union Square. Use a 40-minute seeking cap for the first rehearsal, a 20-second hider clue-choice window inside that clock, and up to five minutes for meetup confirmation within the remaining round time. These are proposed defaults to validate in a physical rehearsal. The existing virtual room timings stay in effect for ordinary rooms.

### Clues and player choices

1. The server generates two truthful, distinct free clues from the actual target and route board. Use north/south predicates based on station latitude and subway-service predicates based on the station dataset. Include the reference station in the clue text. Each offered clue must shrink the candidate set while retaining the target and at least two candidates. The hider sees both candidate maps. Only the chosen clue goes to the seeker. The server releases a deterministic default on timeout.
2. In the Wall St (2/3) rehearsal, offer **South of Chambers St/WTC** or **North of Broad St**. Choose **South of Chambers St/WTC** in the recording. That leaves six candidates. The seeker sees the remaining stations and chooses **Keep seeking** or **See Bilt mission**.
3. The server precomputes an optional second clue that narrows the remaining set and keeps the target. Prefer a true route-service predicate with at least two candidates left. If no such predicate exists, use another truthful route predicate that still narrows the board. If no valid pair of free and second clues exists for a station, fix the route preset before enabling that station as a hiding option. In the recorded round, **The 2 train stops there** leaves Fulton St and Wall St (2/3). The unreleased clue and candidate set stay private.
4. A seeker can manually check in at a candidate station and guess at any time after clue one. Reuse the room’s shared three-guess budget and 15-second wrong-guess lockout. The optional detour does not stop the round timer or grant extra guesses. Taking the direct path leaves more travel time.
5. A wrong guess consumes one guess and the round continues. A correct guess reveals the preconfigured street-level meetup point by the station. Reuse mutual capture confirmation to mark the round complete when the friends meet. A timeout or exhausted guesses ends the search without a catch. An unconfirmed meetup remains unresolved and does not count as completed.
6. The hider sees that a mission started, a clue unlocked, or a guess was made. The hider does not receive a live location feed. Check-ins are player attestations for the demo, and a checkout status is proof of the test order only. Keep the physical game at public street-level meeting points and use the app while stopped.

## 4. Phone experience

| Moment | Hider’s phone | Seeker’s phone |
| --- | --- | --- |
| Join | Room, role, route, and **Lock hiding station** | Room, role, route, and **Check in at Union Square** |
| Start | Two free-clue options, remaining-station previews, and a countdown to the default | **Waiting for first clue**, then the narrowed map and shared clock |
| Decide | Shared progress and time left | **Keep seeking** and **See Bilt mission**, with the station map still available |
| Mission | **Mission started** without payment or account information | A venue from Bilt, plain-language task, optional detour, **$1.00 staging add-on**, and **Continue to Bilt Checkout** |
| Return | **Clue 2 unlocked** after verification | **Checking checkout** while pending. On verified completion, show the clue and narrowed candidates. On cancel or failure, show **Keep seeking** and an eligible **Retry**. |
| Finish | Correct-guess status and capture confirmation | Meetup spot after correct guess, existing capture confirmation, and round result |

Choose the venue from seeker-side route context independently of the secret target. In the add-on variant, the task is to reach the mission waypoint and confirm arrival. The staged purchase is for the game mission. For the physical demo, do the arrival action at the waypoint before opening checkout. The app accepts it as a self-reported check-in and never claims GPS verification. A venue-specific puzzle can be added only if approved and rehearsed.

## 5. Hosted implementation

### Integration points

- **Frontend.** Reuse `src/App.tsx`, the existing room screens and map, and `src/api.ts` for authenticated requests and realtime refresh. Add a route setup choice for the host, the hider clue chooser, the seeker mission card, and checkout return handling. Keep disabled/loading/error states readable on two phones.
- **Game authority.** Add opt-in route mechanics to `server/authority.mjs`. Reuse station check-in, guesses, capture, room presence, and the role-specific responses. Route-specific command validation enforces phase, identity, remaining time, and rounds. Existing virtual rooms continue using their current mechanics.
- **Supabase.** Route members use the branch’s existing auth and room admission. Changes to private game state go through the hosted compare-and-swap commit in `supabase/functions/game-api`. The realtime snapshot signals that a change happened. Fetch the authenticated role-specific view to display it. Keep the hidden target, unreleased clue options, and meetup point out of shared projections and replay while private.
- **Payments.** Add server-only Bilt Checkout creation and verification handlers. Checkout calls never run inside the CAS retry loop. Applying a verified result to the room is a separate idempotent command. [Hosted game API](../supabase/functions/game-api/README.md) · [Deployment notes](deployment.md)

### Member MCP path

1. On the demo operator’s laptop, use the sponsor’s public OAuth client and registered localhost redirect, with authorization code + PKCE and CSRF state. The user signs in and consents on Bilt. Use the approved account for the live read-only operation.
2. The companion binds to the active seeker and round via a short-lived, single-use pairing code. The game server issues and consumes the code. It carries no Bilt token. An authenticated player controls which room receives the result.
3. Call the documented, verified `omnisearch` with a restaurant query, Union Square in Manhattan as the location, and a small result limit. Use a venue from the response after checking that it fits the route and that the waypoint is public. Keep the actual returned name and route location visible in the demo.
4. Send only the selected venue identity or name, location needed by the route, and the time of lookup to the hosted game. Keep OAuth tokens in the local companion process. Avoid storing raw MCP responses, private offers, payment data, or exact player movement. If access expires or search is unavailable, the player can still finish by taking the direct path.
5. The game labels a paired venue “Venue supplied by the demo operator.” Pairing grants permission to submit a venue name. The server has no independent proof of the lookup that produced it. For judging, run the live search close to the demo or show its actual recorded result in the demo video. The sponsor’s temporary access can expire. Preserve an accurate account of what was live when recorded. [Bilt Member MCP reference](https://mcp.bilt.com/docs)

### Checkout path

1. After the seeker confirms arrival at the approved waypoint and taps **Continue to Bilt Checkout**, the authenticated server verifies the seeker owns the attempt in the active round. It prices the verified staging SKU on the server at 100 cents USD. The browser supplies no authoritative amount, target, or item.
2. Persist a private attempt with an opaque application order ID, room ID, round ID, seeker ID, mission ID, expected subtotal and currency, the staging integration identity, and a stable create-session idempotency key. Enforce one open attempt per round and mission so two tabs resume the same order. Use a distinct attempt only after cancellation, expiration, or a known failure. Network retries reuse the same key and body.
3. Use Bilt’s staging OAuth client credentials server-side. Create a hosted guest session with the mission add-on line item and return URLs. Store the Bilt session ID before passing the hosted launch URL to the seeker. Treat the launch code as single use and short-lived. Keep credentials, codes and auth headers out of logs, shared room state, and the demo recording.
4. On return, resume the room and request a server verification of the known session. The server uses its own Bilt partner credentials for the session read. Require the stored session and application order IDs, expected 100-cent USD subtotal, `COMPLETED`, `paymentStatus: PAID`, and a checkout payment ID, as observed in the successful rehearsal test. Match merchant configuration when the provider exposes it. In the verified test, scope trust to the designated staging client and stored session because the response did not expose a merchant configuration ID. Treat a mismatched or missing required field as unverified. A browser redirect alone grants no clue.
5. Record server verification, then apply the clue unlock through the room authority using a deterministic idempotency key tied to the attempt. If verification is stored and the room commit is interrupted, retry the same unlock on the next authorized status check. Terminal room state or a different round prevents release even if the provider later completes the order. Duplicate verification returns the existing clue state.
6. Return a small safe status to the phone and let the existing realtime flow refresh both players. If the session is still pending, use a short, bounded status retry or offer **Check again**. Preserve direct guessing throughout. A production version should also ingest verified, deduplicated Bilt webhooks. [Bilt Checkout SDK quick start](https://developers.bilt.com/docs/#checkout-sdk/description/quick-start)

### State and permissions

| Data | Where it belongs | Who can see or change it |
| --- | --- | --- |
| Route, current phase, clock, published clues, coarse progress | Existing safe room projection | Room players see it. Server commits it. |
| Target, meetup, hider choices, unreleased clue | Private room aggregate | Hider sees their target and options. Seeker sees the meetup only after a correct guess. |
| Selected venue and displayed task | Room mission configuration | Seeker sees the mission card. Store only the details needed for the route. |
| Application order, Bilt session and payment IDs, price, attempt status | Private server-side attempt record | Service access. Seeker gets their own safe status. Other room members see progress only. |
| OAuth tokens, provider secrets, account data | Local companion memory or server secrets as applicable | Never included in browser-facing room payloads, realtime, server logs, or repo. |
| Hosted checkout launch code | Temporary handoff from Bilt | Only the initiating seeker receives the launch URL. The code stays out of room snapshots and logs. |

Suggested route states are `lobby → hiding → clue_choice → seeking → meetup → complete`, with terminal timeout/void outcomes. Mission state is independent of the route phase: `available → arrival_confirmed → checkout_pending → confirmed → unlocked`, with `canceled`, `failed`, and `expired` outcomes for an attempt. A pending mission never blocks the main round. Public projections expose simple labels and omit provider state details.

## 6. Acceptance and failure cases

| Scenario | Required result |
| --- | --- |
| Hider selects a clue or runs out of choice time | Exactly one free clue is published. Any valid answer retains the hidden station. |
| Seeker skips Bilt or MCP is unavailable | Seeker can check in, guess, and confirm capture with the free clue. |
| Union Square search works | A real returned venue is visible in the mission and the physical waypoint is usable. No inferred merchant offer is shown. |
| Checkout succeeds | The intended active round receives clue two once after an authenticated Bilt session read. The other phone reflects the unlock. |
| Seeker cancels, payment fails, or checkout expires | Clue stays locked. Retry is available when the attempt is ready for replacement. Direct play remains available. |
| Return URL is opened manually or contains another session ID | The server checks its saved attempt, rejects a mismatch, and reveals no clue. |
| Refresh, duplicate callbacks, or two simultaneous verification requests | The result remains correct, with one unlock and one durable order association. |
| Payment completes after the round closes | Store the verified staging outcome. A closed or later round receives no clue. |
| Wrong guess, correct guess, meetup | Wrong guesses obey the budget and lockout. Correct guesses reveal the proper meetup. Mutual confirmation is required for a catch. |
| Role or snapshot is inspected before the reveal | Target, meetup, unreleased clues, credentials, and payment details are absent from the seeker and shared payloads. |
| Existing virtual rooms are played | Existing sessions still start, progress, and finish through their usual flow. |

Run the route on two authenticated phones through both the checkout path and the direct path. Rehearse the cancellation and refresh cases in staging. Verify the six-to-two map change for the recorded clue sequence against the checked-in station fixture. Check the actual public meetup and waypoint before recording the physical round.

## 7. Demo script and implementation order

| Video time | Show |
| --- | --- |
| 0:00–0:20 | Two phones in the same room. The seeker starts at Union Square. The hider locks Wall St (2/3) privately. |
| 0:20–0:45 | The hider chooses between two truthful clues. Cut to the seeker’s map narrowing to six stations. |
| 0:45–1:15 | The seeker weighs going direct against the detour. Show the actual Bilt venue result next to the mission. |
| 1:15–1:55 | Cut to the public waypoint. Show the guest staging checkout and the real app return. Label the test item as the route add-on. |
| 1:55–2:25 | The server confirms the order. Show clue two unlock and the map narrow to Fulton St and Wall St (2/3). |
| 2:25–3:00 | The seeker guesses Wall St (2/3), meets the hider, and confirms the catch. Close on what the host can run and how a neighborhood stop fits the hunt. |

Record real travel separately and cut transit time from the video. Keep two phones in the same staging room for table judging and replay the mission and clue unlock. The public rules call for a three-minute video and an 8:00 a.m. New York time Devpost deadline on Sunday, December 13. [eeg/hack rules](https://hack.nyueeg.org/rules/)

Implement in this order: first the route, hider choice, and direct path, then the verified checkout-to-clue transition, then the live MCP venue handoff. Rehearse the combined round before adding polish. The final judging claim is **live Bilt venue discovery plus verified staging checkout in one playable subway hunt**. A store sale, sponsored point award, or a matched Bilt venue checkout requires its own evidence.

## 8. Run the hosted demo

- Configure the frontend with `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Use a Supabase project with the repository migrations and anonymous sign-in enabled. Deploy the updated `game-api` Edge Function.
- Set `BILT_CHECKOUT_CLIENT_ID`, `BILT_CHECKOUT_CLIENT_SECRET`, and `BILT_GAME_URL` in Edge secrets. The game URL is the HTTPS frontend URL where both phones play. The server uses Bilt’s staging endpoints. Only configure `BILT_CHECKOUT_MERCHANT_ID` if the expected configuration is available in the provider’s session read.
- Create a **Bilt Subway Hunt** from the hosted home screen. Join as the hider on a second phone. The seeker checks in at Union Square, the hider locks Wall St (2/3), and the host starts the round. Pick the first clue to run the six-to-two rehearsal.
- On the laptop, run `python3 scripts/bilt-member.py --supabase-url PROJECT_URL --publishable-key PROJECT_PUBLISHABLE_KEY`. Open the printed authorization URL, approve Bilt Member MCP, and select a restaurant from the response near the public waypoint. On the seeker phone, open **See Bilt mission**, generate a pairing code, and paste it into the companion. The code expires after five minutes and is consumed on a successful handoff. The companion uses a separate Supabase guest session to submit it.
- The rehearsal uses the Union Square Park entrance at East 14th Street and Union Square East as a public waypoint. Walk there and confirm arrival. Continue to Bilt Checkout using the sponsor’s staging test card. Returning to the room triggers verification of the server’s stored session. An open order can be checked again from the mission, and guessing remains available while the order is pending.
- The checkout attempt is stored in the private room aggregate and updated by the existing CAS transaction. The staging attempt and clue unlock are committed together after the provider read. The hosted launch URL is returned only to the seeker. If Bilt has already consumed the launch code, use the existing checkout tab or check status until the session reaches a terminal state.
- Confirm the public waypoint and street-level meetup in person before recording. The Wall St (2/3) rehearsal meetup is at William and Pine. [MTA subway entrance data](https://data.ny.gov/Transportation/MTA-Subway-Entrances-and-Exits-2024/i9wp-a4ja)
