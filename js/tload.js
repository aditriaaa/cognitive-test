/*
 * tload.js — the TloadDback parts of a session (cognitive-fatigue manipulation).
 *
 *   buildTloadCalibration  end of baselines 4 and 5 (after the battery):
 *                          finds the fastest pace this person can keep up
 *                          with at >= 85% weighted accuracy.
 *   buildTloadMain         the T-fatigue session: 10 minutes at that pace (CONFIG.TLOAD.mainMinutes).
 *
 * Settings: CONFIG.TLOAD. Item streams: TLOAD_STREAMS in js/forms.js.
 * Each block is one jsPsych trial (js/plugin-tload.js) whose data row holds
 * every item, so the raw responses are all kept.
 */

const TLOAD_RULES = `
  <p>Letters and numbers will take turns on the screen.</p>
  <div class="tload-rules">
    <div><b>Letter:</b> tap <b>SAME LETTER</b> if it is the same as the <b>previous letter</b>.<br>
      Otherwise, don't tap.</div>
    <div><b>Number:</b> tap <b>ODD</b> or <b>EVEN</b>.</div>
  </div>`;

// A text screen with one button. `stimulus` may be a function, worked out
// when the screen appears (e.g. to show the last block's score).
const tloadScreen = (stimulus, button = "Start", task = "instructions") => ({
  type: jsPsychHtmlButtonResponse, stimulus, choices: [button], data: { task }
});

// A pause that moves on by itself.
const tloadPause = (stimulus, durationMs) => ({
  type: jsPsychHtmlButtonResponse, stimulus, choices: [], trial_duration: durationMs,
  data: { task: "tload_pause" }
});

// One block of TloadDback (one jsPsych trial, js/plugin-tload.js).
//   stream, stdMs: values, or functions worked out when the block starts
//                  (the calibration picks the next stream and pace as it goes)
//   kinds: "letters", "digits" or "both" (which answer buttons are shown)
function tloadBlock({ stream, stdMs, phase, kinds = "both", data = {}, on_finish }) {
  const T = CONFIG.TLOAD;
  const value = (x) => (typeof x === "function" ? x() : x);
  return {
    type: jsPsychTload,
    stream,
    std_ms: stdMs,
    n_items: () => (SHORT ? Math.min(CONFIG.DEV.tloadBlockItems, value(stream).length) : value(stream).length),
    blank_ms: T.blankMs,
    weights: T.weights,
    show_letter_button: kinds !== "digits",
    show_digit_buttons: kinds !== "letters",
    data: { task: "tload", phase, ...data },
    on_finish
  };
}

// ---------------------------------------------------------------------------
// Calibration: which = 1 (end of B4, starts with a familiarization) or 2 (end of B5)
// ---------------------------------------------------------------------------
function buildTloadCalibration(jsPsych, { which }) {
  const T = CONFIG.TLOAD, S = TLOAD_STREAMS;
  const timeline = [];

  if (which === 1) {
    // Familiarization: each task on its own, then both together, at 1.5 s per item.
    const fam = T.familiarizationStdMs;
    timeline.push(tloadScreen(`<h2>Letters and numbers</h2>
      <p>One last task today. It has three short parts to learn it, then a speed test.</p>
      <p><b>Part 1: letters only.</b> Tap <b>SAME LETTER</b> when a letter is the same as the one just before it.
      Otherwise, don't tap.</p>`));
    timeline.push(tloadBlock({ stream: S.famLetters, stdMs: fam, phase: "familiarization-letters", kinds: "letters" }));
    // Each practice part runs ONCE and moves on. The score is saved in the data
    // row (letter/digit/weighted accuracy) but NOT shown, and there is no
    // "try again" (Abhi, 1.2.0: the repeats took up participants' time).
    timeline.push(tloadScreen(`<p><b>Part 2: numbers only.</b> Tap <b>ODD</b> or <b>EVEN</b> for each number.</p>`, "Next"));
    timeline.push(tloadBlock({ stream: S.famDigits, stdMs: fam, phase: "familiarization-digits", kinds: "digits" }));
    timeline.push(tloadScreen(`<h2>Part 3: both together</h2>${TLOAD_RULES}`, "Next"));
    // Both together: one block (the first of the pre-generated practice sequences).
    timeline.push(tloadBlock({ stream: S.famDual[0], stdMs: fam, phase: "familiarization-dual" }));
  }

  // Session 5 (calibration 1) since 1.2.0: ONE speed-test round at the starting
  // pace, its result saved, then the session ends (no repeats). It is flagged
  // single_round and not used to pick the T-fatigue pace: that comes from the
  // full calibration in session 6 (calibration 2).
  if (which === 1 && T.firstCalibrationOneRound) {
    timeline.push(tloadScreen(`<h2>One more round</h2>${TLOAD_RULES}
      <p>One round, a little faster. Just do your best. It takes about a minute.</p>`));
    timeline.push(tloadBlock({ stream: S.calibration[0][0], stdMs: T.calibrationStartStdMs, phase: "calibration",
                               data: { calibration: 1, block: 1 } }));
    timeline.push({
      ...tloadScreen("<h2>Done</h2><p>Thanks, that's the end of this task.</p>", "Continue", "tload_calibration_result"),
      on_finish: (data) => {
        const blk = jsPsych.data.get().filter({ task: "tload" }).last(1).values()[0];
        Object.assign(data, {
          calibration: 1, std_final: blk.std_ms, calibrated: false, single_round: true, n_blocks: 1,
          blocks: [{ std: blk.std_ms, accuracy: blk.weighted_accuracy, pass: blk.weighted_accuracy >= T.passAccuracy }]
        });
      }
    });
    return { timeline };
  }

  timeline.push(tloadScreen(`<h2>Speed test</h2>${TLOAD_RULES}
    <p>The items will come a little faster each round, until it gets hard.
    Just do your best. Each round takes about a minute.</p>`));

  // The calibration itself: one block at a time; calibrationState() decides
  // the next pace after each block. Calibration 1 and 2 use different sequences.
  const cal = calibrationState();
  let b = 0;
  timeline.push({
    timeline: [
      tloadBlock({ stream: () => S.calibration[which - 1][b], stdMs: () => cal.std, phase: "calibration",
                   data: { calibration: which },
                   on_finish: (data) => { data.block = b + 1; b++; cal.after(data.weighted_accuracy); } }),
      // Pause before the next round. After the last round it takes 0 s and shows
      // nothing (a skipped trial would leave a gap in trial_index).
      tloadPause(() => (cal.done ? "" : "<p>Next round starting...</p>"),
                 () => (cal.done ? 0 : (SHORT ? 1 : 4) * 1000))
    ],
    loop_function: () => !cal.done
  });

  // One row with the result, read back by the T-fatigue session.
  timeline.push({
    ...tloadScreen("<h2>Done</h2><p>Thanks, that's the end of this task.</p>", "Continue", "tload_calibration_result"),
    on_finish: (data) => Object.assign(data, {
      calibration: which, std_final: cal.result, calibrated: cal.calibrated,
      n_blocks: cal.blocks.length, blocks: cal.blocks
    })
  });
  return { timeline };
}

