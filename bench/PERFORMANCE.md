# Performance

Made by `npm run bench:report`. Same Mac, same local model, same Figma file.

| Measure | Version 1 target | Prose | OpenCode, official Figma connection |
|---|---|---|---|
| Startup tokens | Under 1,500 | 541 | Not measured |
| All code checks pass | 90% | 12 of 12 runs | Not measured |
| Requested text present | 100% | 100% | Not measured |
| Simple card, median | Under 45 s | 14 s (4 runs) | Not measured |
| Full mobile screen, median | Under 180 s | 25 s (4 runs) | Not measured |
| You prefer it in a blind A/B | 60% | Not measured | Not measured |
| Manual fixes per screen | 5 or fewer | Not measured | Not measured |

## Harder requests

Every run, oldest first. Prose was changed between runs using what these requests showed, so later runs are not a test on unseen work.

| Request | Run 1 | Run 2 |
|---|---|---|
| music-player | FAIL, 164 s | Pass, 30 s |
| dashboard | Pass, 164 s | Pass, 98 s |
| small-ticket | Pass, 74 s | Pass, 104 s |
| food-app | Pass, 151 s | Pass, 88 s |
| pricing-table | Pass, 58 s | Pass, 58 s |

## New requests, never seen before

First run only. Prose was not changed after the requests were written. Checks passed: 9 of 10 runs. Clean by eye: 3 of 10.

| Request | Try | Checks | Time | By eye |
|---|---|---|---|---|
| weather | 1 | Pass | 40 s | Clean |
| weather | 2 | Pass | 86 s | Flaw: stars used as weather icons |
| booking | 1 | Pass | 58 s | Flaw: selected day has no inner space |
| booking | 2 | Pass | 51 s | Flaw: selected day has no inner space |
| order-tracking | 1 | Pass | 71 s | Clean |
| order-tracking | 2 | Pass | 71 s | Clean |
| task-board | 1 | Pass | 51 s | Flaw: Done column sits lower than the others |
| task-board | 2 | Pass | 44 s | Flaw: Done column sits lower than the others |
| footer | 1 | Pass | 60 s | Flaw: Subscribe is under the field, not beside it |
| footer | 2 | FAIL | 122 s | Nothing built |

## Local model test (no Figma)

How well the model writes the Prose layout format.

| Test | Valid layouts | Valid first time | All requested text | Card, median | Screen, median |
|---|---|---|---|---|---|
| qwen4-lines | 12 of 12 | 9 of 12 | 12 of 12 | 15 s (4 runs) | 27 s (4 runs) |

Hermes and Pi are not measured. Hermes installs its own packages for a clean test, and Pi is not on this Mac.

## Coding: Cod version 1 and OpenCode 2.3.2, 20 unseen tasks, 2026-12-27

Same local model (Qwen4), same words, first try counts. Cod was frozen before the run (`bench/frozen.json`).

| Task | Cod | OpenCode |
|---|---|---|
| slug | 5/5, 97 s, passed | 5/5, 202 s |
| csv | 6/6, 149 s, passed | 6/6, 278 s |
| duration | 4/4, 107 s, passed | 4/4, 150 s |
| split | 5/5, 139 s, passed | 5/5, 132 s |
| shipping | 5/5, 197 s, best-effort | 5/5, 255 s |
| gaps | 6/6, 232 s, passed | 6/6, 268 s |
| password | 6/6, 170 s, unsure | 6/6, 357 s |
| ranges | 4/5, 281 s, passed | 4/5, 219 s |
| template | 7/7, 104 s, passed | 7/7, 234 s |
| history | 6/6, 168 s, passed | 6/6, 218 s |
| limiter | 5/5, 108 s, passed | 5/5, 146 s |
| fix-stock | 4/4, 249 s, passed | 4/4, 307 s |
| fix-nights | 4/4, 244 s, unsure | 4/4, 593 s |
| add-search | 6/6, 197 s, passed | 6/6, 648 s |
| fix-orders | 5/5, 223 s, passed | 4/5, 238 s |
| page-tasks | 7/7, 201 s, passed | 1/7, 447 s |
| page-tip | 5/6, 582 s, unsure | 4/6, 289 s |
| page-menu | 6/6, 321 s, passed | 6/6, 303 s |
| page-seats | 5/5, 464 s, passed | 5/5, 316 s |
| page-quiz | 4/5, 483 s, passed | 4/5, 900 s |

