/*
 * main.js — the participant app: switches between screens, handles account
 * creation and login, shows the participant home page, and runs a session
 * with jsPsych.
 *
 * Where the rest lives:
 *   which session is next ......... js/schedule.js
 *   saving (Firebase + backup) .... js/storage.js
 *   the tasks ..................... js/battery.js and the task files
 *   developer/test tools .......... js/dev-tools.js (never seen by participants)
 *
 * Order of a session ("battery" = the tasks in CONFIG.BATTERY.order, js/battery.js):
 *   familiarization: welcome → pre-session facts → pre VAS → battery with practice → post VAS → end
 *   baseline:        welcome → pre-session facts → pre VAS → battery → post VAS
 *                    (→ TloadDback calibration at the end of baselines 4 and 5) → end
 *   test-rest /      welcome → pre-session facts → pre VAS
 *   test-fatigue:    → 10-min video (rest) OR 10-min TloadDback (fatigue)
 *                    → fatigue VAS (manipulation check) → battery → post VAS → end
 * (The one-time intake questions are on the Create account page instead.)
 *
 * Saving, under the participant CODE (never name or email):
 *   - when a session starts, a session record is created online (complete: false);
 *   - after EVERY trial, that trial is uploaded, and the data so far is also
 *     kept in the browser as a backup copy;
 *   - at the end, once every trial has reached the server, the session is
 *     marked complete. Only complete sessions move the schedule forward.
 * Because progress lives online, a participant can switch devices between sessions.
 */

const PARAMS = new URLSearchParams(window.location.search);

// ?quick=1 = quick test mode (js/dev-tools.js): no login, nothing uploaded.
// Only on this computer (localhost), never on the hosted site.
const QUICK = IS_LOCAL && PARAMS.get("quick") === "1";

// ?dev=1 = test mode: shorter tasks, no wait between sessions, dev=true on every row.
// The local emulator (?emulator=1) and quick mode are always dev mode.
const DEV = PARAMS.get("dev") === "1" || USE_EMULATOR || QUICK;

// Test mode normally SHORTENS every task (CONFIG.DEV). Adding &full=1
// (e.g. ?dev=1&full=1) keeps test mode (dev=true on every row, no wait between sessions)
// but runs every task, break, video and the fatigue task at its REAL length,
// to check a whole session on a real iPad. Real participants are never in
// test mode, so this can't affect them.
const SHORT = DEV && PARAMS.get("full") !== "1";

// ---------------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------------

const SCREENS = ["home", "consent", "signup", "login", "reset", "dashboard"];

function show(name) {
  for (const s of SCREENS) document.getElementById("screen-" + s).hidden = s !== name;
  document.getElementById("jspsych-target").hidden = true;
  document.querySelectorAll(".errors").forEach((ul) => { ul.innerHTML = ""; });
  document.getElementById("reset-sent").hidden = true;
  window.scrollTo(0, 0);
  if (name === "dashboard") renderDashboard();
  if (name === "consent") startConsent();
  if (name === "signup") {
    if (!pendingConsent) return show("consent");   // the consent step always comes first
    document.getElementById("consent-summary").textContent = `Consent signed by ${pendingConsent.participant_name}` +
      (pendingConsent.guardian_name ? `; permission by ${pendingConsent.guardian_name}.` : ".");
  }
}

// Shows a list of messages under a form (empty list = clear). textContent, so
// a message is always shown as plain text, never read as HTML.
function showErrors(form, errors) {
  const list = form.querySelector(".errors");
  list.replaceChildren(...errors.map((msg) => Object.assign(document.createElement("li"), { textContent: msg })));
}

const isEmail = (text) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text);

// Disables a form's submit button while `work` runs (no double taps), then
// re-enables it. Returns what `work` returns.
async function whileBusy(form, work) {
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  try { return await work(); } finally { button.disabled = false; }
}

// ---------------------------------------------------------------------------
// Consent (before Create account; wording in js/consent.js)
// ---------------------------------------------------------------------------
// ONE form for everyone, no age question, nobody excluded (Abhi, 2026-11-24).
// The participant ticks "I agree" and types their full name (required: this
// is the consent). A parent/guardian section underneath is for under-18s; it
// is optional here, but if it is started it must be completed (tick + name).
// "Signing" = tick + typed name (an electronic signature; the IRB must accept it).
// The record is kept until the account is created, then saved: names only in
// the identity record; version/time/whether a guardian signed in the
// code-only research record (js/storage.js).

