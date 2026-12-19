/*
 * config.js — every setting that defines the protocol lives here.
 *
 * FREEZE THIS FILE before data collection. If you change anything here after
 * IRB/SRC approval, bump VERSION and log the change in your lab notebook.
 * Every row of every data file records VERSION, so you can always tell which
 * protocol produced which data.
 */
const CONFIG = {
  // Version history (every data row records VERSION):
  //   0.2.0: at-home accounts
  //   0.2.1: follow-ups only after "Yes", session 1 only
  //   0.2.2: caffeine detail split into "what" + "how much"
  //   0.3.0: battery of several tasks (M2, in progress)
  //   0.3.1: intake asks about colour blindness, flanker 220 trials (~4 min)
  //   0.4.0: TloadDback calibration (end of B4, B5) + 16-min fatigue task, test order random in blocks of 4 (M3, in progress)
  //   0.5.0: all 8 sessions open, enrollment switch (M4)
  //   0.5.1: T-rest video (YouTube, 16 min)
  //   0.5.2: T-rest video = CC BY waterfall video from Wikimedia Commons, plain video player
  //   0.5.3: forgot password, local session start time recorded
  //   0.6.0: consent form at sign-up (draft wording)
  //   0.6.1: pastel look around the tasks (task stimuli unchanged)
  //   0.6.2: consent wording marked approved, draft banner off (wording unchanged)
  //   0.6.3: study title on the home page
  //   0.7.0: video and fatigue task 10 min instead of 16 (Abhi, 2026-11-29), consent wording updated to match (new version 2026-11-29.1; adult sponsor approved by email the same day)
  //   1.0.0: pilot release (tag v1.0-pilot): sign-ups open (ENROLLMENT_OPEN true, 2026-11-29); protocol as 0.7.0
  //   1.0.1: encouraging line on the breaks between tasks ("Keep pushing! / Almost there! Only N tasks to go!") (Abhi, 2026-11-30)
  //   1.1.0: 2-back 84 trials / 25 matches (was 90 / 27, ~3.5 min), flanker 192 trials (was 220, ~4.0 min); forms regenerated (Abhi, 2026-11-30)
  //   1.2.0: TloadDback practice (end of session 5 / B4): each part runs once, no score shown, no "try again" loop (was: dual block repeated up to 5x until 85%, "You got X% right" after each part); speed test in session 5 = ONE round at 1400 ms, recorded as single_round, not used for the T-fatigue pace; session 6 calibration unchanged (Abhi, 2026-12-18)
  //   1.3.0: Stroop removed from the battery (pilot reliability: lowest ICC, 0.14, 4 people / 12 baselines; analysis/pilot_reliability.py); battery = PVT, 2-back, flanker, DSST. Consent says "four" tasks (version 2026-12-18.1). Colour-blind intake question kept (Abhi, 2026-12-18)
  //   1.4.0: minimum gap between sessions 8 h (was 24 h); consent "at least 8 hours apart" (version 2026-12-19.1, reported already approved) (Abhi, 2026-12-19)
  VERSION: "1.4.0",

  // Which session comes next is worked out automatically from how many
  // sessions the participant has COMPLETED (see nextSession() in js/schedule.js):
  //   session 1 = familiarization, then baselines, then the two test sessions.
  // ENROLLMENT SWITCH (hard rule 1: no participant data before IRB/SRC approval).
  // false = the site refuses NEW real (non-dev) sign-ups ("not open yet");
  // dev/test accounts (?dev=1) still work. Set to true only after approval.
  // The database has its own lock (settings/enrollment, see firestore.rules):
  // BOTH must be open before anyone can join.
  ENROLLMENT_OPEN: true,      // opened 2026-11-29 for the pilot (Abhi); the Firestore lock settings/enrollment must also be open

  // Consent / parental permission / assent (wording in js/consent.js).
  // approved: true since 2026-11-24: Abhi reported the wording approved. If the
  // wording ever changes, set this back to false (the form then shows a "not
  // approved" banner and real sign-ups are refused) until the new wording is
  // approved, and change version (it is saved with every consent).
  CONSENT: {
    version: "2026-12-19.1",   // "at least 8 hours apart" (was 24, 1.4.0); "four" tasks since 2026-12-18.1
    approved: true             // Abhi, 2026-12-19: reported the 8-hour gap as already approved (2026-12-18.1: Stroop removal; 2026-11-29.1: 10-min change)
  },

  SCHEDULE: {
    // How many sessions are offered (all 8 since M4). Lower it only to test.
    sessionsAvailable: 8,
    baselineSessions: 5,          // B1–B5 (may become 4 after the pilot)
    minHoursBetweenSessions: 8,   // protocol: sessions at least 8 h apart (was 24 until 1.4.0; not enforced in dev mode)

    // PLACEHOLDER RULE: check against the research plan before data collection.
    // Form alternates by session number: session 1 = A, 2 = B, 3 = A, ...
    formOrder: ["A", "B"],
    // Test-session order: random in blocks of 4 (research plan), pre-generated
    // in js/forms.js (TEST_ORDER) for participant numbers 1 to maxParticipants.
    maxParticipants: 400
  },

  PVT: {
    durationSeconds: 180,      // PVT-B length (Basner & Dinges, 2011)
    isiMinMs: 1000,            // random wait before each stimulus: 1–4 s
    isiMaxMs: 4000,
    responseTimeoutMs: 10000,  // no tap within 10 s = recorded as a miss
    feedbackMs: 1000,          // show the participant their RT for 1 s
    falseStartThresholdMs: 100,// taps faster than 100 ms after onset count as false starts
    practiceTrials: 5          // familiarization session only
  },

  // The battery: tasks in a FIXED order (research plan: "fixed task order,
  // standardized 30-second breaks between tasks"). Tasks are added to this list
  // as they are built (M2). The main study keeps the 4 most reliable tasks
  // (ICC >= 0.6). Stroop was in the pilot (until 1.2.0) and was dropped in
  // 1.3.0 (lowest pilot ICC); its code (js/stroop.js) and settings stay so the
  // pilot data can be read and the change can be undone.
  BATTERY: {
    order: ["pvt", "nback", "flanker", "dsst"],
    breakSeconds: 30
  },

  // 2-back (n-back paradigm, Owen et al., 2005). Letters appear one at a time;
  // tap MATCH when the letter is the same as the one two letters before.
  // PROPOSED VALUES: the research plan gives only "4 min; d′ and RT". Confirm before the pilot.
  // The letter sequences for forms A and B are pre-generated in js/forms.js.
  NBACK: {
    letters: ["B", "D", "F", "H", "K", "M", "R", "T"], // clearly different shapes
    trials: 84,                // 84 × 2.5 s = 3.5 min (was 90 / 3.75 min until 1.1.0)
    targets: 25,               // ~30% of trials are matches (was 27)
    practiceTrials: 20,        // familiarization only, with feedback
    practiceTargets: 6,
    letterMs: 500,             // letter visible for 0.5 s ...
    trialMs: 2500,             // ... then blank; a tap counts any time in these 2.5 s
    feedbackMs: 600
  },

  // Flanker (Eriksen & Eriksen, 1974), arrow version for touch screens.
  // PROPOSED VALUES: the research plan gives only "4 min; accuracy and
  // incongruent minus congruent RT cost". Confirm before the pilot.
  // The trial ORDER for forms A and B is pre-generated in js/forms.js.
  FLANKER: {
    trials: 192,               // ~4.0 min: 48 of each congruent/incongruent x left/right (was 220 / ~4.6 min until 1.1.0)
                               // Each trial ~1.05-1.1 s (0.5 s cross + typical 0.5-0.6 s response).
    practiceTrials: 12,        // familiarization session only, with feedback
    fixationMs: 500,           // "+" before each row of arrows
    responseWindowMs: 2000,    // no tap within 2 s = no response
    feedbackMs: 800            // practice feedback ("Correct" / "Wrong" / "Too slow")
  },

  // Digit-symbol substitution (DSST-style; Jaeger, 2018).
  // The key (digits 1-9, each paired with a symbol) stays on screen. A symbol
  // appears; the participant finds it in the key and taps its digit.
  // Score (analysis): correct items in 90 s.
  // PROPOSED VALUES: the research plan gives only "2 min; correct items per 90 s".
  // Symbol pairings and item order for forms A and B are in js/forms.js.
  DSST: {
    durationSeconds: 90,
    items: 198,                // 22 of each digit; more than anyone can do in 90 s
    practiceItems: 9,          // each digit once; familiarization only, untimed, with feedback
    feedbackMs: 600
  },

  // Stroop (pilot only; backup for the flanker). A colour word appears in a
  // coloured ink; tap the INK colour. Incongruent minus congruent RT = Stroop effect.
  // PROPOSED VALUES: not in the research plan yet. Confirm before the pilot.
  STROOP: {
    colors: { red: "#e53935", green: "#43a047", blue: "#1e88e5", yellow: "#fdd835" },
    trials: 96,                // 48 congruent (12 per colour) + 48 incongruent (each word/ink pair 4 times)
    practiceTrials: 16,        // 8 congruent + 8 incongruent
    fixationMs: 500,
    responseWindowMs: 2000,
    feedbackMs: 800
  },

  // TloadDback: the 10-min cognitive-fatigue task for the T-fatigue session
  // (Borragan et al., 2016; calibration as in the 2025 TloadDback calibration
  // study, PMC12330871). Letters and digits alternate on screen:
  //   letter -> tap SAME if it is the same as the previous letter (1-back)
  //   digit  -> tap ODD or EVEN (parity)
  // The pace ("STD": ms per item) is set per person by a calibration at the end
  // of the LAST TWO baseline sessions (B4 and B5, after the battery); the
  // T-fatigue session uses the faster pace that passed (2 calibrations, as the
  // 2025 study recommends). Item streams are pre-generated in js/forms.js.
  TLOAD: {
    letters: ["A", "C", "E", "L", "N", "P", "R", "T", "U"],   // as in the 2025 study
    digits: [1, 2, 3, 4, 6, 7, 8, 9],                          // 1-9 without 5
    letterTargetRate: 0.25,       // 1 in 4 letters repeats the previous letter (PROPOSAL; not in the papers)
    weights: { letters: 0.65, digits: 0.35 },   // weighted accuracy, as in the papers
    blankMs: 100,                 // each item blanks for its last 100 ms, so a repeated character is visibly new
    // Familiarization (first calibration session only)
    familiarizationStdMs: 1500,
    singleTaskItems: 30,          // letters-only block, then digits-only block
    dualBlockItems: 60,           // 30 letters + 30 digits (also the calibration block size)
    // (until 1.2.0 the dual block repeated, up to 5 times, until 85%, with the score shown)
    // Calibration: start at 1400 ms; each block passed -> 100 ms faster. After the
    // first failed block, go back to the last speed passed and repeat it until it
    // has been passed 3 times (a failure there -> 100 ms slower). Result = that speed.
    // Session 5 (first calibration) since 1.2.0: just ONE round at calibrationStartStdMs,
    // recorded (single_round: true), then the session ends; session 6 runs the full calibration.
    firstCalibrationOneRound: true,
    calibrationStartStdMs: 1400,
    stepMs: 100,
    passAccuracy: 0.85,           // weighted accuracy needed to pass a block
    passesNeeded: 3,
    minStdMs: 400,                // fastest pace ever used
    maxStdMs: 1500,               // slowest; if even this is not passed, "calibrated: false" (not excluded by the app)
    maxCalibrationBlocks: 16,     // safety limit (~15 min)
    // The fatigue task itself
    mainMinutes: 10,             // 10 min (Abhi, 2026-11-29; was 16 as in Borragan et al., 2016)
    chunkSeconds: 120,            // saved in 2-min chunks (one data row each, every item inside)
    // Prespecified compliance rule (applied in the ANALYSIS, recorded here):
    // the T-fatigue session counts only if weighted accuracy over the 10 min is
    // at least 70% and there is no 2-minute stretch without a single tap.
    compliance: { minWeightedAccuracy: 0.70, maxSecondsWithoutTap: 120 }
  },

  // Neutral video for the T-rest session, as long as the fatigue task, so both
  // test sessions are equal in length. The first 10 minutes
  // of a calm 3-hour video of a small waterfall (Alsea Falls, Oregon) with
  // natural sound, streamed from Wikimedia Commons (no ads, no tracking).
  // LICENCE: CC BY 3.0, author "MoneySavingVideos" (original on YouTube,
  // 2012): free to use with credit, so the credit line below is shown under
  // the video and must also be cited in the methods.
  // Commons page: https://commons.wikimedia.org/wiki/File:%E2%99%A5%E2%99%A5_Very_Relaxing_3_Hour_Video_of_SMALL_Waterfall.webm
  // The 10 minutes are counted in VIDEO time, so loading pauses don't shorten it.
  REST_VIDEO: {
    // Versions made by Commons, best first; the iPad plays the first it supports
    // (WebM: Safari on iPadOS 17.4+; the 360p QuickTime file is the fallback).
    sources: [
      { src: "https://upload.wikimedia.org/wikipedia/commons/transcoded/0/03/%E2%99%A5%E2%99%A5_Very_Relaxing_3_Hour_Video_of_SMALL_Waterfall.webm/%E2%99%A5%E2%99%A5_Very_Relaxing_3_Hour_Video_of_SMALL_Waterfall.webm.480p.vp9.webm", type: 'video/webm; codecs="vp9, opus"' },
      { src: "https://upload.wikimedia.org/wikipedia/commons/transcoded/0/03/%E2%99%A5%E2%99%A5_Very_Relaxing_3_Hour_Video_of_SMALL_Waterfall.webm/%E2%99%A5%E2%99%A5_Very_Relaxing_3_Hour_Video_of_SMALL_Waterfall.webm.360p.mpeg4.mov", type: "video/quicktime" }
    ],
    credit: "Video: &ldquo;Very Relaxing 3 Hour Video of SMALL Waterfall&rdquo; by MoneySavingVideos, CC BY 3.0, via Wikimedia Commons.",
    startSeconds: 0,             // from the beginning ...
    watchSeconds: 600,           // ... to 10:00 (Abhi, 2026-11-29; was 16:00)
    maxWallMinutes: 30           // safety net: if it can't play, move on after 30 min (logged)
  },

  // Dev mode (add ?dev=1 to the URL) shortens tasks for quick testing.
  // Every data row records dev=true, so test data can never be mistaken for real data.
  DEV: {
    pvtDurationSeconds: 15,
    breakSeconds: 3,
    flankerTrials: 12,         // first 12 trials of the form
    nbackTrials: 20,           // first 20 trials of the form
    dsstSeconds: 20,
    stroopTrials: 12,
    tloadBlockItems: 12,       // familiarization/calibration blocks of 12 instead of 30/60
    tloadMainSeconds: 40,      // fatigue task 40 s instead of 10 min ...
    tloadChunkSeconds: 20,     // ... in 20 s chunks
    restVideoSeconds: 15       // rest video: 15 s instead of 10 min
  }
};
