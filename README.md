# Prose

Your own place for design and code, driven by a model that runs on your computer. Your requests and code go only to that model. The internet is used for photo search, when you ask for photos, and for Google Fonts on finished websites.

| Agent | Does | State |
|---|---|---|
| Dez | Designs clean, editable pages in Figma and checks them | Working |
| Cod | Writes small programs, changes existing ones, tests them, and turns a page from Dez into a website | Beta. Check its work before you use it for something important, above all changes to existing code and anything with money |
| Bln | 3D in Blender | Not built yet |

## What you need

- A Mac. The closed box in which code from the model runs works on a Mac only
- Node 24 or newer, and Google Chrome for checking pages
- A model server that speaks the OpenAI format. Prose was built and tested with Qwen4 35B on port 8080
- The Figma desktop app, only for Dez

## Set up

1. `npm install`
2. Start your model server. If it is not on port 8080, set `PROSE_BASE_URL`, and set `PROSE_MODEL` to the name of your model.
3. `npm run app`, then open http://127.0.0.1:3878. Cod works now.

For Dez, once:

4. `npm run plugin` makes the plugin with a private token for this computer.
5. In Figma: Plugins > Development > Import plugin from manifest, then pick `packs/figma/plugin/dist/manifest.json`.
6. `npm run bridge`, and keep it running.
7. Open a blank file and run the Prose (local) plugin.

Keep the Figma window visible while Dez works. macOS slows Figma down when it is out of sight, and loading a font can then take over a minute. After an update, close the plugin and open it again: Prose tells you when that is needed.

## How good is it?

Measured against OpenCode 2.3.2 with the same local model, on 20 coding tasks neither tool had seen: **no clear winner**.

| | Cod | OpenCode |
|---|---|---|
| Fully right | 10 of 20 | 9 of 20 |
| Single hidden checks passed | 88 of 109 | 95 of 109 |
| Faster | 12 tasks | 8 tasks |
| Changes to existing projects fully right | 1 of 6 | 3 of 6 |

None of these differences is large enough to rule out chance. Cod was changed after this test and has not been compared again in full. A later comparison was stopped after 5 of 20 tasks. The rules, the results and the lost tasks are in `bench/PROOF.md` and `bench/PERFORMANCE.md`.

## Known limits of 0.1

- Cod sometimes calls work finished that still has a mistake. Read the code and try it before you rely on it
- Two rules in one request that affect each other are its weakest point
- It may ask about something the request already answers
- Tested with one model on one Mac. Other models may do worse
- Photos: without a free Pexels key the search stops after a few photos and waits a day. Suggesting and approving photos works in the terminal only
- A website has no booking, login, database or payment behind it, and Prose does not put it online. A button without a page of its own leads to a fitting section, and Prose says which
- A tool made by Cod and a website made from a Dez page are separate. Put them together by hand
- Posters, logos and slides are experimental. In the last test with one of each, Prose reported "every check passed" for a logo with lines running through its name and for slides where headlines touched the text below
- Dez is good at type, space and simple shapes. It cannot draw real things, such as a saxophone
- Answers you skip are filled in with made-up names and figures. The plan lists them, but not always all of them, so check every number
- Whole pages were tried on two businesses, a hotel and a bicycle workshop

## Commands

| Command | Does |
|---|---|
| `npm start -- "A login card 360 wide with a 'Sign in' button"` | Designs in the open Figma page: draft, build, check, fix or undo. Put exact words in quotes. A receipt is saved in `.prose/runs` |
| `npm start -- "..." --plain` | The same without your taste. Your taste is the skill folder named in `.prose/settings.json`, for example `{"taste": "~/.claude/skills/my-taste"}`. The model first chooses colors and fonts that fit the business, saved as `look.json` next to the receipt |
| `npm start -- "..." --look look.json` | Uses a look you already have, so several designs belong together. `--from layout.txt` changes an earlier design and keeps its look |
| `npm run photos -- <run folder>` | The model suggests a stock photo for each empty picture and saves small previews. `--again 2 "too dark"` picks another for number 2, `--approve all` or `--approve 1,3` downloads the approved ones and places them. Searches Pexels with a free key in `PEXELS_API_KEY`. Without a key it uses Openverse, which allows about 10 searches a day |
| `npm test` | Automated tests, no Figma or model needed |
| `npm run app` | Opens the Prose window at http://127.0.0.1:3878: pick an agent, write a request, watch it work |
| `npm run page -- "Home page for ..."` | Plans and builds a whole Home page at 1440, 810 and 360. `--go <folder>` continues, `--redo 3,5` designs sections again |
| `npm run plugin:check` | Builds and undoes a fixed design 20 times in Figma |
| `npm run bench:model` | Tests how well the local model writes layouts, no Figma needed |
| `bench/formats.sh 3` | Compares both writing formats, 3 rounds |
| `npm run bench -- --tool prose` | Runs the 12 tasks in Figma. `prose` is the full loop. Also `--tool lines`, `html`, `opencode` or `official`, `--tasks card`, `--repeat 3` |
| `npm run bench:startup` | Counts what each agent sends before it starts |
| `npm run bench:report` | Writes `bench/PERFORMANCE.md` |