let pendingConsent = null;

// Real sign-ups need open enrollment AND approved consent wording (dev testing always allowed).
function signupClosedReason() {
  if (DEV) return null;
  if (!CONFIG.ENROLLMENT_OPEN) return "This study isn't open to new participants yet.";
  if (!CONFIG.CONSENT.approved) return "The consent forms for this study haven't been approved yet.";
  return null;
}

function startConsent() {
  pendingConsent = null;
  const step = document.getElementById("consent-step");
  const closed = signupClosedReason();
  // The DRAFT notice only makes sense above a form someone can sign: shown in
  // test mode while the wording isn't approved, never on the "not open" notice.
  document.getElementById("consent-draft").hidden = CONFIG.CONSENT.approved || Boolean(closed);
  if (closed) {
    step.innerHTML = `<h1>Create account</h1><p class="errors">${closed}</p>
      <button type="button" class="link-btn" id="consent-back">Back</button>`;
    step.querySelector("#consent-back").addEventListener("click", () => show("home"));
    return;
  }
  const F = CONSENT_FORM;
  step.innerHTML = `
    <h1>${F.title}</h1>
    <div class="consent-text">${F.body}</div>
    <button type="button" class="link-btn" id="consent-print">Print or save a copy</button>
    <form class="form" id="consent-form" novalidate>
      <label class="check"><input type="checkbox" name="agree"> ${F.participant.agree}</label>
      <label>${F.participant.nameLabel}
        <input name="name" type="text" autocomplete="off" maxlength="80"></label>
      <fieldset class="consent-guardian">
        <legend>${F.guardian.heading}</legend>
        <p class="muted">${F.guardian.intro}</p>
        <label class="check"><input type="checkbox" name="guardian_agree"> ${F.guardian.agree}</label>
        <label>${F.guardian.nameLabel}
          <input name="guardian_name" type="text" autocomplete="off" maxlength="80"></label>
      </fieldset>
      <ul class="errors" aria-live="polite"></ul>
      <button type="submit" class="jspsych-btn big-btn">Continue</button>
      <button type="button" class="link-btn" id="consent-back">Back</button>
    </form>`;
  window.scrollTo(0, 0);
  step.querySelector("#consent-print").addEventListener("click", () => window.print());
  step.querySelector("#consent-back").addEventListener("click", () => show("home"));
  const form = step.querySelector("#consent-form");
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = form.name.value.trim();
    const guardianName = form.guardian_name.value.trim();
    const guardianStarted = guardianName !== "" || form.guardian_agree.checked;
    const errors = [];
    if (!form.agree.checked) errors.push("Tick the box to agree, or go back.");
    if (name.length < 2) errors.push("Type your full name.");
    if (guardianStarted && (!form.guardian_agree.checked || guardianName.length < 2)) {
      errors.push("Parent or guardian: tick the box and type your full name (or leave this part empty).");
    }
    showErrors(form, errors);
    if (errors.length) return;
    pendingConsent = { version: CONFIG.CONSENT.version, approved: CONFIG.CONSENT.approved,
                       signed_at: new Date().toISOString(), participant_name: name };
    if (guardianStarted) pendingConsent.guardian_name = guardianName;
    show("signup");
  });
}

// ---------------------------------------------------------------------------
// Create account
// ---------------------------------------------------------------------------