| Total | Cod | OpenCode |
|---|---|---|
| Tasks fully right | 17 of 20 | 15 of 20 |
| Hidden checks | 105 of 108 | 97 of 108 |
| Time | 4716 s | 6500 s |
| Faster on | 15 tasks | 5 tasks |

What this supports: Cod was faster (15 of 20, sign test p = 0.04). What it does not support: better code. Only two tasks separate the tools, which can be luck (p = 0.5).
Cod's faults: `ranges` and `page-quiz` were wrong but marked as finished; `shipping`, `password` and `fix-nights` were right but not marked as finished; on `page-tip` and `page-seats` a whole round was lost because the checker refused step names that its own guide had suggested.
OpenCode's faults: `page-tasks` does nothing in a browser because its code is never started; `page-quiz` was stopped at the limit of 900 s, so its real time is unknown.

## Coding: Cod version 2 and OpenCode 2.3.2, 20 fresh tasks, 2026-12-27

Same local model (Qwen4), same words, first try counts. Cod was frozen before the run (`bench/frozen-2.json`) and unchanged after it.

| Task | Cod | OpenCode |
|---|---|---|
| names | 4/4, 110 s, passed | 3/4, 900 s, stopped |
| amount | 4/4, 399 s, passed | 4/4, 188 s |
| renewals | 4/4, 819 s, passed | 3/4, 291 s |
| settings | 5/5, 172 s, passed | 5/5, 309 s |
| filters | 6/6, 184 s, passed | 5/6, 346 s |
| wrap | 5/5, 172 s, passed | 5/5, 328 s |
| ranking | 3/4, 379 s, passed | 4/4, 244 s |
| changes | 6/6, 461 s, passed | 6/6, 329 s |
| fix-cache | 3/7, 356 s, best-effort | 5/7, 595 s |
| fix-invoice | 3/6, 693 s, best-effort | 6/6, 784 s |
| add-pages | 2/5, 514 s, best-effort | 5/5, 336 s |
| fix-events | 3/7, 352 s, unsure | 6/7, 237 s |
| add-vouchers | 6/6, 343 s, passed | 5/6, 329 s |
| fix-search-page | 5/6, 237 s, passed | 6/6, 900 s, stopped |
| page-faq | 5/5, 136 s, passed | 3/5, 783 s |
| page-steps | 4/5, 293 s, passed | 3/5, 394 s |
| page-tabs | 5/5, 594 s, best-effort | 4/5, 900 s, stopped |
| page-cart | 4/6, 1153 s, best-effort | 6/6, 464 s |
| page-notes | 6/7, 167 s, passed | 6/7, 549 s |
| page-gallery | 5/6, 492 s, best-effort | 5/6, 901 s, stopped |

| Total | Cod | OpenCode |
|---|---|---|
| Tasks fully right | 10 of 20 | 9 of 20 |
| Right in one tool only | 6 | 5 |
| Hidden checks | 88 of 109 | 95 of 109 |
| Time | 8026 s | 10107 s |
| Middle time | 354 s | 370 s |
| Faster on | 12 tasks | 8 tasks |

Verdict: no winner. Quality p = 1.00, speed p = 0.50. OpenCode passed more hidden checks. On the six changes to existing projects Cod got 1 fully right, OpenCode 3.
Cod marked four wrong results as finished: `ranking`, `fix-search-page`, `page-steps`, `page-notes`. `page-tabs` was right but doubted.
Notes on fairness, the table stays as measured: in `page-tabs` all four page checks of OpenCode passed, and the lost check is a hidden test that could not load because OpenCode's package.json says "commonjs". Counted for OpenCode, both have 10 of 20. In `page-notes` Cod lost a check that the text area is empty after saving, which the request does not say in so many words.

## Notes added 2026-12-27

- The seconds that Cod reported left out its last look at open points. By the clock the 20 tasks of the second comparison took Cod 8155 s and OpenCode 10158 s. Cod is still faster on 12 and OpenCode on 8. Cod now measures by the clock.
- A third comparison was stopped after 5 of 20 tasks: Cod fully right in 2, OpenCode in 4. Too few for a verdict. Cod was changed afterwards, so it is not continued.
