"""
pilot_reliability.py — test-retest reliability (ICC) of each task in the pilot.

The plan's prespecified rule: the main study keeps the 4 tasks (of 5) with the
best reliability across baseline sessions, and a task needs ICC >= 0.6.
This script computes that ICC for each task's score, from the researcher
downloads (same three files as check_data.py):

    python3 analysis/pilot_reliability.py TRIALS.csv SESSIONS.csv INTAKE.csv

What it uses
  - BASELINE sessions only (session_type "baseline", complete). The
    familiarization session is practice: recorded but not analysed (plan).
  - Prespecified session exclusions (CLAUDE.md): sleep < 5 h the night
    before -> whole session out; a task with > 30% missing/anticipatory
    trials (RT < 150 ms) -> that task's score out for that session.
    ("Logged technical failure" can't be applied yet: no report button.)
  - People with at least 2 usable baseline sessions (reliability needs repeats).

Scores (one per task, the "main" score listed in CLAUDE.md's battery table):
  PVT mean RT, 2-back d', flanker RT cost, DSST correct, Stroop RT cost.
  Secondary scores (accuracy, RT variability) are printed too.

ICC used: ICC(1), one-way random effects, single session, absolute
agreement (Shrout & Fleiss, 1979; McGraw & Wong, 1996, "case 1"). It is the
one that works when people have different numbers of sessions (unbalanced).
It asks: of all the differences in scores, how much is real differences
BETWEEN people, and how much is session-to-session noise WITHIN a person?
  ICC = (MSB - MSW) / (MSB + (n0 - 1) * MSW)
  MSB = between-person mean square, MSW = within-person mean square,
  n0 = the "average" number of sessions per person for unequal groups.
The 95% confidence interval uses the F distribution (McGraw & Wong, 1996).
A negative ICC means the within-person noise is larger than the
between-person differences (reliability effectively 0).

Standard-library Python only (no installs), like check_data.py.
Written with AI assistance (Claude), to be disclosed in the methods.
"""
import json
import math
import os
import statistics
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from check_data import (read_csv, num, is_true, pvt_measures, nback_measures,   # noqa: E402
                        conflict_measures, dsst_measures, MissingData)

MIN_SLEEP_H = 5            # prespecified: sleep < 5 h -> exclude the session
MAX_BAD_FRACTION = 0.30    # prespecified: > 30% missing/anticipatory -> exclude
ICC_THRESHOLD = 0.6        # prespecified reliability threshold

# (task label, function giving all measures, main score key, "higher is better?", secondary keys)
TASKS = [
    ("PVT",     pvt_measures,                          "mean_rt",  False, ["lapses", "rt_cv"]),
    ("2-back",  nback_measures,                        "d_prime",  True,  ["hit_rt", "rt_cv"]),
    ("Flanker", lambda r: conflict_measures(r, "flanker"), "rt_cost", False, ["accuracy", "rt_cv"]),
    ("DSST",    dsst_measures,                         "correct",  True,  ["rt_cv"]),
    ("Stroop",  lambda r: conflict_measures(r, "stroop"),  "rt_cost", False, ["accuracy", "rt_cv"]),
]

# ---------------------------------------------------------------------------
# F distribution quantile (for the confidence interval), standard library only.
# F CDF via the regularized incomplete beta function (Numerical Recipes 6.4).
# ---------------------------------------------------------------------------

def _betacf(a, b, x):
    tiny, qab, qap, qam = 1e-300, a + b, a + 1, a - 1
    c, d = 1.0, 1 - qab * x / qap
    d = 1 / (d if abs(d) > tiny else tiny)
    h = d
    for m in range(1, 300):
        m2 = 2 * m
        aa = m * (b - m) * x / ((qam + m2) * (a + m2))
        d = 1 + aa * d; d = 1 / (d if abs(d) > tiny else tiny)
        c = 1 + aa / c; c = c if abs(c) > tiny else tiny
        h *= d * c
        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2))
        d = 1 + aa * d; d = 1 / (d if abs(d) > tiny else tiny)
        c = 1 + aa / c; c = c if abs(c) > tiny else tiny
        delta = d * c
        h *= delta
        if abs(delta - 1) < 1e-12:
            break
    return h

def _betainc(a, b, x):
    if x <= 0: return 0.0
    if x >= 1: return 1.0
    front = math.exp(math.lgamma(a + b) - math.lgamma(a) - math.lgamma(b) + a * math.log(x) + b * math.log(1 - x))
    if x < (a + 1) / (a + b + 2):
        return front * _betacf(a, b, x) / a
    return 1 - front * _betacf(b, a, 1 - x) / b

def f_cdf(f, d1, d2):
    return _betainc(d1 / 2, d2 / 2, d1 * f / (d1 * f + d2)) if f > 0 else 0.0

def f_quantile(p, d1, d2):
    lo, hi = 0.0, 1.0
    while f_cdf(hi, d1, d2) < p:
        hi *= 2
    for _ in range(200):
        mid = (lo + hi) / 2
        if f_cdf(mid, d1, d2) < p: lo = mid
        else: hi = mid
    return (lo + hi) / 2

# ---------------------------------------------------------------------------
# ICC(1) for unbalanced data
# ---------------------------------------------------------------------------