async function onSignup(e) {
  e.preventDefault();
  const form = e.target;
  const v = (name) => form.elements[name].value.trim();
  const intakeFields = [...document.querySelectorAll("#intake-fields input, #intake-fields select")];

  // Before IRB/SRC approval, only dev/test accounts can be made.
  const closed = signupClosedReason();
  if (closed) return showErrors(form, [closed]);
  if (!pendingConsent) return show("consent");

  const errors = [];
  if (!isEmail(v("email"))) errors.push("Enter a valid email address.");
  if (form.password.value.length < 8) errors.push("Password must be at least 8 characters.");
  if (form.password.value !== form.confirm_password.value) errors.push("The two passwords don't match.");
  if (!v("first_name")) errors.push("Enter your first name.");
  if (!v("last_name")) errors.push("Enter your last name.");
  // The intake fields carry their own rules (required, min, max) in survey.js.
  if (intakeFields.some((el) => !el.checkValidity())) {
    errors.push("Answer every question under \"About you\" (check that numbers are in a sensible range).");
  }
  showErrors(form, errors);
  if (errors.length) return;

  const intake = Object.fromEntries(intakeFields.map((el) => [el.name, el.value]));
  const result = await whileBusy(form, () => createAccount({
    email: v("email"), password: form.password.value,
    first_name: v("first_name"), last_name: v("last_name"),
    intake, consent: pendingConsent, dev: DEV
  }));

  if (!result.ok) return showErrors(form, [result.error]);
  form.reset(); // clears the passwords from the page
  pendingConsent = null;
  show("dashboard"); // Firebase logs the new account in automatically
}

// ---------------------------------------------------------------------------
// Login
// ---------------------------------------------------------------------------

async function onLogin(e) {
  e.preventDefault();
  const form = e.target;
  const result = await whileBusy(form, () => login(form.email.value, form.password.value));
  form.password.value = "";
  if (!result.ok) return showErrors(form, [result.error]);
  form.reset();
  show("dashboard");
}

// ---------------------------------------------------------------------------
// Forgot password
// ---------------------------------------------------------------------------

async function onResetPassword(e) {
  e.preventDefault();
  const form = e.target;
  const sent = document.getElementById("reset-sent");
  sent.hidden = true;
  if (!isEmail(form.email.value.trim())) return showErrors(form, ["Enter a valid email address."]);
  const result = await whileBusy(form, () => sendPasswordReset(form.email.value));
  if (!result.ok) return showErrors(form, [result.error]);
  showErrors(form, []);
  // Same message whether or not the email has an account.
  sent.textContent = "If there is an account for this email, a link to reset the password is on its way. " +
    "Check your inbox (and spam folder), then come back and log in.";
  sent.hidden = false;
}

// ---------------------------------------------------------------------------
// Participant home
// ---------------------------------------------------------------------------

async function renderDashboard() {
  const status = document.getElementById("dash-status");
  const greeting = document.getElementById("dash-greeting");
  greeting.textContent = "";
  status.innerHTML = `<p class="muted">Loading…</p>`;

  let account, record;
  try {
    account = await getCurrentAccount();
    if (account) record = await loadSessionRecord(account.participant_id);
  } catch (err) {
    console.error(err);
    // permission-denied here means the account's records are missing or
    // don't match (e.g. a participant record was deleted), not a network problem.
    if (err.code === "permission-denied") return showBrokenAccount(status);
    status.innerHTML = `<p class="errors">Couldn't load your account. Check your internet connection and reload the page.</p>`;
    return;
  }
  if (!account) {
    if (!fbAuth.currentUser) return show("home");
    // Logged in to Firebase but no identity record: the sign-up was cut off
    // (page closed or connection lost), or test data was deleted by hand.
    if (DEV) return showBrokenAccount(status);
    await logout();
    status.innerHTML = `<p class="errors">Setting up your account wasn't finished. Tap Create account and sign up
      again with the same email and password to finish it.</p>
      <button type="button" class="jspsych-btn big-btn" id="dash-finish-signup">Create account</button>`;
    document.getElementById("dash-finish-signup").addEventListener("click", () => show("consent"));
    return;
  }

  // textContent (not innerHTML) because the name was typed by the user.
  greeting.textContent = `Hi, ${account.first_name}`;

  const next = nextSession(record);
  const total = totalSessions(account.participant_id);
  if (next.finished) {
    status.innerHTML = `<p>You have completed all ${total} sessions. Thank you for taking part!</p>`;
  } else if (next.availableAt) {
    status.innerHTML = `
      <p>Thank you! Session ${next.number} of ${total} opens on <b>${next.availableAt.toLocaleString([], {
        weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</b>.
      Please come back then.</p>`;
  } else {
    status.innerHTML = `
      <p>Session ${next.number} of ${total} is ready.</p>
      <p class="muted">Find a quiet place where you won't be interrupted, and allow about ${sessionMinutes(next)} minutes.</p>
      <button type="button" class="jspsych-btn big-btn" id="start-btn">Start session</button>`;
    const startBtn = document.getElementById("start-btn");
    startBtn.addEventListener("click", async () => {
      startBtn.disabled = true; // no double starts
      const started = await startSession(account, next);
      if (!started) {
        startBtn.disabled = false;
        status.insertAdjacentHTML("beforeend",
          `<p class="errors">Couldn't start the session. Check your internet connection and try again.</p>`);
      }
    });
  }
}

