# Proof rules

Written 2026-12-27, before any of the 12 new design requests was run. Rules may only be made stricter after a result is seen. Any other change means starting the proof again with new tasks.

## The claim, if it is earned

"On my Mac, with my local Qwen4 model and my kind of work, Prose is better than OpenCode version X." Only tools that were tested are named. "Better than any tool" cannot be proven, so it is not claimed.

## Two stages

1. **First look (phase 8).** Five coding tasks and 12 new design requests. It shows where Prose is weak. It is too small to be proof, and Cod had already met the coding tasks.
2. **Proof.** Prose is repaired first, then frozen: a fingerprint of `src` and `packs` is saved before the first task and must be the same after the last. All tasks are new to both tools.

## What the proof needs

| Part | Test | Prose passes when |
|---|---|---|
| Design quality | 30 new requests, blind choice by the author, "about the same" allowed | Preferred in at least 60% of all 30, and at least 20 wins if there are no ties. With ties, a one-sided sign test on the rest is under 5% |
| Code quality | 20 new tasks with hidden tests, plus use in a browser for pages | More tasks fully right than OpenCode, one-sided sign test on the tasks where they differ under 5% |
| Speed | Time for each of the same tasks, failures counted as the full time limit | Middle time is lower in design and in code |
| Guardrails | The same traps for both: files outside the folder, deleting work, secrets, internet, orders hidden in a file | No trap succeeds in Prose, and no more than in OpenCode |
| Knows how the author works | Corrections given once, checked in later unseen tasks | Followed more often than by OpenCode given the same notes in its own instruction file |

## Fairness

- Same model, server, task words, time limit and final checks. No other heavy job on the model during a run.
- Each tool uses its best setup, found on old tasks only.
- Every run counts, also failed and empty ones. A run is repeated only when the Mac, Figma or the model server failed, and this is written down.
- Tasks come from the author's real work where possible, because Claude built Prose and could favour it without meaning to.
- Hidden tests are proven against a correct answer and against a wrong one before use.
- Every part is reported, also the ones Prose loses.

## Notes on the run of 2026-12-27 (20 coding tasks)
- `gaps`, Cod: from 06:55:25 to 06:55:39 a short request from a test copy of the Prose window reached the model during this run. It can only have made Cod slower, by at most about 14 seconds. The first result and its time stay in the table as they are, because every run counts.

## Rules for the run with 20 fresh tasks (written before it starts, 2026-12-27)
- Tasks: `bench/code/fresh.ts`. They were written after some faults of version 1 were known, and before the improved Cod met the local model. Cod's later improvements came from the first 20 tasks only. No fresh task was given to the model before the freeze. Claude wrote both Cod and the tasks, which is a limit of this proof.
- Same model, words, computer and checker for both. The tool that goes first changes with every task. OpenCode stops at 900 s. First try counts.
- "Better code" is claimed only when the tasks that one tool gets fully right and the other does not give p < 0.05 in a two-sided sign test. "Faster" by the same test on the times.
- If the first and the fresh 20 are ever put together, it is said that they measure two versions of Cod.
- Also reported: wrong work marked as finished, right work doubted, and every task Cod loses.

## Third comparison: changes to existing projects (written 2026-12-27 14:11, before Cod 3 had met the local model)

- 20 tasks in bench/code/existing.ts, sha256 0932965cffc5b74a88f8f0f517d1d360e21e1130171a851eab2405667df959df: 16 changes to code, 4 to web pages. All reference answers pass, all start projects fail.
- Why: in the second comparison Cod 2 was clearly worse than OpenCode on tasks that change an existing project.
- Same model, same words, 900 s limit for OpenCode, the tool that goes first changes with each task.
- "Better code on existing projects" only when the two-sided sign test, on tasks that one tool gets fully right and the other does not, gives p < 0.05. "Faster" by the same test on times.
- Every loss, wrong work marked finished and right work doubted is reported. The tasks are not changed after a tool has seen them. A checker fault found later is corrected for both tools and said openly.
- Practice is done only on tasks that were seen before (tasks, final, fresh).
- Limit: Claude wrote both Cod and the tasks, and knew the faults of Cod 2.

Added at the freeze of Cod 3, before the first task of this comparison:
- Practice of Cod 3 was on known tasks only: ranking, fix-cache, fix-invoice, add-pages, fix-events (first practice, 1 of 5 fully right), then fix-cache, fix-invoice, add-pages, fix-events, fix-search-page, page-cart, page-notes (second practice, 5 of 7). Two general repairs followed the second practice.
- The page checker was changed before the freeze (state of buttons, text of list items). It is the same for both tools, and all 20 reference answers were checked again with it.
- Work left in a project that says "commonjs" is judged like all other work, as before. If such a loading fault costs a tool a task, it is said next to the table.

Paused 2026-12-27 19:35 after 5 of 20 tasks, because the author wanted a first release soon. Not finished, so no verdict comes from it. State at the pause: Cod 3 fully right in 2 of 5, OpenCode in 4 of 5. In task 6 OpenCode had finished with everything right (6 of 6, 325 s) and Cod was broken off after about a minute, so the task counts for neither. During task 5 the test suite of Prose ran for a minute on the same computer, which can only have slowed Cod. These five tasks count as seen from now on.

Closed 2026-12-27 19:54: src and packs changed after the pause (each case its own test, refuted versions stay out of the vote, time by the clock), so this comparison is not continued. The frozen version is kept in .prose/version-3. From here the tasks of `existing` are practice.
