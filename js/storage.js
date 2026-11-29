/*
 * storage.js — where things are kept.
 *
 * ONLINE (Firebase, see js/firebase-setup.js and firestore.rules):
 *   Login            email + password, handled entirely by Firebase Authentication.
 *   identities/{uid}     IDENTITY: email, first/last name, participant code, and
 *                        the signed consent (typed names). The ONLY place names
 *                        or an email are stored.
 *   participants/{code}  RESEARCH: code-only record with intake answers, consent
 *                        (version, time, whether a parent/guardian signed; no
 *                        names) and the dev flag.
 *   counters/...         hands out the next code: P001, P002, ... (dev: D001, ...)
 *   settings/enrollment  the sign-up lock (made by hand in the console; see firestore.rules)
 *
 *   participants/{code}/sessions/...   session attempts + trial-level data (see below)
 *
 * IN THIS BROWSER (localStorage), as a backup copy only:
 *   "cogbat_data_<session_id>.csv"   trial-level data for one session (CSV text)
 *   Uses the participant CODE only, never name or email (CLAUDE.md rule 5).
 */

// ---------------------------------------------------------------------------
// Accounts (Firebase)
// ---------------------------------------------------------------------------

// Plain-language messages for Firebase's error codes.
function friendlyAuthError(err) {
  switch (err && err.code) {
    case "auth/email-already-in-use": return "An account with this email already exists. Try logging in.";
    case "auth/invalid-email": return "Enter a valid email address.";
    case "auth/weak-password": return "Choose a longer password.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      // Same message either way, so the page doesn't reveal which emails have accounts.
      return "Email or password is incorrect.";
    case "auth/too-many-requests": return "Too many attempts. Please wait a few minutes and try again.";
    case "auth/network-request-failed": return "Couldn't reach the server. Check your internet connection and try again.";
    default:
      console.error(err);
      return "Something went wrong. Please try again.";
  }
}

const pad3 = (n) => String(n).padStart(3, "0");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const NO_CONNECTION = friendlyAuthError({ code: "auth/network-request-failed" });

// Creates the login, then (in ONE all-or-nothing database transaction) takes
// the next participant code and writes the identity and research records.
// consent: the signed consent record from the consent step (main.js). The
// signers' names go ONLY into the identity record; the research record gets
// the version, when, and whether a parent/guardian signed (no names).
// Returns { ok: true, participant_id } or { ok: false, error }.
//
// Two things that can go wrong are handled here:
//  - Several people signing up at the same moment all try to take the same
//    next code. The rules refuse everyone but the first, so the others wait a
//    random moment and try again with the next free code (up to 6 tries).
//  - The page is closed (or the connection lost) after the login is made but
//    before the records are saved: a login with no records. Signing up again
//    with the same email AND password finishes that account.
async function createAccount({ email, password, first_name, last_name, intake, consent, dev }) {
  let cred;
  try {
    cred = await fbAuth.createUserWithEmailAndPassword(email.trim(), password);
  } catch (err) {
    if (err.code !== "auth/email-already-in-use") return { ok: false, error: friendlyAuthError(err) };
    const unfinished = await signInToUnfinishedAccount(email, password);
    if (!unfinished.ok) return unfinished;
    cred = unfinished.cred;
  }
  const uid = cred.user.uid;
  const now = new Date().toISOString();
  const writeRecords = () => fbDb.runTransaction(async (tx) => {
    // Real participants get P001, P002, ...; dev/test accounts get D001, ...
    // so testing never uses up real participant numbers.
    const counterRef = fbDb.doc(`counters/${dev ? "dev" : "participants"}`);
    const counter = await tx.get(counterRef);
    const number = (counter.exists ? counter.data().last : 0) + 1;
    const code = (dev ? "D" : "P") + pad3(number);

    tx.set(counterRef, { last: number });
    // Research record: code only. Intake is stamped with version + dev flag.
    tx.set(fbDb.doc(`participants/${code}`), {
      participant_id: code, number, owner_uid: uid, dev, created_at: now,
      intake: { ...intake, submitted_at: now, version: CONFIG.VERSION, dev },
      consent: { version: consent.version, approved: consent.approved, signed_at: consent.signed_at,
                 guardian_permission: Boolean(consent.guardian_name) }
    });
    // Identity record: the only place names and the email live (incl. consent signatures).
    tx.set(fbDb.doc(`identities/${uid}`), {
      email: cred.user.email, first_name, last_name, participant_id: code, created_at: now, consent
    });
    return code;
  });

  const MAX_TRIES = 6;
  for (let attempt = 1; ; attempt++) {
    try {
      return { ok: true, participant_id: await writeRecords() };
    } catch (err) {
      console.error(err);
      // The records may have been saved even though the reply was lost.
      const saved = await savedCode(uid);
      if (saved) return { ok: true, participant_id: saved };
      if (err.code === "permission-denied" && attempt < MAX_TRIES) {
        // Probably someone else took this code a moment ago: wait, try the next one.
        console.warn(`Sign-up refused (try ${attempt}), trying again`);
        await wait(300 + Math.random() * 700 * attempt);
        continue;
      }
      // Give up. Remove the login only if we know no records were saved, so the
      // person can simply try again; if we can't tell (offline), the login stays
      // and signing up again with the same email and password will finish it.
      if (saved === null) { try { await cred.user.delete(); } catch (e) { /* ignore */ } }
      else { try { await logout(); } catch (e) { /* ignore */ } }
      if (err.code !== "permission-denied") {
        return { ok: false, error: "Your account couldn't be set up. Check your internet connection and try again." };
      }
      // Still refused after several tries. Real account: usually the sign-up lock
      // is closed or its consent_version doesn't match (settings/enrollment, see
      // firestore.rules). Either kind: the code counter doesn't match the
      // participant records (e.g. after deleting test data by hand).
      return { ok: false, error: dev
        ? "Dev mode: sign-up refused. Either counters/dev doesn't match the D### participant records " +
          "(the next code already exists; fix it in the Firebase console), or the rules refused the records."
        : "Your account couldn't be set up. Please contact the researcher." };
    }
  }
}