## Your own model, and what it costs

Prose runs on the local model by default. You can bring your own server or your own API key instead: open **Set up, Model** in the window, or use the command line. Providers in the list: the local model, LM Studio, Ollama, OpenAI, OpenRouter, or any other OpenAI compatible address. Only the local model is tested so far.

| Command | What it does |
|---|---|
| `npm run model` | Shows the model in use and the usage of the last 24 hours |
| `PROSE_API_KEY=... npm run model -- --provider openai --model NAME` | Saves a provider. The key goes in the same line, so it stays out of the history file of your shell |
| `npm run model -- --provider custom --url https://host/v1 --model NAME` | Any other OpenAI compatible address |
| `npm run model -- --list` | The models of the chosen provider |
| `npm run model -- --log` | The last 30 calls |
| `npm run model -- --reset` | Back to the local model |

- The choice is saved in `.prose/model.json`, readable by you only. The key is sent to its own address and nowhere else, a remote address must use https, and the window never shows the key again.
- With a cloud provider the words of your requests, and the pictures Prose sends, leave your Mac. The window says so. Local stays the default.
- Every model call is counted: time, tokens, speed, failures. Only numbers and short error texts are kept in `.prose/logs`, never your words, the answers or a key. The log is hidden until you open it in the window, and you can turn it off or delete it there.
- **Compaction.** The window of the model is 64k tokens for a model on your Mac and 128k for a provider. Change it in Set up, Model, with `npm run model -- --context 32768`, or with `PROSE_CONTEXT`. When a request would not fit, Prose makes it smaller before it is sent: the oldest steps go first, then the middle of the biggest files, with a note to the model that something was left out. Your task, the instructions and the newest message always stay whole. The model does not summarize anything, because that would cost a slow call and could invent facts. The usage table shows how often this happened and how full the window got. The size is an estimate, careful on purpose. If a server still refuses, you get a plain message that says so.
- **Memory.** Lessons you keep stay in `.prose/memory`, as before. A long chat with an agent now keeps the last two exchanges whole and the 12 before them as one line each, where it used to forget everything after the last four.
- The PROSE_BASE_URL, PROSE_MODEL and PROSE_API_KEY variables still work as the starting point. What you save in the window or with `npm run model` comes first.

Usual addresses, for `PROSE_BASE_URL`: LM Studio `http://localhost:1234/v1`, Ollama `http://localhost:11434/v1`. These are not tested with Prose yet. It was built and tested with one model, Qwen4 35B, on `http://127.0.0.1:8080/v1`.

## Safety

- The bridge accepts only local connections with the private token.
- Prose adds new layers and never edits yours. If you change a design it made, undo refuses to delete it.
- Undo works while the plugin stays open. After that, use Figma's own undo.
- Benchmarks start only on an empty page named `Prose Bench`. The free-form code tool that other agents get works only on that page, but it could still reach the rest of that file, so use a blank file.

## Questions and plan

In the window (`npm run app`) something new is never built at once. The agent asks up to four short questions, writes a plan and waits. You can edit the plan, say what to change, or approve it. Only an approved plan is built. A change to a finished version is built straight away.

* `agents/<id>/brief.md`: what this agent must know and what it decides itself. Only the brief of the chosen agent is loaded
* `src/ask.ts`: questions, plan and their checks, the same for every agent
* `src/mend.ts`: simple gaps Prose closes itself, without another question to the model

Commands in the terminal, such as `npm start -- "..."`, still build at once.

## Cod: websites and small programs

* `npm run site -- <page folder>` turns a finished page from Dez into a website, in `.prose/sites/`. In the window: the button "Make the website" on a finished page.
* `npm run site -- --from <site folder> --note "Book should lead to the prices"` makes it again with other links.
* `npm run code -- "A function that ..."` writes a small program with its tests, in `.prose/code/`. Add `--in <folder>` to change an earlier one.

Who does what: plain code carries the look from the layouts to HTML and CSS. The local model chooses where every button leads, the title and the description, and it writes the small programs. Links that lead nowhere, or to an address that is not on the page, are refused.

Every website is opened in an own, empty Chrome. It is compared with the pictures from Figma at 1440, 810 and 360, looked at in four more widths, every link is followed and the phone menu is opened and closed. The page loads its fonts from Google Fonts.

Code from the model runs in a closed box: no internet, no other programs, no reading of your home folder, and writing only in its own folder. This box works on a Mac only.

`npm run bench:code` runs five small tasks with hidden tests that the model never sees.

## Memory and what is loaded

The right side of the window shows both for the chosen agent.

* A correction to a finished design may hold a lasting preference. Prose proposes it as a lesson, and it is used only after you keep it. A correction with "always", "never" or "from now on" is kept at once
* "Learn from my Figma edits" compares a design with how Prose built it and looks for a preference in what you changed
* Every lesson can be read, turned off, deleted or written by you. They are in `.prose/memory/<agent>.json`, and the newest 20 in use are loaded
* "Loaded" lists the files the agent reads, with their size. Optional ones can be turned off
* `src/memory.ts` holds the lessons, `src/context.ts` the list. `npm start -- --no-memory "..."` designs without them

## License

MIT, see `LICENSE`.
