# CLAUDE.md — Cognitive Battery (ISEF project)

Context for any Claude session working in this repo. Read this first.

## Who and what

- Student researcher: Abhi. This is a science-fair (ISEF-track) human-participants study.
- This repo is the **testing software**: a browser-based cognitive battery built with **jsPsych 8**, done **at home by each participant on their own device** (changed 2026-10-09 from in-person district iPads; see Technical decisions), developed on a MacBook.
- Full research plan (the source of truth for the protocol): https://claude.ai/code/artifact/583df1ea-9b84-4588-a00a-00d472274f77
- Abhi is still learning the code and the stats. **Explain changes in plain language, comment the code well, and make sure he can answer a judge's question about any part of it.** AI assistance must be disclosed on his fair forms and in his methods, so be transparent about what was generated.

## The study in one paragraph

Does comparing a person to their own past performance detect a real change in cognitive performance better than comparing them to everyone else, and how many baseline sessions does that take? Participants do a familiarization session, several baseline sessions, then two test sessions in counterbalanced order: one rested (watch a neutral 16-min video) and one after a 16-min cognitive-fatigue task (TloadDback). Four detectors (population norms, Reliable Change Index, individual baseline, Bayesian hierarchical/partial pooling) classify each test session as changed or not. Primary outcome: ROC AUC. Secondary: number of baseline sessions needed. Planned extra analysis: synthetic change injection into rested-session data.

## Hard rules (scientific integrity)

1. **No participant data before IRB/SRC approval.** That includes the pilot. Software can be built and tested on Abhi himself / simulated data only, and that data must be flagged (dev mode).
2. **Freeze the protocol.** Everything that defines the protocol lives in `js/config.js`. Any change to tasks, trial counts, timing, or questionnaire wording after approval → bump `CONFIG.VERSION` and it may need IRB re-approval. Never silently change wording.
3. **Questionnaire wording and VAS endpoint labels must be identical every session.**
4. **Save trial-level raw data**, never only summaries. Every row carries participant ID, session number, session type, form, version, dev flag, timestamp.
5. **No health data, names, or contact info** in data files. Participant codes only (e.g. P017). Accounts do collect email + first/last name, but only in the separate identity record (`cogbat_accounts`); research data is keyed by code only. Keep it that way (Abhi confirmed 2026-10-09).
6. Never write code or docs that misrepresent how/where data was collected.

## Technical decisions (already made, with reasons)