// The login exists but its records are missing (usually test data deleted by
// hand). Participants see only the message; dev mode adds tools (dev-tools.js).
function showBrokenAccount(status) {
  status.innerHTML = `<p class="errors">Your account's records couldn't be found. Please contact the researcher.</p>`;
  if (DEV) showDevAccountTools(status);
}

// ---------------------------------------------------------------------------
// Timeline
// ---------------------------------------------------------------------------

const WELCOME = {
  type: jsPsychHtmlButtonResponse,
  stimulus: `<h2>Welcome</h2>
    <p>Thanks for taking part.</p>
    <p>First a few short questions, then some short tasks.<br>
    Please put your phone away and sit comfortably.</p>`,
  choices: ["Start"],
  data: { task: "welcome" }
};

const END = {
  type: jsPsychHtmlButtonResponse,
  stimulus: `<h2>All done. Thank you!</h2>
    <p>Your answers have been saved.</p>`,
  choices: ["Finish"],
  data: { task: "end" }
};

// T-rest: the 10-min neutral nature video (js/plugin-rest-video.js, settings
// in CONFIG.REST_VIDEO). Same length as the TloadDback task in T-fatigue.
function restVideo() {
  const V = CONFIG.REST_VIDEO;
  return {
    type: jsPsychRestVideo,
    sources: V.sources,
    credit: V.credit,
    start_seconds: V.startSeconds,
    watch_seconds: SHORT ? CONFIG.DEV.restVideoSeconds : V.watchSeconds,
    max_wall_minutes: V.maxWallMinutes,
    data: { task: "rest_video" }
  };
}

// next: { number, type, form, calibration (1, 2 or null), tload ({ std, source }, T-fatigue only) }
function buildTimeline(jsPsych, next) {
  const timeline = [WELCOME, preSessionFacts(), VAS_INSTRUCTIONS, ...preSessionVas()];

  // Test sessions: 10-min fatigue task or video, then the fatigue rating (manipulation check).
  if (next.type === "test-fatigue") timeline.push(buildTloadMain({ stdMs: next.tload.std, source: next.tload.source }));
  if (next.type === "test-rest") timeline.push(restVideo());
  if (next.type === "test-fatigue" || next.type === "test-rest") timeline.push(postManipulationVas());

  // The task battery (js/battery.js). Practice only in familiarization;
  // later sessions go straight to the real blocks.
  timeline.push(buildBattery(jsPsych, { practice: next.type === "familiarization", form: next.form,
                                     tasksAfter: next.calibration ? 1 : 0 }));
  timeline.push(...postSessionVas());

  // End of baselines 4 and 5: TloadDback calibration, AFTER the battery and its
  // ratings, so it cannot affect that day's battery data.
  if (next.calibration) timeline.push(buildTloadCalibration(jsPsych, { which: next.calibration }));

  timeline.push(END);
  return timeline;
}

// ---------------------------------------------------------------------------
// Run a session
// ---------------------------------------------------------------------------

// ID of one session attempt, e.g. P017_S03_baseline_2026-10-09_154210 (local
// start time). Dev sessions start with DEV_. Code only: no name or email.
// Used as the Firestore doc ID and (plus ".csv") as the backup copy's name.
function makeSessionId(participant_id, next, startDate) {
  const stamp = localDateTime(startDate).replace(" ", "_").replace(/:/g, "");   // 2026-10-09_154210
  return `${DEV ? "DEV_" : ""}${participant_id}_S${String(next.number).padStart(2, "0")}_${next.type}_${stamp}`;
}

