# Foundation design (M0)

Source of truth for F1–F6 (issues #9–#14, epic #15). Architect design, adapted from
the reference game `wealthbot-io/webo-money-world` ("R"; same author, code may be
reused directly). Every phase turns its slice of §6 into failing tests first, then
makes them pass, then proves each test by a one-line mutation of the implementation
(edit, see red, edit back).

## 1. Decisions

1. Levels never pass stars. ctx counts `mistake()` / `hint()`; one pure `scoreStars`
   turns counts into stars, 0 to `MAX_STARS` (5, exported by `lib/scoring.mjs`, the only place the maximum is written).
2. `act` and `kind` come from the registry position: `ACTS[i].levels[]` and
   `ACTS[i].boss` (module or null). A level file declaring `act` or `kind` is an error.
3. The map link lives on the level (`lights: nodeId[]`); `nodeLitBy` derives the reverse.
4. `no` (e.g. `'1.2'`) stays on the level file and is validated against act and order.
5. Unknown ids are dropped from the in-memory view but kept in storage (an older tab or
   a renamed level must not erase progress).
6. Standard Alpine 3.14.1 build + `'unsafe-eval'` in the CSP (as R does). No string
   `:style`, no `style=` attributes, so `style-src 'self'`.
7. `test/` (singular), plain `node --test "test/**/*.test.mjs"` (the bare default also
   runs `test/helpers/` and `test/fixtures/` as test files), `"type": "module"`, `.mjs` everywhere,
   relative imports, no top-level `window`/`document` access; Alpine referenced only in
   `main.mjs`.
8. One ctx implementation (`lib/level-context.mjs`) used by both app and test harness
   (R had two copies).
9. Fixed R bugs: stale `finish` crediting whichever lesson is open now; corrupt progress
   silently overwritten; `escapeHtml` not escaping `'`; sanitizer *cleaning* bad ids into
   real ones (we drop them).

Provisional answers (recorded on #16; the user can override):
success = mint `#a8fbbe`; error = purple `#ad46ff` (dash0.com purple-500); dark only
(the light theme and its toggle were removed in #322); star rule as §2.6 (five stars since #155); Martian Mono self-hosted
(OFL); no finale until after M0; F6 ships Act 1 only (first unlocked act).

## 2. Data contracts

### 2.1 Level module (`levels/<id>.mjs`, default export; defaults applied by `buildRegistry`)

| field | type | default | rule |
|---|---|---|---|
| id | string | required | `^[a-z0-9]+(-[a-z0-9]+)*$`, ≤64 chars, unique, never renamed |
| no | string \| null | required | non-boss `^<act.no>\.[1-9]\d*$` (levels number from 1, no leading zeros), increasing within the act; boss `null` |
| name | string | required | non-empty |
| sub | string | `''` | |
| icon | string | required | non-empty |
| rewardTitle | string | required | non-empty, unique |
| mechanics | string[] | required with `run`; with `play` derived, optional | ≥1, unique, from `sort build configure query spot incident tradeoff`; with `play` a declared list must equal the one derived from the steps (docs/DECLARATIVE-LEVELS.md §2) |
| widgets | string[] | `[]` with `run`; with `play` derived, optional | the widgets the level plays, in play order, for the how-to-play help (#199): unique, from `WIDGETS` (`lib/registry.mjs`: `choice` plus the mechanics); every non-`choice` entry must also be in `mechanics`. Absent means no help card (help is never guessed from `mechanics`). With `play` a declared list must equal the one derived from the steps |
| hintless | string[] | `[]` with `run`; with `play` derived, optional | the widgets of the level with no Hint button on any step, for the how-to-play help (#199): unique; a `run` level's must be in its `widgets`; with `play` a declared list must equal the one derived from the steps (choice has no Hint button and tradeoff has none, so neither is listed; a choice's 50/50 is not a Hint button). Absent means none |
| surfaces | string[] | derived, never declared (#509) | where the level's steps happen, `game` and `dash0`, in order of first appearance: a play level from its step types (`STEP_TYPES[k].surface`), a run level `['game']`. Every level step frame carries `data-surface` and a chip ("In the game" / "In Dash0"); `step({surface})` requires it and takes `'game'`, `'dash0'` or `null`, where `null` is only for a frame that is not a step (the act primer) and draws no chip. A play level needs a `game` step, step 1 is never `dash0`, and `mechanics`, `widgets` and `hintless` count `game` steps only |
| cards | string[] | `[]` | ids that exist in DECK, unique |
| lights | string[] | `[]` | ids in `NODE_IDS` (`hub/map-data.mjs`), unique; not drawn since #150 |
| scored | boolean | `true` | `false`: always 0 stars, excluded from both sides of star totals |
| scoring | `{parMs: number\|null}` | `{parMs: null}` | positive integer or null |
| run | `(ctx) => void` | required without `play` | function; forbidden with `play` |
| play | `{prefix?, steps, finish}` | none | declarative level, plain data only (docs/DECLARATIVE-LEVELS.md §2); needs the registry's `play` kit; the registry builds `run` from it |
| act, kind | forbidden | | |

Rule: when `ctx.reduceMotion` is true a level must not wait on any timer (the harness
plays levels synchronously, as R does).

Rule (par and In Dash0 steps, #509): `scoring.parMs` covers the game steps only, so a level's par is the same whether or not its In Dash0 steps ran. `runPlay` stops the level clock (`ctx.pauseClock()`) when an In Dash0 step is shown and starts it again (`ctx.resumeClock()`) on the next game step; `finish` also leaves out a stop still running, for a level that ends on an In Dash0 step. The level's `finish` text and `cards` are likewise the same either way: `validatePlay` refuses a `play.finish` that says "In Dash0" or names an In Dash0 step's `id` or `task` (a level with no In Dash0 step may say anything). The words the player reads about a task left out are the notice below (§2.6), never the finish text.

### 2.2 Acts (`levels/index.mjs`)

`export const ACTS = [{ id, no, name, sub, teaser?, badges?, levels: Level[], boss: Level | null }]`.
`id` kebab, unique; `no` integer ≥0, strictly increasing (gaps allowed); `levels.length ≥ 1`.
Acts unlock by array position, unless already entered (§3). Empty `ACTS` is valid.
`teaser` is optional plain text, one line (the About dialog shows it; every live act in
`levels/index.mjs` has one of at most 160 characters, `test/live-registry.test.mjs`); it
builds to `''` when absent and must be a string otherwise. `hub/coming-soon.mjs` uses the same field.
`badges` is optional: an array of unique badge ids known to `hub/badges.mjs` (`dash0`, `customer-calls`);
it builds to `[]` when absent, and an unknown id, a duplicate or a non-array is a registry error.
`hub/badges.mjs` `BADGES` is the only place a label and chip tone live ("Dash0", "From customer calls").
Acts 7 and 8 carry `dash0`, Act 9 `customer-calls`. `createGame().acts` and `aboutActs()` expose
`badges: [{id, label, tone}]` (`[]` for a coming-soon act); the hub card and the About list render them as
kit chips (`ui-chip`, `data-tone`) with `x-text`.

### 2.3 Nuance card (`cards/deck.mjs`)

`export const DECK = [{ id, front, back, specUrl, dash0Angle }]`: kebab unique id;
non-empty `front` (≤140 chars) and `back`; `specUrl` starts `https://`; `dash0Angle`
non-empty string or `null`. Checked by `validateDeck`.

### 2.4 Built registry (shared by F3, F4, F5)

```
Registry = {
  acts:   [{ id, no, name, sub, teaser, badges: string[], levelIds: string[], bossId: string|null }],
  levels: { [id]: Level },  // null-prototype; Level = §2.1 + defaults + actId + kind:'level'|'boss';
                            // `play` is a deep-frozen copy of the declared play, or null; `mechanics` and `widgets` derived for play levels
  order:  string[],         // per act: its levels, then its boss
  cardIds: string[],        // sorted DECK ids
}
```
Deep-frozen. `buildRegistry(ACTS, {deck, nodeIds, play})` (`play` is the kit `{validatePlay, runPlay}` from
`lib/play.mjs`, passed in so the registry never imports it; `liveRegistry` supplies it) throws one `RegistryError` listing
every problem; `validateRegistry(ACTS, {cardIds, nodeIds})` returns `{ok, errors}` and
never throws. F4 codes against this shape with hand-written fixtures and does not import F3.

### 2.5 Progress (localStorage key `oncall.progress`)

```
{ v: 1,
  levels: { [levelId]: { stars: 0|1|2|3|4|5, at: string|null } },  // at = first completion, ISO UTC
  cards: string[] }                                             // sorted, unique
```
Completed = has an own entry, whatever its stars (`stars: 0` is real and distinct from no
entry). `CURRENT_VERSION = 1`; `MIGRATIONS = {}` where `MIGRATIONS[n]` maps v n → n+1.

`sanitizeProgress(raw, {levelIds?, cardIds?, keep?})`: never throws, never mutates, never awards.
- Not a plain object, or `levels` not a plain object → `emptyProgress()`; missing `cards` → `[]`.
- Own keys only; ignore `__proto__`, `constructor`, `prototype`; outputs null-prototype.
- Id must match `^[a-z0-9-]{1,64}$`, else the entry is DROPPED (never cleaned).
- `stars` must be a finite number, else drop; clamp `Math.min(MAX_STARS, Math.max(0, Math.floor(s)))`, so 6 or more become 5. Values 0–3 saved in the three-star era stay valid as stored; there is no migration (no players, #16).
- `at`: an ISO-8601 date-time with `Z` or `±HH:MM` that exists on the calendar as written
  (no Feb 30, no `T24:00`) → `toISOString()` if that stays in years 0000–9999, else `null`.
- Cards: strings only, valid ids, dedupe, sort. Caps (one rule, applied by sanitize and
  merge): level entries and cards each at most max(500, registered ids present); the cap
  bounds unknown data only. Ids in `keep` (the registry's, passed by storage and
  `recordCompletion`) are never evicted, unknown ids fill the rest by sorted id.
- With `levelIds`/`cardIds`: drop ids not in the set (the in-memory view). Without: keep
  every well-formed id (what gets persisted).

**Save codes (#18)**: `lib/save-code.mjs` turns a registry-view record into `oc1.<base64url JSON>.<FNV-1a hex>`
(`encodeProgress`) and reads one back (`decodeProgress` → `{ok, progress, dropped}` or `{ok: false, reason}`,
reason one of `empty`, `format`, `version`, `checksum`, `shape`; whole or nothing, never throws; ids the
registry lacks are dropped and counted; a completion time after year 9999 is refused as `shape`, and one before 1970 is written as no time). The checksum catches typos and cut-off copies, not edits. `previewImport`
lists what a merge would add or improve and which levels keep better local stars; the merge itself is `mergeProgress`,
so the F4 rules hold (best stars, earliest `at`, card union, never a downgrade). The hub's "Save code" dialog
(`lib/save-view.mjs` markup, `lib/save-dialog.mjs` wiring, `createGame.openSave`) shows the preview before Import
and saves through `saveProgress`. `?mode=debug` hides the entry and refuses to open it: nothing is exported or imported.

### 2.6 ctx (`createLevelContext({level, ovBody, ovActions, now, shuffle, reduceMotion, onFinish, signal, reportError?, telemetry?, guide?, dash0Task?})`)

```
ctx = {
  renderStep(bodyHtml, actionsHtml = ''): void  // set both innerHTMLs; ovBody.scrollTop = 0
  speech(html): string     // TRUSTED authored HTML, not escaped; player input must use escapeHtml
  escapeHtml(s): string
  shuffle(arr): any[]      // NEW array; app passes Math.random-based, harness identity
  mistake(): void          // mistakes += 1
  hint(): void             // hintsUsed += 1
  askedGuide(): void       // one answered guide question: hintsUsed += 1 (as hint()), then onGuideHint listeners run
  onGuideHint(fn): off     // listen for answered guide questions; listeners are dropped when signal aborts
  pauseClock(): void       // stop the level clock (an In Dash0 step is on screen, §2.1); idempotent
  resumeClock(): void      // start it again; the time stopped never counts towards par
  dash0Task: object | null // the In Dash0 task facade (below), or null (?mode=debug, no fetch): without it a play level leaves its In Dash0 steps out, silently
  guide: object | null     // {configured, ask} from the app (§2.8), or null: the Ask the guide panel reads it
  finish({text = '', cards = []}): {stars, cards, text} | null
  reduceMotion: boolean
  ovBody, ovActions: Element
  signal: AbortSignal      // aborted when the overlay closes; timer callbacks check it
  telemetry: facade | null // the injected lib/telemetry.mjs facade (below), null when the app has none
  screen: number           // renderStep calls so far, 0 before the first (the step the feedback dialog names, §2.11)
}
```
`ctx.dash0Task` (#509) is built by the app from `lib/dash0-task/client.mjs` (the page's `fetch`, the account's signed-in state; none in `?mode=debug`, where the status is never read):
`available() -> boolean` (the task server is on, from one `GET /api/dash0-task` at init, and the player is signed in), `reason() -> 'off'|'signed-out'|null` (a server that is off, not yet answered or failed counts as `off`, which wins over `signed-out`; `signed-out` only when the account answered that nobody is signed in, so an account that failed or timed out is `off`),
`start(taskId)` and `check(taskId, attemptId, answer)` (POST `{v:1, op, taskId, attemptId?, answer?}`, nothing else in the body; `answer` is `{question, value}`, one question per call, and a `readback` check sends no `answer` key at all (the server refuses one); a network error or an odd body is `inconclusive`, never a fail; a start that cannot ingest is a 502 `{ok:false, outcome:'inconclusive', reason:'ingest', retryAfterS}`; check is 200 with the reasons `settling`, `cooldown`, `not-visible`, `upstream`, `not-sent`, `answer`; 401 `down: 'signed-out'`, 503 `down: 'off'`, 409 stale-attempt and 410 expired `restart` (a Start again button, no mistake), 429 `retryAfterS`; an inconclusive result carries `retryAfterS` only when the server sent it),
`isDash0AppUrl(url)` (an https `app.dash0.com` origin allowlist; the widget draws the server's link only when it passes, with `target=_blank` and `rel="noopener noreferrer"`), and from the app `skip(taskIds, cause)`, `passed(taskId)` and `downCause()`.
An In Dash0 task that the player sends from their own browser (`lib/dash0-task/tasks.mjs`: a readback task with `send: 'test-span'`, today `connect-test-span`; only a readback task may have `send`) draws the send form of `lib/widgets/dash0-send.mjs` after Start: an endpoint field, a secret token field and "Send test span". The dataset is the start response's `dataset` (no dataset field); the token is read and the field emptied in the same click, before any await (I1), and goes only to `ctx.telemetry.connect({endpoint, token, dataset})` and then `sendTest({attemptId})`: never to `/api/dash0-task`, a frame, `reportError`, storage, the URL or the console. It is held in the widget closure so a send after "Start again" (a 409 or 410) reuses it, and dropped when Dash0 refuses it (only if it is still the token that send used: one typed during the flight is kept). The attempt id lives only in the widget closure. Check stays off until a send is accepted AND `status().state === 'connected'`, and a new Start resets that. A send that holds focus while in flight gets `aria-disabled="true"` (not `disabled`), so focus stays on it and the kit draws it as disabled; an accepted send moves focus to Check; a 409 or 410 with focus in the form moves it to Start again. A form error, a 401 or 403, an unreachable Dash0 and a late answer cost no mistake; `{field:'session', reason:'unavailable'}` offers "Finish without the In Dash0 task" with cause `off`. After a pass the session stays connected: the game's play telemetry keeps going to the same organisation. A task with `filterHint` (`its-us-find`: `game.attempt.id`) shows the player which attribute and id to filter the Trace Explorer on, because its link is unfiltered.
Decided once when a level opens, and a level with an In Dash0 step does not run until the task status and the account state have both answered (the overlay is drawn at once with "Getting your In Dash0 task ready"; a level closed meanwhile never runs; after 8 s, `DASH0_WAIT_MS`, it runs with what is known: a status that did not answer is off, an account that did not answer is off too): if `available()` is false `runPlay` leaves the In Dash0 steps out and calls `skip(taskIds, reason())` (D7). The app remembers the ids per level in `oncall.dash0tasks` (`lib/dash0-task/prefs.mjs`, `{"v":1,"levels":{"<level id>":["<task id>"]}}`, a preference like `oncall.primers`, cleared by `?mode=reset`), says on the reward card, in the words of `content/core/ui/dash0-task.mjs`, "This level has an In Dash0 task. Come back once the admin restores the connection to Dash0." (`off`) or "Sign in with your dash0.com account, then come back and replay this level to do its In Dash0 task." (`signed-out`), and marks the level in the hub with a chip ("Come back for the In Dash0 task") and in its accessible name. Replaying the level runs the task once the server is on; a pass (`passed`) takes the id out.
If the server stops answering while the player is on an In Dash0 step (a 401 or 503, or three results in a row that say Dash0 or the server could not be reached: `network`, `unavailable`, `upstream`, `ingest`; a 400 or 413 is `refused`, the player's answer, never an outage, and an answer over 200 characters is refused in the widget before anything is sent; `settling`, `cooldown`, `rate-limited`, `not-visible`, `not-sent` and `answer` never count), the step offers "Finish without the In Dash0 task": it calls `skip` (with `signed-out` for a 401, else `off`), costs nothing and opens Next or Finish, so a player is never stuck; a later In Dash0 step of the same run is skipped at once. A charged fail calls `ctx.mistake()` once; nothing else on this step costs a star, and Ask the guide is never mounted on it (`guideAllowed`).

`ctx.telemetry` has no token getter. `sessionId`, `status() -> {state: 'off'|'configured'|'connected',
host}`, `stats() -> {buffered, dropped}`,
`connect({endpoint, token, dataset}) -> {ok:true} | {ok:false, field, reason}` (validates, sends
nothing), `sendTest(opts?: {signal, attemptId}) -> Promise<Outcome>` (single-flight per config and per `attemptId`; an `attemptId` that is not 16 lower-case hex characters rejects with a `TypeError` and sends nothing, a valid one is written to the test span as `game.attempt.id`, `lib/dash0-task/stamp.mjs`; `session.id` stays), `emit(draft)` (no-op unless
connected, never throws), `flush(opts?) -> Promise<Outcome|null>`, `disconnect()`. There is no `incident()` or `sendBatch`: the lab incident is the task server's alone (docs/DASH0-LAB.md §Incident). Contract: docs/DASH0-LAB.md §Telemetry session.
Levels wire buttons by assigning `el.onclick = …` after `renderStep` (CSP-safe), as in R.

Guide questions (#17): one answered question costs one hint (owner choice, provisional).
`askedGuide()` does `hintsUsed += 1` like `hint()` and notifies `onGuideHint` listeners; `mountSide`
(`lib/widgets/help-ladder.mjs`) listens, keeps a `guided` count, adds it to its penalties and
exposes `hintsShown(h) = h + guided`, which every board's success line reads, so the board's
stars equal the level's. A board never asked is unchanged.

`finish` computes `stars = scoreStars({mistakes, hintsUsed, elapsedMs: now() - startedAt}, level)`
and calls `onFinish(level.id, {stars, cards, text, at: new Date(now()).toISOString(), mistakes, hintsUsed})`
(the two counts feed the play events, docs/GAME-EVENTS.md; `finish` still returns `{stars, cards, text}`).
`level.id` is captured at creation. Returns `null` without calling `onFinish` if already
finished or `signal.aborted`. Non-array `cards` → `[]`.

`scoreStars({mistakes, hintsUsed, elapsedMs}, {scored, scoring})`: `!scored` → 0; else
`p = mistakes + hintsUsed + (parMs != null && elapsedMs > parMs ? 1 : 0)`;
`MAX_STARS` is 5. Penalties 0 → 5, 1 → 4, 2 → 3, 3 or 4 → 2, 5 or more → 1 (never 0 for a
scored level). `scoreStars` is the one star rule and `MAX_STARS` the one place the maximum is
written. The ladder as player text is `LADDER` in `lib/widgets/help-ladder.mjs`, generated from
`scoreStars`; the star rules each board states are composed from `LADDER` plus the widget's
`PENALTY`. `lib/progress.mjs` (clamp, totals) and every star display (`★` filled, `☆` empty,
always `MAX_STARS` glyphs, the reward label `n of 5 stars`) derive the maximum from `MAX_STARS`.

### 2.7 Map: the globe (#150; replaced the SVG system map)

The hub map is a dotted globe: act = world region, level = country, a boss pulses its whole
region while it is open. Data: `hub/globe-map.mjs` (`ACT_REGIONS`, `LEVEL_COUNTRY`,
`actOfCountry`), `hub/globe-data.mjs` (generated `DOTS`, `[lat, lon, iso3, subregion]`).
State: `lib/globe.mjs` `globeState` (country `{lit}`, lit when its level is completed; region
`{region, done, total, pulse, resolved}`, pulse while the act's boss is `'open'`, resolved when
`isActComplete`; a region is never both). The per-country `pulse` was an unread duplicate and is gone (#309).
View, pure (`lib/globe-view.mjs`): `dotStates` (per dot UNLIT / LIT / PULSE / SOON / RESOLVED, precedence PULSE > SOON > RESOLVED > LIT:
a fixed incident leaves its whole region RESOLVED, a static calm mint (`--color-globe-resolved`, `uResolved`, no `uTime`),
and `globeLines` adds ", saved", `globeLabel` "Saved: ..." and leaves saved regions out of "Lit:";
a coming-soon region's dots are SOON, static and dim, and never lit), `currentActId` (the act `nextUp` names, else the last act) and
`globeTarget` (rotation facing that act's region centre), `globeLabel` (the accessible name)
and `globeLines` (the no-WebGL text, one line per act), `readColors` (the `--color-globe-*`
tokens via computed style), `createLoop` (rAF loop: stops while the tab is hidden or the
globe is off screen; under reduced motion it draws single static frames only).
Renderer (`lib/globe-render.mjs`, three.js 0.180.0 vendored): `THREE.Points` with additive
halos, slow spin, drag to rotate, pixel ratio capped at 2, canvas sized by CSS and
`setSize(w, h, false)` (no style attribute). `createGame` mounts it into `.globe-stage`,
disposes it while a level covers the hub and on `pagehide`, and shows the text fallback when
three.js, the colours or WebGL are unavailable. An open incident throws off sparks
(`lib/globe-sparks.mjs`, pure: `SPARK` slots, `sparkSources`, `sparksAt(t, n, seed)`, a hash of the
slot and period so there is no backlog after a hidden tab; each spark is a burst of `BURST.COUNT`
particles fanning outward from its dot; the seed is per mount; one lazy `THREE.Points` of
`SLOTS * COUNT` vertices, never made under reduced motion, hidden while no region pulses). Level `lights` stay level data, validated
against `hub/map-data.mjs` `NODE_IDS`, and are no longer drawn.

Next up (#313): `lib/unlock.mjs` `nextUp(registry, progress)` is the one rule for what to play next: `{actId, levelId}` or `null`. The lowest act whose boss is `'open'` (an incident) wins; else the first incomplete act's first `'open'` id in play order (its `levelIds`, then `bossId`); `null` when every act is complete or there are no acts, never a default. `actCounts(act, progress)` is `{done, total}` over an act's levels plus its boss, and `globeState` regions use it. Invariant: Continue, Next up and the globe target name the same act (`currentActId` is `nextUp(...)?.actId`, else the last act, so the globe turns to an open incident in a later act); `test/next-up.test.mjs` pins it, and `globeCaption` agrees except in its `saved` phase, which names the act before. The reward card's Continue button reads the same `continueView` (same words, same level; hidden when it is null).

Act folds (#313): `lib/hub-view.mjs` `hubActs(registry, progress, {debug, overrides})` gives one row per act, `{id, status, done, total, line, expanded}`, counts from `actCounts`. Status: `saved` (complete, folded), `incident` (boss open, unfolded), `locked` (not unlocked, folded), `open` (unfolded); `overrides` (act id to boolean) beat that default, and debug unfolds every act by default while keeping the real statuses. The act heading is `h3.act-title > button.act-toggle` (`aria-expanded`, `aria-controls` the `div.act-body`), its text the line: `Act 0: Orientation, saved, 4 of 4`, `..., incident open, 3 of 4`, `..., locked, 0 of 8`, `Act 2: Traces, 2 of 8`, and `Act 7: Later, coming soon` for an act that is not in the registry (unfolded by default, with a toggle). The player's choice (`actOverrides`, set by `toggleAct`) lives in memory only: it is never stored, survives progress changes until reload, and an unknown id toggles to `false`. When a level closes in a folded act, focus goes to `#act-toggle-<actId>` (its card is hidden), after the Continue case.

Story (#309): `globeCaption(registry, state)` is the one-line caption inside `.globe` (not a live region; `litNote` announces): the first phase that matches wins, tried in this order: incident (`Alert! {Region} is down. Tend to it now.`), allSaved, dark, saved (the current act is untouched and the one before it is saved) or building (`{done} of {total}`, levels plus boss, from `regions`; an untouched current act with no saved act before it reads dark); every live text is at most 60 characters, null without a mapped region. `globeLegend(states, dots, actOf)` is the map key (`<ul aria-label="Map key">`) of what is drawn now, in the order incident, resolved, lit, dark (an unlit dot with an act), soon; `app.mjs` `legendKeyClass` maps incident to the pulse swatch and dark to the plain one. The caption and the key are hidden with the globe in the text fallback, and the key is empty when there is no caption. The About dialog carries the loop as `hub/about.mjs` `GLOBE_LOOP`.

Debug (#309): `?mode=debug` draws the globe with every level done (`app.mjs` `globeProgress()`, read by `mapState()` and `globeView()`), so every mapped region is resolved; cards, stars, level states and storage still use the real progress.

Island markers (#240). Fiji, Vanuatu and Samoa have no land dot on the 110m data, so `hub/globe-map.mjs` `ISLANDS` (hand-written, frozen: subregion and the capital's `[lat, lon]`) places each on its 3 nearest lattice points that are not land (`islandDots(k = 3)`, pure, deterministic, same `[lat, lon, iso3, subregion]` shape as `DOTS`). The one seam is `createGame`'s `dots` default in `app.mjs`, `[...DOTS, ...islandDots()]`; `dotStates`, `regionCentre` and ignite see them as ordinary dots, and `hub/globe-data.mjs` and its SHA pin are untouched. Polynesia is in `ACT_REGIONS['act-9']` so Samoa's markers belong to Oceania. A level PR for one of these countries adds it to `LEVEL_COUNTRY`; `test/globe-data.test.mjs` reads land plus island dots.

Act 9 (Oceania) uses eight countries: `filter-or-sampler` NZL, `the-34-percent-error-rate` AUS, `connect-to-dash0` PNG (docs/DASH0-LAB.md), `the-trace-that-starts-in-the-middle` SLB, `lost-in-translation` NCL (2 dots each, `MIN_DOTS_EXCEPTIONS` entries) `the-alert-that-stayed-green` FJI, `two-vendors-one-weekend` VUT and `edge-of-the-platform` WSM (no land dot, lit by island markers, `MIN_DOTS_EXCEPTIONS` entries of 3 each). `test/globe-data.test.mjs` `HOME` has a box for each. Its boss `its-us` (the lab) carries no country and pulses, then lights, the whole Oceania region like any boss.

Coming soon (#177 P7): `hub/coming-soon.mjs` `COMING_SOON` lists announced acts (`{id, no, name,
sub, teaser}`, frozen); it is empty now, since Acts 7 and 8 left it for `ACTS` with levels 7.1 and 8.2. It is never passed to `buildRegistry`, so unlock, progress, stars, cards
and ignite cannot see those acts. `createGame` (`comingSoon` dep) merges them into `acts` by
`no` (`soon: true`, `ids: []`, no level to open, even in debug); `globeState` returns them in
`soon` (never in `regions`, so they count for nothing); their region's dots are `DOT.SOON`
(dim, static, outside the wave), and `globeLines` / `globeLabel` name them. Moving an act into
`ACTS` means deleting its entry.

Ignite (#161). Pure, `lib/globe-ignite.mjs`: `freshlyLit(prev, next, registry, map)` gives
`{countryIds, regionIds}` (a level's country on its first completion only, never on a replay;
an act's region, as act ids, when its boss is newly completed or the act becomes complete),
`litText` ("Germany is now lit: The signals.", a boss names its region, `COUNTRY_NAMES` in
`hub/globe-map.mjs` has a name per level country), `igniteView` (per-dot flare and region-wave
distance, the ring's start point and the camera target facing the country's dot centroid, else
the region centre) and `igniteFrame(elapsed)` (the 1.5 s timeline). `createGame` remembers what
a completion lit and plays it when the player next reaches the map: the reward card closing ("Back to the map"), or, if they chose Continue on the reward card, the level they opened closing (or its reward closing, joined with any later country): scroll to the
map (smooth unless reduced motion), focus the map heading (`tabindex="-1"`, no outline), set
`litNote` (a polite live region, and the first line of the no-WebGL text), and call the
renderer's `ignite(view, states)`. A replay and a plain close do none of this. The renderer
turns to the target, waits until it nearly faces it, then plays the flare (country dots mix
toward white above the lit colour and settle), a ring over the sphere (a lazily made sphere
shader, registered in the release registry) and a gentle wave across the region, from frame
time `dt`. Reduced motion: no effect, the globe faces the country at once. Opening a level
disposes the globe, which cancels the effect.

### 2.8 Ask the guide: the server function (#17)

`api/guide.mjs` is the game's one serverless function: a Vercel Node function in the Web format (a `Request` in, a
`Response` out, one named export per HTTP method, `GET` and `POST`). No build step: Vercel's Node.js runtime docs
(vercel.com/docs/functions/runtimes/node-js) say "to use native ES modules in JavaScript handlers, use `.mjs`
(for example `api/index.mjs`)" and allow "export each HTTP method as a separate export"
(vercel.com/docs/functions/functions-api-reference shows `api/hello.js` with `export function GET(request)`).
Not yet proven on a deployment: confirm on a preview deploy that `GET /api/guide` answers `{configured:false}` and
that tracing `../app.mjs` bundles `levels/`, `lib/` and `vendor/js-yaml-5.5.0.mjs`. If `.mjs` is not picked up,
the fallback is `api/guide.js` with the same code, but then `package.json` (with `"type": "module"`) must also
deploy: `.vercelignore` excludes it today, and without it Vercel compiles the file as CommonJS and it fails. The
module also exports `createGuide({env, fetch, now, log, limiter, registry})`, which `GET` and `POST` are bound from
(to `process.env`, `globalThis.fetch`, `Date.now`, a JSON `console.log` and a module-level limiter); tests and the
dev stub use it.

Spend cap (setup step, the real limit): the in-memory limiter below does not bound spend, because a request without
an `Origin` header (plain curl) is served and every instance has its own counters, so many client addresses get 60
calls a minute on each instance. Create the key in its own Anthropic workspace with a monthly spend limit set, so
the cap is the provider's, not the function's.

The function reads no docs at runtime (`/docs/` is in `.vercelignore`). It builds the step context only from the
registry (`liveRegistry()` from `app.mjs`, the one construction site; importing it has no side effect) through
`lib/guide/context.mjs`, so the player sends ids, never context. `test/serve.test.mjs` walks the function's static
imports and fails if `.vercelignore` would drop one.

`GET /api/guide`: `200 {v:1, configured}`, `Cache-Control: no-store`; configured is `ANTHROPIC_API_KEY` set to a
non-empty string. `POST /api/guide`: `application/json`, at most 2048 bytes, body exactly
`{v:1, levelId, stepId, question}` (`question` trimmed, 1 to 300 characters, no control characters; any other
field, such as the player's current pick, is `400 body`: a pick would make the guide a yes/no oracle), plus
`shown` for a pooled step only (#390, docs/CONTENT.md section 10): the list of keys (a choice) or item ids (a sort)
that this showing's board holds, at most 12 strings. A pooled step is a choice or sort whose logic states `draw`; each
showing draws a board, so the server cannot know it unless told. A pooled step without a valid `shown`, and a fixed step
with one, is `400 shown`. `shown` is valid when every entry is a different member of the pool and the total is the size
of a board (`boardOf` in `lib/pool.mjs`); the server never counts right answers or items per bucket, so a refusal
says nothing about the answer. The model is told that board only (`stepContext` refuses a whole pool), while the
reply filter withholds every right answer of the pool, drawn or not. The step
must be a `play` step the guide may speak on (`guideAllowed`) with a trustworthy token set (`answerTokens(type,
spec, step)` not null); otherwise it is refused before any model call. One call to
`POST https://api.anthropic.com/v1/messages` (model `claude-haiku-5-5`, `max_tokens` 300, 8 s timeout,
`x-api-key`, `anthropic-version: 2023-06-01`); the reply is the joined text blocks, trimmed and cut at 600 characters, then withheld when `withholds`
says that text states the answer (cut first, so the filter sees exactly what would be sent).

| status | body | when |
|---|---|---|
| 200 | `{ok:true, hint}` | answered |
| 200 | `{ok:false, error:'withheld'}` | the filter tripped; the reply is never sent |
| 400 | `{ok:false, error:'bad-request', field}` | bad JSON, version, id, question, `shown` or extra field |
| 403 | `{error:'forbidden'}` | `Origin` present and its host differs from the request host |
| 404 | `{error:'unknown-step'}` | run level, unknown level or step id |
| 404 | `{error:'unavailable'}` | step not allowed, or no trustworthy token set |
| 405, 413, 415 | `{error}` | method, body over 2048 bytes, not `application/json` |
| 429 | `{error:'rate-limited', retryAfterS}` + `Retry-After` | limiter |
| 500 | `{error:'internal'}` | an unexpected throw; its text is never sent or logged |
| 502 | `{error:'upstream'}` | non-2xx, timeout, malformed body, empty text |
| 503 | `{error:'not-configured'}` | no key; the model is not called |

Rate limit (`lib/guide/limit.mjs`), best effort and in memory: 6 questions per client per fixed 10 minutes, and 60 a
minute for the whole instance; the client is the first `x-forwarded-for` value, else `unknown`; the map holds at
most 2000 clients and drops the oldest. A cold start empties it and parallel instances each keep their own, so it
slows a runaway client, it is not a quota. Only requests that reach the model count.

Privacy: the key is in no response, header or log line, and neither are the question, the reply or the address.
One log line per request, `{msg:'guide', levelId, stepId, outcome, status, ms}` (ids null until validated). There is
no client telemetry for the guide. With server telemetry on (§2.10) the guide's spans carry the level and step ids
(`game.level.id`, `game.step.id`, validated, dropped when they do not match `[a-z0-9-]{1,100}`) and the outcome, never the
question, the reply or the key; the model call is a client span with only `https://api.anthropic.com/v1/messages` as its URL.

Local: `tools/serve.mjs` runs `api/<name>.mjs` at `/api/<name>` (GET and POST) and never serves `api/` source as a
file. `GUIDE_STUB=1 npm run dev` answers the guide with a canned reply and no key; the stub exists only in the dev
server.

The panel (#17 P4). `lib/guide/client.mjs` asks `GET /api/guide` once per page through the injected `fetch`
(`createGame` dep `fetch`, from `main.mjs`) and caches it; unknown, failed or `v` other than 1 means off, and a level
opened before the answer arrives has no panel. `ask(levelId, stepId, question, signal, shown)` (`shown` only for a pooled step, #390; `runPlay` passes the board it drew) never throws and resolves to
`{kind}`: `ok` (hint), `withheld`, `rate-limited` (retryAfterS), `unavailable` (404, 503), `upstream` (502), `rejected`
(400, 413), `failed`, `aborted`. `ctx.guide` is `{configured, ask}` or null. When `ctx.guide.configured` and
`guideAllowed(type, spec)`, `runPlay` mounts `lib/guide/panel.mjs` after `type.mount`: into the side column's empty
`[data-guide-slot]` on a board, at the end of the step on a choice step. The panel is built from the kit only and shows
the reply as escaped text; one request at a time; `ctx.askedGuide()` runs once, on `ok`, while the step is unsolved and
its per-step `AbortController` (aborted by Next and close) has not fired; every other outcome is free. `?mode=debug`
shows the panel like any other mode. `MAX_QUESTION` in the client mirrors the server's limit (a test checks both).

### 2.9 Sign-in, saved progress, leaderboard (#273)

Optional, dormant until its env is set, and never required to play. Sign-in is for @dash0.com Google accounts only,
verified on the server. Rank is total stars (the sum of the best stars per level); a tie goes to whoever reached the
total first. Anonymous play (signed out or unconfigured) writes nothing new to storage, never touches
`oncall.progress` through sync, and leaves level play unchanged; the only additions are one `GET /api/account` per
page and, on a signed-out win, at most one `GET /api/leaderboard` per page for the sign-in nudge (`maybeSigninNudge`
in `app.mjs`; none after "Don't ask again").
The full email and the Google name are never stored, shown or logged. Phases: P1 `lib/auth/` (this section's auth
parts), P2 score, nickname, merge and store, P3 auth and account endpoints, P4 progress and leaderboard endpoints,
P5 dev server, P6 client and markup.

**Auth is a plain OIDC redirect handled by `api/`** (no Google Identity Services, so no CSP change: sign-in is a
top-level navigation from `<a href="/api/auth-start">`, sign-out is a same-origin fetch POST, no avatar is shown, and
`vercel.json` stays byte-for-byte with no "google" in it).
- `GET /api/auth-start`: makes a state, a nonce and a PKCE verifier (32 random bytes each), keeps them in the signed
  cookie `__Host-oc-auth` (HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600) and 302s to Google's authorization
  endpoint with `client_id`, `redirect_uri` (AUTH_ORIGIN + `/api/auth-callback`), `response_type=code`,
  `scope=openid email`, an S256 `code_challenge`, `state`, `nonce`, `hd=dash0.com` (a hint only) and
  `prompt=select_account`. Unconfigured, or a request host that is not AUTH_ORIGIN's host: 302 to `/?signin=unavailable`.
- `GET /api/auth-callback`: checks the auth cookie's signature and age and compares state in constant time, POSTs the
  code, verifier and secret to Google's token endpoint (8 s timeout), verifies the ID token, creates or loads the
  profile, sets the session cookie, clears the auth cookie and 302s to `/?signin=new` when the profile was just created, `/?signin=ok` for a returning player. Failures go to `/?signin=` with
  `domain`, `cancelled` (Google's `access_denied`), `failed` or `unavailable`. The email is read once, to make the
  default nickname.
- `lib/auth/jwt.mjs`: `createJwksCache({fetch, now})` and `verifyIdToken(token, {jwks, clientId, nonce, now})`
  (`jwks` is the cache object, not raw keys; an unexpected exception maps to `format`), which
  resolves `{ok, claims}` or `{ok:false, reason}` and never throws. Reasons: `format` (not three base64url parts),
  `alg` (only RS256; `none` and HS256 refused), `jwks` (fetch failed or odd body), `kid`, `signature`, `iss`
  (`https://accounts.google.com` or `accounts.google.com`), `aud` (equal to the client id, or an array that includes it
  with `azp` equal to it), `expired` (`exp*1000 > now - 60 s`), `iat` (`iat*1000 <= now + 60 s`), `nonce`, `email`
  (`email_verified` must be the boolean `true`), `domain` (`hd === 'dash0.com'` exactly and a lowercased email ending
  `@dash0.com`) and `sub` (a non-empty string). The JWKS comes from `https://www.googleapis.com/oauth2/v3/certs`, is
  cached in memory for its Cache-Control max-age (never less than a minute), and an unknown kid refetches once, at most
  once a minute. Concurrent misses share one in-flight fetch, and the fetch times out after 8 s. A `crit` header is
  refused (`format`), and an unset or empty client id refuses every token (`aud`). Only
  WebCrypto (`RSASSA-PKCS1-v1_5` / SHA-256) is used.
- `lib/auth/session.mjs`: the cookie `__Host-oc-session` holds `v1.<b64url {pid, gen, exp}>.<b64url HMAC-SHA256>`
  with HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000 (30 days, not sliding); `exp` is epoch ms.
  `verifySession` checks version, HMAC and exp and returns the payload or null; the endpoint then loads the profile
  and requires `gen` to match. Sign-out clears the cookie (Max-Age=0); delete removes the profile, so a kept copy gets
  401. A SESSION_SECRET shorter than 32 bytes counts as not configured (`sessionSecret` returns null; `signSession`
  throws). The secret is measured in UTF-8 bytes of the env string (not base64-decoded). The short-lived
  `__Host-oc-auth` cookie (`lib/auth/auth-cookie.mjs`, `a1.<b64url {state, nonce, verifier, exp}>.<b64url HMAC>`) is
  signed apart from the session cookie: its own version tag (`a1`, so a session value never verifies as an auth value
  or the reverse) and a key derived from SESSION_SECRET with HKDF (SHA-256, empty salt, info `oc-auth-cookie-v1`), never
  the raw secret shared with sessions. Both directions are tested.
- CSRF: every POST needs an Origin that equals AUTH_ORIGIN (scheme, host and port; a missing Origin is 403) and
  `Content-Type: application/json` (else 415); no CORS headers are ever sent.
- Env: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, SESSION_SECRET, AUTH_ORIGIN (for now the current production
  vercel.app URL, so preview deploys cannot sign in); the store is UPSTASH_REDIS_REST_URL/_TOKEN,
  else KV_REST_API_URL/KV_REST_API_TOKEN (a URL without a token is not configured; the read-only token and custom
  prefixes are unsupported).

**Store (Upstash Redis over REST with fetch, no dependency).** Keys are prefixed `oc:v1:`: `sub:<sub>` (pid),
`profile:<pid>` (HASH: nick, nickKey, listed 0/1, gen, created, sub (needed by delete); never an email or name), `progress:<pid>`
(HASH: rev, json, total, reachedAt, score), `nick:<nickKey>` (pid, the uniqueness claim), `board` (ZSET of listed pids),
`rl:<pid>:<route>:<window>` (INCR plus EXPIRE) and, for the In Dash0 tasks (§2.15), `task:<pid>` (HASH of the player's attempts, 30 day EXPIRE),
`task-charged:<pid>` (SET of `<attemptId>|<value>`, EXPIRE refreshed to 30 days on write) and `task-cool:<pid>:<attemptId>` (a 5 s cooldown that expires on its own).
`delete-account` takes seven KEYS (profile, progress, board, sub, nick, `task:<pid>`, `task-charged:<pid>`) and removes both task keys with the account;
the cooldown keys are the only ones it leaves, and they are gone within 5 s. The pid is a random 16-byte base64url id; Google's sub never
reaches a client. `lib/account/score.mjs` encodes `score = total * 2^31 + (2^31 - 1 - s)`, s being the server's
seconds since 2026-01-01 when the current total was reached, so a descending range gives most stars, then earliest;
`reachedAt` changes only when the recomputed total changes and always comes from the server clock. Writes that must be
atomic are Lua scripts (`cas-progress`, `claim-nick`, `set-listing`, `delete-account`, and `mark-sent` for the tasks) that only compare and write
values computed in JS (`set-listing` does an HSET of `listed`, then ZADD with the stored score or ZREM; with no stored score it only sets
`listed`, and the ZADD happens at the next progress write because `cas-progress` reads `listed` inside the script
before its ZADD); first sign-in uses `SET sub NX` and the loser re-reads. Nicknames match
`^[A-Za-z0-9][A-Za-z0-9_-]{2,19}$`, are unique on the lowercase key, with reserved names and a small blocked-word list
(matched on a leet-folded form). The default nickname (`lib/account/nickname.mjs`) is a fun, deterministic name made from the first name token
of the email local part: the same email always gives the same nickname. The base is that token lowercased, with any
`+tag` dropped and only `[a-z0-9]` kept, capped at 10 characters; a base shorter than 3 characters, reserved or blocked
is replaced by `player` as the base (`player` itself is reserved, so the result is for example playerster). Five rules
build the fun names: `ster` (append), `er` (double the final consonant, only for a consonant-vowel-consonant ending),
`oton` (drop a final vowel, only when there is one), `inator` and `zilla` (append). A rule that does not apply is
skipped. An FNV-1a hash of the salt `s28` plus the base picks the starting rule, and the applicable rules are tried in
their fixed order cycling from there; a result that fails nickname validation or the blocked-word filter is dropped.
The owner's examples come out exactly: vlad gives vladster, bob gives bobber, kyle gives kyloton. The candidate list,
always the same for the same email, is: the fun names in that order, then `<first>-2` to `<first>-99`, then eight
`<first>-<4 hex>` tails, where `<first>` is the first fun name and the head is cut so the whole stays within 20
characters. `pickNick(email, isTaken)` returns the first candidate whose lowercase key is not taken, or null when every
candidate is taken (the caller must treat null as a failure, never invent a name). The player can override the nickname at any time. A new profile is listed by default
(`listed=1`) and joins the board on its first progress write; the account modal has a "Show me on the leaderboard"
toggle to hide. There is no confirm-once step. The callback redirects to `/?signin=new` only when the profile was just created
(`/?signin=ok` otherwise, which shows nothing). Then a notice says, by what the client knows: unlisted, "Signed in as <nick>.";
count unknown (first sync in flight or failed), "Signed in as <nick>. Change your nickname or hide yourself in Account.";
known with no stars, "You'll appear on the leaderboard as <nick> once you earn a star. Change your nickname or hide yourself
in Account."; known with a star, "You're on the leaderboard as <nick>. Change your nickname or hide yourself in Account."


**Merge.** `mergeStored(storedRaw, incoming, registry)` in `lib/progress.mjs` is the one merge expression (unknown ids
survive, best stars per level, earliest `at`, union of cards); `lib/storage.mjs` and the server both call it.
`POST /api/progress` takes exactly `{v:1, progress}` (any other field, such as a sent total, is 400), sanitizes, reads
rev, merges, computes `total = starTotals(merged, liveRegistry()).earned`, and runs `cas-progress`, retrying up to
3 times on conflict. The client POSTs on sign-in, page load while signed in, each completion and a save-code import,
saves the merged response locally, and never syncs in debug mode.

**Endpoints** (single path segments, all in `api/`):
- `GET /api/account`: `{v:1, configured:false}` when unconfigured; `{v:1, configured:true, signedIn:false}` with no
  store call when there is no cookie; `{signedIn:true, nick, listed}` when signed in; a bad or stale cookie gives
  signedIn:false and clears the cookie; store down is 502 `store-unavailable`.
- `POST /api/account` `{v:1, action}`: `signout`, `nickname {nick}` (409 `nick-taken`, or 400 with field `nick`),
  `listing {listed}`, `delete {confirm:'delete'}`.
- `GET/POST /api/progress`: 200 `{v:1, progress, stars|null, rank|null}` (stars is null until a first write, never 0); errors 401,
  400, 413 (over 16 KB), 429, 502; 503 when unconfigured. POST needs the AUTH_ORIGIN origin and JSON like the account POSTs, then checks the
  declared content-length (413), then the session (401), then the body (its real size, 413, and its shape, 400), then the Redis rate limit (a refused body does not use the quota). The response stars come
  from the server's total, never the body. P4 decisions: the body must be exactly `{v:1, progress}` with `progress.levels` an
  object (field `body` for an extra key, `progress` for a bad progress); the plausibility check reads the stored total just
  before the write (a failed read, or nothing saved yet, skips the check: a first sync never logs) and logs a second line `{msg:'board', outcome:'implausible', why:'jump'|'fast'}`
  (`fast` only when the total first reaches the maximum, at most 30 minutes after `profile.created`, which the store now returns).
- `GET /api/leaderboard` (anonymous allowed): 200 `{v:1, ok:true, size, top:[{rank, nick, stars}] x10,
  me:{stars, rank|null, listed}|null}`, never a pid; rank and size are over the listed set; an empty board is ok with
  `top:[]`; 503 `not-configured`, 502 `store-unavailable`, 429 `rate-limited` (120 reads a minute per IP, in
  memory; no cap across all IPs). A signed-in reader gets `me:{stars|null, rank|null, listed}`; a bad cookie reads as
  anonymous; a 0-star player is not on the board.
- Rate limits: signed in, a Redis fixed window per pid (30 progress writes per 10 minutes, 10 nickname changes per
  hour); anonymous routes use `createLimiter` per IP with their own instance, `instanceMax: Infinity` and
  `maxKeys: 50000`, so only the per-IP limit applies (the guide keeps its 60 a minute per-instance cap) and thousands
  of other addresses in a window do not evict an over-limit one. Players behind one shared address (an office or venue
  network) share that address's allowance, which is set high for that case (120 board reads a minute, 100 sign-in
  starts per 10 minutes). The nickname quota is charged only for a name that can be claimed: a name refused for
  format, reserved or blocked is 400 before the quota is taken and takes none; a taken name uses the quota, so
  probing for taken names is bounded at 10 an hour.
- Logs: one line per request `{msg, outcome, status, ms}`; never a pid, sub, nick, email or cookie.
- `reply`, `sameOrigin` and the cookie helpers move to `lib/http.mjs`; `api/guide.mjs` imports them.

**Three outcomes.** Every read gives ok, unavailable or not configured. A failed store operation returns
`{ok:false, reason:'store'}`, never `[]` or 0. The client maps 502, 503, network errors and odd bodies to
unavailable ("Leaderboard unavailable"; a failed account read says "Sign-in and the leaderboard are unavailable right now; your progress is still saved in this browser."; a failed action or sync says "Account unavailable; your progress is still saved in this browser") and says
"No one on the board yet" only for an ok empty board.

**Threat model.** Progress is client-asserted. The server enforces real Dash0 identities, totals computed on the server
over registered scored levels only, stars capped at MAX_STARS, server-clock tie-breaks and rate limits. Plausibility is
logged, never blocked (`{msg:'board', outcome:'implausible'}` when one write raises the total by more than 50% of the
maximum, or the maximum is reached within 30 minutes of account creation). The remedy is for the owner to unlist the
player in the Upstash console. Accepted: signing in on a shared browser merges that browser's progress into the account.

**UI.** Shown only when configured and not in debug mode. The hub's "Your progress" section gets a Leaderboard button and
either an anchor "Sign in with Google (@dash0.com)" or "Signed in as <nick>" with an Account button. The board modal
(`#board-modal`) lists the top 10 then "You: N stars, #r" or "You're not on the board". The account modal has a
nickname field, a listing toggle, Sign out and Delete with a two-step confirm. The nudge, in the reward card, is
dismissible, shown at most once per page session and not when `signin-nudge` is hidden through `hideHelp`, with
buttons Sign in, Not now and Don't ask again. `?signin=` is read once in `main.mjs`, shown as a notice, then stripped
with `history.replaceState`; `new` shows the welcome line (it promises a leaderboard place only once the player has a star), `ok` shows nothing. Privacy copy: "Optional, @dash0.com Google accounts only. We keep your Google account id,
a nickname and your level stars and cards, and your In Dash0 task attempts until 30 days after your last In Dash0 task. We never store or show your name or email. Signed-in players
are listed on the leaderboard by default and can hide themselves in Account. Your default nickname is a fun name made
from your email; change it any time. Delete your account to remove everything we hold; this browser
keeps its own copy."

**P3 decisions.** Each of `api/auth-start.mjs`, `api/auth-callback.mjs` and `api/account.mjs` exports
`createAuthStart` / `createAuthCallback` / `createAccount({env, fetch, redis, now, random, registry, log})` and the
default `GET`/`POST` read `process.env` once; `redis` is a ready client (the dev stub passes one), else it is built from
the store env. `lib/auth/config.mjs` holds the shared env check (`authConfig`), the store and the session lookup;
`lib/http.mjs` holds `reply`, `redirect`, `sameOrigin` (lenient, the guide's), `originMatches` (strict, a required
Origin for account POSTs), `isJson`, `readCookie` and `clientKey`. Sign-in is configured only with all four env values,
a store and an https AUTH_ORIGIN (http only for localhost). A GET /api/account on a host other than AUTH_ORIGIN's
answers `configured:false`, so preview deploys show no sign-in UI. auth-start allows 100 starts per client IP per
10 minutes (its own in-memory limiter, no cap across all IPs; a shared network shares the allowance); over it, or any
other refusal, redirects to `/?signin=unavailable`. Accepted: there is one `__Host-oc-auth` cookie, so starting
sign-in in two tabs makes the earlier tab fail with "Sign-in did not work" (the later start replaced its cookie). The
callback maps failures as: no or bad auth cookie, state mismatch, Google error other than `access_denied`, a missing or
oversized code, a token refusal (4xx), an unreadable token and any other ID token reason (including
`email_verified` false) to `failed`; `domain` to `domain`; `access_denied` to `cancelled` (the state must still match);
a network error, timeout or 5xx at the token endpoint, a JWKS failure and a store failure to `unavailable`. Every callback
outcome clears the auth cookie. Store reasons map: `store` and `conflict` to 502 `store-unavailable`, `gone` to 401 (the
cookie is cleared), `limited` to 429 with `retry-after`, nickname `format`/`reserved`/`blocked` to 400
`{field:'nick', reason}`, `taken` to 409 `nick-taken`. POST /api/account bodies are at most 1 KB with listed fields
only (`v`, `action` and the action's own field); `signout` needs no session and no store call; a store outage on a
session lookup is 502 and keeps the cookie, never signed out. Log lines are `{msg, outcome, status, ms}` only.

**Local dev.** `tools/serve.mjs` forwards several Set-Cookie headers and passes a 302 Location through.
`AUTH_STUB=1` gives a stub sign-in (Google user `stub-dev`, email dev@dash0.com, so the nickname is the default one made
from `dev`) whose auth-start redirects straight to the callback (the auth cookie and its state are still made and
checked; no Google call, no token or JWKS fetch). The stub is honoured only when AUTH_STUB is exactly `1` and
AUTH_ORIGIN is `http://localhost` (any port); with any other origin the real flow is used, or, with no Google settings,
sign-in is unconfigured. The dev server (`startServer({authStub})`, or `AUTH_STUB=1 npm run dev`) builds the env itself
(AUTH_ORIGIN `http://localhost:<port>`, a random SESSION_SECRET) and one in-memory store shared by the auth functions,
so browse via http://localhost, not 127.0.0.1, and the data is gone on restart;
`tools/fake-redis.mjs` is an in-memory store speaking the REST and pipeline protocol with a JS twin per Lua script
(Lua itself is covered by the opt-in `test/redis-it.test.mjs`: run it with `REDIS_IT=1` plus
`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_URL` and `KV_REST_API_TOKEN`), against a dev
database only; it runs the same scenarios on the real endpoint and on the fake, asserts equal results and state, and
deletes its random-prefix keys afterwards, and `REDIS_IT=1` without a store config fails). `__Host-` cookies over
http://localhost work in Chrome and
Firefox, not Safari.

### 2.10 Server telemetry (#18)

The `api/` functions send one trace per request to the owner's Dash0 when configured, and do nothing otherwise.
Play events from the browser (client `lib/play-telemetry.mjs`, receiver `api/events.mjs`, resource `oncall-game-web`, one trace per event): docs/GAME-EVENTS.md.
Code: `lib/otel/` (`config.mjs`, `traceparent.mjs`, `attributes.mjs`, `export.mjs`, `server.mjs`) over the lab's `lib/otlp/encode.mjs`
and `lib/otlp/send.mjs`; no package, no install step. Each `api/<name>.mjs` ends with the same three lines
(`createServerTelemetry({name, env: process.env})`, the factory over `log: telemetry.log` (the functions that make outbound calls, the guide, the sign-in
callback, feedback and dash0-task, also `fetch: telemetry.trace(globalThis.fetch)`), `export const {...} = telemetry.instrument(...)`).

- Env: `DASH0_OTLP_ENDPOINT` (an ingress base URL, checked by `parseEndpoint` in `lib/dash0/ingress.mjs`; `http://localhost` is allowed only when `VERCEL` is not `1`, where the lab allows it only in debug mode),
  `DASH0_AUTH_TOKEN` (`auth_...`), `DASH0_DATASET` (optional). All three absent or empty is off; any set must pass
  its check, else it is `invalid`. Off and invalid change nothing a player sees and make no request: off exports the factory's own
  functions; invalid exports pass-through wrappers that log once. Invalid logs `{msg:'telemetry', outcome:'not-configured', reason:'<field>:<reason>'}`
  once per instance, at the first request, never at import, and never a value.
- Spans: a SERVER span per request (`GET /api/progress`, route and `url.path` the constant `/api/<name>`, status code,
  `error.type`, `game.api.outcome` from the function's own log line) and a CLIENT span per outbound call that was passed
  through `telemetry.trace` (no query, no headers, no body). An incoming `traceparent` makes the server span its child;
  a parent with the sampled flag 0 exports nothing. The resource is `service.name` `oncall-game-api`, `faas.name` (the
  function name), `service.version` (the commit, when Vercel exposes it), `deployment.environment.name` (likewise) and
  a random `service.instance.id`.
- Never carried: query strings, client addresses, user agents, cookies, any header or body, exception messages,
  pids, nicknames, emails, questions, replies, keys, the token. Every attribute passes the allowlist in
  `lib/otel/attributes.mjs`; a value that fails its pattern is dropped, not cut.
- Flush: the export is awaited before the response is returned, because a function may be suspended after it
  returns (the OpenTelemetry SDK's ForceFlush sentence, level 9.8). The export aborts at 450 ms and a 500 ms race
  backstops it, so telemetry adds at most 500 ms to a request. The response object is the handler's own, untouched.
  A handler that throws still flushes, then throws the same error.
- Log lines (the function's own lines are unchanged): exported and not-sampled are silent; otherwise
  `{msg:'telemetry', outcome:'dropped', reason, spans, ms}` with reason `auth`, `rejected` (plus `ingressStatus`),
  `network`, `timeout`, `opaque`, `aborted`, `budget`, `internal`, `too-large` or `overflow` (more than 16 spans; `spans` then counts the cut ones); or
  the one `not-configured` line above. The export has three results, exported, dropped and not-configured, but the log's
  `outcome` is only `dropped` or `not-configured`: an exported or not-sampled span logs nothing.
- Local: `TELEMETRY_STUB=1 npm run dev` (or `startServer({telemetryStub: true})`) prints one line per span,
  `span <name> <kind> <status> <ms>ms <attributes>`, through the dev server's log. No network, no token. Under
  `AUTH_STUB`, `GUIDE_STUB` and `FEEDBACK_STUB` the rebuilt handlers are wrapped the same way (`instrumented` in `tools/serve.mjs`).
  Without the flag a dev server with the three variables set sends real traces.
- Owner steps to turn it on: (1) in the Vercel project set the three variables (Production, and Preview if wanted),
  using an ingest-only token for the dataset you want; pick the ingress that matches the Dash0 organisation's region
  (it is not tied to Vercel's function region). (2) Turn on
  "Enable access to System Environment Variables" in the project's Environment Variables settings, so the commit and
  environment reach the resource; without it those two attributes are omitted, and `VERCEL` also reads as unset, so the
  localhost rule above applies. (3) Redeploy,
  call `/api/leaderboard` once, and check that one `GET /api/leaderboard` span arrives in Dash0 under
  `oncall-game-api`. This check is required: no Dash0 page confirms that the ingress accepts OTLP/HTTP with a JSON body
  (the documented default is protobuf). If it does not, the function log shows `dropped` with `reason: rejected` and
  `ingressStatus: 415`, and the encoder needs a protobuf body (a follow-up, not a game change). If no span arrives and the function log has no `telemetry` line, the variables did
  not reach the function: check step (1) and redeploy.

### 2.11 Level feedback (#370)

A player on any level can send a short note; `api/feedback.mjs` opens a GitHub issue for it with the owner's token, which
never reaches the browser (the CSP `connect-src` is unchanged). The wire contract and the issue text are
`lib/feedback.mjs` (pure, browser-importable: `KINDS`, `MAX_TEXT`, `MAX_BODY_BYTES`, `feedbackConfig`, `parseFeedback`,
`issueTitle`, `issueBody`). The page side (dialog, client) is specified with the view code, not here.

- Env: `FEEDBACK_GITHUB_TOKEN` (non-empty) and `FEEDBACK_REPO` (`owner/name`, `^[A-Za-z0-9-]{1,39}/[A-Za-z0-9._-]{1,100}$`,
  and not ending in `/.` or `/..`). Both valid is on; anything else is off. Off is dormant: GET says `on:false`, POST is a
  503 that reads no body and makes no call. `VERCEL_GIT_COMMIT_SHA` (System Environment Variables) is shown in the issue
  when it is a git sha, else `unknown`.
- `GET /api/feedback` -> 200 `{v:1, on}`, never cached.
- `POST /api/feedback`, checked in this order: (1) method, else 405; (2) off, 503 `{error:'off'}`; (3) an `Origin` that is
  present, not `null`, and whose host is the request host, else 403; (4) `Content-Type: application/json`, else 415;
  (5) a declared or actual body over 8192 bytes, 413 (a declared one is not read); (6) the body parses, else 400
  `{error:'bad-request', field}`; (7) the limiter, 429 `{error:'rate-limited', retryAfterS}` plus `Retry-After`;
  (8) the session, best effort; (9) one GitHub call, 201 `{v:1, ok:true, issue}` or 502 `{error:'upstream'}`. Any throw is
  a 500 `{error:'internal'}`; the error text is never logged.
- Body, closed: exactly `{v:1, levelId, screen, kind, text}`. `levelId` is an own key of the registry's levels (never
  `toString`), `screen` an integer 1..999, `kind` one of `unclear`, `wrong-fact`, `bug`, `idea`, `text` without the stripped characters
  (below), then trimmed, 1 to 1000 code points (so text of only stripped characters is field `text`). Another key is field `body`.
- GitHub: `POST https://api.github.com/repos/{FEEDBACK_REPO}/issues` with `authorization: Bearer <token>`,
  `accept: application/vnd.github+json`, `x-github-api-version: 2022-11-28`, `user-agent: oncall-game-feedback`, body
  `{title, body, labels:['feedback']}`. Budget 6000 ms through the injected timers and an `AbortController` (aborted at the
  budget). A 201 whose `number` is not a positive integer is upstream. At most one call per accepted POST.
- Title `Feedback: <level name> (<level id>)`, registry data only. Body: lines `Kind:`, `Level:`, `Step:`, `Game commit:`,
  `From:`, then the text in a ```` ```text ```` fence longer than any backtick run in it. The text is cleaned first: C0
  controls except newline and tab, DEL and the bidi marks U+202A-202E, U+2066-2069 are removed, and every `@` becomes `@`
  plus U+200B so it cannot mention anyone. `From:` is the nickname in backticks only when the profile is listed, else
  `signed in, not listed` or `signed out`; a failed or impossible session lookup is `signed out` and never blocks.
- Limits: `createLimiter({clientMax:5, clientWindowMs:600000, instanceMax:30, instanceWindowMs:60000})`, taken after a
  successful parse, so rejected bodies do not use the budget. In memory, per instance: slows a flood, not a quota.
  GitHub's own content-creation limits (80 per minute, 500 per hour) are the ceiling; beyond them the 502 is the intended
  outcome.
- Log: one line `{msg:'feedback', outcome, status, levelId|null, kind|null, chars|null, issue|null, ms}`; outcome `sent`,
  `off`, `forbidden`, `media-type`, `too-large`, `bad-request`, `rate-limited`, `upstream`, `network`, `timeout`, `method`
  or `error`. Never the text, nickname, address, user agent, cookie or token. The GitHub call is a CLIENT span through
  `telemetry.trace` (no body, no headers).
- Local: `FEEDBACK_STUB=1 npm run dev` (or `startServer({feedbackStub: true})`) turns it on with a stub token, prints the
  issue title instead of calling GitHub and answers issue 1. It does not combine with `AUTH_STUB` sessions: `From:` is
  always `signed out` there.
- Owner steps to turn it on: (1) the label `feedback` exists in the repo. (2) Create a fine-grained token for that repo
  only, with Issues read and write. (3) In the Vercel project's Production environment set `FEEDBACK_GITHUB_TOKEN` and
  `FEEDBACK_REPO=vlad-ko/dash0-observability-game`. (4) Turn on System Environment Variables, so `VERCEL_GIT_COMMIT_SHA`
  reaches the function. (5) Redeploy and check that `GET /api/feedback` answers `{"v":1,"on":true}`. (6) Send a first note,
  open the issue and check it carries the `feedback` label: GitHub silently drops labels from tokens without push access
  (https://docs.github.com/en/rest/issues/issues), and the issues stay findable by their `Feedback:` title. To turn it
  off, remove the token.
- Not verified: that a fine-grained token may set labels on create, that an `@` inside the fence never notifies, and that
  every target browser sends `Origin` on a same-origin POST (a browser that does not gets a 403 and the dialog says it
  could not send).

### 2.12 Act primers (#389)

Each act can have a primer: a short overview and a few chapters of reading, written by people, kept apart from code. The
data, validator and saved state (phase 1a) and the hub tile and pop-up (phase 1b) are built. Authoring guide: `docs/PRIMERS.md`.

- Content: `content/core/primers/<act-id>.mjs` is `export default ` followed by one strict-JSON object and `;`, named after
  the registry act id. Above `export default` goes a header of at least one `//` comment line, none starting `// Spec:`, and
  no blank lines in it or between it and `export default`. `content/core/primers/index.mjs` imports each file into `PRIMERS`. The content test reads each file
  with `readJsonModule` (`test/helpers/content-files.mjs`: strips the wrapper, `JSON.parse`s, and reports duplicate keys,
  which `JSON.parse` drops silently) and deep-compares it with the import, so a trailing comma, a comment inside the object
  (`//` lines are allowed only before `export default`) or a repeated key fails, and so does a `// Spec:` line anywhere in
  the header. Text rules shared by every kind of authored content live in `lib/content/text-rules.mjs` (`isId`, `checkPlain`,
  `checkCode`: trimmed, no control characters, no em dash; code may hold newlines and tabs).
- Shape (exact key sets, an unknown key is an error, every string trimmed and free of control characters, except that `code`
  text may hold newlines and tabs; the limits are the exported `LIMITS`, the enums `BLOCK_TYPES`, `LINK_KINDS`, `AUDIENCES`,
  `CALLOUT_TONES` and `KIND_HOSTS` in `lib/primer.mjs`):
  `{act, placeholder, placeholderNote?, title, overview: Block[], chapters: [{id, title, blocks: Block[], sources: Link[]}]}`.
  `act` is a registry act id, one primer per act. A chapter `id` is kebab-case, unique in its primer, and is the saved read key:
  never rename one. `placeholderNote` is required and starts `PLACEHOLDER` when `placeholder` is true, and forbidden when false.
  Text is plain and escaped, never HTML. A link is `{kind, label, url, audience}` (a link block adds `type`); `url` is https,
  at most 500 characters, no username or password. A `docs`, `otel` or `claap` link must be on the host its kind names
  (`KIND_HOSTS`, the host or a subdomain); `video` and `article` links may use any https host.
  A `claap` link must be `internal`; `lib/primer-view.mjs` marks an internal link "Dash0 team only".
- `lib/primer.mjs` (pure): `validatePrimer(p, {actIds})` and `validatePrimers(list, {actIds})` return `{ok, errors}` with every
  error naming its path and never throw; `buildPrimers(list, registry)` keeps the valid ones in a frozen `byAct` and returns the
  rest as `errors`; `primerStatus(primer, stored)` is the one status rule; `primerTile({status, read, total})` the tile
  words and tone; `primerView(primer, screen, {then, thenName})` the screen (-1 is the overview, 0..N-1 the chapters). The
  last chapter's button reads `Start: <thenName>` only when both `then` and `thenName` are given, else `Done`; the others
  read `Next`. `primerChapters(primer, stored)` is the one read rule (`[{index, id, title, read}]`, and `primerStatus` counts
  through it), `firstUnread(primer, stored)` the first chapter not read (0 when all are), and
  `primerZoneView(primer, screen, stored, {then, thenName, actNo})` a `primerView` chapter plus `eyebrow`, `primerTitle`, `back`
  and the `chapters` list with `current`; it is null for the overview (-1) and any screen out of range.
- Status: with k the number of distinct stored read ids that are still chapter ids of the primer and N the chapter count: no
  stored entry is `new`; k equal to N is `read`; k of at least 1 is `reading`; skipped with k equal to 0 is `skipped`; any
  other stored entry (such as seen with nothing read) is `reading`. Only current chapter ids count, so a removed chapter is
  ignored and a renamed one is unread.
- Saved state: `lib/primer-prefs.mjs`, key `oncall.primers`, never `oncall.progress`. Value
  `{"v":1,"acts":{"act-0":{"seen":true,"skipped":false,"read":["chapter-id"]}}}`, at most 50 acts and 50 read ids per act, all
  kebab ids, keys sorted. `readPrimers(getStorage)` gives `{status: 'fresh'|'ok'|'corrupt'|'future'|'unavailable', acts: Map}`
  and never writes. `recordPrimer(getStorage, actId, {seen?, skipped?, read?})` reads, merges and writes in one synchronous task
  with exactly one `setItem`, and returns `{saved: true}` or `{saved: false, reason}` where reason is `future` (a newer version
  is never written), `unavailable`, `invalid` (bad act id) or `full` (a 51st act, or over 50 read ids; nothing written).
- Invariants: the merge (`mergePrimerEntry`) only moves up (seen OR, skipped OR, sorted read union), so it is commutative,
  associative and idempotent and two tabs cannot undo each other. Unknown acts and chapter ids already stored are kept. A corrupt
  value is overwritten with no backup (it is a preference, not progress); an unreadable store means the primer shows.
- Pop-up and zone (`lib/primer-view.mjs`, `app.mjs`, the `#primer-modal` kit modal in `MODALS`, the `#primer-zone` overlay): the
  pop-up shows only the overview, with "I am already familiar with the topic" and "Proceed with learning". Proceed opens the
  zone (`#primer-zone`, a sibling of the level overlay with the same frame, flag `primerZoneOpen`, drawn by `primerZoneHtml`) at
  the first unread chapter: a chapter list with Read marks and jumps, Back (none on chapter 1), and Next, `Done` or
  `Start: <level>`. The hub tile opens the pop-up only when the status is `new` (`primerEntry`), else the zone at the first unread
  chapter. The zone counts as a dialog: the hub is inert, Tab is trapped in `#primer-zone`, Escape and the back arrow close it
  and the globe is freed while it is open. Writes per action: opening records `seen`, "already familiar" `skipped`, Next the
  chapter left `read`; Proceed, Back, a chapter jump and close write nothing. `?mode=debug` writes nothing, so the tile always
  opens the pop-up there. Opening the pop-up already records `seen`, so after closing it without Proceed the next tile click goes straight into the
  zone at chapter 1. The waiting level and the focus rules are as for the pop-up below.
- Pop-up body: `primerBodyHtml(view, {draft})` draws one
  `primerView` screen with kit helpers only (escaped text, classless `<a target="_blank" rel="noopener noreferrer">` plus a kind
  chip and, for an internal link, an attention chip "Dash0 team only"; a "Sources" eyebrow ends each chapter; a "Draft" chip marks a
  placeholder). `createGame` takes `primers` (default `[]`; `main.mjs` passes `PRIMERS`), builds them once with `buildPrimers`, shows
  no tile for an invalid one and reports the errors once. The hub tile (`.act-primer`, before an act's level list) opens the pop-up
  while the primer is new and the zone otherwise. It opens by itself once per visit (`seenPrimers`) when the stored state is new: on expanding the act, or in place of the
  first level opened in that act, which then waits (`primerThen`) and starts when the player leaves the primer forward ("I am
  already familiar with the topic", or the last chapter's button). The close button and Escape close it, drop the waiting level and
  return focus to the opener. Opening records `seen`, "already familiar" `skipped`, Next the chapter just left `read`, Back nothing;
  `?mode=debug` writes nothing and `?mode=reset` clears the key. It never gates a level.
- Glossary terms (#429, authoring: `docs/PRIMERS.md` "Marking glossary terms"): paragraph, list item and callout text may mark a
  term with `[[shown text|term-id]]` or `[[shown text]]` (the short form resolves a glossary name or variant, case-insensitively).
  `lib/content/terms.mjs` (pure) reads the marker (`parseTerms`, `shownText`, `hasMarker`) and resolves it (`termLookup`).
  `validatePrimer(p, {actIds, glossary})`, `validatePrimers` and `buildPrimers(list, registry, glossary)` take the joined
  glossary: every marker must name one of its terms, a marker must be closed, not nested and have shown text, and a title, link
  label or source carries none (code is never read for markers). Without a glossary only the syntax is judged. A length limit
  counts the shown text, so a marker never costs characters. `primerBodyHtml(view, {draft, glossary})` and `primerZoneHtml` draw
  the first marked use of each term id per screen (so per chapter, and for the overview) as the kit `term` helper and later
  uses, an unresolved marker and every marker without a glossary as the shown text. The WAI-ARIA tooltip pattern: a `<button>` described (`aria-describedby`) by a
  `role="tooltip"` card that is always in the DOM and `hidden`; `lib/term-popover.mjs` opens it on hover, focus and click or tap,
  closes it on Escape (focus back to the term, the Escape stops there so the primer stays open), on a click outside and when
  another opens, and keeps it inside the body at 320px with CSSOM. `createGame` takes `glossary` (default `null`; `main.mjs`
  passes `GLOSSARY`), wires each drawn body and closes the open card when the primer closes.

### 2.13 Level content apart from level logic (#391)

A level's words can live in `content/core/levels/<id>.mjs` (strict JSON, the same wrapper as a primer) while `levels/<id>.mjs`
keeps its id, answer flags, figures and wiring. The level file exports `withText(text)` and `export default withText(CORE)`;
`withText` is `bindLevel(text, SKELETON, {vars})` from `lib/content/bind.mjs`, which joins the two by id, fills the `{{name}}`
fill-ins from the level's figures (`lib/content/placeholders.mjs`) and applies the shared text rules, including `checkHtml`
(`lib/content/text-rules.mjs`). The built level has the same shape as before, so the registry, `lib/play.mjs` and the widgets
are unchanged. The file convention, merge rules, key allowlist, editions and the step-by-step conversion are in `docs/CONTENT.md`;
primers keep their own schema (§2.12) over the same text rules.

### 2.14 Glossary terms in level text (#442)

A play step's `intro` and `show` may mark glossary terms with the primer marker (`[[shown|id]]`, `[[shown]]`, §2.12). `bindLevel`
validates the syntax and writes each marker as `<span data-gloss="id">shown</span>`, so the guide's plain-text reads
(`lib/guide/context.mjs`) see the shown words only. Markers are read in `intro`, `show` and the answer feedback keys (`why`, a
`whyNot` value, `explain`, `hint`, `closing`; `MARKER_KEYS` in `lib/content/keys.mjs`); no other field reads
one, and under `run` only the top-level string entries a run level lists in its `TERMS` (`terms` to `bindText`). `createLevelContext` takes `glossary` and `termPops` (default `null`; `app.mjs` passes both). `renderStep` closes the open
card, opens a scope for the screen (even for a body with no span), draws the body through it (`lib/term-text.mjs`: the first use of
each term on the screen is a kit `term`, popover id `lvterm-<screen>-<n>`; every other span is plain escaped words) and wires the body.
The first-use rule is `createTermScope`, shared with the primer view. It records which owner drew each term, so `release(owner)` gives
that owner's terms back; the number only goes up, so an id is never reused. Feedback draws through the same scope:
`ctx.gloss(html, owner)` releases what `owner` drew before and returns the html with its spans drawn, and `ctx.wireTerms()` wires the
card body, the box a definition must stay inside. It does nothing once the signal has aborted. A term already on the screen stays plain
words in feedback, one not yet drawn becomes a term, and replacing feedback releases its terms; `ctx.release(owner)` does the same when
text is emptied or hidden, and `quiet(ctx, el)` in `tell.mjs` clears a feedback region that way. The popover also keeps a card inside
the nearest scrolling or clipping ancestor of its term, such as the sticky side column. Widgets never call `setFeedback` or
`clearFeedback` themselves: `tell(ctx, el, tone, html, opts)`, in `lib/widgets/tell.mjs`, is `setFeedback` over `ctx.gloss(html, el)`
plus `ctx.wireTerms()`, with the feedback element as owner. `mountSide`'s `showHint` and `succeed` draw the hint and the closing line
the same way, and `succeed` first releases the hint's terms because the solved card hides the hints. `test/feedback-terms.test.mjs`
checks the seam. The guide panel stays on `setFeedback`: its text is escaped model output
and holds no span. `escapeFromHint` leaves Escape alone when it comes from a term whose card is open, so that key closes only the
card. `test/levels-play.test.mjs` fails a run that leaves a `data-gloss` span, attribute value or text on the page, or a term inside a
question, an action, an answer card, a label or a legend. `endSession`
closes an open card, and `focusStepStart` skips a term so that opening a level does not open a definition. Whether a term exists is
checked by `checkLevelTerms` (`lib/content/terms.mjs`) in `test/level-terms.test.mjs`, never at bind, which never imports the glossary.
Authoring rules: `docs/CONTENT.md` section 5.1.

### 2.15 In Dash0 tasks: the server core (#509 P5)

A task asks the player to find something in the game's own Dash0 organisation. `api/dash0-task.mjs` makes the attempt, sends its
telemetry and grades the answer; the browser holds no spans and no key. The In Dash0 step (§2.6, #515) is its only caller, and two levels use it: `its-us` (step `its-find`, task `its-us-find`, #509 P7.2) and `connect-to-dash0` (step `connect-send`, task `connect-test-span`, the readback sender of P7.1, #509 P7.3); §2.6 holds the browser side of this wire contract.
Code: `lib/dash0-task/` (`config.mjs`, `tag.mjs`, `stamp.mjs`, `names.mjs`, `links.mjs`, `api.mjs`, `tasks.mjs` are shared; `scenario.mjs`, `grade.mjs`
and `scenarios/` are SERVER ONLY, so `test/dash0-task-server-only.test.mjs` forbids any import of them from `levels/`, `lib/widgets/`, `lib/play.mjs` or
anything reachable from `main.mjs`), over `lib/otlp/encode.mjs` and `send.mjs` (P4) and `lib/dash0/ingress.mjs`. Tests: `tools/fake-dash0.mjs`
(an in-memory Dash0 that throws a `TypeError` for any host it was not built with) and `tools/fake-redis.mjs`; `DASH0_TASK_STUB=1` with `AUTH_STUB=1`
wires both into the dev server.

- Scenario registry (#509 P9.0): every task is one module in `lib/dash0-task/scenarios/`, listed in `index.mjs` (`SCENARIOS`, task id -> module); a new task is one file and one line. A module declares `grader` (`seeded` or `readback`), `questions` (seeded), `link: {target, filtered}` (the Dash0 view and whether the link carries the `game.attempt.id` filter), `build({seed, t0})` -> `{batches: [{signal, drafts, resource?, scope?}], answers}` (drafts, never stamped or encoded; a batch's optional `resource` is a plain object of attributes merged OVER the game's default resource so one attempt can send as several services, and may not carry a `game.*` key: `batchResourceProblems`); a batch's optional `scope: {name, version?}` replaces the game's own instrumentation scope (a batch is one resource and one scope, so spans from several instrumentations go in several batches; no other key: `batchScopeProblems`; without one the scope is `oncall-game` as before), and for a seeded task `grade(question, value, built)` and `normalise(question, value)` (the canonical charge key); a readback names `readsBack`, the signals the player sends. `answer-text.mjs` (`readName(value, known, wrong?)`, server only like the scenarios) is the one reading of a typed name for a seeded task whose answer is a pool name: it lower-cases, strips zero-width characters and takes name-shaped tokens, so quotes, a closing full stop and a `service.name=` prefix do not matter; the known lists are the fixed pools, never the answer, so what is graded never depends on the seed; exactly one known name is graded (pass or fail), none or several is inconclusive and free, and a `wrong` name read with no known name is a fail. A `wrong` entry is `{ test, key }` (`test` a string or a RegExp): it reads as its stable `key`, so every spelling of one kind is one charge (in `who-deployment`, `comms` for the namespace and `pod:<deployment>` for any pod of that deployment), and several wrong names are picked by the order of the `wrong` list, not of the text. `scenario.mjs` does ALL stamping and encoding for every signal (`buildScenarioFrom(module, args)` is the test seam, `buildScenario(id, args)` the registry call), derives `TASKS` from `SCENARIOS`, and returns `probeSignals` (the sorted signals the check must find data in). Invariants: the same seed, t0, tag and attempt give deep-equal batches; every span, log record and data point carries the three `game.*` stamps, set only in `scenario.mjs`; a resent batch changes no answer; every sent signal must be visible before anything is graded (`grade.mjs` probes each signal in `probeSignals`, one `countAttempt(id, {dataSignal})` call each, and needs `.every` count above 0); an attempt sends at most `MAX_RECORDS_PER_ATTEMPT` (200) records; a decoy differs from the answer. The Redis per-attempt protocol is unchanged. Today five modules exist, `its-us-find` (seeded, traces), `avm-scope` (seeded, traces, #509 P9.2: Act 2 `auto-vs-manual`, the two scope versions, in either order, of two sibling GET CLIENT spans that come from one instrumentation registered twice; its batches carry their own `scope`), `who-deployment` (seeded, traces, #509 P9.1: the boss of Act 1, the Kubernetes deployment of the span whose service name is `unknown_service:node`; its three services send three batches with their own resource), `semconv-old-name` (seeded, traces, #509 P9.3: Act 8's `semantic-convention-versions`, the one of five back-end services, one batch each, that sends `http.method` without `http.request.method`; the typed answer is read by `answer-text.mjs`: exactly one known name in it is graded, none or several is inconclusive and free) and `connect-test-span` (readback, traces).
- Env (all separate from the owner's monitoring variables of §2.10): `DASH0_GAME_INGEST_URL`, `_INGEST_TOKEN`, `_DATASET` (the dataset identifier, the value of the `Dash0-Dataset` header; required: every deep
  link names it), `_API_URL`, `_API_TOKEN`, `_APP_URL` and `_PLAYER_SECRET` (32 bytes or more). All seven absent is off; any one set means all must
  validate, else `invalid`, and the one log line names the variable and the reason, never a value. The API hosts are the ingress hosts with `api.`
  for `ingress.`; the app origin is exactly `https://app.dash0.com`. `http://localhost` is accepted for the ingest URL only when `VERCEL` is not `1` (the local dev server). The tasks are `on` only when these validate and sign-in with its store (§2.9) is
  configured: `createDash0Task` computes that once (`enabled`). Off makes no Redis command and no fetch.
- Wire: `GET` -> `{v:1, on}` (no session). `POST {v:1, op:'start', taskId}` -> `{v:1, ok:true, attemptId, link, tag, readyAfterS, expiresAt}` (plus `name` and `dataset`,
  the configured dataset identifier, which is not secret, for a readback task; the browser client keeps `dataset` only when `checkDataset` passes it); ingest failure -> 502 `{ok:false, outcome:'inconclusive', reason:'ingest', retryAfterS}`. `POST {v:1, op:'check', taskId, attemptId,
  answer?}` (`answer` is `{question, value}`, required for a seeded task, refused for a readback one) -> `{v:1, outcome:'pass'|'fail'|'inconclusive', charge,
  reason?, retryAfterS?}`. Check order: 405, 503 (off or invalid), 403 (`originMatches`), 415, 413 (4 KiB), 401 (502 if the store fails), 400, 404 (unknown
  task), 429, then 409 (stale or no attempt) and 410 (after `expiresAt`; at `expiresAt` it still passes). Limits through `store.rateLimit`: start 12 and check 40 per 600 s, plus a
  per-attempt `SET NX EX 5` cooldown (reason `cooldown`; its keys expire in 5 s) taken on every seeded check after settling and BEFORE grading, so a held cooldown
  is `cooldown` whatever the answer, and on a readback check before its probe.
- Identity: `playerTag(pid, secret)` is `base32lower(HMAC-SHA256(secret, 'player:' + pid))` cut to 10 characters, the only identifier that leaves the
  server. Every record carries `game.attempt.id`, `game.player.tag` and `game.task.id` (`stamp.mjs`). `names.mjs` is the only place a name is composed:
  `oncall-<tag>-<task>-<attempt6>`. `links.mjs` builds `<app>/goto/traces/explorer?from&to&dataset&filter` (the filter is JSON on `game.attempt.id`, times absolute ISO 8601). A readback task's link keeps the filter; the `its-us-find` link has none (the player finds their own trace; the step shows the id, and the boss link opens the Trace Explorer without a filter), so `linkParams` then has no `attemptId`.
- State: Redis `oc:v1:task:<pid>` is a hash with a field per task holding the immutable record `{attemptId, seed, t0, expiresAt, grader}` (written BEFORE
  anything is sent, 30 day EXPIRE) and a field `<task>.sent` holding `{attemptId, sentAt}` (and, for a seeded task, `<task>.seen`, below), set after the batches are accepted (the `mark-sent` script writes it only while the record's `attemptId` is still this one, so a start that lost a race cannot mark over the winner, whose own
  start answers 409 `stale-attempt` instead; a marker for another attempt is ignored on read). A `start` while the attempt is unsent resends the identical payload (same seed and t0).
  An attempt lives 24 hours. Answers are derived from the seed on the server (`buildScenario`) and never stored or sent.
- Grading (`grade.mjs`): a seeded check grades nothing before the data can be there. Before `sentAt + SETTLE_S` (30 s, unmeasured: P8) every answer, right or wrong, is
  `inconclusive` `settling` with `retryAfterS` and no charge (a right one could only be a guess). After that the cooldown is taken, then the attempt's data must be confirmed visible BEFORE any answer is graded:
  the server probes `countAttempt` and only a count above 0 confirms it; zero is `not-visible`, an API error, a timeout or a non-count is `upstream`, and in those cases every answer, right or wrong, is
  inconclusive with no charge. A seeded answer is graded only once the data is confirmed visible. The confirmation is cached per attempt in a third field `<task>.seen` holding `{attemptId, at}`
  (written by the same `mark-sent` script, so it too is attemptId-guarded), and later checks do not probe again.
  An attempt that was never sent is `not-sent`. A readback task passes when the probe finds the attempt and is otherwise inconclusive, never `fail`. `charge` comes from
  one `SADD oc:v1:task-charged:<pid>` (EXPIRE refreshed to 30 days) of `<attemptId>|<normalised wrong value>` (`normaliseAnswer`), so a distinct normalised wrong value (the scenario's `normalise` key) is charged once per attempt
  even when two checks race.
- Never in a response, log line, span or Redis: the tokens, the player secret, the seed, the answers, a pid, a nickname, an email. A deleted account removes `oc:v1:task:<pid>` and
  `oc:v1:task-charged:<pid>` (the sixth and seventh KEYS of the `delete-account` script); the cooldown keys expire in 5 s.
  The seed is in the attempt record (it has to be, to rebuild the key), so it is never in a response, log line or span, and goes with the account.
  The log carries `{msg:'dash0-task', outcome:'not-configured', reason}` once per instance, with `reason` `<VARIABLE>:<reason>` for an invalid configuration and `auth:not-configured` when the Dash0 variables validate but sign-in is not configured.
- Telemetry (§2.10): the function ends with the same three lines, so each request has a SERVER span and the ingest call a CLIENT span. Of the `game.*` attributes only `game.api.outcome` (from the log line's `outcome`) reaches them; `game.attempt.id`, `game.player.tag` and `game.task.id` are not on the allowlist and never do.
- Not built here (P8): the real Dash0 API adapter (`createDash0Api` throws `not implemented: P8`, so real mode answers `upstream`), the measured `SETTLE_S`,
  the 60-per-minute outbound budget, the asset cleanup. OTLP/HTTP JSON on `/v1/logs` and `/v1/metrics` is unconfirmed until P8: Dash0 does not document it for those signals (see the check in §2.10 for traces). Switching the tasks on needs the seven variables and the owner decisions D1 to D3 of #509.
- `lib/` is deployed as static files, so `scenario.mjs`, `grade.mjs` and `scenarios/*.mjs` are fetchable by URL: the answer key is safe because the seed that makes it is not in them, not because the code is hidden.

## 3. Invariants

Registry (`validateRegistry` reports all at once): act and level ids unique across all acts
and bosses (same module twice, or boss also in `levels`, is an error); each act ≥1
non-boss level; card and node references exist; `no` format and order; no `act`/`kind`
declared; valid mechanics; valid widgets (known, unique, non-choice ones in `mechanics`); `run` is a function; reward titles unique.

Progress: never downgrades (best stars, earliest non-null `at`, card union); stars
integers 0–5 (`MAX_STARS`); corrupt input → empty, no throw; `recordCompletion` idempotent;
`mergeProgress` commutative, associative, idempotent for a fixed `keep`.

Unlock (`lib/unlock.mjs`, pure; entered rule decided 2026-10-30, see [M1-DESIGN](M1-DESIGN.md) §3):
- `isCompleted(progress, id)`: has an own entry.
- `isActComplete(act, progress)`: all `levelIds` and the `bossId` (if any) completed.
- `isActUnlocked(i, progress, registry)`: EVERY earlier act complete (whole chain), OR act
  `i` entered (any of its levels or its boss completed; opening a level is not recorded and
  does not count). An entered act never re-locks when an earlier act gains a level.
- `levelState(id, progress, registry)` → `'locked'|'open'|'done'`: unknown → locked;
  completed → done (even in a locked act; imported progress is never hidden); act locked →
  locked; boss with an unfinished level in its act → locked; else open.
- `lockReason(id, progress, registry)` → `{kind:'act', actId}` (act not entered: first incomplete earlier act) `| {kind:'boss', remaining:[ids]} | {kind:'unknown'}` (id or its act not in the registry) `| null` (playable); `levelState` is `'open'` exactly when it is null.

Concurrency: `saveProgress` reads storage, merges, writes in one sync task; the `storage`
event merges other tabs' writes into memory; progress only goes up, so last-writer-wins
cannot lose a completion. `finished` flag stops double finish; AbortSignal + captured id
stop stale finish; `openLevel` re-checks `levelState`. No reset UI in M0. When two different
builds run side by side, only the current build's registry is protected at the cap (accepted for M0).

## 4. Pure functions

| function | module |
|---|---|
| `escapeHtml`, `speech`, `shuffle(arr, rand)`, `prefersReducedMotion(win = globalThis.window)` | `lib/lesson-kit.mjs` |
| `validateDeck`, `validateRegistry`, `buildRegistry`, `nodeLitBy` | `lib/registry.mjs` |
| `scoreStars`, `MAX_STARS` | `lib/scoring.mjs` |
| `createLevelContext` | `lib/level-context.mjs` |
| `emptyProgress`, `sanitizeProgress`, `registryIds(registry)` → `{levelIds, cardIds}` (the `keep` ids), `migrate(raw, {current, migrations})` → migrated record, `raw` if at/past `current`, or `null` (corrupt), `mergeProgress(a, b, {keep}?)`, `recordCompletion(progress, levelId, {stars, cards, at}, registry)` → `{progress, firstCompletion, newBest, newCards}`, `starTotals` → `{earned, max}`, `cardTotals` → `{earned, max}` | `lib/progress.mjs` |
| `encodeProgress`, `decodeProgress`, `previewImport`, `REFUSALS` (save codes, #18) | `lib/save-code.mjs` |
| `isCompleted`, `isActComplete`, `isActUnlocked`, `levelState`, `lockReason`, `nextUp`, `actCounts` | `lib/unlock.mjs` |
| `loadProgress(storageGetter, registry)` → `{status, progress}` (`TypeError` before any read without a registry), `saveProgress(storageGetter, progress, registry)` → `{saved, reason?, progress}` (`progress` is always the registry view; `TypeError` before any storage access without a registry) | `lib/storage.mjs` |
| `HELP_KEY` (`oncall.help`), `readHiddenHelp(getter)` → `{status, hidden: Set}`, `hideHelp(getter, keys)` → `{saved, reason?}` | `lib/help-prefs.mjs` |
| `globeState(registry, progress, map?, soon?)` | `lib/globe.mjs` |
| `dotStates`, `currentActId`, `regionCentre`, `facingRotation`, `globeTarget`, `globeLines`, `globeLabel`, `parseColor`, `readColors`, `createLoop` | `lib/globe-view.mjs` |
| `parseEnv`, `effectiveResource`, `checkConfig` | `lib/widgets/env-config.mjs` |

Totals: star `max = MAX_STARS × |scored registered levels|` (5 ×), `earned` sums best stars over the
same set. Card `max = |union of registered levels' cards|`, `earned = |progress.cards ∩ that union|`.
`recordCompletion` is the only place cards are filtered (`cards ∩ level.cards`); an unknown
level id returns the progress unchanged with all flags false.

Absence (`storageGetter = () => window.localStorage`, called inside try/catch):

| status | when | memory | writes |
|---|---|---|---|
| `fresh` | `getItem` → null | empty | normal |
| `ok` | parses, `v === 1` after migration | sanitized view | read, merge, write |
| `corrupt` | bad JSON, not an object, `v` missing / not an integer, migration gap, `levels` not an object | empty | each save first copies the raw string to `oncall.progress.corrupt` if absent, else to `oncall.progress.corrupt.latest` if it differs; a failed copy aborts with `unavailable`; then writes |
| `future` | `v > CURRENT_VERSION` | sanitized best effort | refused `{saved:false, reason:'future'}` |
| `unavailable` | getter / `getItem` / `setItem` throws | memory only | `{saved:false, reason:'unavailable'}` |

The "Don't show again" choice for the How to play card (#199) is a preference, not progress, so it has its own key
`oncall.help`, `{"v":1,"hidden":["build","sort"]}` (widget keys, sorted, unique, at most 100), and never
touches `oncall.progress`. `readHiddenHelp` gives `fresh`, `ok`, `corrupt`, `future` or `unavailable` with a
set of the well-formed keys (empty unless `ok` or `future`); a corrupt or unreadable value shows the card.
`hideHelp` reads, unions and writes in one task (unknown well-formed keys are kept), overwrites a corrupt
value with no backup, refuses `future` (store untouched) and a full store (`full`: the union would pass 100 keys; nothing written), and answers `unavailable` when storage throws; the
game raises no notice for any of these. Debug (`?mode=debug`) never writes it.

`game.notice` is set for corrupt, future and unavailable; null for fresh and ok. On save,
stored data is sanitized without id filtering, so unknown levels survive in storage; the
returned `progress` is the registry view, so they never reach memory.

## 5. Files per phase (copy / adapt / new from R)

R = <https://github.com/wealthbot-io/webo-money-world> at commit
`f80763e825ae301ffb347f9e8a0f6e3356582419` (clone anywhere; R below means that checkout).
Not brought over: `api/`, `lib/kv.js`, `lib/util.js`, `grownups.*`, `prototype/`,
`scripts/`, `assets/`, `HANDOFF.md`, `run.sh`, `.env.example`, all lessons, and the tests
for those. After F1, only the named phase edits each file.

**F1 scaffold, CI, CLAUDE.md (#9)**
- Copy: `vendor/alpine-3.14.1.min.js`.
- Adapt: `package.json` (name, description, `"type":"module"`, `scripts.test = "node --test \"test/**/*.test.mjs\""`,
  so helpers and fixtures are not run as tests;
  `linkedom` pinned exactly, `engines.node >=22`); `vercel.json` (no `functions`; CSP §7;
  keep X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, the
  `/vendor/(.*)` immutable cache header, and the same for `/fonts/(.*)`); `.gitignore`/`.vercelignore`; `index.html` stub
  (R's head order and CSP comment; no Google Fonts; links `styles/tokens.css`,
  `styles/base.css`, `styles/hub.css`; `<script type="module" src="/main.mjs">` then
  `<script defer src="/vendor/alpine-3.14.1.min.js">`; body `<div class="app" x-data="game">`).
- New: `.github/workflows/ci.yml`, `CLAUDE.md`, `.nvmrc`, `vendor/SHA256SUMS`,
  `vendor/README.md`, `tools/serve.mjs` (dev server sending the vercel.json headers and
  refusing what `.vercelignore` lists), `test/serve.test.mjs`,
  `test/helpers/dom.mjs` (R's `makeDom` via linkedom `parseHTML`, sets globals, stubs
  `Element.prototype.animate`; exports `q`, `qa`, `click`, `clickUntil`),
  `test/static.test.mjs`, `docs/FOUNDATION.md` (this file).
- Stubs handed on: `main.mjs`, `styles/hub.css` → F5; `styles/tokens.css`,
  `styles/base.css` → F2; `index.html` → F5.

**F2 theme tokens (#10)**: `styles/tokens.css`, `styles/base.css`, `fonts/MartianMono-*.woff2`,
`fonts/OFL.txt`, `test/theme.test.mjs`. Adapt R/styles.css: `:root` vars →
Dash0 tokens (dark values only, #322); carry over reset/body, `.btn` (+`.ghost`, `.small`),
`.choice` (`.correct`, `.wrong`), `.feedback` (`.good`, `.info`, `.show`), `.speech`,
`.bubble`, `.lesson-intro`, `.lesson-stage`, `h3.q`, focus and reduced-motion; system sans,
Martian Mono for `code, pre, kbd`; every hex → token; `.correct`/`.good` → success,
`.wrong` → error. Drop lesson-specific classes.
*(Superseded in part by #158: the kit in `docs/DESIGN-SYSTEM.md` replaces this list. `.btn`,
`.lesson-intro`, `.lesson-stage`, `h3.q`, `.speech` and `.bubble` are gone; #158 P7 deleted
the last pre-kit rules from `styles/base.css` (see Retired classes there).)*

**F3 level platform (#11)**: `lib/lesson-kit.mjs` (adapt R: keep `escapeHtml` + `'`,
guarded `prefersReducedMotion`, `speech` without avatar; add `shuffle`; drop Webo/prop/hint
helpers and `mergeProgress`), `lib/registry.mjs`, `lib/scoring.mjs`, `lib/level-context.mjs`,
`cards/deck.mjs` (`[]`), `levels/index.mjs` (`ACTS = []` + "to add a level: one file, one
line here, one driver" comment), `test/kit.test.mjs`, `test/registry.test.mjs`,
`test/scoring.test.mjs`, `test/level-context.test.mjs`, `test/levels-play.test.mjs`
(adapt R's play test; DRIVERS object lives here), `test/fixtures/fixture-level.mjs`.

**F4 progress store (#12)**: `lib/progress.mjs`, `lib/unlock.mjs`, `lib/storage.mjs`,
`test/progress.test.mjs`, `test/unlock.test.mjs`, `test/storage.test.mjs`,
`test/helpers/fake-storage.mjs`. Adapt R's `load/save`, `mergeProgress`,
`api/progress.js` `sanitizeProgress`, `isLocked`, `complete` as described in §2–4.

**F5 hub map (#13)**: takes over `index.html`, `main.mjs`, `styles/hub.css`; new `app.mjs`
(`createGame(deps)`, no Alpine import), `hub/map-data.mjs`, `lib/map.mjs`,
`test/map.test.mjs`, `test/game.test.mjs`, `test/live-registry.test.mjs`. Adapt R/app.mjs:
keep registry-derived level list, overlay, `openLevel` with nudge + `lockReason` text,
`closeOverlay` (also aborts ctx), focus return by level id, reward card, confetti (skipped
under reduced motion, CSS-class colours); `onFinish(levelId, result)` replaces
`complete(i)`. Adapt R/index.html: header with earned/max stars, level cards grouped by
act (keep R's a11y: role, tabindex, aria-disabled, aria-label, Enter/Space), overlay and
reward dialogs; SVG system map replaces the world stage; level HTML inside an `x-ignore`
wrapper, elements fetched by id. `main.mjs`:
`document.addEventListener('alpine:init', () => window.Alpine.data('game', () => createGame(browserDeps())))`.
Gotcha for CLAUDE.md: Alpine `:class` with a mixed `['str', {obj}]` array renders
`"[object Object]"`; use a method returning a class string. Needs a one-time manual
browser check that Alpine leaves `x-ignore` children alone.

**F6 level 1.2 (#14)**: new `levels/naming-your-service.mjs` (R lesson style),
`lib/widgets/env-config.mjs`, `test/env-config.test.mjs`; edits `levels/index.mjs`,
`cards/deck.mjs`, DRIVERS in `test/levels-play.test.mjs`. Level fields:
`no '1.2'`, `lights ['checkout']`, `cards ['unknown-service']`, `mechanics ['configure']`.
Act: `{id:'act-1', no:1, name:'Resources and identity', sub:'Who is talking?', levels:[…], boss:null}`.

Order: F1 → (F2 ∥ F3 ∥ F4; the F6 checker may also start) → F5 → F6.

## 6. RED test spec

### F1 `test/static.test.mjs`
- No inline scripts (every `<script>` has `src`, no text). Mutation: add `<script>1</script>`.
- No `on*` or `style` attributes. Mutation: add `onclick=""`.
- No `:style` / `x-bind:style`. Mutation: add `:style="'left:1px'"`.
- `main.mjs` script precedes Alpine; Alpine has `defer`. Mutation: swap them.
- CSP header on `/(.*)` equals §7 exactly; `script-src` has no `'unsafe-inline'`;
  `frame-ancestors 'none'`. Mutation: add `'unsafe-inline'`.
- sha256 of the vendored Alpine equals `vendor/SHA256SUMS`. Mutation: change one byte.
- Every local `src`/`href` exists on disk.

### F2 `test/theme.test.mjs`
- Brand primitives exact (case-insensitive): `--d0-red:#f8494d`, `--d0-orange:#fd6f40`,
  `--d0-orange-soft:#fd8c66`, `--d0-grey-900:#101010`, `-800:#212121`, `-700:#2c2c2c`,
  `-600:#424242`, `-400:#9e9e9e`, `--d0-white:#ffffff`, `--d0-mint:#a8fbbe`,
  `--d0-purple:#ad46ff`. Mutation: change one hex.
- Every `--color-*` in `:root` is a plain value (no `light-dark()`); `:root` has `color-scheme: dark`; no stylesheet
  has `light-dark(`, `prefers-color-scheme` or a `[data-theme]` selector (dark only, #322).
- `--color-primary` uses `var(--d0-red)`; `--color-success` mint;
  `--color-error` purple, not red, not primary. Mutation: error → red.
- WCAG: `--color-text` and `--color-text-muted` on `--color-bg` ≥ 4.5.
  Mutation: text `#555` on `--color-bg`.
- No hex in `styles/*.css` except tokens.css. Mutation: `color:#fff` in base.css.
- `code, pre, kbd` use `"Martian Mono"`; `@font-face` src is local `/fonts/`.

### F3 `test/kit.test.mjs`
- `escapeHtml('<b>"x"</b> & y')` → `'&lt;b&gt;&quot;x&quot;&lt;/b&gt; &amp; y'`;
  `escapeHtml("it's")` → `'it&#39;s'` (mutation: R's `/[&<>"]/`); `null` → `''`; `5` → `'5'`.
- `shuffle` returns a new permutation; frozen input unchanged; a fixed `rand` gives the
  same order twice.
- `prefersReducedMotion`: `{}` → false; `matchMedia` `{matches:true}` → true; throwing
  `matchMedia` → false; import without `window` doesn't throw.

### F3 `test/scoring.test.mjs` (level `{scored:true, scoring:{parMs:null}}` unless stated)
p=0 → 3; 1 mistake → 2; 2 → 2; 3 → 1; 100 → 1; 1 hint → 2; 1 mistake + 2 hints → 1;
`parMs 60000` elapsed 60000 → 3; elapsed 60001 → 2; `scored:false` p=0 → 0.
Mutations: `p < 2`; `>=` against par; drop the `scored` check.

### F3 `test/level-context.test.mjs`
- `renderStep('<p>x</p>')` → body `'<p>x</p>'`, actions `''`, `scrollTop` 0 after being 50.
  Mutation: drop `|| ''`.
- `speech('<b>hi</b>')` contains `<b>hi</b>`, `class="ui-lesson"` (since #158, `speech(...)` returns `lesson(...)`; M0 had `class="speech"` and
  `class="bubble"`).
- `shuffle` returns a new array; frozen input unchanged.
- `mistake()` ×2 then `finish({cards:['c1']})` → `{stars:3, cards:['c1'], text:''}`;
  `onFinish` once with `('lvl-a', {stars:3, cards:['c1'], text:'', at:'2026-01-01T00:00:00.000Z', mistakes:2, hintsUsed:0})`
  (now = 1767225600000).
- `now` 0 at create, 61000 at finish, `parMs 60000` → stars 4 (one penalty).
- Second `finish` → null, `onFinish` count stays 1. Mutation: drop the `finished` flag.
- `abort()` then `finish` → null, no `onFinish`. Mutation: drop the abort check.
- `finish({cards:'c1'})` → `cards: []`.
- ctx A (`lvl-a`) and B (`lvl-b`) created; `A.finish()` → `onFinish` first arg `'lvl-a'`.

### F3 `test/registry.test.mjs` (fixture factory `L(id, no, extra)`)
Valid baseline: `[{id:'a0', no:0, levels:[L('x','0.1'), L('y','0.2')], boss:L('bx',null)},
{id:'a1', no:1, levels:[L('z','1.1')], boss:null}]`, `cardIds ['c1']`, `nodeIds ['n1']` →
`ok`; `order ['x','y','bx','z']`; `bx.kind 'boss'`, `bx.actId 'a0'`, `z.kind 'level'`;
defaults `scored true`, `cards []`.
Invalid (assert `ok false` and the fragment): level id in two acts → `duplicate level id "x"`
(mutation: track ids per act); boss also in levels → duplicate; act without levels →
`act "a0" has no levels`; `cards:['c9']` → `unknown card "c9"`; `lights:['n9']` →
`unknown node "n9"`; declares act/kind → `must not declare`; `'2.1'` in act 1, out-of-order
`no`, boss with `no` → `no`; `['dance']`, empty mechanics, missing run, `'Bad_ID'`,
duplicate act id, non-increasing act `no`, duplicate reward title. Two defects →
`errors.length === 2` (mutation: return on first). `buildRegistry` throws `RegistryError`
naming both. Empty ACTS → ok, `order []`. `validateDeck`: duplicate id, `http://` specUrl,
empty front, `dash0Angle: ''`. `nodeLitBy`: x and z light `n1` → `['x','z']`.

### F3 `test/levels-play.test.mjs`
Driver: `DRIVERS[levelId] = { play(), expect:{stars, cards}, sloppy?:{ play(), expect } }`
(sloppy required for real levels). Harness: real `createLevelContext`, `now = () => 1767225600000`,
identity shuffle, `reduceMotion: true`, `onFinish` collects calls; `run(ctx)` then `play()`
synchronously.
- Every registered id has a driver AND every driver key is registered. Mutation: add a
  driver for a missing level.
- Each level: `onFinish` exactly once; stars/cards deepEqual `expect`; cards ⊆ level
  `cards`; `text.length > 10`; every rendered step has a `<button` or `<input`; no em dash.
- Sloppy run scores fewer stars than happy.
- First screen has no enabled Finish.
- Harness teeth: fixture level finishes once with 5 stars; `click('#missing')` throws
  mentioning `#missing`; clicking a disabled button throws "disabled".

### F4 `test/unlock.test.mjs`
Registry: a0 `['l0a','l0b']` boss `b0`; a1 `['l1a','l1b']` no boss; a2 `['l2a']` boss `b2`.
- Empty: l0a, l0b open; b0, l1a, l2a, b2 locked.
- `{l0a:3, l0b:3}` → b0 open, l1a locked. Mutation: act complete counts only levelIds.
- `{l0a:1, l0b:2, b0:0}` → l1a open. Mutation: `isCompleted` uses `stars > 0`.
- `{l0a:3}` → b0 locked. Mutation: `some` for `every`.
- a0, a1 complete → l2a open, b2 locked.
- `{l1a:3, l1b:3}` with a0 incomplete → l2a locked; l1a `'done'`. Mutation: check only the previous act.
- Unknown id → `'locked'`, no throw. `lockReason` returns the act / boss-remaining forms.
- Entered acts (M1-DESIGN §3, `test/unlock.test.mjs`): one completed level or a completed boss alone opens its act; an entered act stays open after an earlier act gains a level, an un-entered one re-locks; un-entered later acts wait for the chain; migration `{naming-your-service:3}` on an M1-shaped registry; `lockReason` null exactly when `levelState` is open. Mutations: drop the entered clause; boss-only act not entered; `levelState` disagrees with `lockReason`.

### F4 `test/progress.test.mjs`
Fixture: `levelIds ['a','b','u']`, `cardIds ['c1','c2']`; `a.cards ['c1','c2']`; `u.scored false`.
- sanitize: `null`, `'x'`, `42`, `[]`, `{v:1, levels:[]}` → empty. Stars 2.7→2, 5→5, 6→5, 99→5, −1→0; a saved 3 stays 3;
  `NaN`, `'3'`, `null`, missing → dropped (mutation: `Math.round`). `__proto__` key → no
  keys, `({}).stars` undefined. Unknown `zz` dropped with `levelIds`, kept without (mutation:
  always filter). Cards `['c2','c1','c1','zz',7]` → `['c1','c2']`. `at`
  `'2026-10-30T10:00:00Z'` → `'2026-10-30T10:00:00.000Z'`; `'yesterday'`, `5` → null.
  `'naming-your-service<x>'` with `levelIds` including `naming-your-service` → `{}`
  (mutation: clean instead of drop). Id >64 chars dropped; 600 entries → first 500 by
  sorted id. Frozen input unchanged.
- migrate: `{current:2, migrations:{1: r => ({...r, v:2, x:1})}}`: `{v:1}` → `{v:2, x:1}`;
  `{v:2}` unchanged; gap → corrupt.
- recordCompletion: empty + a `{stars:2, cards:['c1','zz'], at:T1}` → `{stars:2, at:T1}`,
  cards `['c1']`, flags first/newBest true, `newCards ['c1']`; then `{stars:1, at:T2}` →
  stays 2 and T1, newBest false (mutation: assign instead of max); then 3/T3 → 3, T1; same
  call twice → equal progress, `newCards []`; `{stars:0}` on b → completed; stars 7 → 5;
  unknown id → unchanged, flags false; input not mutated.
- mergeProgress: A `{a: 2@T2, b: 0@null}, [c1]`; B `{a: 1@T1, u: 0}, [c2]` →
  `{a:{2, T1}, b:{0, null}, u:{0}}`, `[c1, c2]` (mutations: whole entry from higher side;
  max of `at`). Commutative, idempotent, associative (three fixtures). Null `at` never
  beats a date.
- totals: `{a:2, u:0}` → stars `{earned:2, max:10}` (mutation: count unscored → 15); cards
  `['c1']` → `{earned:1, max:2}`.

### F4 `test/storage.test.mjs` (`fakeStorage({initial, throwOn})` records every `setItem`)
fresh; ok; corrupt for `'{bad'`, `'[]'`, `'{"levels":{}}'`; future for `v:99`; unavailable
for a throwing getter or `getItem`. Save merges with stored (stored `{a:2}`, memory
`{a:1, b:3}` → `{a:2, b:3}`, returns the registry view; mutation: write memory directly).
Save keeps unknown ids. Throwing `setItem` → `{saved:false, reason:'unavailable'}`. Future
→ zero `setItem` calls (mutation: drop the check). Corrupt → backup written before the
progress write, and a second corrupt value doesn't overwrite the backup (it goes to
`.latest`). A registered completion is never evicted by the cap.

### F5 `test/map.test.mjs` (retired by #150)
Replaced by `test/globe.test.mjs` and `test/globe-view.test.mjs` (§2.7); level tests pin
`lights` through `test/helpers/lights.mjs`.

### F5 `test/live-registry.test.mjs`
`buildRegistry(ACTS, {deck: DECK, nodeIds})` doesn't throw; flattened order deepEqual the
expected ids (F6 sets `['naming-your-service']`); `lights` ids unique (#150 dropped the
edge and position checks with the SVG map).

### F5 `test/game.test.mjs` (`createGame` with fake storage, fixture registry, fixed now)
Fresh boot `notice null`; corrupt → `'corrupt'`; throwing getter → `'unavailable'`.
`openLevel` on a locked level → false, `overlayOpen false` (mutation: drop the check).
Completion: open `x`, finish with 1 mistake → stored `x` 4 stars, `levelState 'done'`, its
country lit and its region's `done` counted (`mapState()`, #150), totals updated. `storage` event with `y:3` → `progress.levels.y.stars === 3`.
Stale finish: open `a`, keep ctx, close, open `b`, `a.finish({text:'stale'})` → null,
neither recorded, storage unchanged (mutation: R's `complete(this.currentLevel)`).
`index.html`: `#ov-body`/`#ov-actions` inside `[x-ignore]`; the globe stage (#150) is
`role="img"` named by `mapLabel()`, with a text fallback, and no `style`.

### F6 `test/env-config.test.mjs`
- `parseEnv`: comments, blanks, `export ` prefix, double quotes; duplicate → last wins;
  `'NOEQUALS'` → error `{line: 1}`.
- `effectiveResource(vars, {processName:'node'})`: `{}` → `unknown_service:node`, source
  `default`; `OTEL_SERVICE_NAME=checkout` + RA `service.name=cart` → checkout (mutation:
  swap precedence); empty `OTEL_SERVICE_NAME` + RA cart → cart; `service.version=1.2%2C3`
  → `1.2,3`; RA with one invalid entry → whole RA discarded with an error. **Verify these
  three rules against the OTel spec before shipping.**
- `checkConfig(text, {serviceName:'checkout', environment:'production'})`: correct →
  `{ok:true, issues:[]}`; codes `service-name-missing`, `service-name-wrong`,
  `version-missing`, `deprecated-environment` (old `deployment.environment`, not
  `environment-missing`); each issue once.
- Player input `<img src=x onerror=alert(1)>` renders escaped (mutation: drop escapeHtml).

### F6 driver (`naming-your-service`)
Steps: (1) given config, "what does it show up as?" (4 choices, `unknown_service:node`
correct; wrong → `mistake()`); (2) fix the config and `check` (each new failing config → `mistake()`);
(3) precedence question (`checkout` correct). Happy → `{stars:5, cards:['unknown-service']}`;
sloppy (one wrong choice, one failed check) → `{stars:3, …}`. A single dropped `mistake()`
would still change the count, but `test/naming-your-service.test.mjs` plays one-penalty runs (each must score 4★) so each slip is pinned alone. Mutation:
skip `mistake()` on a failed check, or on a wrong pick; that test goes red. DECK adds
`unknown-service` (front: "Without service.name, your telemetry arrives as
unknown_service:<executable>.").

## 7. CSP, imports, CI

CSP (vercel.json `/(.*)`; `tools/serve.mjs` sends the same headers):
```
default-src 'none'; script-src 'self' 'unsafe-eval'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'
```
Tests import modules directly; `window`, `localStorage`, `matchMedia` are injected as
dependencies. CI: on push + pull_request, `permissions: contents: read`, ubuntu-latest,
`actions/checkout` and `actions/setup-node` pinned to SHAs, a matrix of Node 22 (the
`engines` floor) and `node-version-file: .nvmrc`,
`cache: npm`, `npm ci`, `npm test`. `.nvmrc` = current Active LTS major. An `All checks`
job (`if: always()`, `needs:` every other job, fails unless each succeeded) is the merge
gate, with the `PR findings` commit status green (#35): `.github/workflows/pr-findings.yml`
runs `tools/pr-findings.mjs` (the script a local `node tools/pr-findings.mjs <PR>` runs) on
comment events and, through `pr-findings-relay.yml`, PR and review events, and posts its
verdict on the PR head; it runs main's code only, and `All checks` cannot include it
because it re-runs on comments.