def icc1(groups):
    """groups: {person: [score per session]} (each with >= 2 scores).
    Returns dict with icc, ci_low, ci_high, k (people), N (sessions)."""
    groups = {p: v for p, v in groups.items() if len(v) >= 2}
    k = len(groups)
    N = sum(len(v) for v in groups.values())
    if k < 2:
        return None
    grand = statistics.fmean([x for v in groups.values() for x in v])
    ssb = sum(len(v) * (statistics.fmean(v) - grand) ** 2 for v in groups.values())
    ssw = sum((x - statistics.fmean(v)) ** 2 for v in groups.values() for x in v)
    msb, msw = ssb / (k - 1), ssw / (N - k)
    n0 = (N - sum(len(v) ** 2 for v in groups.values()) / N) / (k - 1)
    if msw == 0:
        return {"icc": 1.0, "ci_low": None, "ci_high": None, "k": k, "N": N}
    icc = (msb - msw) / (msb + (n0 - 1) * msw)
    F = msb / msw
    d1, d2 = k - 1, N - k
    fl = F / f_quantile(0.975, d1, d2)
    fu = F * f_quantile(0.975, d2, d1)
    return {"icc": icc, "ci_low": (fl - 1) / (fl + n0 - 1), "ci_high": (fu - 1) / (fu + n0 - 1), "k": k, "N": N}

# ---------------------------------------------------------------------------

def fmt(x, d=2):
    return "  n/a" if x is None else f"{x:5.{d}f}"

def main(trials_path, sessions_path, intake_path):
    trials, sessions = read_csv(trials_path), read_csv(sessions_path)
    by_session = {}
    for t in trials:
        by_session.setdefault(t["session_id"], []).append(t)

    base = [s for s in sessions if s["session_type"] == "baseline" and is_true(s["complete"]) and not is_true(s["dev"])]
    base.sort(key=lambda s: (s["participant_id"], int(s["session_number"])))
    print(f"Baseline sessions (complete, real): {len(base)} from {len({s['participant_id'] for s in base})} people")
    print(f"App versions: {sorted({s['version'] for s in base})}\n")

    excluded = []
    scores = {label: {} for label, *_ in TASKS}       # task -> person -> [main score]
    secondary = {label: {k: {} for k in sec} for label, _, _, _, sec in TASKS}
    table = []
    for s in base:
        rows = by_session.get(s["session_id"], [])
        pid, n = s["participant_id"], s["session_number"]
        facts = next((x for x in rows if x["task"] == "presession_facts"), None)
        sleep = num(json.loads(facts["response"]).get("sleep_hours")) if facts else None
        if sleep is not None and sleep < MIN_SLEEP_H:
            excluded.append(f"{pid} S{n}: whole session (slept {sleep} h < {MIN_SLEEP_H} h)")
            continue
        line = [f"{pid} S{n}"]
        for label, fn, key, _, sec in TASKS:
            try:
                m = fn(rows)
            except MissingData as e:
                excluded.append(f"{pid} S{n} {label}: {e}"); line.append("   -"); continue
            bad = m.get("missing_or_anticipatory")
            if bad is not None and bad > MAX_BAD_FRACTION:
                excluded.append(f"{pid} S{n} {label}: {bad:.0%} missing/anticipatory > 30%")
                line.append("   x"); continue
            scores[label].setdefault(pid, []).append(m[key])
            for k in sec:
                if m.get(k) is not None:
                    secondary[label][k].setdefault(pid, []).append(m[k])
            line.append(f"{m[key]:.2f}" if key == "d_prime" else f"{m[key]:.0f}")
        table.append(line)

    print("Main score per baseline session (- = could not compute, x = excluded):")
    print(f"  {'':9}" + "".join(f"{label:>10}" for label, *_ in TASKS))
    units = ["mean RT ms", "d'", "cost ms", "correct", "cost ms"]
    print(f"  {'':9}" + "".join(f"{u:>10}" for u in units))
    for line in table:
        print(f"  {line[0]:9}" + "".join(f"{c:>10}" for c in line[1:]))
    print("\nExcluded:" if excluded else "\nExcluded: nothing")
    for e in excluded:
        print("  " + e)

    print(f"\nTest-retest reliability, ICC(1) with 95% CI (prespecified threshold: {ICC_THRESHOLD}):")
    print(f"  {'Task':8} {'score':12} {'ICC':>6}   {'95% CI':^17}  people/sessions  meets 0.6?")
    results = []
    for label, _, key, _, sec in TASKS:
        r = icc1(scores[label])
        if r is None:
            print(f"  {label:8} {key:12}  not enough people with 2+ sessions"); continue
        results.append((label, r))
        ci = f"[{fmt(r['ci_low'])}, {fmt(r['ci_high'])}]"
        print(f"  {label:8} {key:12} {fmt(r['icc'])}   {ci:17}  {r['k']} / {r['N']}"
              f"{'':10}{'yes' if r['icc'] >= ICC_THRESHOLD else 'no'}")
    print("\n  Secondary scores (ICC only, for context):")
    for label, _, _, _, sec in TASKS:
        parts = []
        for k in sec:
            r = icc1(secondary[label][k])
            if r: parts.append(f"{k} {fmt(r['icc'])}")
        print(f"  {label:8} " + "   ".join(parts))

    if results:
        worst = min(results, key=lambda x: x[1]["icc"])
        print(f"\nLowest main-score ICC: {worst[0]} ({worst[1]['icc']:.2f}).")
        print("Read with the confidence intervals: with this few people they are very wide,")
        print("so the ranking can change as more pilot data comes in.")

if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit("usage: python3 analysis/pilot_reliability.py TRIALS.csv SESSIONS.csv INTAKE.csv")
    main(*sys.argv[1:])
