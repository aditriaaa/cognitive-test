/*
 * battery.js — puts the tasks together in the fixed order from CONFIG.BATTERY,
 * with a timed break between tasks (research plan: "fixed task order,
 * standardized 30-second breaks between tasks").
 *
 * practice: true in the familiarization session (each task starts with a short
 *           practice with feedback, then the real block without feedback).
 * form:     "A" or "B" (which frozen trial order to use, see js/forms.js).
 * tasksAfter: how many tasks still come after the battery in this session
 *           (1 in baselines 4 and 5, where the TloadDback calibration follows;
 *           otherwise 0). Only used for the "N tasks to go" count on the breaks.
 */
function buildBattery(jsPsych, { practice, form, tasksAfter = 0 }) {
  const builders = {
    pvt: () => buildPvt(jsPsych, {
      practice, durationSeconds: SHORT ? CONFIG.DEV.pvtDurationSeconds : CONFIG.PVT.durationSeconds }),
    nback: () => buildNback({ practice, form }),
    flanker: () => buildFlanker({ practice, form }),
    dsst: () => buildDsst({ practice, form }),
    stroop: () => buildStroop({ practice, form })
  };
  const breakSeconds = SHORT ? CONFIG.DEV.breakSeconds : CONFIG.BATTERY.breakSeconds;

  const order = CONFIG.BATTERY.order;
  const timeline = [];
  order.forEach((task, i) => {
    // tasks still to do after this break: this one and the rest of the battery, plus any after it
    if (i > 0) timeline.push(breakScreen(breakSeconds, order.length - i + tasksAfter));
    timeline.push(builders[task]());
  });
  return { timeline };
}

// The encouraging line on a break screen, from the number of tasks left.
// Fixed wording (added in 1.0.1): every participant sees the same line at the
// same point, so it can't make one session or one person differ from another.
function encouragement(tasksLeft) {
  const tasks = tasksLeft === 1 ? "1 task" : `${tasksLeft} tasks`;
  return tasksLeft <= 2 ? `Almost there! Only ${tasks} to go!` : `Keep pushing! Only ${tasks} to go!`;
}

// The same fixed-length break between every pair of tasks. It moves on by
// itself, so every participant rests for exactly the same time.
function breakScreen(seconds, tasksLeft) {
  let interval;
  return {
    type: jsPsychHtmlButtonResponse,
    stimulus: `<h2>Short break</h2>
      <p class="break-cheer">${encouragement(tasksLeft)}</p>
      <p>Relax for a moment. The next task starts by itself in</p>
      <p class="break-count"><span id="break-left">${seconds}</span> s</p>`,
    choices: [],
    trial_duration: seconds * 1000,
    on_load: () => {
      const end = performance.now() + seconds * 1000;
      interval = setInterval(() => {
        const el = document.getElementById("break-left");
        if (el) el.textContent = Math.max(0, Math.ceil((end - performance.now()) / 1000));
      }, 250);
    },
    on_finish: () => clearInterval(interval),
    data: { task: "break", tasks_left: tasksLeft }
  };
}
