# Local virtual playtest protocol (#15)

This protocol is for observing whether first-time groups can play consecutive rounds and a rematch without coaching. It is a human playtest plan, not a substitute for automated tests. The repository maintainer should recruit participants and run the sessions; do not fill in observations from memory, code inspection, or browser automation.

## Scope and safety

- Test only the local virtual prototype, on one machine or a trusted private LAN. No cloud credentials, public exposure, GPS, or physical station visits.
- Tell participants the game is a simulation. Do not use it for navigation or play near tracks, traffic, or while moving.
- Participation is voluntary. Explain what will be noted and obtain consent before starting. Do not record audio/video, names, contact details, exact locations, guest tokens, invite URLs, or room codes.
- Use temporary guests and a disposable data directory. Stop the server and remove only that test directory after the session, if desired.
- Report only aggregate/anonymized observations. With small groups, omit demographic or other details that could identify someone.

## Preparation

Recruit first-time players: one two-player group and one group of three or four. Have a moderator who does not coach unless safety or a technical block requires intervention. Prepare two scenarios with the same group where practical:

1. Compact area preset.
2. Citywide area preset.

Counterbalance their order between groups if feasible. Use the same rules and setup otherwise. Have a separate browser profile/window per player. For the optional phone scenario, use a phone on the same trusted LAN; never expose the dev server beyond that network. If unavailable, record it as not tested.

Before each session, confirm the build starts, the room is disposable, and the moderator can observe the timer. Explain controls and safety only; avoid explaining strategy or giving gameplay hints. Ask participants to think aloud if comfortable. Do not interrupt to teach. Record when assistance is needed and what blocked progress.

## Observation procedure

For each scenario, start the timer when the group is ready at the room. Observe through two consecutive rounds and a rematch attempt. Note:

- elapsed time to the first accepted question (and whether help was needed);
- accepted questions and guesses used per round (counts only);
- idle time: longest and approximate total interval with no player action while play is expected;
- confusion/friction: brief, non-identifying description, phase, consequence, and whether it resolved unaided;
- whether the group completed both rounds and initiated/completed a rematch without moderator coaching;
- technical failures separately from usability issues.

Do not infer intent from silence: ask a neutral debrief question after the scenario. Examples: “What was unclear?”, “What would you change first?”, and “Would you play another round?” Avoid leading questions. Record direct quotes only with consent and remove identifying details; paraphrases are preferred.

## After sessions

Complete one report per group/scenario using `playtest-report-template.md`. Summarize aggregate patterns across participants, never include credentials or exact private locations, and clearly label unavailable/untested scenarios. Choose one highest-priority friction point, make one change, then replay the same scenario with a first-time group before claiming the change helped. Keep the issue open until human sessions and anonymized findings meet the issue acceptance criteria.
