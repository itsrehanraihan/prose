# Prose: phases to finish

**Goal: the best and most optimized harness for working with a model you choose, local or your own API.** "Better than OpenCode or any other tool" is something the benchmarks have to show, task by task. So far there is no clear winner (see `bench/PROOF.md`).

**Prose is the main app. It runs specialist agents, and each one masters a single kind of tool** (the author, 2026-12-26):

| Agent | Works in | Status |
|---|---|---|
| Dez | Design: Figma now, Framer later | This is what phases 1 to 4 built, under the folder `packs/figma` |
| Cod | Code: develops, codes and tests | Phase 7 |
| Blender | 3D in Blender | After Cod |

Prose owns what they share: the work loop, questions and plan approval, memory, the model connection, the performance table.
Each agent owns its tool: the actions it can take, the docs, standards and guidelines, its checks, its lessons. It looks up the page it needs for a task instead of carrying every document at once, because a local model works worse with a full context.

## The environment (the author, 2026-12-26)

Prose is the author's own place to design and code: chat, sessions and branches, on a clean local model. Everything loads by purpose.

| Part | What it means here | Built in |
|---|---|---|
| Purpose profile | One folder per agent with its actions, knowledge, checks, lessons and model settings. Only the chosen one is loaded | Format in 5, second one (Cod) in 7 |
| Plan mode | Short questions, then a plan to edit and approve. The approved plan drives the work | 5 |
| Artifacts | Every result is a thing with versions: plan, design, photos, code, test report. Opens beside the chat | Plan in 5, code and tests in 7 |
| Context | A visible list of what the agent has loaded and how full its memory is. Things can be added or removed | 6 |
| Memory | Corrections become lessons that can be read and deleted | 6 |
| Harness | Act, compare, build, repeat. Checks decide what is done, and failed work is undone | Works for Dez. Shared by all agents in 7 |
| Shipping | Plan, Design, Build, Test, Ship in one session, each step starting from an approved artifact. Shipping always asks first | 7 |

"Better than any tool" is a goal to measure in phase 8, not a claim to make before.

One phase at a time. A phase is closed only when its finish line is met. The local model does the design work.

| Phase | What gets done | Finish line | Status |
|---|---|---|---|
| 1. Fair test | Five new requests, one try each, no code changes during the test | The author calls at least 4 of 5 good | Ran 2026-12-25: 4 of 5 pass the checks. The author was happy and asked for phase 2 |
| 2. Fix quality | Repair the causes found in phase 1, then five more new requests. Skipped if phase 1 meets its line | At least 4 of 5 good | Ran 2026-12-25: 5 of 5 pass the checks. The author moved on to phase 3 |
| 3. Photos | Suggest stock photos for each empty box, the author approves, Prose places them | A section with real photos, all words on photos readable | Done 2026-12-26: bakery and hotel, 5 approved photos, all words readable. Automatic search still needs a free Pexels key |
| 4. Full page | One command plans and builds a whole Home page in one look, then tablet and phone sizes | One page at three sizes, checks clean, the author would show it to a client | Closed by the author 2026-12-26: Tern House at three sizes, layout checks clean, 11 photos, all words on photos readable. Took four model runs with section notes from Claude. Known and left: Skua and Gull photos do not match "sea view", palms in the hero, invented contact details |
| 5. Ask and approve | Part of Prose itself, so every agent has it. One to four short questions, then a plan to approve before anything is built | Works on three vague requests | Done 2026-12-26: gym section, plant app screen and booking section went from a vague sentence to questions, plan, approval and a design in Figma. Claude played the person. Gym and plant passed the checks. Booking stopped on one gap rule that was too strict, since corrected. A cafe Home page got a good plan and was not built. Commands in the terminal still build at once |
| 6. Memory | Part of Prose itself, so every agent has it. Remembers corrections and learns from edits made in Figma. Each lesson can be read and deleted | Designs with memory beat designs without it | Built and working 2026-12-26, finish line not met: in a blind choice of three pairs the author saw no clear winner. Memory gets lessons followed, it does not make designs look better. Lessons come from corrections and Figma edits, each can be read, turned off, deleted or written by hand. Loaded files are listed and optional ones can be turned off. Test: three requests, three lessons, two rounds. Lessons followed: round 1 5 of 9 without memory and 8 of 9 with, round 2 6 of 9 and 9 of 9. Round 1 looked weaker with memory, so four layout checks were added and round 2 was made |
| 7. Second agent: Cod | Turns an approved Prose design into a working website and tests it. First separate the work loop from Figma, then try five small coding tasks with the local model | The site builds, its tests pass, links work and it matches the design at three sizes, without changing the core | Finish line met 2026-12-27 with one page, Tern House: built from the window, 6 tests pass, every link leads somewhere, 99.5 percent (desktop, tablet) and 99.7 percent (phone) the same as the Figma pictures, no problems at four more widths. Plain code carries the look over; the local model chooses links, title and description, so this does not show that the model can code a site by itself. Five coding tasks: all hidden tests passed (hours 5, basket 5, converter 7, repair 6, form 6), 1 or 2 rounds, 1 to 9 minutes each. Reading by eye found two faults the hidden tests missed: the form never sends a correct message, and the converter lets JavaScript: in capitals through. Two general rules were added and those two tried again. Three faults of our own checks refused good answers at first and were corrected |
| 8. Comparison | Same 12 tasks for Prose and OpenCode, and the same coding tasks for Cod and OpenCode, with the same model, one cloud model as the ceiling, new performance table | Blind choice: Prose preferred in 60% or more. If not, turn Prose into a plugin for other agents | |
| 9. Public | Easy install, guide, published results | Someone else installs it without help | |

Needs the author: the verdict in every phase, photo downloads (3), a cloud key and its cost (8), anything published (9).

Order chosen by the author on 2026-12-26: finish phase 4, then 5 and 6 in Prose itself, then Cod, then the comparison. Blender comes after Cod.