// "YYYY-MM-DD HH:MM:SS" in the device's own time zone.
function localDateTime(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

// Columns added to EVERY row of the data. Participant code only: never name or email.
function rowMetadata(participant_id, next, startDate) {
  return {
    participant_id,
    session_number: next.number,
    session_type: next.type,
    form: next.form,
    version: CONFIG.VERSION,
    dev: DEV,
    session_start: startDate.toISOString(),                     // UTC
    // Local clock time the session started, e.g. "2026-11-23 19:04:12", for
    // checking the protocol's "same 2-hour time-of-day window" in the analysis
    // (recorded only; the app does not enforce it).
    session_start_local: localDateTime(startDate),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    // Device info: at home everyone uses their own device, so this records which. Not personal data.
    user_agent: navigator.userAgent,
    screen_w: window.screen.width,
    screen_h: window.screen.height,
    device_pixel_ratio: window.devicePixelRatio
  };
}

// Runs one session. Returns true once it is running, or false if it couldn't
// be started (e.g. no internet). In quick mode nothing is uploaded.
async function startSession(account, next) {
  const participant_id = account.participant_id;
  const startDate = new Date();
  const session_id = makeSessionId(participant_id, next, startDate);
  const target = document.getElementById("jspsych-target");
  const online = !QUICK;

  if (online) {
    try {
      // T-fatigue: the pace comes from the calibrations at the end of baselines 4 and 5.
      if (next.type === "test-fatigue") {
        next = { ...next, tload: chooseTloadStd(await loadCalibrationResults(participant_id)) };
      }
      // Log this attempt online BEFORE the first trial, so an interrupted session
      // still shows up as an incomplete attempt (and trials have a session to go in).
      await createSessionDoc(participant_id, session_id, {
        participant_id, session_number: next.number, session_type: next.type, form: next.form,
        version: CONFIG.VERSION, dev: DEV,
        start: startDate.toISOString(), end: null, complete: false, n_trials: null
      });
    } catch (err) {
      console.error(err);
      return false;
    }
  }

  const uploads = []; // one promise per trial upload
  const jsPsych = initJsPsych({
    display_element: target,
    on_trial_finish: (data) => {
      data.timestamp = new Date().toISOString(); // when this trial ended (UTC)
      // jsPsych's stored copy of this trial includes the rowMetadata columns.
      const row = jsPsych.data.get().last(1).values()[0];
      if (online) uploads.push(uploadTrial(participant_id, session_id, row));
      saveSessionData(session_id, jsPsych.data.get().csv(), false); // backup copy
    },
    on_finish: () => finishSession(jsPsych, participant_id, session_id, uploads, target, online)
  });
  jsPsych.data.addProperties(rowMetadata(participant_id, next, startDate));

  for (const s of SCREENS) document.getElementById("screen-" + s).hidden = true;
  // Remove the previous session's "Session complete" screen first, so it can't
  // flash up (or be tapped) before jsPsych draws the first screen.
  target.innerHTML = "";
  target.hidden = false;
  window.scrollTo(0, 0);
  if (online) window.addEventListener("beforeunload", warnOnLeave);
  keepScreenOn();

  jsPsych.run(buildTimeline(jsPsych, next));
  return true;
}

// End of a session: wait until every trial is on the server, then mark the
// session complete. The participant sees "Saving…" until then.
async function finishSession(jsPsych, participant_id, session_id, uploads, target, online) {
  const end = new Date().toISOString();
  jsPsych.data.get().addToAll({ session_end: end });
  saveSessionData(session_id, jsPsych.data.get().csv(), true); // backup copy
  if (!online) return showSessionDone(target, "quick");
  showSessionDone(target, "saving");

  // If the connection dropped, Firestore keeps retrying in the background;
  // after 10 s, tell the participant to keep the page open.
  const slow = setTimeout(() => showSessionDone(target, "slow"), 10000);
  let saved = true;
  try {
    // Every trial must be on the server BEFORE the session is marked
    // complete; after that, the database refuses new trials for it.
    await Promise.all(uploads);
    await completeSessionDoc(participant_id, session_id, end, jsPsych.data.get().count());
  } catch (err) {
    console.error(err);
    saved = false;
  }
  clearTimeout(slow);
  // Only now is it safe to leave the page.
  window.removeEventListener("beforeunload", warnOnLeave);
  stopKeepingScreenOn();
  showSessionDone(target, saved ? "saved" : "failed");
}

// state: "saving" | "slow" | "saved" | "failed" | "quick" (quick test mode)
function showSessionDone(target, state) {
  const screens = {
    saving: { text: "<p>Saving your answers…</p>" },
    slow: { text: "<p><b>Still saving.</b> Please keep this page open and check your internet connection.</p>" },
    saved: { text: "<p>Thank you! Your session has been saved.</p>", button: "Back to home" },
    failed: { text: "<p class=\"errors\"><b>Your session could not be uploaded.</b> A copy is kept in this browser. Please let the researcher know.</p>",
              button: "Back to home" },
    quick: { title: "Quick test finished", text: "<p>Nothing was uploaded. The data is only in this browser's backup copy.</p>",
             button: "Run again" }
  };
  const s = screens[state];
  target.innerHTML = `
    <div class="done-screen">
      <h2>${s.title || "Session complete"}</h2>
      ${s.text}
      ${s.button ? `<button type="button" class="jspsych-btn big-btn" id="done-btn">${s.button}</button>` : ""}
    </div>`;
  if (s.button) {
    target.querySelector("#done-btn").addEventListener("click", () =>
      (state === "quick" ? location.reload() : show("dashboard")));
  }
}

// ---------------------------------------------------------------------------
// Device housekeeping
// ---------------------------------------------------------------------------

// Keep the screen awake during a session so the device doesn't auto-lock
// mid-task (matters most in the 10-minute video, where nobody touches the
// screen). Screen Wake Lock: Safari 16.4+, Chrome; only on https (or
// localhost). If not supported or not allowed, nothing happens.
// The device cancels the request whenever the page is hidden (another app,
// Control Center, screen off), so ask again each time the page is shown.
let screenWanted = false;
let screenLock = null;   // the device's "stay awake" handle while we hold one
async function requestScreenOn() {
  if (!screenWanted || document.visibilityState !== "visible") return;
  if (screenLock && !screenLock.released) return;   // already held
  try {
    if ("wakeLock" in navigator) screenLock = await navigator.wakeLock.request("screen");
  } catch (e) { /* not allowed or not supported */ }
}
document.addEventListener("visibilitychange", requestScreenOn);
function keepScreenOn() { screenWanted = true; requestScreenOn(); }
// Session over: let the device auto-lock normally again.
function stopKeepingScreenOn() {
  screenWanted = false;
  if (screenLock) screenLock.release().catch(() => {});
  screenLock = null;
}

// Safari ignores user-scalable=no, so block the pinch gesture directly.
document.addEventListener("gesturestart", (e) => e.preventDefault());

// Warn if someone tries to leave or reload while a session is running.
function warnOnLeave(e) { e.preventDefault(); e.returnValue = ""; }

// ---------------------------------------------------------------------------
// Page setup
// ---------------------------------------------------------------------------

function setup() {
  if (DEV) {
    const banner = document.getElementById("dev-banner");
    banner.hidden = false;
    // Say which Firebase is in use, so a failed login is easy to explain.
    if (USE_EMULATOR) banner.textContent += " (local emulator: it must be running)";
    if (QUICK) banner.textContent = "QUICK TEST: no login, nothing uploaded";
    if (!SHORT) banner.textContent += " · FULL LENGTH";
  }
  document.getElementById("intake-fields").innerHTML = INTAKE_FORM_HTML;

  // Any button with data-go="signup" etc. switches to that screen.
  document.querySelectorAll("[data-go]").forEach((btn) =>
    btn.addEventListener("click", () => show(btn.dataset.go)));

  document.getElementById("signup-form").addEventListener("submit", onSignup);
  document.getElementById("login-form").addEventListener("submit", onLogin);
  document.getElementById("reset-form").addEventListener("submit", onResetPassword);
  document.getElementById("logout-btn").addEventListener("click", async () => {
    await logout();
    show("home");
  });

  if (QUICK) return startQuickSession();

  // Still logged in on this tab (e.g. after a reload)? Go straight to their page.
  waitForAuth().then((user) => show(user ? "dashboard" : "home"));
}

setup();
