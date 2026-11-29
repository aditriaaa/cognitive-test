# Automated tests

These tests drive the real website in WebKit (Safari's engine) with an
emulated iPad. A **simulated participant** taps each task a known number of
milliseconds after the stimulus appears, and makes some deliberate mistakes,
so the tests can check that reaction times and scores are recorded correctly.

All test data is dev/test data. Nothing here ever touches the real Firebase
project: tests use quick mode (nothing uploaded) or the local **Firebase
Emulator** (a fake Firebase on this computer).

## One-time setup

```
npm install                 # installs Playwright and firebase-tools (test tools only)
npx playwright install webkit
```

The emulator test also needs Java (e.g. `brew install --cask temurin`).

## Running

Start the local server first, in its own terminal: `python3 tools/serve.py`

| Command | What it checks | Needs | Time |
|---|---|---|---|
| `npm run test:tasks` | All five tasks in one quick-mode session: order, trials follow the frozen forms, scoring (incl. mistakes and no-taps), reaction-time accuracy, DSST time limit, 2-back pace | server | ~3 min |
| `npm run test:schedule` | Session plan, counterbalancing, 24-hour lock (with dev mode off) | nothing | 1 s |
| `npm run test:e2e` | The whole study in the emulator: sign-up, all 8 sessions, quitting and continuing on a second device, uploads, researcher download matches the uploads, security rules refuse 10 kinds of misuse; then runs `analysis/check_data.py` on the downloads | server + Java | ~12 min |
| `npm run test:consent` | Consent form in the emulator: closed for real visitors, no age question, DRAFT banner while not approved, participant must tick + type name, guardian part optional but completed if started, names only in the identity record; rules attacked directly (missing consent, names or email in the research record, mismatches); sign-up lock (missing, closed, wrong version, tampering) | server + Java | ~1 min |
| `npm run test:signup` | Sign-up under bad conditions in the emulator: 3/8 test and 5 real sign-ups at the same moment all get their own code; page closed mid sign-up, then finished by signing up again (same email + password; a different password can't); existing account; database unreachable; sign-up lock closed | server + Java | ~2 min |
| `npm run test:reset` | Forgot password in the emulator: reset link created, unknown email gets the same message and no link, the new password logs in and the old one is refused | server + Java | ~1 min |
| `npm run test:calibration` | TloadDback calibration rule: simulated people of known ability end at the right pace; pace choice for T-fatigue | nothing | 1 s |
| `npm run test:tload` | TloadDback in quick mode: familiarization + calibration lands at the simulated person's limit; the 10-min task (40 s in dev) keeps an exact pace, one continuous stream, every item scored, RT recorded | server | ~6 min |
| `npm run test:video` | T-rest video in Chromium and WebKit (15 s in dev): the Commons video loads with its licence credit, plays to the end point in video time, a tap doesn't pause it, data row saved. Needs internet | server | ~1 min |
| `npm run timing` | How long the real-length battery takes (a measurement, not pass/fail) | server | ~20 min |

Each test prints one PASS/FAIL line per check and a total at the end.

**Keep the Mac awake and not overloaded while tests run** (e.g. `caffeinate -dims npm run test:e2e`).
The tests use real timers; if macOS sleeps or is swapping heavily, timers in the
test browser stall and a session can time out (a helper prints "STUCK for 60 s"
with the screen it stopped on). That is the computer, not the app: rerun when
the Mac is idle or after a restart.

## How the timing checks work

The simulated participant schedules its tap for, say, 300 ms after the frame
on which the stimulus is drawn. If the app records 300–303 ms, the app's own
timing (requestAnimationFrame onset, `pointerdown` responses) adds at most a
few milliseconds. This checks the software; it does not measure the touch
screen's own delay, which needs a real iPad.