| Decision | Reason |
|---|---|
| jsPsych 8 (`jspsych@8.3.0`, plugins `2.1.0`), files **vendored in `vendor/`**, no CDN | Runs offline; version is frozen; credible, citable tool (de Leeuw, 2015). The T-rest video file streams from Wikimedia Commons. |
| **At home, participant's own device**, with accounts (email + password) | Abhi's decision 2026-10-09, replacing "identical district iPads". Known cost: mixed devices add between-person timing noise that hurts the population model and could bias results toward the hypothesis; device info (user agent, screen) is logged on every row so this can be analyzed/disclosed. Must be described in the IRB/SRC application and methods. |
| **Firebase** (project `cognitivebattery`, Firestore location **nam5, United States**), SDK `12.19.0` compat builds **vendored in `vendor/firebase/`** | Chosen 2026-10-09 so accounts work on any device and the researcher can get the data. Firebase Auth handles email/password (this site never stores passwords). Firestore: `identities/{uid}` (email, name, code: identity only), `participants/{code}` (code-only research record: intake, dev flag), `counters/participants` / `counters/dev`, `researchers/{uid}` (added by hand). Test accounts get **D###** codes so real ones start at P001. Access is controlled by `firestore.rules`, which must be pasted into the console (Firestore → Rules → Publish) after every change. The config in `js/firebase-setup.js` is public by design. Must be described in the IRB privacy plan (Google storage, US location, minors). |
| **Testing against the Firebase Emulator**, never the real project | `?emulator=1` connects to a local fake Firebase under the `demo-cognitivebattery` project (always dev mode). Needs Java + `firebase-tools`; run `firebase emulators:exec --only auth,firestore --project demo-cognitivebattery "<test command>"`. |
| **Automatic session schedule** (`CONFIG.SCHEDULE`, `nextSession()` in `js/schedule.js`) | No researcher present, so the app picks session number/type/form and enforces the 24 h gap (skipped in dev). Form alternation (A/B by session) is a PLACEHOLDER rule to confirm against the research plan; test order is random in blocks of 4 (TEST_ORDER in js/forms.js), as the plan says. Dev and real sessions are counted separately. |
| Time responses on **`pointerdown`**, not `click` | Fires at finger contact; click fires on release and adds 50–150 ms noise |
| Stimulus onset from **`requestAnimationFrame`** timestamp | Times the frame the stimulus is actually drawn on |
| **Custom unanchored VAS** (`js/plugin-vas.js`) | Default slider starts at a position and biases answers toward it. Ours: blank line, no ticks/numbers, mark appears on first touch, draggable, Continue disabled until placed |
| Pre-generated **parallel forms A/B** for stimulus orders | Limits memorization across sessions; same versions for everyone |
| `?dev=1` URL flag shortens tasks and sets `dev=true` on every row | Test data can never be mistaken for real data |
| `&full=1` with test mode (e.g. `?dev=1&full=1`, added 2026-11-29) | Real task/break/video/fatigue-task lengths while staying in test mode (`SHORT` in main.js), to check a whole session on a real iPad. Test-mode rows are still `dev=true`; no 24 h wait. |
| Stay-awake (Screen Wake Lock) re-requested whenever the page becomes visible again during a session, released at session end (2026-11-29) | iPadOS drops the lock when the page is hidden; without it the screen can auto-lock in the 16-min video. Only works on https/localhost (not over home Wi-Fi http). Video test failed 1 of 2 engines in 3 runs on a heavily loaded Mac (also seen 2026-11-24 before this change); not yet compared with the committed code. |
| `?quick=1` quick test mode (localhost only, added 2026-10-14) | For building tasks: no login, starts a session straight away as `QUICKTEST` (session number 0), nothing uploaded, data only in the browser backup; always dev. `&type=baseline|test-rest|test-fatigue`, `&form=B`. |
| Plain HTML/JS, no build step | Abhi can read and edit everything; hostable on GitHub Pages |

Open questions: real backend for accounts + data (Firebase/Supabase/DataPipe → OSF; must match the IRB privacy plan, and participants may be minors); how data reaches the researcher (now: researcher.html CSV download; still to describe in the IRB plan); confirm form and counterbalancing rules; prespecify what happens to Stroop data from participants who answer colour-blind Yes / Not sure.

## Session structure

| Session | Contents |
|---|---|
| 1. Familiarization | Consent form (at Create account: participant signs; parent/guardian section for under-18s), intake survey (now on the Create account page), practice versions of every task with feedback, one full battery (data recorded, not analyzed) |
| 2–6. Baselines B1–B5 (may become 4) | Pre-session survey + VAS → battery → post-session VAS |
| 7–8. T-rest / T-fatigue (counterbalanced) | Pre-session survey + VAS → 16-min video OR 16-min TloadDback → fatigue VAS (manipulation check) → battery → post-session VAS |

Sessions ≥ 24 h apart, same 2-hour time-of-day window.

## Battery

Pilot includes 5 tasks; main study keeps 4 based on pilot reliability (ICC ≥ 0.6, prespecified). Target ~15 min for the main battery.

| Task | Domain | Notes |
|---|---|---|
| PVT-B (3 min) | Reaction time, sustained attention | ISI 1–4 s, false start < 100 ms, timeout 10 s, RT feedback 1 s |
| 2-back | Working memory | d′, RT |
| Digit-symbol substitution | Processing speed | correct per 90 s |
| Flanker | Inhibitory control | accuracy, incongruent − congruent RT cost (known reliability risk) |
| Stroop | Inhibitory control | backup for flanker; pilot only unless it wins |
| TloadDback (16 min) | **Fatigue manipulation**, not part of battery | 1-back + parity dual task, pace titrated to each person (Borragán et al., 2017). Its own response data is the compliance check. |

Response variability = RT coefficient of variation within each task (no extra task).

## Questionnaires (exact wording lives in `js/survey.js`)