// After a sign-up attempt fails: the participant code already saved for this
// login, null if there are definitely no records, or undefined if it can't be
// checked (e.g. offline).
async function savedCode(uid) {
  try {
    const snap = await withTimeout(fbDb.doc(`identities/${uid}`).get({ source: "server" }), 8000);
    return snap.exists ? snap.data().participant_id : null;
  } catch (e) {
    return undefined;
  }
}

// Sign-up with an email that already has a login. If the password is right and
// the login has NO records (an earlier sign-up was cut off), log in so the
// sign-up can finish. Otherwise: the usual "already exists" message.
async function signInToUnfinishedAccount(email, password) {
  const exists = { ok: false, error: friendlyAuthError({ code: "auth/email-already-in-use" }) };
  let cred;
  try {
    cred = await fbAuth.signInWithEmailAndPassword(email.trim(), password);
  } catch (err) {
    // Wrong password (or similar): treat it as the normal "already exists" case.
    const tryAgainLater = ["auth/network-request-failed", "auth/too-many-requests"].includes(err.code);
    return tryAgainLater ? { ok: false, error: friendlyAuthError(err) } : exists;
  }
  const saved = await savedCode(cred.user.uid);
  if (saved === null) return { ok: true, cred };   // login without records: finish it
  await logout();                                    // a complete account (or can't tell)
  return saved === undefined ? { ok: false, error: NO_CONNECTION } : exists;
}

async function login(email, password) {
  try {
    await fbAuth.signInWithEmailAndPassword(email.trim(), password);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: friendlyAuthError(err) };
  }
}

// Sends Firebase's password-reset email (Firebase hosts the page where the new
// password is typed; this site never sees it). The reply is the same whether
// or not the email has an account, so the page can't reveal who is in the study.
// Returns { ok: true } or { ok: false, error }.
async function sendPasswordReset(email) {
  try {
    await fbAuth.sendPasswordResetEmail(email.trim());
  } catch (err) {
    if (err.code !== "auth/user-not-found") return { ok: false, error: friendlyAuthError(err) };
  }
  return { ok: true };
}

function logout() { return fbAuth.signOut(); }

// Firebase restores a login asynchronously on page load; wait for it once.
function waitForAuth() {
  return new Promise((resolve) => {
    const stop = fbAuth.onAuthStateChanged((user) => { stop(); resolve(user); });
  });
}

// The logged-in person's identity record, or null if nobody is logged in.
// { email, first_name, last_name, participant_id }
async function getCurrentAccount() {
  const user = fbAuth.currentUser || await waitForAuth();
  if (!user) return null;
  const snap = await fbDb.doc(`identities/${user.uid}`).get();
  return snap.exists ? snap.data() : null;
}

