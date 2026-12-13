# Out of Sight · NYC Subway Hide-and-Seek

**Working design for the citywide game**

Out of Sight is an in-person game inspired by *Jet Lag: The Game*. One player hides at a New York City subway station complex. The seeker travels through the subway system and asks questions to narrow down the hiding station. Every three questions give the hider a curse card. The seeker decides how much information to gather before making a move, and the hider decides when to play the cards they earn. [Jet Lag’s NYC Hide + Seek](https://nebula.tv/jetlag/season-135-hide-seek-nyc/)

## The board

The game covers the full NYC subway network. Any subway station complex on the board can be the hiding station, including stations outside Manhattan. Use the checked-in MTA station dataset for station names, coordinates, and service lists. Its current snapshot contains 424 complexes and excludes Staten Island Railway. Whether to add that separate rail system is open.

Treat each complex as one guessing target. A complex can have multiple services and entrances. Keep stations with the same name distinct using their services and complex IDs.

## The round

1. The hider privately locks their hiding station. The seeker starts with the full candidate board.
2. During the search, the seeker can ask **Transit**, **Radar**, or **Direction** questions in any order. Each family can be used as many times as the seeker wants. The server answers automatically and updates the candidate map.
3. At question 3, 6, 9, and each subsequent multiple of three, the hider receives one curse card. All three question families contribute to the same count. The question answer still goes to the seeker when it earns the hider a card.
4. The hider chooses when to play earned cards. The seeker can continue asking questions or use the information they already have to travel and make a station guess.
5. The seeker has **three station guesses**. A correct guess identifies the station. Both players confirm the catch when they meet.
6. The round has **no time limit**. The hider’s score is the elapsed search time plus any time bonuses the hider played. If the seeker finds the hider after 15 minutes and the hider played a one-minute bonus, the hider scores **16 minutes**.

## Question families

Reuse the current question inputs and the server’s candidate filtering as the baseline. Remove the eight-question limit for this design. The existing Radar and Direction check-in rules carry forward as a starting point.

| Family | What the seeker asks | What the server checks today |
| --- | --- | --- |
| **Transit** | Does a chosen subway service stop at the hiding complex? | Checks the station dataset’s service list, then keeps complexes that match the yes or no answer. No check-in is required. The current answer text includes the hidden complex’s name. Before shipping this version, change it to a plain yes or no about the chosen service so the question preserves the deduction. |
| **Radar** | Is the hiding station within 500 m, 1 km, 2 km, or 5 km of the reference station? | Requires check-in at the reference station. Measures straight-line distance between station coordinates. Today, the answer also displays the measured distance and the map keeps station zones compatible with the yes or no answer. Whether to keep the measured distance and the existing 500 m candidate-zone allowance is open. |
| **Direction** | Is the hiding station north, south, east, or west of the reference station? | Requires check-in at the reference station. Compares latitude or longitude. An exact boundary returns no. The current map filtering also accounts for the existing 500 m candidate-zone allowance. |

A repeated question is allowed. Count each question the server successfully answers once. A rejected request or a network retry of the same submission earns no additional progress. For example, one Transit, one Radar, and one Direction question earn the first curse. Three Transit questions also earn one.

## Curse cards

The deck has three curse types.

| Type | Effect | Example |
| --- | --- | --- |
| **Seeker challenge** | When played, requires the seeker to complete one of the three photo challenges listed below. | Photograph a painting at a Bilt-integrated restaurant. |
| **Hider time bonus** | Adds time to the hider’s recorded hiding score. | Add one minute to a 15-minute search for a score of 16 minutes. |
| **Go back one stop** | Sends the seeker back one subway stop to the station they just came from. | |

A played time bonus adds its stated value to the hider’s score. How to handle an unfinished challenge is open. The existing virtual rules grant a Signal Jam card after each question, up to a three-card hand. The revised loop grants one curse every three answered questions. Hand limits, card draws, and play timing still need decisions.

## Seeker challenge cards

Each Seeker Challenge curse requires exactly one of these three challenges.

1. Go to a restaurant integrated with Bilt and take a photo of a painting there.
2. Find a convenience store with a cat and take a photo with the cat.
3. Go to a halal cart and take a photo of its menu.

Each photo challenge shows an **Upload photo** button on the seeker’s screen. A successful upload completes the challenge.

All three photo challenges connect the hunt to Bilt. For this draft, assume the restaurant, convenience store, and halal cart used by the cards are integrated with Bilt. This is a design assumption. Venue eligibility and the integration details will be worked out later.

## Hider exploration with String

Waiting to be found is part of the physical experience. After locking a hiding station, the hider can open **Explore nearby** to discover hidden gems within **500 m of the locked station complex**. The hider can explore on foot during the search while the game keeps the station fixed as the seeker’s guessing target. The seeker receives the usual clues and curse effects. Nearby recommendations and any places the hider visits stay on the hider’s screen.

**What String does.** The String track asks teams to build with its agentic browser. In Out of Sight, the proposed browser task is to research public places near the locked station and return a short list with a name, a reason to visit, and a source link. The game checks the 500 m limit with the station and place coordinates before displaying a recommendation. The track announcement confirms the browser integration requirement. Venue coverage, location data, and the end-to-end workflow still need validation. [EEG/Hack #string-track](https://discord.com/channels/1579693277765181472/1581108754089513102) · [String hackathon page](https://usestring.ai/eeg-hackathon)

**Hackathon simulation.** Show the hider locking a station, opening **Explore nearby**, and seeing String-derived recommendations that pass the radius check. The seeker continues the separate hunt and guesses the locked complex. Explain that the simulation demonstrates the two player experiences and that walking to the recommended places is part of the physical game. A failed or empty lookup leaves the hunt playable.

**Physical capture.** After a correct guess, the players still confirm the catch when they meet. The exact meetup and when the clock stops are open so the hider can explore nearby without turning the final catch into a second search.

## Open for the next design pass

- **Radar answer.** If the seeker asks “Within 1 km?” and the hider is 820 m away, should the game reply “Yes” or “Yes, 820 m” as it does today? With unlimited questions, distances from multiple stations could narrow the hiding spot quickly.
- **Radar map.** Should the map filter by each station’s pin or keep using 500 m zones? With zones, a station whose pin is 1.2 km away can still remain a candidate after a “yes” to a 1 km Radar question because its zone overlaps the circle.
- **Guess exhaustion.** Decide what result and score to record when all three guesses are wrong.
- **Bilt.** How the game identifies eligible venues for the three challenges and whether Checkout has a place in this version are open.

- **Curse play.** Decide how the hider receives a specific card, hand limits, play timing, and what the seeker can do while a challenge awaits its photo.
- **Go back one stop.** Decide how to identify the previous station and handle cases where the seeker has no previous station to return to.
- **Physical capture.** Choose the meetup rule after the correct guess and the event that stops the score clock.
- **String.** Validate one station-to-recommendation workflow and choose the station to show in the simulation.

## Playable preview defaults

Use **Create Citywide Hunt** on the home screen. Join a second player with the invite link. The host starts the round and the hider locks a station. The existing virtual modes and Lower Manhattan rehearsals are still available from their existing entry points.

- The preview keeps the current Radar and Direction geometry and Radar distance display. Transit answers with the service and yes or no while keeping the station private.
- Cards cycle through restaurant, time bonus, go back one stop, convenience store, and halal cart. The bonus is one minute. Players can hold multiple cards. One blocking curse can be active at a time. The seeker can travel and check in, and resumes asking and guessing after completing the active curse.
- The go-back card uses the previous distinct station check-in. The hider can play it after two distinct check-ins. A photo card completes when a photo successfully uploads. The preview retains the most recent compressed photo in the private room state.
- A correct guess stops the score clock. The players can then return to the guessed station and use mutual capture confirmation. Three wrong guesses record a hider survival with elapsed time plus played bonuses. These are preview defaults pending the decisions above.
- Set `STRING_API_KEY` on the local Node server or in the Supabase Edge Function secrets to enable live **Explore nearby**. The server uses a String browser action to read public OpenStreetMap place data and filters the results to 500 m before returning them to the hider. [String browser actions](https://docs.usestring.ai/fetch/browser-actions) · [OpenStreetMap](https://www.openstreetmap.org/copyright)
- The three challenge venues use the design assumption of Bilt eligibility. The citywide preview does not look up eligibility or collect checkout payments.