- **Intake (familiarization only):** age, handedness, prior cognitive-test experience, video game hours/week, typical school-night sleep, needs glasses, colour-blind (No / Yes / Not sure; added 0.3.1 for Stroop; Stroop still runs for everyone, the analysis handles it).
- **Pre-session facts (every session):** sleep hours last night, caffeine in last 4 h (+ optional detail), time since last meal, hard exercise in last 2 h, feeling unwell (yes/no, no details), unusual day (+ optional note).
- **Pre-session VAS (every session):** sleep quality, mental fatigue, motivation, stress.
- **Post-manipulation VAS (test sessions only):** mental fatigue (manipulation check).
- **Post-session VAS (every session):** effort, distraction.
- Recorded automatically, not asked: participant ID, session number/type, form, version, dev flag, start/end time (UTC + local clock time + time zone, for the 2-hour window check in the analysis).

Prespecified session exclusions: sleep < 5 h; > 30% of trials missing or anticipatory (RT < 150 ms); logged technical failure; failed TloadDback compliance.

## Milestones and status

- [x] **M1.5 — at-home version (2026-10-09):** home screen (Create account / Login), sign-up with intake questions, login, participant home page with automatic schedule + 24 h lock, browser-only storage separated into identity vs. code-only research data, no download. Tested end to end in headless WebKit (iPad emulation). Version `0.2.0-home`.
- [x] **0.2.1-home:** follow-up questions (caffeine detail, unusual-day note) only appear after "Yes" and are cleared on "No" (reworded: dropped "leave blank if no"); `CONFIG.SCHEDULE.sessionsAvailable = 1`, so only session 1 is offered and the UI never mentions other sessions. Raise it when later sessions are built.
- [x] **0.2.2-home:** caffeine follow-up split into two questions: `caffeine_what` ("What did you have? (be as specific as possible)") and `caffeine_amount` ("About how much?"); both optional, shown only after "Yes". Replaces `caffeine_detail`.
- [x] **Firebase build (2026-10-09 to 2026-10-14):**
  - [x] Step 1: sign-up/login via Firebase Auth; identity + code-only participant records + intake in Firestore; security rules. Tested in the emulator (11 rule attacks all denied; no name/email in `participants`).
  - [x] Step 2 (2026-10-14): session data uploads to `participants/{code}/sessions/{session_id}` (one doc per attempt, created at start with `complete: false`, marked complete only after every trial is on the server) and `.../trials/{0000}` (one doc per trial = one raw-data row, uploaded as each trial ends; object values stored as JSON text like the CSV). Schedule/progress now read from Firestore, so participants can switch devices. localStorage keeps a backup CSV copy only. `?emulator=1` is ignored except on localhost.
  - [x] Step 3 (2026-10-14): rules for sessions/trials: owner-only, trials only while the session is open and must match its code/session number/dev flag, nothing can be edited or deleted, D### accounts can only make dev sessions. Tested in the emulator (13 session/trial attacks denied, full familiarization session uploads 22/22 rows matching the local backup). Rules published to the real project and a dev session confirmed in the console (2026-10-14).
  - [x] Step 4 (2026-10-14): `researcher.html` + `js/researcher.js`. Login must have a `researchers/{uid}` doc (researcher account is made in the console under Authentication → Add user, NOT via sign-up, so it doesn't use up a P### code). Shows all session attempts; real and dev data shown/downloaded separately (sessions filtered by their own dev flag). Downloads: all trials CSV (with session_id/session_end/session_complete added), session list CSV, intake CSV (no owner_uid). Names/emails are never downloaded here (by design). Shows the Firestore read count first (free plan: 50k reads/day; a full-study trials download may exceed it). No rule changes needed. Tested in the emulator: 22/22 checks.
  - [x] Step 5 (2026-10-14): full end-to-end test in the emulator (all 8 sessions opened in the test browser only): two dev accounts, counterbalancing (odd = rest first, even = fatigue first), form A/B alternation, quit mid-session then continue on a second device, all 8 sessions, researcher download matches uploads session by session (25/25). 24 h lock tested separately with dev off (7/7). Bugs found and fixed: previous "Session complete" screen flashed (and was tappable) when the next session started; writes now retry up to 3 times on a refusal (`writeWithRetry` in storage.js; an intermittent refusal was seen once in testing, probably caused by that bug). Dev-only tools added: account diagnosis + "delete this login" on the broken-account screen; clearer sign-up error when `counters/dev` doesn't match the D### records. Lesson: the rules in the console must match `firestore.rules` (an outdated paste caused "records couldn't be found").
- [ ] **M1 — launcher, questionnaires, touch PVT, CSV saving** (built and tested in a headless browser; the researcher launcher and CSV download were later replaced by M1.5)
  - [x] `js/config.js` — protocol settings, version `0.1.0-m1`
  - [x] `js/plugin-vas.js` — unanchored touch VAS plugin
  - [x] `js/survey.js` — intake, pre-session facts, VAS items
  - [x] `js/plugin-pvt-touch.js` — single PVT trial (pointerdown + rAF timing, outcomes: response / false_start / false_start_isi / miss)
  - [x] `js/pvt.js` — PVT block (instructions, practice in familiarization, timed loop). Block timer verified in jsPsych 8.3.0 (`on_timeline_start` runs once, before looping); the last trial may run past the time limit by up to ~15 s.
  - [x] `index.html` — launcher form: participant ID (`P###`), session type (familiarization / baseline / test-rest / test-fatigue), session number, form A/B, researcher initials; validate before starting
  - [x] `js/main.js` — `initJsPsych`, `data.addProperties` for metadata + `dev` flag, build the timeline per session type (placeholder screen for the fatigue task/video until M3), save CSV `P017_S03_baseline_<timestamp>.csv` on finish, plus a localStorage backup wrapped in try/catch
  - [x] `css/style.css` — large touch targets, no text selection / zoom / scroll bounce on iPad, PVT box and counter, VAS track styles (`.vas-*`, `.pvt-*`, `.form`, `.big-btn` classes are already used)
  - [x] Test a full session in a headless browser with simulated touches; check the CSV (all 4 session types pass in headless WebKit with iPad emulation, 2026-10-09)
  - [ ] Test on a real district iPad (Safari download flow, wake lock, touch timing)
- [x] **M2** — 2-back, DSST, flanker, Stroop with parallel forms A/B (done 2026-10-22; numbers still PROPOSALS to confirm with mentor)
  - Design agreed 2026-10-14: fixed order PVT → 2-back → flanker → DSST → Stroop (Stroop added by Abhi; pilot only, NOT yet in the research plan), 30 s auto breaks, practice with feedback before each task in familiarization only. Trial counts/timings are PROPOSALS (plan doesn't specify): confirm with mentor. Device: **iPad only** (Abhi, 2026-10-22); layouts designed for iPad portrait + landscape; nothing blocks other devices (not requested). The research plan's Software section still says laptop + wired keyboard: needs updating to at-home touch.
  - [x] Step 1 (2026-10-14): `js/plugin-touch-choice.js` (shared stimulus + tap trial; rAF onset, pointerdown, first tap only, pointer_type), `js/battery.js` (order from `CONFIG.BATTERY.order`, break screen), `js/flanker.js` (SVG arrows, 100 trials, 12 practice), `tools/make-forms.mjs` → `js/forms.js` (seeded, balanced, max 3 in a row; reproducible byte-for-byte). VERSION 0.3.0-m2. Emulator test 11/11 (order, form A sequence, correctness incl. no-tap, RT of taps scheduled 300 ms after onset recorded as 300–303 ms, 3 s dev break = 3005 ms).
  - [x] Step 2 (2026-10-14): `js/nback.js` 2-back: letters B D F H K M R T, 0.5 s letter + blank, fixed 2.5 s pace, 90 trials / 27 matches (30%), 20 practice / 6 matches; one MATCH button (not tapping = correct on non-matches). Forms: no 1-back or 3-back lures and ≤ 2 matches in a row, so A and B are equally hard. Practice feedback skipped after a correctly ignored non-match. Quick-mode test 10/10 (hits/misses/false alarms graded right, RT 400–402 ms for taps at 400 ms, every trial 2.50 s). Note: the browser backup CSV writes empty values as the text "null" (the Firestore data and researcher CSV keep real empty values).
  - [x] Step 3 (2026-10-22): `js/dsst.js` DSST: key (digits 1-9 + 9 SVG symbols) always on screen (plugin `header`), a symbol appears, participant taps its DIGIT on a 1-9 keypad (changed from the first proposal "digit → tap symbol", which could be answered by button position alone). 90 s block (clock starts at first test item; last item's response window is the time left, so the block ends exactly at 90 s); 198 items (22 per digit, no immediate repeats); 9 practice items untimed with feedback, separate practice key. Form B's key shares no digit-symbol pair with A.
  - [x] Step 4 (2026-10-22): `js/stroop.js` Stroop (pilot only): RED/GREEN/BLUE/YELLOW in coloured ink on a dark screen, 4 colour-patch buttons (no words), tap the ink. 96 trials (48 congruent, 12 per colour; 48 incongruent, each word/ink pair 4×), 16 practice; fixation 500 ms, 2 s window. Colour vision: intake question added in 0.3.1 (see Questionnaires). Quick-mode full-battery test 14/14 (order PVT→2-back→flanker→DSST→Stroop with breaks; DSST stopped at 19.99 s for a 20 s dev block; grading incl. deliberate errors; RT 250–254 / 301–303 ms for taps at 250 / 300 ms).
  - [x] 0.3.1-m2 (2026-10-22): intake question `colour_blind` (required); flanker 220 trials (55 per cell) to match the plan's ~4 min (measured: 3.87 min at a simulated mean RT of 546 ms). Emulator test 5/5 (question required, saved in `participants/{code}.intake`, in researcher intake CSV).
  - [x] Step 5 (2026-10-22): tests moved INTO the repo (`tests/`, see tests/README.md; the scratchpad copies kept getting deleted): `npm run test:tasks` (21 checks, quick mode), `test:schedule` (10, dev off), `test:e2e` (31, emulator: 8 sessions + quit/resume on a 2nd device + researcher download + 10 rule attacks), `timing` (real-length measurement). DSST block rewritten as a loop (listing 198 items and skipping unused ones left gaps in trial_index). Measured real-length battery (human-like RTs, excluding instruction reading ~1.5-2 min): familiarization 19.3 min (PVT 3.4, 2-back 4.7, flanker 5.0, DSST 1.7, Stroop 2.5, breaks 2.0); baseline/test 16.8 min (3.1 / 3.8 / 4.6 / 1.5 / 1.9 / 2.0). Plan target ~15 min for the 4-task main battery; pilot battery with Stroop is ~18.5 min incl. reading.
  - Firestore volume: ~550-620 trial writes per session. Free plan = 20,000 writes/day (~35 sessions/day) and 50,000 reads/day; a whole-study researcher download (~4,500 rows per participant) exceeds the read limit for > ~10 participants. Decide before the pilot: Blaze (pay-as-you-go) plan with a budget alert, or download in parts.
- [ ] **M3** — TloadDback fatigue task (titrated pace) + neutral video condition (version 0.4.0-m3)
  - Decisions (Abhi, 2026-10-22): calibration at the END of baselines 4 and 5 (after the battery and its ratings); T-fatigue uses the faster calibrated pace; compliance rule (analysis): weighted accuracy >= 70% over the 16 min AND no 2-minute stretch without a tap; 1 in 4 letters is a repeat; video left as a placeholder until Abhi picks one; test order = pre-generated random blocks of 4 (`TEST_ORDER` in js/forms.js, separate P and D lists). Never reaching 85% (decided 2026-10-24, Abhi delegated to Claude): if neither calibration passes, T-fatigue runs at 1500 ms and is flagged `std_source: "not-calibrated"`; the app excludes no one. Analysis: the session counts if it meets the same compliance rule as everyone; a sensitivity analysis repeats the main results without these participants. Must be written into the plan. Plan's bibliography says Borragan 2017; the paper is 2016 (Front Hum Neurosci 10:86).
  - [x] Counterbalancing: random blocks of 4 (schedule test 12/12).
  - [x] TloadDback (2026-10-22/23): `js/plugin-tload.js` (one block = one trial/data row with EVERY item inside: [pos, char, kind, target, response, rt, correct]; item k at exactly k x pace via rAF; 100 ms blank at the end of each item so a repeated character is visibly new; frame-skipped items recorded as "skipped"), `js/tload.js` (familiarization letters/digits/both at 1500 ms; calibration from 1400 ms, -100 ms per passed block, after the first fail confirm the last passed speed until passed 3x, weighted acc 65% letters/35% digits >= 85%; 16-min main task in 2-min chunks, one continuous stream), streams in `TLOAD_STREAMS` (js/forms.js; letters A C E L N P R T U, digits 1-9 without 5; two different calibration sets for B4/B5). Results: `tload_calibration_result` rows, read back by `loadCalibrationResults()` (storage.js) at the start of T-fatigue; `chooseTloadStd()` picks the faster calibrated pace. Quick mode: `&calibrate=1|2`, `&std=900`.
  - Tests: `test:calibration` 11/11; `test:e2e` 35/35 (calibrations saved in sessions 5+6, T-fatigue ran at the faster one read back from Firestore); `test:tload` passed 19/19 several times on 2026-10-22, but later runs stalled on timer-driven screens (break countdown, unanswered PVT) while the Mac was swapping heavily/asleep (test-runner timers delayed 12-959 s). Rerun `test:tload` on an idle/restarted Mac before relying on it.
  - [x] Neutral 16-min video (T-rest, 0.5.2-m4, 2026-11-23): first 16 min of "Very Relaxing 3 Hour Video of SMALL Waterfall" (Alsea Falls, Oregon; natural sound) by MoneySavingVideos, **CC BY 3.0** (free to use with credit: credit line shown under the video; cite it in the methods), streamed from Wikimedia Commons (no ads, no tracking; replaced a YouTube video Abhi first chose, at his request for a licence-free video). `js/plugin-rest-video.js` = plain HTML <video>: 480p VP9 WebM (Safari iPadOS 17.4+), 360p QuickTime fallback (the file used is saved as `video_source`); no controls, transparent layer blocks taps, auto-resume if paused, ends at 16:00 of VIDEO time, safety net after 30 min. Data row `rest_video`: video_source, video_seconds_watched, wall_seconds, ended_by, n_pauses, n_stalls, hidden_seconds, error, events. `npm run test:video` 8/8 (Chromium + WebKit) and an emulated iPad played it. Needs internet (Wikimedia sees the device IP: mention in the privacy plan).
  - Session lengths shown to participants: familiarization 30, baseline 20 (B4/B5 with calibration 35), test 40 minutes.
- [ ] **M4** — full session flow, version tagging (`git tag v1.0-pilot`), timing-check page, GitHub Pages deploy (version 0.5.0-m4)
  - [x] All 8 sessions open (`sessionsAvailable: 8`); home page says "Session N of 8 is ready" / "completed all 8 sessions".
  - [x] Enrollment switch `CONFIG.ENROLLMENT_OPEN` (false until IRB/SRC approval): new REAL sign-ups refused with a notice ("This study isn't open to new participants yet"), nothing sent to Firebase; `?dev=1` sign-ups still work. Browser-side only; the database's own sign-up lock (below) is the one a visitor can't change.
  - [x] `timing.html` + `js/timing-check.js`: run on each study iPad; measures screen refresh/dropped frames, timer lateness, stimulus-onset-to-frame delay, touch event-to-code delay and click-vs-pointerdown lag; "Copy results" for the lab notebook. Cannot measure touch-screen hardware delay (needs a high-speed camera). Emulated iPad: 59 Hz, 0% dropped, timers <= 2 ms late, onset 6.5 ms mean, touch handling < 1 ms.
  - [ ] GitHub Pages: repo is public; Abhi enables Pages (Settings -> Pages -> Deploy from branch main / root) and adds `aditriaaa.github.io` to Firebase Auth -> Settings -> Authorized domains. `.nojekyll` added so files are served as-is. Site: https://aditriaaa.github.io/cognitive-test/
  - [ ] `git tag v1.0-pilot`: ONLY when the protocol is final (mentor-confirmed numbers, video chosen, IRB/SRC approved); then set ENROLLMENT_OPEN to true in the same tagged version.
- [x] **0.5.3-m4 (2026-11-23): forgot password + time of day.** "Forgot password?" on the login screen -> `screen-reset` -> `sendPasswordReset()` (storage.js) = Firebase's own reset email (Firebase hosts the new-password page; this site never sees passwords); same message whether or not the email has an account (no enumeration). The email's wording/sender can be edited in the Firebase console (Authentication -> Templates -> Password reset). `npm run test:reset` 10/10 (emulator: link created, unknown email gets same message and no link, new password works, old refused). Time of day: Abhi chose RECORD ONLY (no blocking/warning): every row now has `session_start_local` ("YYYY-MM-DD HH:MM:SS", device time) next to `session_start` (UTC) and `timezone`; the "same 2-hour window" is checked in the analysis. Tasks test 22/22 (local time matches UTC start).
- [x] **Consent (0.6.0, 2026-11-24). ONE form for everyone** (Abhi: no age question, no age restriction, nobody excluded): "Create account" -> `screen-consent` = study description + participant ticks "I agree" and types full name (REQUIRED: this is the consent) + "If you are under 18: a parent or guardian" section (tick + name; OPTIONAL, but must be completed if started) + "Print or save a copy". Typed name = electronic signature (the IRB must accept it). The plan requires parental permission for minors: compare `consent_guardian_permission` with the intake age in the analysis. Wording in `js/consent.js` (written by Claude from the plan; on 2026-11-24 Abhi asked for reasonable defaults instead of [brackets], version DRAFT-2026-11-24.2: only the student researcher + adult sponsor see the data; names/emails deleted within 1 year after the study ends, coded answers may be kept; contacts = "the student researcher who invited you / their adult sponsor / the school's IRB via the sponsor" (no real names or emails in the public repo); session time + device type recorded, no location); `CONFIG.CONSENT {version, approved}` (approved: true, version 2026-11-24.2 since 0.6.2: Abhi reported the wording approved on 2026-11-24; text identical to DRAFT-2026-11-24.2): while not approved, DRAFT banner + real sign-ups refused by the app, and by the rules unless the browser sends approved == true (that value comes from the browser; the sign-up lock below is the real check). Storage: identity record gets {version, approved, signed_at, participant_name, guardian_name?}; research record gets {version, approved, signed_at, guardian_permission} (no names); researcher intake CSV has consent_version/approved/signed_at/guardian_permission. Rules (`firestore.rules`, MUST BE REPUBLISHED in the console or all sign-ups on the real project fail): consent required, no names in the research record, guardian_permission must match the identity record, real accounts need approved == true. Real sign-ups are still closed by `ENROLLMENT_OPEN: false` (now the only app switch doing so). TO DO for Abhi: check js/consent.js against the approved form word for word and keep the approval (who, date) in the lab notebook. The plan says participants "may skip any task"; the app only lets them stop (no per-task skip): decide with the IRB.
- [x] **Pastel look (0.6.1, 2026-11-24):** Abhi's choice: pastel purple/yellow/blue/pink/green, headings in Bubblegum Sans, text in Agrave Pro (both SIL Open Font License, from google/fonts, vendored with licences in `vendor/fonts/`). Only the app screens changed (home, consent, sign-up, questions, rating cards, instructions, breaks, researcher, timing). Task screens use separate frozen `--task-*` colours/font in css/style.css: PVT, 2-back, flanker, DSST, Stroop, TloadDback screenshots are pixel-identical before/after (Safari + Chrome engines, portrait + landscape). VAS line: same width, horizontal position and colour; the question/endpoint text is in Agrave Pro and the line sits 4 px higher. Freeze the look before IRB/SRC approval and do not change it mid-study.
- [x] **Sign-up lock (2026-11-24):** `settings/enrollment` in Firestore, made by hand in the console: `open` (boolean) and `consent_version` (string, must equal CONFIG.CONSENT.version). The rules refuse real (P###) accounts unless `open` is true and the consent version matches; missing record = closed. Nobody can read or change it from the website. Test (D###) and existing accounts are not affected. To open the study: lock record open: true AND `ENROLLMENT_OPEN: true`. Doesn't check who someone is (anyone with the link can join while open). Rules also require the same consent version in the identity and research records. Rules must be REPUBLISHED in the console. `npm run test:consent` 39/39, now attacks the rules directly and blocks every non-local address (it used to initialise the real project). Decisions by Abhi the same day: wording approved; parent section stays optional; skipping tasks will be changed in the plan; the consent form doesn't mention Wikimedia.
- [x] **Sign-up fixes (2026-11-26):** found by testing real sign-ups in a copy with enrollment open: (1) people signing up at the same moment all wanted the same next code and all but one were refused; now createAccount retries with the next code (up to 6 tries, random wait). (2) Page closed/connection lost after the login was made but before the records were saved left a stuck login ("already exists", and login silently returned to home); now signing up again with the same email AND password finishes it, a failed sign-up only deletes the login when it knows no records were saved, and logging in to such a login says what to do. `npm run test:signup` 11/11 (also passes with test mode off and enrollment open). Home page title (0.6.3, 2026-11-28, Abhi): "New Normal" with the full title "Bayesian Hierarchical Modeling for Personalized vs. Population-Based Cognitive Change Detection" under it; browser tab says "New Normal".
- [x] **Data check (2026-11-24):** Abhi chose to collect raw data and analyze later (no analysis in the app). `analysis/check_data.py` (standard-library Python, see analysis/README.md) reads the three researcher CSVs and proves, per complete session, that every planned measure can be computed: trials complete and in order, hard-rule-4 columns + local time + device, pre-session facts (sleep), all VAS, PVT/2-back/flanker/Stroop/DSST measures incl. RT CV and missing/anticipatory rate, calibration results (B4/B5), rest video, TloadDback compliance, intake incl. colour-blind. Runs at the end of `test:e2e` on the simulated study. Known gap it reports: no field for "logged technical failure" (no problem-report button yet). Before the pilot ends, the task scores + ICC must exist (they decide which 4 tasks the main study keeps).
- [x] **Clean-up (2026-11-23):** schedule rules moved from main.js to `js/schedule.js` (the schedule test now loads it instead of cutting functions out of main.js's text); developer tools (quick mode, broken-account tools) moved to `js/dev-tools.js`, so main.js is only the participant app; `startSession` reads plainly (one `online` flag instead of scattered QUICK checks); TloadDback block builders take values or functions directly (no build-then-overwrite); session-done screens in one table; tests reuse helpers.playSession. No behaviour change.

## Repo layout

```
index.html            all screens: home, create account, login, participant home, task area
researcher.html       researcher data page (CSV downloads)
timing.html           timing check to run on each study iPad (js/timing-check.js)
js/config.js          frozen protocol settings
js/plugin-vas.js      custom VAS plugin
js/plugin-pvt-touch.js custom PVT trial plugin
js/pvt.js             PVT block builder
js/survey.js          questionnaires
js/consent.js         consent form wording, one form for everyone (approved wording: do not change)
js/firebase-setup.js  Firebase config + connection (?emulator=1 for local testing)
js/storage.js         accounts + session/trial uploads (Firebase), identity kept apart from code-only research data; local backup copy
firestore.rules       database security rules (paste into Firebase console)
tools/serve.py        local test server with caching off (python3 tools/serve.py → http://localhost:8000/); use instead of http.server, which let Safari run stale JS
tools/make-forms.mjs  generates js/forms.js (seeded, reproducible)
firebase.json         emulator + rules config
analysis/             analysis code (separate from the app): check_data.py = data check, see analysis/README.md
tests/                automated tests (npm run test:tasks | test:schedule | test:e2e | timing), see tests/README.md
package.json          dev-only test tools (Playwright, firebase-tools); the website itself has no build step
vendor/firebase/      Firebase 12.19.0 compat SDK (do not edit)
js/researcher.js      researcher page: login check, session table, CSV downloads
js/battery.js         task order + 30 s breaks
js/plugin-touch-choice.js  shared stimulus + tap trial (flanker, 2-back, Stroop)
js/nback.js           2-back block
js/flanker.js         flanker block
js/dsst.js            digit-symbol block (symbols drawn as SVG)
js/stroop.js          Stroop block (pilot only)
js/plugin-tload.js    TloadDback block plugin (one block = one row with every item)
js/tload.js           TloadDback familiarization, calibration (B4/B5) and 16-min fatigue task
js/plugin-rest-video.js  T-rest 16-min nature video player (CONFIG.REST_VIDEO)
js/forms.js           GENERATED frozen trial orders, forms A/B (tools/make-forms.mjs)
js/main.js            participant app: screens, sign-up/login, participant home, session flow + saving
js/schedule.js        which session is next: plan, 24 h lock, calibration sessions (tested by tests/schedule.test.mjs)
js/dev-tools.js       developer-only tools: quick test mode, broken-test-account diagnosis/delete
css/style.css         layout and touch styles
vendor/fonts/         Bubblegum Sans + Agrave Pro and their licences
vendor/               jsPsych 8.3.0 + plugins (do not edit)
```

## Working style for Claude

- Small, reviewable steps; test before claiming something works.
- After each change, tell Abhi in plain words what it does and why, and what to test on the iPad.
- Don't add features beyond the protocol without asking; the protocol is fixed by the research plan.