// ---------------------------------------------------------------------------
// Session data (Firebase)
// ---------------------------------------------------------------------------
//
//   participants/{code}/sessions/{session_id}
//       one doc per session ATTEMPT: number, type, form, version, dev,
//       start, end, complete, n_trials. Created when the session starts, so an
//       interrupted attempt still shows up (complete: false).
//   participants/{code}/sessions/{session_id}/trials/{trial_index}
//       one doc per jsPsych trial = one row of the raw data (CLAUDE.md rule 4),
//       uploaded the moment the trial ends. If the tab is closed mid-session,
//       every finished trial is already saved.
//
// session_id is e.g. P017_S03_baseline_2026-10-09_154210 (see makeSessionId in main.js).
// Code only, never name or email.

const sessionsCol = (code) => fbDb.collection(`participants/${code}/sessions`);

// Firestore waits (forever) instead of failing when the device is offline.
// For steps where the participant is waiting on screen, give up after a while.
function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))
  ]);
}

// Writes can occasionally be refused once and then succeed when sent again
// (seen in testing). Firestore does not retry a refusal itself, so try up to
// 3 times. If an earlier try did land after all, `alreadyDone(snapshot)` says
// so and that counts as success. Each retry is logged, so it can be noticed.
async function writeWithRetry(ref, write, alreadyDone) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await write();
    } catch (err) {
      try { if (alreadyDone(await ref.get())) return; } catch (e) { /* can't check; treat as not done */ }
      if (attempt >= 3 || err.code !== "permission-denied") throw err;
      console.warn(`Write to ${ref.path} refused (attempt ${attempt}), retrying`, err);
      await wait(500 * attempt);
    }
  }
}
const exists = (snap) => snap.exists;

// All session attempts for this participant, oldest first.
// Returns { participant_id, sessions: [...] } (the shape nextSession() expects).
async function loadSessionRecord(participant_id) {
  const snap = await sessionsCol(participant_id).orderBy("start").get();
  return { participant_id, sessions: snap.docs.map((d) => ({ id: d.id, ...d.data() })) };
}

// The TloadDback calibration results saved at the end of baselines 4 and 5
// (one "tload_calibration_result" row each), from complete sessions only, and
// only real or only dev sessions to match the current mode.
async function loadCalibrationResults(participant_id) {
  const { sessions } = await loadSessionRecord(participant_id);
  const done = sessions.filter((s) => s.complete && s.session_type === "baseline" && Boolean(s.dev) === DEV);
  const snaps = await Promise.all(done.map((s) => sessionsCol(participant_id).doc(s.id)
    .collection("trials").where("task", "==", "tload_calibration_result").get()));
  return snaps.flatMap((snap) => snap.docs.map((d) => d.data()));
}

// Creates the session doc before the first trial. Throws if it can't be saved.
function createSessionDoc(participant_id, session_id, entry) {
  const ref = sessionsCol(participant_id).doc(session_id);
  return withTimeout(writeWithRetry(ref, () => ref.set(entry), exists), 15000);
}

// Uploads one trial. Returns the upload's promise (resolves when the server has it).
// Firestore can't store nested arrays or undefined, so any object/array value is
// stored as JSON text, the same way it appears in jsPsych's CSV.
function uploadTrial(participant_id, session_id, trial) {
  const row = {};
  for (const [key, value] of Object.entries(trial)) {
    if (value === undefined) continue;
    row[key] = (value !== null && typeof value === "object") ? JSON.stringify(value) : value;
  }
  // Zero-padded so the docs sort in trial order: 0000, 0001, ...
  const trialId = String(trial.trial_index).padStart(4, "0");
  const ref = sessionsCol(participant_id).doc(session_id).collection("trials").doc(trialId);
  return writeWithRetry(ref, () => ref.set(row), exists);
}

// Marks the session complete. Call only after every trial upload has finished.
function completeSessionDoc(participant_id, session_id, end, n_trials) {
  const ref = sessionsCol(participant_id).doc(session_id);
  return writeWithRetry(ref, () => ref.update({ end, complete: true, n_trials }),
    (snap) => snap.exists && snap.data().complete === true);
}

// ---------------------------------------------------------------------------
// Local backup copy (this browser only)
// ---------------------------------------------------------------------------
// A second copy of each session's data in localStorage, in case an upload fails.

const DATA_PREFIX = "cogbat_data_";

// localStorage can be blocked or full (e.g. private browsing). This helper
// never throws: it returns true/false.
function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch (e) { console.warn("Could not save", key, e); return false; }
}

// Stored under "cogbat_data_<session_id>.csv".
function saveSessionData(session_id, csv, complete) {
  return writeJson(`${DATA_PREFIX}${session_id}.csv`, { csv, complete, saved_at: new Date().toISOString() });
}