// The calibration rule as a small state machine (also used by the tests).
// Start at calibrationStartStdMs. Each block passed (>= 85%) -> 100 ms faster.
// After the first failure, go back to the last speed passed (or 100 ms slower
// than the start if none) and repeat it until it has been passed 3 times in
// total; a failure there -> another 100 ms slower. The result is that speed.
// If even maxStdMs is not passed, or maxCalibrationBlocks is reached:
// calibrated = false (the app does not exclude anyone; the analysis decides).
function calibrationState() {
  const T = CONFIG.TLOAD;
  const s = { std: T.calibrationStartStdMs, lastPassed: null, confirming: null, passes: {}, blocks: [],
              done: false, result: null, calibrated: false };
  const stop = (result, calibrated) => { s.done = true; s.result = result; s.calibrated = calibrated; };
  s.after = (accuracy) => {
    const pass = accuracy >= T.passAccuracy;
    s.blocks.push({ std: s.std, accuracy, pass });
    if (pass) s.passes[s.std] = (s.passes[s.std] || 0) + 1;
    if (s.confirming === null) {                 // still speeding up
      if (pass) {
        s.lastPassed = s.std;
        if (s.std - T.stepMs < T.minStdMs) s.confirming = s.std;
        else s.std -= T.stepMs;
      } else {
        s.confirming = s.lastPassed !== null ? s.lastPassed : s.std + T.stepMs;
        s.std = s.confirming;
      }
    } else if (!pass) {                          // confirming a speed, and failed
      s.confirming += T.stepMs;
      s.std = s.confirming;
    }
    if (s.confirming !== null && s.confirming > T.maxStdMs) return stop(T.maxStdMs, false);
    if (s.confirming !== null && (s.passes[s.confirming] || 0) >= T.passesNeeded) return stop(s.confirming, true);
    if (s.blocks.length >= T.maxCalibrationBlocks) return stop(s.confirming !== null ? s.confirming : s.std, false);
  };
  return s;
}

// Pace for the T-fatigue session, from the calibration results of B4 and B5:
// the fastest speed that was properly calibrated; if none was, the slowest
// result (flagged). Returns { std, source }.
function chooseTloadStd(results) {
  const T = CONFIG.TLOAD;
  results = results.filter((r) => !r.single_round);   // session 5's single round (1.2.0) doesn't count
  const good = results.filter((r) => r.calibrated);
  if (good.length) return { std: Math.min(...good.map((r) => r.std_final)), source: "calibrated" };
  if (results.length) return { std: Math.max(...results.map((r) => r.std_final)), source: "not-calibrated" };
  return { std: T.maxStdMs, source: "no-calibration-found" };
}

// ---------------------------------------------------------------------------
// The 10-minute fatigue task (T-fatigue session)
// ---------------------------------------------------------------------------
function buildTloadMain({ stdMs, source }) {
  const T = CONFIG.TLOAD, S = TLOAD_STREAMS;
  const totalMs = (SHORT ? CONFIG.DEV.tloadMainSeconds : T.mainMinutes * 60) * 1000;
  const chunkMs = (SHORT ? CONFIG.DEV.tloadChunkSeconds : T.chunkSeconds) * 1000;
  let pos = 0, prevLetter = null, elapsed = 0, chunk = 0;
  const minutes = Math.max(1, Math.round(totalMs / 60000));
  return { timeline: [
    tloadScreen(`<h2>Letters and numbers</h2>${TLOAD_RULES}
      <p>This time the task lasts <b>${minutes} minute${minutes === 1 ? "" : "s"}</b> without a break.
      Keep going and do your best the whole time.</p>`),
    {
      // One 2-minute chunk, repeated until 10 minutes; the stream continues
      // from where the last chunk stopped, so it is one continuous task.
      timeline: [{
        ...tloadBlock({ stream: S.main, stdMs, phase: "main", data: { std_source: source },
          on_finish: (data) => {
            data.chunk = ++chunk;
            pos = data.next_start; prevLetter = data.last_letter;
            elapsed += data.n_items * data.std_ms;
          } }),
        n_items: null,                                       // a chunk ends on time, not item count
        start: () => pos,
        prev_letter: () => prevLetter,
        duration_ms: () => Math.min(chunkMs, totalMs - elapsed)
      }],
      loop_function: () => elapsed < totalMs
    }
  ] };
}
